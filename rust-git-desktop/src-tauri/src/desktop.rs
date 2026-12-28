use crate::{
    agent::{self, AgentInput, Jobs},
    git::{
        CommitReview, GitResult, PushReview, Remote, Repository, RollbackReview, Snapshot, Undo,
    },
    workspace::{Basis, Catalog, ChangeList, Pending, Recovery, Saved, Selected, Store, Workspace},
};
use serde::Serialize;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{atomic::AtomicUsize, Arc, Mutex, MutexGuard},
};
use uuid::Uuid;

type Serializers = HashMap<PathBuf, Arc<Mutex<()>>>;

pub struct Desktop {
    db: Mutex<Store>,
    db_path: PathBuf,
    locks: Mutex<Serializers>,
    approval: Mutex<Option<Approval>>,
    undo: Mutex<Option<(String, String, Undo)>>,
    pub jobs: Jobs,
    pub project_search: AtomicUsize,
    pub commit_search: AtomicUsize,
}

#[derive(Serialize)]
pub struct Bootstrap {
    pub catalog: Catalog,
    #[serde(rename = "storageError")]
    pub storage_error: Option<String>,
    pub agents: Vec<String>,
    #[serde(rename = "defaultDirectory")]
    pub default_directory: String,
}

#[derive(Serialize)]
pub struct Session {
    pub workspace: Workspace,
    pub catalog: Catalog,
    pub saved: Saved,
    pub snapshot: Snapshot,
    pub project: Vec<String>,
    #[serde(rename = "hunkStats")]
    pub hunk_stats: HashMap<String, (usize, usize)>,
    pub recovery: Recovery,
    pub pending: Option<Pending>,
    #[serde(rename = "retryPush")]
    pub retry_push: bool,
    #[serde(rename = "lastFetch")]
    pub last_fetch: Option<i64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryGroup {
    pub path: String,
    pub root: String,
    pub snapshot: Snapshot,
    pub change_lists: Vec<ChangeList>,
    pub pending: bool,
}

#[derive(Debug, Serialize)]
pub struct Reconciliation {
    pub operation: String,
    pub observed: String,
    pub applied: Option<bool>,
}
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Decision {
    pub operation: String,
    pub observed: String,
    pub applied: bool,
}

#[derive(Clone, Serialize)]
#[serde(tag = "kind", content = "data", rename_all = "camelCase")]
pub enum Action {
    Merge(Box<crate::git::MergeReview>),
    Commit(CommitReview),
    Rollback(RollbackReview),
    Push(PushReview),
    Fetch(Remote),
    Pull(Remote),
    Agent(Box<AgentInput>),
}

#[derive(Default, serde::Deserialize)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
pub struct ReviewOptions {
    tray: bool,
    batch_id: Option<String>,
    english: bool,
    grouping: Option<crate::workspace::Plan>,
    rollback_selection: Option<Vec<Selected>>,
    through: Option<String>,
}

#[derive(Clone, Serialize)]
pub struct Approval {
    pub token: String,
    pub id: String,
    pub revision: u64,
    #[serde(skip)]
    tray: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub destination: Option<PushReview>,
    #[serde(flatten)]
    pub action: Action,
}

fn lock<T>(value: &Mutex<T>) -> GitResult<MutexGuard<'_, T>> {
    value.lock().map_err(|_| "state_busy".into())
}

impl Desktop {
    pub fn new(path: &Path) -> GitResult<Self> {
        let store = Store::open(path).or_else(|reason| -> GitResult<Store> {
            let mut fallback = Store::temporary()?;
            fallback.degraded_reason = Some(reason);
            Ok(fallback)
        })?;
        Ok(Self {
            db: Mutex::new(store),
            db_path: path.to_owned(),
            locks: Mutex::default(),
            approval: Mutex::default(),
            undo: Mutex::default(),
            jobs: Jobs::default(),
            project_search: AtomicUsize::default(),
            commit_search: AtomicUsize::default(),
        })
    }

