use super::*;
use crate::git::{valid_oid, valid_path, Base, Snapshot};
use std::collections::{HashMap, HashSet};

const BAD: &str = "invalid_state";
pub(super) const CONFLICT: &str = "revision_conflict";
pub(super) fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct ChangeList {
    pub name: String,
    pub paths: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
pub struct View {
    pub sidebar: String,
    pub right_panel: String,
    pub change_lists: Vec<ChangeList>,
    pub tabs: Vec<String>,
    pub expanded: Vec<String>,
    pub compact_folders: bool,
    pub active_file: Option<String>,
    pub left_width: u16,
    pub right_width: u16,
    pub show_left: bool,
    pub show_right: bool,
    pub details: bool,
    pub stacked_details: bool,
    pub terminal: String,
    pub terminal_height: u16,
}

impl Default for View {
    fn default() -> Self {
        Self {
            sidebar: "branches".into(),
            right_panel: "commit".into(),
            change_lists: vec![],
            tabs: vec![],
            expanded: vec![String::new()],
            compact_folders: false,
            active_file: None,
            left_width: 248,
            right_width: 346,
            show_left: true,
            show_right: true,
            details: true,
            stacked_details: false,
            terminal: "hidden".into(),
            terminal_height: 220,
        }
    }
}

impl View {
    pub fn keep_tabs(&mut self, valid: impl Fn(&str) -> bool) {
        self.tabs.retain(|p| valid(p));
        if self
            .active_file
            .as_ref()
            .is_some_and(|f| !self.tabs.contains(f))
        {
            self.active_file = None;
        }
    }

    pub fn prune_change_lists(&mut self, snapshot: &Snapshot) -> bool {
        if self.change_lists.is_empty() {
            return false;
        }
        let current: HashSet<_> = snapshot.changes.iter().map(|c| &c.path).collect();
        let mut changed = false;
        for list in &mut self.change_lists {
            let count = list.paths.len();
            list.paths.retain(|path| current.contains(path));
            changed |= list.paths.len() != count;
        }
        changed
    }

    fn valid(&self) -> bool {
        let mut names = HashSet::new();
        let mut assigned = HashSet::new();
        matches!(self.sidebar.as_str(), "branches" | "project")
            && matches!(
                self.right_panel.as_str(),
                "commit" | "repository" | "notifications"
            )
            && self.change_lists.len() <= 100
            && self.change_lists.iter().enumerate().all(|(i, list)| {
                // Unassigned paths belong to the default list implicitly.
                (i != 0 || list.paths.is_empty())
                    && (i == 0 || !list.name.is_empty())
                    && list.name.trim() == list.name
                    && list.name.chars().count() <= 80
                    && names.insert(&list.name)
                    && list
                        .paths
                        .iter()
                        .all(|p| valid_path(p) && assigned.insert(p))
            })
            && matches!(self.terminal.as_str(), "hidden" | "docked" | "maximized")
            && (120..=1000).contains(&self.terminal_height)
            && (160..=600).contains(&self.left_width)
            && (240..=720).contains(&self.right_width)
            && self.expanded.len() <= 100_000
            && self.expanded.iter().all(|s| s.is_empty() || valid_path(s))
            && self.expanded.iter().collect::<HashSet<_>>().len() == self.expanded.len()
            && self.tabs.len() <= 100
            && self.tabs.iter().all(|s| valid_path(s))
            && self.tabs.iter().collect::<HashSet<_>>().len() == self.tabs.len()
            && self
                .active_file
                .as_ref()
                .is_none_or(|f| self.tabs.contains(f))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Selected {
    pub path: String,
    pub fingerprint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Batch {
    pub id: String,
    pub paths: Vec<String>,
    pub message: String,
    pub enabled: bool,
    #[serde(default)]
    pub automatic: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Plan {
    pub base: Base,
    pub selection: Vec<Selected>,
    pub batches: Vec<Batch>,
}

fn valid_base(base: &Base) -> bool {
    (base.branch.is_some() || base.oid.is_some())
        && base.oid.as_deref().is_none_or(valid_oid)
        && base
            .branch
            .as_ref()
            .is_none_or(|s| !s.is_empty() && s.len() <= 4096 && !s.contains(['\n', '\r', '\0']))
}

fn valid_selection(items: &[Selected]) -> bool {
    let mut seen = HashSet::new();
    items.len() <= 100_000
        && items.iter().all(|item| {
            valid_path(&item.path)
                && seen.insert(&item.path)
                && item.fingerprint.len() == 64
                && valid_oid(&item.fingerprint)
        })
}

pub(crate) fn valid_message(message: &str) -> bool {
    message.len() <= 65536 && !message.contains('\0')
}

impl Plan {
    pub fn valid(&self) -> bool {
        if !valid_base(&self.base)
            || !valid_selection(&self.selection)
            || self.batches.is_empty()
            || self.batches.len() > 100
        {
            return false;
        }
        let mut remaining: HashSet<_> = self.selection.iter().map(|f| &f.path).collect();
        let mut ids = HashSet::new();
        self.batches.iter().all(|b| {
            Uuid::parse_str(&b.id).is_ok()
                && ids.insert(&b.id)
                && !b.paths.is_empty()
                && valid_message(&b.message)
                && b.paths.iter().all(|p| remaining.remove(p))
        }) && remaining.is_empty()
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    #[default]
    Normal,
    Aggregate,
    Batch,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
pub struct Preparation {
    pub last_mode: Mode,
    pub draft: String,
    // The active amend switch is deliberately not persisted.
    pub amend_draft: Option<String>,
    pub hunks: std::collections::BTreeMap<String, Vec<usize>>,
    pub selection: Option<Vec<Selected>>,
    pub base: Option<Base>,
    pub plan: Option<Plan>,
}

#[derive(Clone, Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Recovery {
    pub changed: Vec<String>,
    pub previous: Option<Base>,
    pub stale_plan: bool,
}

impl Preparation {
    pub fn valid(&self) -> bool {
        valid_message(&self.draft)
            && self.amend_draft.as_deref().is_none_or(valid_message)
            && (self.hunks.is_empty() || self.last_mode != Mode::Batch)
            && self.hunks.iter().all(|(path, indices)| {
                self.selection
                    .as_ref()
                    .is_some_and(|v| v.iter().any(|f| &f.path == path))
                    && !indices.is_empty()
                    && indices.len() <= 10000
                    && indices.windows(2).all(|w| w[0] < w[1])
            })
            && self.base.as_ref().is_none_or(valid_base)
            && self
                .selection
                .as_deref()
                .is_none_or(|s| (s.is_empty() || self.base.is_some()) && valid_selection(s))
            && self.plan.as_ref().is_none_or(Plan::valid)
    }

    // None means "first visit". Some([]) is an explicit decision to select nothing.
    pub fn reconcile(&mut self, snapshot: &Snapshot) -> Recovery {
        let mut recovery = Recovery::default();
        let matching: HashMap<_, _> = snapshot
            .changes
            .iter()
            .filter_map(|f| Some((f.path.as_str(), f.fingerprint.as_deref()?)))
            .collect();
        if let Some(selected) = &mut self.selection {
            if self.base.as_ref().is_some_and(|b| b != &snapshot.base) {
                recovery.previous = self.base.clone();
                recovery.changed = selected.iter().map(|f| f.path.clone()).collect();
                selected.clear();
            } else {
                selected.retain(|f| {
                    let keep =
                        matching.get(f.path.as_str()).copied() == Some(f.fingerprint.as_str());
                    if !keep {
                        recovery.changed.push(f.path.clone());
                    }
                    keep
                });
            }
        } else {
            self.selection = Some(
                snapshot
                    .changes
                    .iter()
                    .filter(|f| f.status != "??" && !f.index_only())
                    .filter_map(|f| {
                        Some(Selected {
                            path: f.path.clone(),
                            fingerprint: f.fingerprint.clone()?,
                        })
                    })
                    .collect(),
            );
        }
        self.hunks.retain(|path, _| {
            self.selection
                .as_ref()
                .is_some_and(|v| v.iter().any(|f| &f.path == path))
        });
        self.base = Some(snapshot.base.clone());
        recovery.stale_plan = self.plan.as_ref().is_some_and(|plan| {
            plan.base != snapshot.base || self.selection.as_ref() != Some(&plan.selection)
        });
        recovery
    }

    pub fn validate_current(&self, snapshot: &Snapshot) -> Result<(), String> {
        self.validate_snapshot(snapshot)?;
        if self.selection.as_ref().is_none_or(Vec::is_empty) {
            return Err("no_selection".into());
        }
        Ok(())
    }
    pub fn validate_snapshot(&self, snapshot: &Snapshot) -> Result<(), String> {
        if !self.valid() {
            return Err("invalid_state".into());
        }
        let mut updated = self.clone();
        updated.reconcile(snapshot);
        if &updated != self {
            return Err("selection_changed".into());
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct Saved {
    pub revision: u64,
    pub view: View,
    pub commit: Preparation,
}

pub(super) fn encode<T: Serialize>(value: &T) -> Result<String, String> {
    serde_json::to_string(value).map_err(|_| BAD.to_string())
}

pub(super) fn save_row(db: &Connection, id: &str, saved: &Saved) -> Result<(), String> {
    if !saved.view.valid() || !saved.commit.valid() {
        return Err(BAD.into());
    }
    // Older builds reject unknown view fields. Store newer view preferences
    // in the extensible workspace config in the same transaction.
    let changed = db.execute(
        "UPDATE workspace_state SET view_json=json_remove(?1,'$.rightPanel','$.changeLists','$.compactFolders'), commit_json=?2, saved_at_ms=?3, revision=revision+1
         WHERE workspace_id=?4 AND revision=?5",
        params![encode(&saved.view)?, encode(&saved.commit)?, now(), id, saved.revision]
    ).map_err(storage_error)?;
    if changed != 1 {
        return Err(CONFLICT.into());
    }
    db.execute(
        "UPDATE workspace SET config_json=json_set(config_json,'$.rightPanel',?1,'$.changeLists',json(?2),
                                                    '$.compactFolders',json(iif(?3,'true','false')))
         WHERE id=?4 AND (coalesce(json_extract(config_json,'$.rightPanel'),'commit')<>?1
                      OR coalesce(json_extract(config_json,'$.changeLists'),'[]')<>?2
                      OR coalesce(json_extract(config_json,'$.compactFolders'),0)<>?3)",
        params![saved.view.right_panel, encode(&saved.view.change_lists)?, saved.view.compact_folders, id],
    )
    .map_err(storage_error)?;
    Ok(())
}

pub(super) fn load_row(db: &Connection, id: &str) -> Result<Saved, String> {
    let (revision, view, commit, config, pending): (u64, String, String, String, Option<String>) =
        db.query_row(
            "SELECT s.revision, s.view_json, s.commit_json, w.config_json, op.basis_json
        FROM workspace_state s JOIN workspace w ON w.id=s.workspace_id
        LEFT JOIN operation_log op ON op.workspace_id=w.id AND op.outcome='pending'
        WHERE s.workspace_id=?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .map_err(storage_error)?;
    let config: serde_json::Value = serde_json::from_str(&config).map_err(|_| BAD)?;
    if !config.is_object() {
        return Err(BAD.into());
    }
    if let Some(profile) = config.get("aiProfile").filter(|p| !p.is_null()) {
        let profile: Profile = serde_json::from_value(profile.clone()).map_err(|_| BAD)?;
        if !profile.supported_language() {
            return Err(BAD.into());
        }
    }
    if let Some(basis) = pending {
        serde_json::from_str::<super::Basis>(&basis).map_err(|_| BAD)?;
    }
    let mut view: View = serde_json::from_str(&view).map_err(|_| BAD)?;
    if let Some(panel) = config.get("rightPanel") {
        view.right_panel = panel.as_str().ok_or(BAD)?.into();
    }
    if let Some(compact) = config.get("compactFolders") {
        view.compact_folders = compact.as_bool().ok_or(BAD)?;
    }
    if let Some(lists) = config.get("changeLists") {
        view.change_lists = Vec::deserialize(lists).map_err(|_| BAD)?;
    }
    let commit: Preparation = serde_json::from_str(&commit).map_err(|_| BAD)?;
    if !view.valid() || !commit.valid() {
        return Err(BAD.into());
    }
    Ok(Saved {
        revision,
        view,
        commit,
    })
}

impl Store {
    pub fn require_active(&self, id: &str) -> Result<(), String> {
        let active: Option<String> = self
            .db
            .query_row(
                "SELECT active_workspace_id FROM app_state WHERE singleton=1",
                [],
                |row| row.get(0),
            )
            .map_err(storage_error)?;
        if active.as_deref() != Some(id) {
            return Err("expired".into());
        }
        Ok(())
    }

    pub fn root(&self, id: &str) -> Result<String, String> {
        self.db
            .query_row(
                "SELECT root_path FROM workspace WHERE id=?1 AND root_key IS NOT NULL",
                [id],
                |r| r.get(0),
            )
            .optional()
            .map_err(storage_error)?
            .ok_or(UNAVAILABLE.into())
    }

    pub fn load(&self, id: &str) -> Result<Saved, String> {
        load_row(&self.db, id)
    }

    pub fn save(&mut self, id: &str, saved: &Saved) -> Result<u64, String> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        ensure_idle(&tx, id)?;
        save_row(&tx, id, saved)?;
        tx.commit().map_err(storage_error)?;
        Ok(saved.revision + 1)
    }

    pub fn abandon_lost(&mut self, id: &str, op: &str) -> Result<(), String> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        if tx
            .execute(
                "DELETE FROM operation_log WHERE workspace_id=?1 AND id=?2 AND outcome='pending'",
                params![id, op],
            )
            .map_err(storage_error)?
            != 1
        {
            return Err("expired".into());
        }
        tx.execute("DELETE FROM workspace WHERE id=?1", [id])
            .map_err(storage_error)?;
        tx.commit().map_err(storage_error)
    }
    pub fn remove(&mut self, id: &str) -> Result<(), String> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        ensure_idle(&tx, id)?;
        tx.execute("DELETE FROM workspace WHERE id=?1", [id])
            .map_err(storage_error)?;
        tx.commit().map_err(storage_error)
    }
}

pub(super) fn ensure_idle(db: &Connection, id: &str) -> Result<(), String> {
    let pending: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM operation_log WHERE workspace_id=?1 AND outcome='pending')",
        [id], |r| r.get(0)
    ).map_err(storage_error)?;
    if pending {
        return Err("operation_pending".into());
    }
    Ok(())
}
