//! Explicit, single-shot HTTP requests. A preview never looks up credentials,
//! connects, follows redirects or probes an endpoint.
use super::*;
use reqwest::{Client as HttpClient, Url};
use serde_json::{json, Value};

const RESPONSE_LIMIT: usize = 1024 * 1024;

pub(super) fn endpoint(client: &Client) -> GitResult<Url> {
    if !client.valid() {
        return Err("invalid_settings".into());
    }
    let mut url = Url::parse(&client.endpoint).map_err(|_| "invalid_settings")?;
    let path = url.path().trim_end_matches('/');
    let suffix = match client.provider.as_str() {
        "openai" if path.is_empty() => "/v1/chat/completions",
        "openai" if !path.ends_with("/chat/completions") => "/chat/completions",
        "azure" if path.ends_with("/openai/v1") => "/chat/completions",
        "azure" if path.ends_with("/openai") => "/v1/chat/completions",
        "azure" if !path.ends_with("/chat/completions") => "/openai/v1/chat/completions",
        "ollama" if path.ends_with("/api") => "/chat",
        "ollama" if !path.ends_with("/api/chat") => "/api/chat",
        "anthropic" if path.ends_with("/v1") => "/messages",
        "anthropic" if !path.ends_with("/v1/messages") => "/v1/messages",
        _ => "",
    };
    let complete = format!("{path}{suffix}");
    url.set_path(&complete);
    Ok(url)
}

fn body(c: &Client, input: &str) -> Value {
    let messages = json!([{"role":"user","content":input}]);
    match c.provider.as_str() {
        "anthropic" => {
            json!({"model":c.model,"messages":messages,"max_tokens":4096,"temperature":c.temperature})
        }
        "ollama" => {
            json!({"model":c.model,"messages":messages,"stream":false,"options":{"temperature":c.temperature}})
        }
        _ => {
            json!({"model":c.model,"messages":messages,"stream":false,"temperature":c.temperature})
        }
    }
}

fn extract(provider: &str, payload: &[u8]) -> GitResult<String> {
    let v: Value = serde_json::from_slice(payload).map_err(|_| FAILURE)?;
    let text = match provider {
        "anthropic" => v["content"]
            .as_array()
            .ok_or(FAILURE)?
            .iter()
            .filter(|a| a["type"] == "text")
            .filter_map(|a| a["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n"),
        "ollama" => v["message"]["content"].as_str().ok_or(FAILURE)?.to_owned(),
        _ => v["choices"][0]["message"]["content"]
            .as_str()
            .ok_or(FAILURE)?
            .to_owned(),
    };
    checked_response(&text)?;
    Ok(text)
}

async fn send(client: &Client, proxy: &Proxy, input: &str) -> GitResult<String> {
    let url = endpoint(client)?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    // The test build must never send a user's source to an external provider.
    #[cfg(any(test, all(debug_assertions, feature = "e2e")))]
    if !local && (cfg!(test) || env::var_os("RUSTGIT_TEST_HOME").is_some()) {
        return Err(FAILURE.into());
    }
    if url.scheme() != "https" && !local && !client.api_key_env.is_empty() {
        return Err("agent_insecure".into());
    }
    let mut builder = HttpClient::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(client.timeout.into()));
    if let Some(route) = proxy.route(url.as_str())? {
        builder = builder.no_proxy();
        if !route.is_empty() {
            builder = builder.proxy(reqwest::Proxy::all(&route).map_err(|_| "invalid_settings")?);
        }
    }
    let http = builder.build().map_err(|_| FAILURE)?;
    let mut request = http.post(url).json(&body(client, input));
    if client.provider == "anthropic" {
        request = request.header("anthropic-version", "2023-06-01")
    }
    if !client.api_key_env.is_empty() {
        let key = env::var(&client.api_key_env)
            .ok()
            .filter(|k| !k.is_empty())
            .ok_or("agent_key")?;
        request = match client.provider.as_str() {
            "azure" => request.header("api-key", key),
            "anthropic" => request.header("x-api-key", key),
            _ => request.bearer_auth(key),
        };
    }
    let err = |e: reqwest::Error| {
        if e.is_timeout() {
            "agent_timeout"
        } else {
            FAILURE
        }
    };
    let mut res = request.send().await.map_err(err)?;
    if !res.status().is_success() {
        return Err(match res.status().as_u16() {
            401 | 403 => "agent_auth",
            429 => "agent_busy",
            _ => FAILURE,
        }
        .into());
    }
    let mut buffer = vec![];
    while let Some(chunk) = res.chunk().await.map_err(err)? {
        if chunk.len() > RESPONSE_LIMIT - buffer.len() {
            return Err("agent_response_limit".into());
        }
        buffer.extend_from_slice(&chunk);
    }
    extract(&client.provider, &buffer)
}

pub(super) async fn generate(
    c: &Client,
    proxy: &Proxy,
    text: &str,
    cancel: &mut oneshot::Receiver<()>,
) -> GitResult<String> {
    tokio::select! {
        biased;
        _=cancel=>Err("agent_cancelled".into()),
        _=tokio::time::sleep(Duration::from_secs(c.timeout.into()))=>Err("agent_timeout".into()),
        result=send(c,proxy,text)=>result,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    #[tokio::test]
    async fn four_providers_use_only_the_reviewed_request_and_extract_text() {
        for (provider, path, response) in [
            (
                "openai",
                "/v1/chat/completions",
                r#"{"choices":[{"message":{"content":"result"}}]}"#,
            ),
            (
                "azure",
                "/openai/v1/chat/completions",
                r#"{"choices":[{"message":{"content":"result"}}]}"#,
            ),
            (
                "anthropic",
                "/v1/messages",
                r#"{"content":[{"type":"text","text":"result"}]}"#,
            ),
            ("ollama", "/api/chat", r#"{"message":{"content":"result"}}"#),
        ] {
            let socket = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let mut client = Settings::default().ai_clients.remove(2);
            client.provider = provider.into();
            client.endpoint = format!("http://{}", socket.local_addr().unwrap());
            let server = std::thread::spawn(move || {
                let (mut stream, _) = socket.accept().unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(4)))
                    .unwrap();
                let mut raw = vec![];
                let mut buf = [0; 4096];
                loop {
                    let n = stream.read(&mut buf).unwrap();
                    assert_ne!(n, 0);
                    raw.extend_from_slice(&buf[..n]);
                    let request = String::from_utf8_lossy(&raw);
                    if let Some((headers, data)) = request.split_once("\r\n\r\n") {
                        let bytes: usize = headers
                            .to_ascii_lowercase()
                            .lines()
                            .find_map(|s| s.strip_prefix("content-length: ")?.parse().ok())
                            .unwrap();
                        if data.len() < bytes {
                            continue;
                        }
                        assert!(headers.starts_with(&format!("POST {path} ")));
                        assert!(!headers.to_lowercase().contains("authorization:"));
                        let v: Value = serde_json::from_str(data).unwrap();
                        assert_eq!(v["messages"][0]["content"], "approved test");
                        assert_eq!(v["messages"].as_array().unwrap().len(), 1);
                        break;
                    }
                }
                write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{response}",
                    response.len()
                )
                .unwrap();
            });
            let (_tx, mut rx) = oneshot::channel();
            assert_eq!(
                generate(&client, &Proxy::default(), "approved test", &mut rx)
                    .await
                    .unwrap(),
                "result"
            );
            server.join().unwrap();
        }
    }
}
