use super::*;
use serde::Serialize;
use url::Url;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteAddress {
    pub name: String,
    pub url: Option<String>,
    pub web_url: Option<String>,
}

impl Repository {
    pub fn remote_addresses(&self) -> GitResult<Vec<RemoteAddress>> {
        let mut remotes = Vec::new();
        for name in self.run(&["remote"])?.lines() {
            // Git resolves insteadOf and selects the fetch URL even with a separate push URL.
            let value = self.run(&["remote", "get-url", "--", name]);
            let address = value
                .as_deref()
                .ok()
                .and_then(|s| location(s.trim_end_matches(['\r', '\n'])));
            let (url, web_url) = match address {
                Some((url, web)) => (Some(url), web),
                None => (None, None),
            };
            remotes.push(RemoteAddress {
                name: name.into(),
                url,
                web_url,
            });
        }
        Ok(remotes)
    }
}

// Only local paths have an address without a corresponding HTTP(S) page.
fn location(raw: &str) -> Option<(String, Option<String>)> {
    if raw.is_empty() || raw.starts_with('-') || raw.chars().any(char::is_control) {
        return None;
    }
    if Path::new(raw).is_absolute() || !raw.contains(':') {
        return Some((raw.into(), None));
    }
    let raw = raw.split(['?', '#']).next()?;
    let (clone_url, web) = if !raw.contains("://") {
        // SCP syntax can use a custom SSH username or omit it entirely.
        let (authority, path) = raw.split_once(':')?;
        let host = authority
            .split_once('@')
            .map_or(authority, |(_, host)| host);
        if authority.contains(['/', '\\', ' ']) || path.starts_with(':') {
            return None;
        }
        (
            raw.to_owned(),
            format!("https://{host}/{}", path.trim_start_matches('/')),
        )
    } else {
        let mut url = Url::parse(raw).ok()?;
        if url.scheme() == "file" {
            return Some((url.to_file_path().ok()?.to_str()?.into(), None));
        }
        // Remove credentials before the address ever reaches the webview.
        url.set_password(None).ok()?;
        if url.scheme() != "ssh" {
            url.set_username("").ok()?;
        }
        let web = match url.scheme() {
            "http" | "https" => url.to_string(),
            "ssh" | "git" => format!("https://{}{}", url.host_str()?, url.path()),
            _ => return None,
        };
        (url.to_string(), web)
    };
    if !write::endpoint_allowed(&web) {
        return None;
    }
    let page = web.trim_end_matches('/');
    Some((
        clone_url,
        Some(page.strip_suffix(".git").unwrap_or(page).into()),
    ))
}
