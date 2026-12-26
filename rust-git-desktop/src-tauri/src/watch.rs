//! One native watcher for the foreground workspace. Events are hints, never
//! worktree state: the webview asks for a fresh, identity-checked snapshot.
use crate::{
    desktop::Desktop,
    git::{GitResult, Repository, Snapshot},
};
use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    collections::HashSet,
    path::Path,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{Emitter, WebviewWindow};

#[derive(Default)]
pub struct Foreground(Mutex<Option<RecommendedWatcher>>);

fn relevant(repo: &Repository, path: &Path) -> bool {
    for root in [&repo.git_dir, &repo.common] {
        if let Ok(rest) = path.strip_prefix(root) {
            if rest.extension().is_some_and(|x| x == "lock") {
                return false;
            }
            return !["logs", "objects", "hooks", "rr-cache", "worktrees"]
                .iter()
                .any(|part| rest.starts_with(part));
        }
    }
    path.starts_with(&repo.root)
}

impl Foreground {
    pub fn watch(
        &self,
        window: WebviewWindow,
        desktop: &Desktop,
        id: Option<String>,
    ) -> GitResult<()> {
        let mut slot = self.0.lock().map_err(|_| "state_busy")?;
        *slot = None;
        let Some(id) = id else { return Ok(()) };
        let repo = desktop.repository(&id)?;
        let paths = repo.clone();
        let mut last = None::<Instant>;
        let mut watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
            if let Ok(event) = event {
                if matches!(event.kind, EventKind::Access(_))
                    || (!event.paths.is_empty() && !event.paths.iter().any(|p| relevant(&paths, p)))
                {
                    return;
                }
            }
            if last.is_some_and(|at| at.elapsed() < Duration::from_millis(160)) {
                return;
            }
            last = Some(Instant::now());
            let _ = window.emit("rustgit-change", &id);
        })
        .map_err(|_| "watch_unavailable")?;
        watcher
            .watch(&repo.root, RecursiveMode::Recursive)
            .map_err(|_| "watch_unavailable")?;
        // Linked worktrees have private HEAD/index files and shared refs
        // outside their root. Avoid watching the entire shared object store.
        if !repo.git_dir.starts_with(&repo.root) {
            watcher
                .watch(&repo.git_dir, RecursiveMode::NonRecursive)
                .map_err(|_| "watch_unavailable")?;
        }
        if !repo.common.starts_with(&repo.root) {
            if repo.common != repo.git_dir {
                watcher
                    .watch(&repo.common, RecursiveMode::NonRecursive)
                    .map_err(|_| "watch_unavailable")?;
            }
            let refs = repo.common.join("refs");
            if refs.is_dir() {
                watcher
                    .watch(&refs, RecursiveMode::Recursive)
                    .map_err(|_| "watch_unavailable")?;
            }
        }
        *slot = Some(watcher);
        Ok(())
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Observation {
    pub snapshot: Snapshot,
    pub project: Vec<String>,
    pub invalid_tabs: Vec<String>,
}

pub fn project(repo: &Repository, snapshot: &Snapshot) -> GitResult<Vec<String>> {
    let mut project = repo.project()?;
    let deleted: HashSet<_> = snapshot
        .changes
        .iter()
        // A staged deletion may have a new working copy at the same path.
        // Delete/modify conflicts can also leave an ordinary file on disk.
        .filter_map(|f| {
            if f.status == ".R" {
                f.original.as_deref()
            } else if f.status.contains('D') && repo.checked_file(&f.path).ok().flatten().is_none()
            {
                Some(f.path.as_str())
            } else {
                None
            }
        })
        .collect();
    project.retain(|f| !deleted.contains(f.as_str()));
    Ok(project)
}

pub fn observe(desktop: &Desktop, id: &str, tabs: Vec<String>) -> GitResult<Observation> {
    if tabs.len() > 100 {
        return Err("invalid_state".into());
    }
    let repo = desktop.repository(id)?;
    let snapshot = repo.snapshot()?;
    let project = project(&repo, &snapshot)?;
    let invalid_tabs = tabs
        .into_iter()
        .filter(|p| {
            project.binary_search(p).is_err() || repo.checked_file(p).ok().flatten().is_none()
        })
        .collect();
    desktop.store()?.verify(id, &repo.root, &repo.git_dir)?;
    Ok(Observation {
        snapshot,
        project,
        invalid_tabs,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn skip_object_writes_and_ephemeral_index_locks() {
        let repo = Repository {
            root: "work".into(),
            git_dir: "work/.git".into(),
            common: "work/.git".into(),
            proxy: Default::default(),
        };
        for path in [
            "work/file",
            "work/.git/HEAD",
            "work/.git/index",
            "work/.git/refs/heads/main",
            "work/file.lock",
        ] {
            assert!(relevant(&repo, Path::new(path)))
        }
        for path in [
            "other",
            "work/.git/objects/id",
            "work/.git/index.lock",
            "work/.git/logs/HEAD",
        ] {
            assert!(!relevant(&repo, Path::new(path)))
        }
    }
}
