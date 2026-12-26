//! Global preferences live in app_state. Profile overrides follow the stable
//! workspace ID, including across relocation. Validate before opening a transaction.
use super::*;
use crate::git::GitResult;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};
use std::net::IpAddr;
use url::Url;

const BAD: &str = "invalid_settings";
const BUILTINS: &str = include_str!("../../../src/builtins.json");
// Unedited built-ins are stored in Chinese even when displayed in English.
pub(super) const PREVIOUS_CONVENTIONAL_BODY: &str =
    "根据 {{repo}} 仓库 {{branch}} 分支的变更，用{{language}}写一条 Git 提交说明。
首行采用 type(scope): 摘要 格式，类型使用 feat、fix、docs 等英文标识。范围不明确时省略括号和范围。
只描述有依据的变更，不要添加解释或代码块。

{{stats}}
{{files}}";
pub(super) const PREVIOUS_CHANGELOG_BODY: &str =
    "为 {{repo}} 编写一条{{language}}提交说明。首行概括这次提交的主要目的，空一行后用短横线列出各模块的改动。
相关文件合并为一项，避免推测未提供的实现细节。

分支：{{branch}}
{{stats}}
{{files}}";
pub(super) const PREVIOUS_BATCH_BODY: &str =
    "为 {{repo}} 仓库的 {{branch}} 分支规划提交。按改动目的分组，参考模块范围和依赖关系确定先后顺序。
仅使用下方勾选的文件，每个文件整份分配且只出现一次。属于同一功能的改动可以跨目录，只有一个目的时只安排一批。
按建议顺序列出每批的文件路径，用{{language}}说明分组理由并标记需要人工确认的改动。只输出分批计划，不生成提交消息，不执行提交。