    pub fn store(&self) -> GitResult<MutexGuard<'_, Store>> {
        lock(&self.db)
    }

    pub fn bootstrap(&self) -> GitResult<Bootstrap> {
        let store = self.store()?;
        Ok(Bootstrap {
            catalog: store.catalog()?,
            storage_error: store.degraded_reason.clone(),
            agents: agent::available(),
            default_directory: crate::workspace::Settings::default().directory,
        })
    }

    pub fn temporary_drafts(&self) -> GitResult<Vec<(String, crate::workspace::Preparation)>> {
        let store = self.store()?;
        if store.degraded_reason.is_none() {
            return Ok(Vec::new());
        }
        let mut drafts = Vec::new();
        for workspace in store.catalog()?.workspaces {
            let prep = store.load(&workspace.id)?.commit;
            if !prep.draft.is_empty()
                || prep.amend_draft.as_ref().is_some_and(|s| !s.is_empty())
                || prep.plan.is_some()
            {
                drafts.push((workspace.root, prep));
            }
        }
        Ok(drafts)
    }

    pub fn retry_storage(&self) -> GitResult<Bootstrap> {
        {
            let mut current = self.store()?;
            if current.degraded_reason.is_none() {
                return Err("state_busy".into());
            }
            // Open and validate the durable catalog first. A failed retry must leave all
            // temporary workspaces and drafts in memory. Never replay their mutations.
            let persistent = Store::open(&self.db_path)?;
            *current = persistent;
        }
        *lock(&self.approval)? = None;
        *lock(&self.undo)? = None;
        self.bootstrap()
    }

    pub fn repository(&self, id: &str) -> GitResult<Repository> {
        let path = self.store()?.root(id)?;
        let mut repo = Repository::discover(Path::new(&path))?;
        repo.proxy = self.store()?.settings()?.proxy;
        self.store()?.verify(id, &repo.root)?;
        Ok(repo)
    }

    pub fn catalog_change(&self) -> GitResult<Option<std::fs::File>> {
        if self.store()?.degraded_reason.is_some() {
            return Ok(None);
        }
        crate::workspace::guards::catalog(&self.db_path).map(Some)
    }

    pub fn serial<T>(
        &self,
        id: &str,
        task: impl FnOnce(Repository) -> GitResult<T>,
    ) -> GitResult<T> {
        if self.store()?.degraded_reason.is_some() {
            return Err("storage_unavailable".into());
        }
        let repo = self.repository(id)?;
        let gate = lock(&self.locks)?
            .entry(repo.common.clone())
            .or_default()
            .clone();
        let _guard = lock(&gate)?;
        let _process = crate::workspace::guards::repository(&self.db_path, &repo.common)?;
        // Revalidate after acquiring the lock: another worktree may have run first.
        let current = self.repository(id)?;
        if current.common != repo.common {
            return Err("workspace_changed".into());
        }
        task(current)
    }

    // Reading groups must not activate a worktree, change recency, reconcile
    // its draft or consume an approval. Only the chosen group gets a Session.
    pub fn repository_groups(
        &self,
        id: &str,
        active: &str,
        paths: Option<Vec<String>>,
    ) -> GitResult<Vec<RepositoryGroup>> {
        let project = self.repository(id)?;
        let paths = paths.unwrap_or_else(|| {
            let mut paths = project.nested_paths();
            if !active.is_empty() {
                paths.insert(0, String::new());
            }
            paths
        });
        let mut groups = Vec::new();
        for path in paths {
            if path == active {
                continue;
            }
            // An uninitialized submodule or a broken checkout shouldn't hide
            // the other repositories in the project.
            let Ok(repo) = project.worktree(&path) else {
                continue;
            };
            let Ok(snapshot) = repo.snapshot() else {
                continue;
            };
            let root = repo.root.to_str().ok_or("invalid_path")?.to_owned();
            let (change_lists, pending) = self.store()?.group_state(&root).unwrap_or_default();
            groups.push(RepositoryGroup {
                path,
                root,
                snapshot,
                change_lists,
                pending,
            });
        }
        Ok(groups)
    }

    pub fn open(
        &self,
        path: Option<&Path>,
        id: Option<&str>,
        activate: bool,
    ) -> GitResult<Session> {
        let repo = match (path, id) {
            (Some(path), Some(id)) if activate => self
                .repository(id)?
                .worktree(path.to_str().ok_or("invalid_path")?)?,
            (Some(path), None) => Repository::discover(path)?,
            (None, Some(id)) => self.repository(id)?,
            _ => return Err("invalid_path".into()),
        };
        let snapshot = repo.snapshot()?;
        let project = crate::watch::project(&repo, &snapshot)?;
        let workspace = if activate {
            let project_id = id.filter(|_| path.is_some_and(|p| !p.as_os_str().is_empty()));
            let workspace = self.store()?.bind(&repo.root, project_id)?;
            *lock(&self.approval)? = None;
            workspace
        } else {
            Workspace {
                id: id.ok_or("invalid_path")?.into(),
                root: repo.root.to_string_lossy().into_owned(),
                last_branch: snapshot.base.branch.clone(),
            }
        };
        let id = &workspace.id;
        let mut pending = self.store()?.pending(id)?;
        // Only an exact match for the prepared object (including parent, tree,
        // author and message) is proof of completion. Never replay a write.
        if let Some(op) = &pending {
            if let Basis::Commit { base, expected, .. } = &op.basis {
                if snapshot.base.oid.as_ref() == Some(expected)
                    && base.branch == snapshot.base.branch
                    && !repo.git_dir.join("index.lock").exists()
                {
                    // A live writer in another window must finish its own batch.
                    if let Ok(_guard) =
                        crate::workspace::guards::repository(&self.db_path, &repo.common)
                    {
                        if repo.head()? == snapshot.base
                            && !repo.git_dir.join("index.lock").exists()
                        {
                            self.store()?.finish(id, op, true)?;
                            pending = None;
                        }
                    }
                }
            }
        }
        let mut saved = self.store()?.load(id)?;
        let old_view = saved.view.tabs.clone();
        saved.view.keep_tabs(|p| repo.readable_tab(&project, p));
        let mut recovery = Recovery::default();
        if pending.is_none() {
            let old = saved.commit.clone();
            recovery = saved.commit.reconcile(&snapshot);
            if activate {
                let settings = self.store()?.settings()?;
                let profile = settings.profile(id);
                if !profile.remember_mode && saved.commit.hunks.is_empty() {
                    saved.commit.last_mode = profile.default_mode.clone();
                }
            }
            if saved.view.prune_change_lists(&snapshot)
                || old != saved.commit
                || old_view != saved.view.tabs
            {
                saved.revision = self.store()?.save(id, &saved)?;
            }
        }
        // Counts are derived from the verified patch and never persisted with the user's draft.
        let mut hunk_stats = HashMap::new();
        if pending.is_none() && !saved.commit.hunks.is_empty() {
            let partial: Vec<_> = saved
                .commit
                .selection
                .iter()
                .flatten()
                .filter(|f| saved.commit.hunks.contains_key(&f.path))
                .cloned()
                .collect();
            if let Ok(files) = repo.patches(&saved.commit, &partial, &snapshot) {
                for file in files {
                    let counts = file.line_stats();
                    hunk_stats.insert(file.path, counts);
                }
            }
        }
        let catalog = self.store()?.catalog()?;
        let retry_push = pending.is_none()
            && snapshot.ahead != Some(0)
            && self.store()?.retry_push(id, &snapshot.base)?;
        Ok(Session {
            last_fetch: self.store()?.last_fetch(id)?,
            hunk_stats,
            retry_push,
            workspace,
            catalog,
            snapshot,
            saved,
            project,
            recovery,
            pending,
        })
    }

    pub fn switch_branch(&self, id: &str, request: &crate::git::SwitchRequest) -> GitResult<()> {
        self.serial(id, |repo| {
            self.idle(id)?;
            self.store()?.require_active(id)?;
            let mut saved = self.store()?.load(id)?;
            if saved.revision != request.revision {
                return Err("revision_conflict".into());
            }
            repo.switch(
                &request.base,
                &request.branch,
                request.create,
                request.start.as_deref(),
                request.remote.as_deref(),
            )?;
            // Only carry selections through an intentional switch from the
            // exact saved base. The ordinary reconciliation still compares
            // every fingerprint, including the staged and original blobs.
            let new = repo.head()?;
            if new.branch.as_ref() != Some(&request.branch)
                || new.oid
                    != request
                        .start
                        .as_ref()
                        .or(request.base.oid.as_ref())
                        .cloned()
            {
                return Err("selection_changed".into());
            }
            if saved.commit.base.as_ref() == Some(&request.base) {
                saved.commit.base = Some(new);
                self.store()?.save(id, &saved)?;
            }
            *lock(&self.approval)? = None;
            Ok(())
        })
    }

    pub fn review_merge(
        &self,
        id: &str,
        revision: u64,
        request: crate::git::MergeRequest,
    ) -> GitResult<Approval> {
        self.serial(id, |repo| {
            self.require_current(id, revision)?;
            let approval = Approval {
                token: Uuid::new_v4().to_string(),
                id: id.to_owned(),
                revision,
                tray: false,
                destination: None,
                action: Action::Merge(Box::new(repo.review_merge(request)?)),
            };
            *lock(&self.approval)? = Some(approval.clone());
            Ok(approval)
        })
    }

    pub fn require_current(&self, id: &str, revision: u64) -> GitResult<Saved> {
        self.idle(id)?;
        let store = self.store()?;
        store.require_active(id)?;
        let saved = store.load(id)?;
        if saved.revision != revision {
            return Err("revision_conflict".into());
        }
        Ok(saved)
    }

    pub fn idle(&self, id: &str) -> GitResult<()> {
        if self.store()?.pending(id)?.is_some() {
            return Err("operation_pending".into());
        }
        Ok(())
    }

    pub fn require_review_target(&self, id: &str, tray: bool) -> GitResult<()> {
        self.idle(id)?;
        let store = self.store()?;
        if !tray {
            return store.require_active(id);
        }
        if !store.catalog()?.recency.iter().take(5).any(|w| w == id) {
            return Err("expired".into());
        }
        Ok(())
    }

    #[cfg(test)]
    pub fn review(&self, id: String, revision: u64, kind: &str) -> GitResult<Approval> {
        self.review_input(id, revision, kind, ReviewOptions::default())
    }
    pub fn review_input(
        &self,
        id: String,
        revision: u64,
        kind: &str,
        options: ReviewOptions,
    ) -> GitResult<Approval> {
        if options.tray && !matches!(kind, "agent" | "commit" | "commit_push" | "push") {
            return Err("invalid_action".into());
        }
        self.require_review_target(&id, options.tray)?;
        let repo = self.repository(&id)?;
        let saved = self.store()?.load(&id)?;
        if saved.revision != revision {
            return Err("revision_conflict".into());
        }
        if self.store()?.degraded_reason.is_some() && kind != "agent" {
            return Err("storage_unavailable".into());
        }
        if saved.commit.base.as_ref() != Some(&repo.head()?) {
            return Err("selection_changed".into());
        }
        let (kind, destination) = match kind {
            "commit_push" => ("commit", Some(repo.preview_push(true, false)?)),
            "amend_push" => ("amend", Some(repo.preview_push(true, true)?)),
            _ => (kind, None),
        };
        let action = match kind {
            "commit" => Action::Commit(repo.review_commit(&saved.commit)?),
            "amend" => Action::Commit(repo.review_mode(&saved.commit, true)?),
            "rollback" => {
                let mut prep = saved.commit;
                if let Some(selection) = options.rollback_selection {
                    prep.hunks
                        .retain(|path, _| selection.iter().any(|f| f.path == *path));
                    prep.selection = Some(selection);
                }
                Action::Rollback(repo.review_rollback(&prep)?)
            }
            "push" => Action::Push(match options.through {
                Some(oid) => repo.push_range(false, false, Some(&oid))?,
                None => repo.review_push()?,
            }),
            "fetch" => Action::Fetch(repo.review_sync(false)?),
            "pull" => Action::Pull(repo.review_sync(true)?),
            "agent" => {
                let settings = self.store()?.settings()?;
                Action::Agent(Box::new(agent::preview(
                    &repo,
                    &saved.commit,
                    &settings,
                    &id,
                    options.batch_id.as_deref(),
                    options.english,
                    options.grouping.as_ref(),
                )?))
            }
            _ => return Err("invalid_action".into()),
        };
        let approval = Approval {
            token: Uuid::new_v4().to_string(),
            id,
            revision,
            tray: options.tray,
            destination,
            action,
        };
        *lock(&self.approval)? = Some(approval.clone());
        Ok(approval)
    }

    pub fn remove(&self, id: &str, abandon: Option<&str>) -> GitResult<Catalog> {
        let locks = lock(&self.locks)?;
        if locks.values().any(|gate| gate.try_lock().is_err()) {
            return Err("state_busy".into());
        }
        let _change = self.catalog_change()?;
        if let Some(operation) = abandon {
            match self.repository(id) {
                Err(reason)
                    if matches!(
                        reason.as_str(),
                        "workspace_unavailable" | "workspace_changed" | "not_repository"
                    ) => {}
                Err(reason) => return Err(reason),
                Ok(_) => return Err("operation_pending".into()),
            }
            self.store()?.abandon_lost(id, operation)?;
        } else {
            self.store()?.remove(id)?
        }
        self.store()?.catalog()
    }

    pub fn reset_records(&self) -> GitResult<Catalog> {
        let locks = lock(&self.locks)?;
        if locks.values().any(|m| m.try_lock().is_err()) {
            return Err("state_busy".into());
        }
        let _change = self.catalog_change()?;
        self.store()?.reset_records()?;
        *lock(&self.approval)? = None;
        *lock(&self.undo)? = None;
        self.store()?.catalog()
    }
    pub fn discard(&self, token: &str) -> GitResult<()> {
        let mut current = lock(&self.approval)?;
        if current.as_ref().is_some_and(|a| a.token == token) {
            *current = None;
        }
        Ok(())
    }

    fn take(&self, id: &str, token: &str) -> GitResult<Approval> {
        let a = lock(&self.approval)?.take().ok_or("expired")?;
        if a.id != id || a.token != token || self.store()?.load(id)?.revision != a.revision {
            return Err("expired".into());
        }
        self.require_review_target(id, a.tray)?;
        Ok(a)
    }

    pub fn agent_input(&self, id: &str, token: &str) -> GitResult<AgentInput> {
        let approval = self.take(id, token)?;
        let Action::Agent(input) = approval.action else {
            return Err("expired".into());
        };
        let repo = self.repository(id)?;
        let prep = self.store()?.load(id)?.commit;
        let settings = self.store()?.settings()?;
        if agent::preview(
            &repo,
            &prep,
            &settings,
            id,
            input.batch_id.as_deref(),
            input.english,
            input.grouping.as_ref(),
        )? != *input
        {
            return Err("selection_changed".into());
        }
        Ok(*input)
    }

    pub fn forget_undo(&self, token: &str) -> GitResult<()> {
        let mut undo = lock(&self.undo)?;
        if undo.as_ref().is_some_and(|(_, t, _)| t == token) {
            *undo = None;
        }
        Ok(())
    }
    pub fn undo(&self, id: &str, token: &str) -> GitResult<()> {
        self.serial(id, |repo| {
            self.idle(id)?;
            self.store()?.require_active(id)?;
            let mut cache = lock(&self.undo)?;
            let (_, _, undo) = cache
                .as_ref()
                .filter(|(i, t, _)| i == id && t == token)
                .ok_or("expired")?;
            let mut saved = self.store()?.load(id)?;
            repo.undo(undo)?;
            saved.commit.selection = Some(undo.selection.clone());
            *cache = None;
            saved.commit.reconcile(&repo.snapshot()?);
            self.store()?.save(id, &saved)?;
            Ok(())
        })
    }
    pub fn execute(&self, id: &str, token: &str) -> GitResult<Option<String>> {
        let mut committed = None;
        self.serial(id, |repo| {
            let approval = self.take(id, token)?;
            match approval.action {
                Action::Merge(review) => repo.execute_merge(&review),
                Action::Rollback(review) => {
                    let saved = self.store()?.load(id)?;
                    if saved.revision != approval.revision {
                        return Err("revision_conflict".into());
                    }
                    let mut cache = lock(&self.undo)?;
                    // A row menu can target paths outside the commit checkboxes.
                    let mut prep = saved.commit;
                    let previous = prep.selection.replace(review.selection.clone());
                    prep.hunks.clear();
                    let mut undo = repo.rollback(&prep, &review)?;
                    undo.selection = previous.unwrap_or_default();
                    *cache = Some((id.to_owned(), token.to_owned(), undo));
                    Ok(())
                }
                Action::Commit(review) => {
                    if let Some(preview) = approval.destination {
                        if repo.preview_push(true, review.amend)? != preview {
                            return Err("remote_changed".into());
                        }
                    }
                    for (revision, batch) in (approval.revision..).zip(&review.batches) {
                        let saved = self.store()?.load(id)?;
                        if revision != saved.revision {
                            return Err("revision_conflict".into());
                        }
                        let mut prepared = repo.prepare(&saved.commit, batch)?;
                        if let Basis::Commit { tray, expected, .. } = &mut prepared.basis {
                            committed = Some(expected.clone());
                            *tray = approval.tray;
                        }
                        let op = self.store()?.begin(id, revision, prepared.basis.clone())?;
                        if let Err(e) = repo.publish(prepared, &saved.commit) {
                            if repo.head().ok().as_ref() == saved.commit.base.as_ref() {
                                self.store()?.finish(id, &op, false)?;
                            }
                            return Err(e);
                        }
                        self.store()?.finish(id, &op, true)?;
                    }
                    Ok(())
                }
                Action::Push(review) => {
                    let op = self.store()?.begin(id, approval.revision, review.basis())?;
                    if let Err(error) = repo.verify_push(&review) {
                        self.store()?.finish(id, &op, false)?;
                        return Err(error);
                    }
                    match repo.push(&review) {
                        Ok(()) => {
                            self.store()?.finish(id, &op, true)?;
                            repo.finish_tracking(&review)
                                .map_err(|_| "upstream_not_set".into())
                        }
                        Err(_) => Err("push_unknown".into()),
                    }
                }
                Action::Fetch(review) => repo.sync(&review, false, || {
                    self.store()?
                        .mark_fetched(id)
                        .map_err(|_| "fetch_metadata".into())
                }),
                Action::Pull(review) => repo.sync(&review, true, || {
                    self.store()?
                        .mark_fetched(id)
                        .map_err(|_| "fetch_metadata".into())
                }),
                Action::Agent(_) => Err("invalid_action".into()),
            }
        })?;
        Ok(committed)
    }

    #[cfg(test)]
    pub fn reconcile(&self, id: &str) -> GitResult<Reconciliation> {
        self.check_outcome(id, None)
    }
    pub fn check_outcome(&self, id: &str, decision: Option<Decision>) -> GitResult<Reconciliation> {
        self.serial(id, |repo| {
            self.store()?.require_active(id)?;
            let pending = self.store()?.pending(id)?.ok_or("expired")?;
            let (observed, mut applied) = match &pending.basis {
                Basis::Push { base, previous, .. } => {
                    let actual = repo.remote_oid(&pending.basis)?;
                    let result = if base.oid.as_deref() == Some(actual.as_str()) {
                        Some(true)
                    } else if actual == *previous {
                        Some(false)
                    } else {
                        None
                    };
                    (actual, result)
                }
                Basis::Commit { base, expected, .. } => {
                    if repo.git_dir.join("index.lock").exists() {
                        return Err("index_locked".into());
                    }
                    let tip = repo.original_branch_tip(base)?;
                    let result = if tip.as_ref() == Some(expected)
                        || tip.as_ref().is_some_and(|oid| repo.includes(oid, expected))
                    {
                        Some(true)
                    } else if tip == base.oid {
                        Some(false)
                    } else {
                        None
                    };
                    (tip.unwrap_or_default(), result)
                }
            };
            // A human decision is valid only for the exact observation on
            // screen. Always check again, including for remote decisions.
            if let Some(choice) = decision {
                if choice.operation != pending.id || choice.observed != observed {
                    return Err("expired".into());
                }
                if applied.is_none() {
                    applied = Some(choice.applied)
                }
            }
            if let Some(value) = applied {
                self.store()?.finish(id, &pending, value)?;
            }
            Ok(Reconciliation {
                operation: pending.id,
                observed,
                applied,
            })
        })
    }
}