{{stats}}
{{files}}";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Client {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub endpoint: String,
    pub model: String,
    pub api_key_env: String,
    pub timeout: u32,
    pub temperature: f64,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Prompt {
    pub id: String,
    pub name: String,
    pub body: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Profile {
    pub client_id: String,
    pub prompt_id: String,
    pub aggregate_prompt_id: String,
    pub batch_prompt_id: String,
    pub batch_message_prompt_id: String,
    pub default_mode: Mode,
    pub remember_mode: bool,
    pub link_related: bool,
    pub check_dependencies: bool,
    pub language: String,
    pub review: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Profiles {
    pub global: Profile,
    #[serde(default)]
    pub overrides: BTreeMap<String, Profile>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Proxy {
    pub mode: String,
    pub protocol: String,
    pub host: String,
    pub port: String,
    pub bypass: String,
}
impl Default for Proxy {
    fn default() -> Self {
        Self {
            mode: "direct".into(),
            protocol: "HTTP".into(),
            host: String::new(),
            port: String::new(),
            bypass: String::new(),
        }
    }
}
fn valid_host(input: &str) -> bool {
    let host = input.trim();
    if host.is_empty() || host.len() > 253 {
        return false;
    }
    if host.contains(':') || host.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        let bare = host
            .strip_prefix('[')
            .and_then(|s| s.strip_suffix(']'))
            .unwrap_or(host);
        return bare.parse::<IpAddr>().is_ok();
    }
    host.split('.').all(|part| {
        !part.is_empty()
            && part.len() <= 63
            && !part.starts_with('-')
            && !part.ends_with('-')
            && part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    })
}
fn host_key(input: &str) -> String {
    let s = input.trim().trim_matches(['[', ']']);
    s.parse::<IpAddr>()
        .map(|ip| ip.to_string())
        .unwrap_or_else(|_| s.to_ascii_lowercase())
}

impl Proxy {
    pub fn valid(&self) -> bool {
        if !matches!(self.mode.as_str(), "direct" | "system" | "manual")
            || !matches!(self.protocol.as_str(), "HTTP" | "SOCKS5")
        {
            return false;
        }
        if self.bypass.len() > 4096
            || self.host.len() > 255
            || self.port.len() > 8
            || [&self.host, &self.port, &self.bypass]
                .iter()
                .any(|v| v.contains(['@', '/', '\\', '?', '#', '\0', '\r', '\n']))
        {
            return false;
        }
        if self.mode != "manual" {
            return true;
        }
        valid_host(&self.host)
            && self.port.trim().bytes().all(|b| b.is_ascii_digit())
            && self.port.trim().parse::<u16>().is_ok_and(|p| p != 0)
            && (self.bypass.trim().is_empty()
                || self.bypass.split([',', '，']).all(|item| {
                    let name = item.trim();
                    if let Some(domain) = name.strip_prefix("*.") {
                        valid_host(domain) && domain.parse::<IpAddr>().is_err()
                    } else {
                        valid_host(name)
                    }
                }))
    }

    // None inherits OS/environment settings, Some("") explicitly disables proxies.
    pub fn route(&self, endpoint: &str) -> GitResult<Option<String>> {
        if !self.valid() {
            return Err(BAD.into());
        }
        if self.mode == "system" {
            return Ok(None);
        }
        if self.mode == "direct" {
            return Ok(Some(String::new()));
        }
        let url = Url::parse(endpoint).map_err(|_| "invalid_remote")?;
        let host = host_key(url.host_str().ok_or("invalid_remote")?);
        if self.bypass.split([',', '，']).any(|rule| {
            let rule = host_key(rule);
            rule.strip_prefix("*.").map_or_else(
                || rule == host,
                |domain| host.ends_with(&format!(".{domain}")),
            )
        }) {
            return Ok(Some(String::new()));
        }
        let h = host_key(&self.host);
        let display = if h.contains(':') { format!("[{h}]") } else { h };
        let scheme = if self.protocol == "HTTP" {
            "http"
        } else {
            "socks5h"
        };
        Ok(Some(format!("{scheme}://{display}:{}", self.port.trim())))
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub ui_language: String,
    pub show_icon_labels: bool,
    pub theme: String,
    pub font_size: u8,
    pub font_family: String,
    pub line_height: f64,
    pub directory: String,
    pub initial_branch: String,
    pub proxy: Proxy,
    pub show_labels: bool,
    pub show_hash: bool,
    pub subject_limit: usize,
    pub code_size: u8,
    pub terminal_size: u8,
    pub line_numbers: bool,
    pub default_split: bool,
    pub auto_merge_edits: bool,
    pub compact: bool,
    pub left: bool,
    pub right: bool,
    pub details: bool,
    pub ai_clients: Vec<Client>,
    pub ai_prompts: Vec<Prompt>,
    pub ai_profiles: Profiles,
}

pub fn builtins() -> &'static Value {
    static DATA: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    DATA.get_or_init(|| serde_json::from_str(BUILTINS).expect("built-in preferences"))
}

impl Default for Settings {
    fn default() -> Self {
        let mut s: Self =
            serde_json::from_value(builtins()["settings"].clone()).expect("typed preferences");
        if !Path::new(&s.directory).is_absolute() || !Path::new(&s.directory).is_dir() {
            if let Some(home) = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
            {
                s.directory = Path::new(&home).to_string_lossy().into_owned();
            }
        }
        s
    }
}

fn clean(value: &str, max: usize) -> bool {
    !value.trim().is_empty() && value.len() <= max && !value.chars().any(char::is_control)
}

impl Client {
    pub fn valid(&self) -> bool {
        let key = &self.api_key_env;
        let endpoint = &self.endpoint;
        if !clean(&self.name, 200)
            || !clean(&self.id, 128)
            || !clean(&self.model, 512)
            || self.model.starts_with('-')
            || !clean(endpoint, 2048)
            || !(1..=600).contains(&self.timeout)
            || !(0.0..=if self.provider == "anthropic" {
                1.0
            } else {
                2.0
            })
                .contains(&self.temperature)
            || key.len() > 128
            || !key
                .bytes()
                .enumerate()
                .all(|(i, b)| b.is_ascii_alphabetic() || b == b'_' || i > 0 && b.is_ascii_digit())
        {
            return false;
        }
        if self.provider == "cli" {
            let path = Path::new(endpoint);
            let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("");
            return (path.is_absolute() || name == endpoint)
                && !name.is_empty()
                && !name.starts_with(['-', '.'])
                && name
                    .chars()
                    .all(|c| c.is_alphanumeric() || "_.+-".contains(c))
                && !endpoint.contains(['&', '|', ';', '<', '>', '"', '\'', '$', '*', '?'])
                && !endpoint.contains(" -");
        }
        matches!(
            self.provider.as_str(),
            "openai" | "azure" | "ollama" | "anthropic"
        ) && !endpoint.contains(['@', '\\', '?', '#'])
            && !endpoint.contains(char::is_whitespace)
            && Url::parse(endpoint).is_ok_and(|u| {
                matches!(u.scheme(), "http" | "https")
                    && u.has_host()
                    && u.username().is_empty()
                    && u.password().is_none()
            })
    }
}

impl Profile {
    pub fn supported_language(&self) -> bool {
        matches!(
            self.language.as_str(),
            "简体中文" | "繁體中文" | "English" | "日本語"
        )
    }
}

fn valid_ui_language(language: &str) -> bool {
    matches!(language, "system" | "zh" | "en")
}

impl Settings {
    pub fn profile(&self, id: &str) -> &Profile {
        self.ai_profiles
            .overrides
            .get(id)
            .unwrap_or(&self.ai_profiles.global)
    }
    pub fn valid(&self) -> bool {
        let mut ids = HashSet::new();
        let mut names = HashSet::new();
        let mut prompts = HashSet::new();
        let mut titles = HashSet::new();
        let var = regex::Regex::new(r"\{\{\s*([^{}\s]+)\s*\}\}").unwrap();
        let branch = &self.initial_branch;
        let size = |s| matches!(s, 0 | 12 | 13 | 14 | 15 | 16 | 18 | 20);
        valid_ui_language(&self.ui_language)
            && matches!(self.theme.as_str(), "system" | "dark" | "light")
            && matches!(
                self.font_family.as_str(),
                "JetBrains Mono"
                    | "Consolas"
                    | "Cascadia Mono"
                    | "Menlo"
                    | "Courier New"
                    | "系统等宽字体"
                    | "系统界面字体"
            )
            && (12..=16).contains(&self.font_size)
            && (1.2..=2.0).contains(&self.line_height)
            && size(self.code_size)
            && size(self.terminal_size)
            && matches!(self.subject_limit, 50 | 72 | 80 | 100 | 120)
            && clean(&self.directory, 4096)
            && Path::new(&self.directory).is_absolute()
            && clean(branch, 512)
            && !branch.starts_with(['-', '/'])
            && !branch.starts_with("origin/")
            && !matches!(branch.as_str(), "HEAD" | "@")
            && !branch.contains([' ', '~', '^', ':', '?', '*', '[', '\\'])
            && !branch.contains("..")
            && !branch.contains("@{")
            && !branch.ends_with('.')
            && branch
                .split('/')
                .all(|p| !p.is_empty() && !p.starts_with('.') && !p.ends_with(".lock"))
            && self.proxy.valid()
            && (1..=128).contains(&self.ai_clients.len())
            && (1..=256).contains(&self.ai_prompts.len())
            && self.ai_clients.iter().all(|c| {
                c.valid() && ids.insert(&c.id) && names.insert(c.name.trim().to_lowercase())
            })
            && self.ai_prompts.iter().all(|p| {
                clean(&p.name, 200)
                    && clean(&p.id, 128)
                    && prompts.insert(&p.id)
                    && titles.insert(p.name.trim().to_lowercase())
                    && !p.body.trim().is_empty()
                    && p.body.len() <= 65536
                    && !p.body.contains('\0')
                    && var.captures_iter(&p.body).all(|m| {
                        matches!(&m[1], "repo" | "branch" | "language" | "files" | "stats")
                    })
            })
            && self
                .ai_profiles
                .overrides
                .keys()
                .all(|id| Uuid::parse_str(id).is_ok())
            && std::iter::once(&self.ai_profiles.global)
                .chain(self.ai_profiles.overrides.values())
                .all(|p| {
                    ids.contains(&p.client_id)
                        && p.supported_language()
                        && [
                            &p.prompt_id,
                            &p.aggregate_prompt_id,
                            &p.batch_prompt_id,
                            &p.batch_message_prompt_id,
                        ]
                        .iter()
                        .all(|key| prompts.contains(*key))
                })
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PanelEdits {
    pub id: String,
    pub revision: u64,
    pub show_left: Option<bool>,
    pub show_right: Option<bool>,
    pub details: Option<bool>,
    pub stacked_details: Option<bool>,
}

impl Store {
    pub fn set_ui_language(&self, language: &str) -> GitResult<()> {
        if !valid_ui_language(language) {
            return Err(BAD.into());
        }
        // A language switch must also work while unrelated preferences need repair.
        let count = self
            .db
            .execute(
                "UPDATE app_state SET preferences_json=json_set(preferences_json,'$.uiLanguage',?1)
                 WHERE singleton=1",
                [language],
            )
            .map_err(storage_error)?;
        if count != 1 {
            return Err(STORAGE_ERROR.into());
        }
        Ok(())
    }

    pub fn settings(&self) -> GitResult<Settings> {
        let raw: String = self
            .db
            .query_row(
                "SELECT preferences_json FROM app_state WHERE singleton=1",
                [],
                |r| r.get(0),
            )
            .map_err(storage_error)?;
        let data: Value = serde_json::from_str(&raw).map_err(|_| BAD)?;
        let defaults = Settings::default();
        let mut values = serde_json::to_value(&defaults).map_err(|_| BAD)?;
        for (name, option) in values.as_object_mut().unwrap() {
            if let Some(stored) = data.get(name) {
                *option = stored.clone()
            }
        }
        if !values["uiLanguage"].as_str().is_some_and(valid_ui_language) {
            values["uiLanguage"] = json!("system");
        }
        if data.get("aiProfiles").is_none() {
            // v0.1 stored one client and a shared timeout.
            if let Some(b) = data.get("sideBySide").and_then(Value::as_bool) {
                values["defaultSplit"] = json!(b)
            }
            if let Some(s @ ("codex" | "claude")) = data["agent"].as_str() {
                values["aiProfiles"]["global"]["clientId"] = json!(s);
            }
            if let Some(t) = data["timeout"].as_u64().filter(|v| (1..=600).contains(v)) {
                for client in values["aiClients"].as_array_mut().ok_or(BAD)? {
                    if !client.is_object() {
                        return Err(BAD.into());
                    }
                    client["timeout"] = json!(t)
                }
            }
            values["aiProfiles"]["global"]["language"] =
                json!(match data["outputLanguage"].as_str() {
                    Some("en") => "English",
                    Some("ja") => "日本語",
                    _ => "简体中文",
                });
        }
        let mut s: Settings = serde_json::from_value(values).map_err(|_| BAD)?;
        // Saved libraries replace the whole array. Match both ID and body to preserve copies and edits.
        for prompt in s.ai_prompts.iter_mut().filter(|p| {
            matches!(
                (p.id.as_str(), p.body.as_str()),
                ("conventional", PREVIOUS_CONVENTIONAL_BODY)
                    | ("changelog", PREVIOUS_CHANGELOG_BODY)
                    | ("batch", PREVIOUS_BATCH_BODY)
            )
        }) {
            if let Some(current) = defaults.ai_prompts.iter().find(|p| p.id == prompt.id) {
                prompt.body.clone_from(&current.body);
            }
        }
        s.ai_profiles.overrides.clear();
        let mut q = self
            .db
            .prepare("SELECT id,config_json FROM workspace WHERE config_json <> '{}'")
            .map_err(storage_error)?;
        for row in q
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(storage_error)?
        {
            let (id, json) = row.map_err(storage_error)?;
            if let Ok(c) = serde_json::from_str::<Value>(&json) {
                if let Ok(profile) = serde_json::from_value::<Profile>(c["aiProfile"].clone()) {
                    if profile.supported_language() {
                        s.ai_profiles.overrides.insert(id, profile);
                    }
                }
            }
        }
        // Let the settings editor show recovery choices without silently binding a
        // missing client or template. A real generation still requires a valid ID.
        if s.ai_clients.is_empty() || s.ai_prompts.is_empty() {
            let missing_clients = s.ai_clients.is_empty();
            let missing_prompts = s.ai_prompts.is_empty();
            if missing_clients {
                s.ai_clients = defaults.ai_clients;
            }
            if missing_prompts {
                s.ai_prompts = defaults.ai_prompts;
            }
            for profile in std::iter::once(&mut s.ai_profiles.global)
                .chain(s.ai_profiles.overrides.values_mut())
            {
                if missing_clients {
                    profile.client_id.clear();
                }
                if missing_prompts {
                    profile.prompt_id.clear();
                    profile.aggregate_prompt_id.clear();
                    profile.batch_prompt_id.clear();
                    profile.batch_message_prompt_id.clear();
                }
            }
        }
        Ok(s)
    }

    pub fn apply_layout(
        &mut self,
        settings: &Settings,
        reset: bool,
        panels: Option<PanelEdits>,
    ) -> GitResult<()> {
        if !settings.valid() {
            return Err(BAD.into());
        }
        let old = self.settings()?;
        let mut global = settings.clone();
        global.ai_profiles.overrides.clear();
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        let active: Option<String> = tx
            .query_row(
                "SELECT active_workspace_id FROM app_state WHERE singleton=1",
                [],
                |r| r.get(0),
            )
            .map_err(storage_error)?;
        if let Some(p) = &panels {
            if active.as_deref() != Some(&p.id)
                || state::load_row(&tx, &p.id)?.revision != p.revision
            {
                return Err(state::CONFLICT.into());
            }
            state::ensure_idle(&tx, &p.id)?;
        }
        let ids = tx
            .prepare("SELECT id FROM workspace")
            .map_err(storage_error)?
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(storage_error)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(storage_error)?;
        if settings
            .ai_profiles
            .overrides
            .keys()
            .any(|key| !ids.contains(key))
        {
            return Err(BAD.into());
        }
        tx.execute("UPDATE app_state SET preferences_json=json_patch(preferences_json,?1) WHERE singleton=1",[state::encode(&global)?]).map_err(storage_error)?;
        for id in ids {
            let edits = panels.as_ref().filter(|p| p.id == id);
            let profile_changed =
                old.ai_profiles.overrides.get(&id) != settings.ai_profiles.overrides.get(&id);
            let mode_changed = old.profile(&id).default_mode != settings.profile(&id).default_mode;
            if !reset && edits.is_none() && !profile_changed && !mode_changed {
                continue;
            }
            // Preserve a quarantined record verbatim on a global reset or profile update.
            match state::load_row(&tx, &id) {
                Err(e) if e == "invalid_state" => continue,
                Err(e) => return Err(e),
                Ok(_) => {}
            }
            if profile_changed || reset {
                let mut patch = json!({});
                if profile_changed {
                    patch["aiProfile"] = json!(settings.ai_profiles.overrides.get(&id));
                }
                if reset {
                    patch["rightPanel"] = Value::Null;
                    patch["compactFolders"] = Value::Null;
                }
                tx.execute(
                    "UPDATE workspace SET config_json=json_patch(config_json,?1) WHERE id=?2",
                    params![patch.to_string(), id],
                )
                .map_err(storage_error)?;
            }
            if reset || edits.is_some() {
                let mut patch = if reset {
                    json!({"leftWidth":248,"rightWidth":346,"terminal":"hidden","terminalHeight":220,
                        "stackedDetails":false,"showLeft":settings.left,"showRight":settings.right,"details":settings.details})
                } else {
                    json!({})
                };
                if let Some(p) = edits {
                    for (key, value) in [
                        ("showLeft", p.show_left),
                        ("showRight", p.show_right),
                        ("details", p.details),
                        ("stackedDetails", p.stacked_details),
                    ] {
                        if let Some(value) = value {
                            patch[key] = json!(value)
                        }
                    }
                    if p.details == Some(true) || p.stacked_details == Some(true) {
                        patch["terminal"] = json!("hidden");
                        patch["activeFile"] = Value::Null;
                    }
                }
                tx.execute("UPDATE workspace_state SET view_json=json_patch(view_json,?1),revision=revision+1,saved_at_ms=?2 WHERE workspace_id=?3",
                  params![patch.to_string(),state::now(),id]).map_err(storage_error)?;
            }
            let profile = settings.profile(&id);
            if mode_changed {
                state::ensure_idle(&tx, &id)?;
                tx.execute("UPDATE workspace_state SET commit_json=json_patch(commit_json,?1),revision=revision+1,saved_at_ms=?2 WHERE workspace_id=?3 AND coalesce(json_array_length(json_extract(commit_json,'$.hunks')),0)=0 AND coalesce(json_extract(commit_json,'$.hunks'),'{}')='{}'",
                    params![json!({"lastMode":profile.default_mode}).to_string(),state::now(),id]).map_err(storage_error)?;
            }
        }
        tx.commit().map_err(storage_error)
    }
    #[cfg(test)]
    pub fn apply(&mut self, settings: &Settings) -> GitResult<()> {
        self.apply_layout(settings, false, None)
    }
    pub fn reset_records(&mut self) -> GitResult<()> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        let pending: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM operation_log WHERE outcome='pending')",
                [],
                |r| r.get(0),
            )
            .map_err(storage_error)?;
        if pending {
            return Err("operation_pending".into());
        }
        tx.execute("DELETE FROM workspace", [])
            .map_err(storage_error)?;
        tx.commit().map_err(storage_error)
    }
}
