use super::{command::check_policy, *};
use crate::workspace::{Basis, Mode, Preparation, Selected};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs::OpenOptions,
    io::{Seek, Write},
    process::Stdio,
};
use tempfile::{tempdir_in, TempDir};

mod conflict;
#[cfg(test)]
pub(in crate::git) use conflict::Choice;
pub use conflict::{Conflict, Resolution};
mod remote;
mod rollback;
pub(super) use remote::{endpoint_allowed, network};
pub use remote::{PushReview, Remote};
pub use rollback::{RollbackReview, Undo};

#[derive(Debug, Clone, Serialize)]
pub struct Patch {
    pub path: String,
    pub patch: String,
}

impl Patch {
    // File header lines begin with +++/--- too. Count only lines after a hunk header.
    pub fn line_stats(&self) -> (usize, usize) {
        let (mut added, mut removed) = (0, 0);
        for line in self
            .patch
            .lines()
            .skip_while(|line| !line.starts_with("@@ "))
        {
            match line.as_bytes().first() {
                Some(b'+') => added += 1,
                Some(b'-') => removed += 1,
                _ => {}
            }
        }
        (added, removed)
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct ReviewedBatch {
    pub id: Option<String>,
    pub message: String,
    pub files: Vec<Patch>,
    pub amend: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct CommitReview {
    pub base: Base,
    pub batches: Vec<ReviewedBatch>,
    pub amend: bool,
}

fn verify_writable(snapshot: &Snapshot, prep: &Preparation, amend: bool) -> GitResult<()> {
    if let Some(reason) = &snapshot.blocked {
        return Err(reason.clone());
    }
    if amend {
        if prep.last_mode == Mode::Batch || snapshot.base.oid.is_none() {
            return Err("invalid_amend".into());
        }
        prep.validate_snapshot(snapshot)
    } else {
        prep.validate_current(snapshot)
    }
}

impl Repository {
    pub fn signoff(&self) -> GitResult<String> {
        let ident = self
            .run(&["var", "GIT_COMMITTER_IDENT"])
            .map_err(|_| "identity_missing")?;
        let (name, _) = ident.rsplit_once("> ").ok_or("identity_missing")?;
        if name.contains(['\n', '\r']) || !name.contains('<') {
            return Err("identity_missing".into());
        }
        Ok(format!("Signed-off-by: {name}>"))
    }

    pub fn head_message(&self, base: &Base) -> GitResult<String> {
        if &self.head()? != base {
            return Err("selection_changed".into());
        }
        let oid = base.oid.as_deref().ok_or("invalid_amend")?;
        let text = self.run(&[
            "show",
            "-s",
            "--no-show-signature",
            "--format=%B",
            "--encoding=UTF-8",
            oid,
            "--",
        ])?;
        Ok(text.trim_end().to_owned())
    }

    // Read the actual commit object. In a shallow clone rev-list can hide parents.
    fn amend_parent(&self, cmd: &mut Command, oid: &str) -> GitResult<()> {
        let object = self.run(&["cat-file", "commit", oid])?;
        let (headers, _) = object.split_once("\n\n").ok_or("invalid_amend")?;
        let mut found = false;
        for line in headers.lines() {
            if let Some(parent) = line.strip_prefix("parent ") {
                if !valid_oid(parent) {
                    return Err("invalid_amend".into());
                }
                cmd.args(["-p", parent]);
            } else if let Some(ident) = line.strip_prefix("author ") {
                let (person, date) = ident.rsplit_once("> ").ok_or("invalid_amend")?;
                let (name, email) = person.rsplit_once(" <").ok_or("invalid_amend")?;
                cmd.env("GIT_AUTHOR_NAME", name)
                    .env("GIT_AUTHOR_EMAIL", email)
                    .env("GIT_AUTHOR_DATE", format!("@{date}"));
                found = true;
            } else if line.starts_with("gpgsig") || line.starts_with("mergetag ") {
                return Err("signing".into());
            }
        }
        if !found {
            return Err("invalid_amend".into());
        }
        Ok(())
    }
    fn reviewed_patch(
        &self,
        prep: &Preparation,
        change: &status::Change,
        base: &Base,
    ) -> GitResult<String> {
        let raw = self.selected_patch(change, base)?;
        let Some(indices) = prep.hunks.get(&change.path) else {
            return Ok(raw);
        };
        // Only split ordinary, unstaged text. Headers and context always come from Git.
        let starts: Vec<_> = raw.match_indices("\n@@ ").map(|(p, _)| p + 1).collect();
        if change.status != ".M"
            || change.original.is_some()
            || raw.contains("\nold mode ")
            || indices.is_empty()
            || indices.len() >= starts.len()
            || indices.iter().any(|&i| i >= starts.len())
            || indices.windows(2).any(|w| w[0] >= w[1])
        {
            return Err("invalid_hunks".into());
        }
        let mut text = raw[..starts[0]].to_owned();
        for &i in indices {
            text.push_str(&raw[starts[i]..starts.get(i + 1).copied().unwrap_or(raw.len())]);
        }
        Ok(text)
    }

    pub fn patches(
        &self,
        prep: &Preparation,
        items: &[Selected],
        snapshot: &Snapshot,
    ) -> GitResult<Vec<Patch>> {
        if prep.base.as_ref() != Some(&snapshot.base) || items.is_empty() {
            return Err("selection_changed".into());
        }
        let indexed: HashMap<_, _> = snapshot
            .changes
            .iter()
            .map(|f| ((f.path.as_str(), f.fingerprint.as_deref()), f))
            .collect();
        let changes = items
            .iter()
            .map(|item| {
                indexed
                    .get(&(item.path.as_str(), Some(item.fingerprint.as_str())))
                    .copied()
                    .ok_or("selection_changed")
            })
            .collect::<Result<Vec<_>, _>>()?;
        let paths = changes
            .iter()
            .flat_map(|change| change.paths())
            .collect::<Vec<_>>();
        self.check_filters(None, &(paths.join("\0") + "\0"))?;
        let mut size = 0;
        changes
            .into_iter()
            .map(|change| {
                let patch = self.reviewed_patch(prep, change, &snapshot.base)?;
                size += patch.len();
                if size > PATCH_LIMIT {
                    return Err("tooLarge".into());
                }
                Ok(Patch {
                    path: change.path.clone(),
                    patch,
                })
            })
            .collect()
    }

    pub fn review_commit(&self, prep: &Preparation) -> GitResult<CommitReview> {
        self.review_mode(prep, false)
    }
    pub fn review_mode(&self, prep: &Preparation, amend: bool) -> GitResult<CommitReview> {
        let snapshot = self.snapshot()?;
        verify_writable(&snapshot, prep, amend)?;
        check_policy(&self.root, &self.common, false)?;
        let items = prep.selection.as_deref().ok_or("no_selection")?;
        let mut batches = Vec::new();
        if prep.last_mode == Mode::Batch {
            let plan = prep.plan.as_ref().ok_or("stale_plan")?;
            if !plan.valid() || plan.base != snapshot.base || items != plan.selection {
                return Err("stale_plan".into());
            }
            for b in plan.batches.iter().filter(|b| b.enabled) {
                let subset: Vec<_> = items
                    .iter()
                    .filter(|i| b.paths.contains(&i.path))
                    .cloned()
                    .collect();
                batches.push(ReviewedBatch {
                    id: Some(b.id.clone()),
                    message: b.message.clone(),
                    files: self.patches(prep, &subset, &snapshot)?,
                    amend,
                });
            }
        } else {
            batches.push(ReviewedBatch {
                id: None,
                message: if amend {
                    prep.amend_draft.clone().ok_or("invalid_message")?
                } else {
                    prep.draft.clone()
                },
                files: if amend && items.is_empty() {
                    vec![]
                } else {
                    self.patches(prep, items, &snapshot)?
                },
                amend,
            });
        }
        if batches.is_empty()
            || batches
                .iter()
                .any(|b| b.message.lines().next().is_none_or(|s| s.trim().is_empty()))
        {
            return Err("invalid_message".into());
        }
        if batches
            .iter()
            .flat_map(|b| &b.files)
            .map(|f| f.patch.len())
            .sum::<usize>()
            > PATCH_LIMIT
        {
            return Err("tooLarge".into());
        }
        self.run(&["var", "GIT_AUTHOR_IDENT"])
            .map_err(|_| "identity_missing")?;
        self.run(&["var", "GIT_COMMITTER_IDENT"])
            .map_err(|_| "identity_missing")?;
        Ok(CommitReview {
            base: snapshot.base,
            batches,
            amend,
        })
    }

    /// Build the exact tree in a private index. A second index starts as a copy
    /// of the user's index and replaces only the reviewed paths with that tree.
    /// Neither index is published while Git or the database can still reject it.
    pub fn prepare(&self, prep: &Preparation, batch: &ReviewedBatch) -> GitResult<Prepared> {
        let lock = IndexLock::acquire(&self.git_dir)?;
        let snapshot = self.snapshot()?;
        verify_writable(&snapshot, prep, batch.amend)?;
        check_policy(&self.root, &self.common, false)?;
        let mut paths = Vec::new();
        let mut staged = Vec::new();
        let mut unstaged = Vec::new();
        let mut partial = Vec::new();
        let mut whole = Vec::new();
        for file in &batch.files {
            let change = snapshot
                .changes
                .iter()
                .find(|f| f.path == file.path)
                .ok_or("selection_changed")?;
            if !prep
                .selection
                .as_ref()
                .is_some_and(|v| v.iter().any(|i| i.path == file.path))
                || self.reviewed_patch(prep, change, &snapshot.base)? != file.patch
            {
                return Err("selection_changed".into());
            }
            if prep.hunks.contains_key(&file.path) {
                partial.push(file);
                paths.push(file.path.as_str());
                continue;
            }
            if !change.index_only() {
                whole.extend(change.paths());
            }
            let selected = if change.status.ends_with('.') || change.index_only() {
                &mut staged
            } else {
                &mut unstaged
            };
            selected.extend(change.paths());
            paths.extend(change.paths());
        }
        if paths.is_empty() && !batch.amend {
            return Err("no_selection".into());
        }
        if !paths.is_empty() {
            self.check_filters(None, &(paths.join("\0") + "\0"))?;
        }
        let temp = tempdir_in(&self.git_dir).map_err(|_| "index_locked")?;
        let isolated = temp.path().join("commit-index");
        let index = temp.path().join("next-index");
        let mut base = self.git();
        base.env("GIT_INDEX_FILE", &isolated).arg("read-tree");
        if let Some(oid) = &snapshot.base.oid {
            base.arg(oid);
        } else {
            base.arg("--empty");
        }
        read(&mut base)?;
        // A staged blob may have metadata (e.g. --chmod=+x on Windows) that
        // cannot be reconstructed by re-adding the working copy. Copy the exact
        // staged entries, including the removal side of a rename.
        if !staged.is_empty() {
            let entries = read(
                self.git()
                    .args(["ls-files", "--stage", "-z", "--"])
                    .args(&staged),
            )?;
            let zero = match self.run(&["rev-parse", "--show-object-format"])?.trim() {
                "sha1" => "0".repeat(40),
                "sha256" => "0".repeat(64),
                _ => return Err(FAILED.into()),
            };
            let mut input = tempfile::tempfile_in(temp.path()).map_err(|_| FAILED)?;
            for path in &staged {
                write!(input, "0 {zero}\t{path}\0").map_err(|_| FAILED)?;
            }
            input.write_all(entries.as_bytes()).map_err(|_| FAILED)?;
            input.rewind().map_err(|_| FAILED)?;
            read(
                self.git()
                    .env("GIT_INDEX_FILE", &isolated)
                    .args(["update-index", "-z", "--index-info"])
                    .stdin(Stdio::from(input)),
            )?;
            let copied = read(
                self.git()
                    .env("GIT_INDEX_FILE", &isolated)
                    .args(["ls-files", "--stage", "-z", "--"])
                    .args(&staged),
            )?;
            if copied != entries {
                return Err("selection_changed".into());
            }
        }
        if !unstaged.is_empty() {
            read(
                worktree_command(&self.root)?
                    .env("GIT_INDEX_FILE", &isolated)
                    .args(["add", "-A", "--"])
                    .args(&unstaged),
            )?;
        }
        for file in &partial {
            let mut patch = tempfile::tempfile_in(temp.path()).map_err(|_| FAILED)?;
            patch.write_all(file.patch.as_bytes()).map_err(|_| FAILED)?;
            patch.rewind().map_err(|_| FAILED)?;
            read(
                self.git()
                    .env("GIT_INDEX_FILE", &isolated)
                    .args(["apply", "--cached", "--whitespace=nowarn", "-"])
                    .stdin(Stdio::from(patch)),
            )
            .map_err(|_| "invalid_hunks")?;
        }
        let changed = read(self.git().env("GIT_INDEX_FILE", &isolated).args([
            "diff",
            "--cached",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
            "--name-only",
            "-z",
            "--",
        ]))?;
        if changed.split_terminator('\0').collect::<HashSet<_>>() != paths.iter().copied().collect()
        {
            return Err("selection_changed".into());
        }
        // A file may have been rewritten while Git was building this private
        // index. Check both the prepared index and the live fingerprints.
        // An index-only selection must differ from its working copy. Its
        // staged blob and mode were compared with the locked index above.
        if !whole.is_empty() {
            read(
                worktree_command(&self.root)?
                    .env("GIT_INDEX_FILE", &isolated)
                    .args(["diff", "--quiet", "--no-ext-diff", "--no-textconv", "--"])
                    .args(&whole),
            )
            .map_err(|_| "selection_changed")?;
        }
        let tree = read(
            self.git()
                .env("GIT_INDEX_FILE", &isolated)
                .arg("write-tree"),
        )?
        .trim()
        .to_owned();
        if !valid_oid(&tree) {
            return Err(FAILED.into());
        }
        let current_index = self.git_dir.join("index");
        if current_index.try_exists().map_err(|_| FAILED)? {
            fs::copy(&current_index, &index).map_err(|_| FAILED)?;
        }
        if !paths.is_empty() {
            read(
                self.git()
                    .env("GIT_INDEX_FILE", &index)
                    .args(["reset", "-q", &tree, "--"])
                    .args(&paths),
            )?;
        } else if !index.exists() {
            return Err("index_locked".into());
        }
        verify_writable(&self.snapshot()?, prep, batch.amend)?;

        // No message interpolation in a command line or shell. The commit is
        // still unreachable until the expected parent is checked by update-ref.
        let mut message = tempfile::tempfile_in(temp.path()).map_err(|_| FAILED)?;
        writeln!(message, "{}", batch.message.trim_end()).map_err(|_| FAILED)?;
        message.rewind().map_err(|_| FAILED)?;
        let mut make = self.git();
        make.arg("commit-tree")
            .arg(tree)
            .stdin(Stdio::from(message));
        if batch.amend {
            self.amend_parent(
                &mut make,
                snapshot.base.oid.as_deref().ok_or("invalid_amend")?,
            )?;
        } else if let Some(oid) = &snapshot.base.oid {
            make.args(["-p", oid]);
        }
        let expected = read(&mut make)?.trim().to_string();
        if !valid_oid(&expected) {
            return Err(FAILED.into());
        }
        let basis = Basis::Commit {
            base: snapshot.base,
            expected,
            batch: batch.id.clone(),
            amend: batch.amend,
        };
        Ok(Prepared { basis, lock, temp })
    }

    pub fn original_branch_tip(&self, base: &Base) -> GitResult<Option<String>> {
        let branch = base.branch.as_deref().ok_or("detached")?;
        let name = format!("refs/heads/{branch}");
        let tip = self
            .references()?
            .into_iter()
            .find(|r| r.name == name)
            .map(|r| r.oid);
        Ok(tip)
    }
    pub fn includes(&self, tip: &str, expected: &str) -> bool {
        valid_oid(tip)
            && valid_oid(expected)
            && self
                .run(&["merge-base", "--is-ancestor", expected, tip])
                .is_ok()
    }

    pub fn head(&self) -> GitResult<Base> {
        let r = output(
            self.git().args(["symbolic-ref", "--quiet", "HEAD"]),
            4096,
            true,
        )?;
        let branch = r.trim_end().strip_prefix("refs/heads/").map(str::to_owned);
        let id = output(
            self.git()
                .args(["rev-parse", "--verify", "--quiet", "HEAD"]),
            128,
            true,
        )?;
        let oid = if id.is_empty() {
            None
        } else {
            Some(id.trim().to_owned())
        };
        Ok(Base { branch, oid })
    }

    pub fn publish(&self, mut prepared: Prepared, prep: &Preparation) -> GitResult<()> {
        let Basis::Commit {
            base,
            expected,
            amend,
            ..
        } = &prepared.basis
        else {
            return Err(FAILED.into());
        };
        let branch = base.branch.as_ref().ok_or("detached")?;
        let reference = format!("refs/heads/{branch}");
        self.run(&["check-ref-format", &reference])?;
        let old = base
            .oid
            .clone()
            .unwrap_or_else(|| "0".repeat(expected.len()));
        let next = prepared.temp.path().join("next-index");
        prepared.lock.write(&next)?;
        verify_writable(&self.snapshot()?, prep, *amend)?;
        if self.head()? != *base {
            return Err("selection_changed".into());
        }
        self.run(&[
            "update-ref",
            "--no-deref",
            "-m",
            if *amend {
                "commit (amend): RustGit"
            } else {
                "commit: RustGit"
            },
            &reference,
            expected,
            &old,
        ])?;
        prepared.lock.publish(&self.git_dir.join("index"))?;
        Ok(())
    }
}

pub struct Prepared {
    pub basis: Basis,
    lock: IndexLock,
    temp: TempDir,
}

// Respect Git's cross-process lock in addition to the application's per-common-dir mutex.
struct IndexLock {
    path: PathBuf,
    file: Option<File>,
    cleanup: bool,
}

impl IndexLock {
    fn acquire(dir: &Path) -> GitResult<Self> {
        let path = dir.join("index.lock");
        let file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|_| "index_locked")?;
        Ok(Self {
            path,
            file: Some(file),
            cleanup: true,
        })
    }

    fn write(&mut self, next: &Path) -> GitResult<()> {
        let mut f = self.file.take().ok_or(FAILED)?;
        std::io::copy(&mut File::open(next).map_err(|_| FAILED)?, &mut f).map_err(|_| FAILED)?;
        f.sync_all().map_err(|_| FAILED)?;
        Ok(())
    }

    fn publish(mut self, index: &Path) -> GitResult<()> {
        // The branch has advanced. On failure retain the complete prepared
        // index and its lock for recovery, just as after a process interruption.
        self.cleanup = false;
        fs::rename(&self.path, index).map_err(|_| "index_recovery".into())
    }
}

impl Drop for IndexLock {
    fn drop(&mut self) {
        if self.cleanup {
            self.file.take();
            let _ = fs::remove_file(&self.path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_publication_keeps_the_complete_index_for_recovery() {
        let dir = tempfile::tempdir().unwrap();
        let next = dir.path().join("prepared");
        fs::write(&next, b"ready").unwrap();
        let mut lock = IndexLock::acquire(dir.path()).unwrap();
        lock.write(&next).unwrap();
        let index = dir.path().join("index");
        fs::create_dir(&index).unwrap();
        assert_eq!(lock.publish(&index).unwrap_err(), "index_recovery");
        assert_eq!(fs::read(dir.path().join("index.lock")).unwrap(), b"ready");
        assert!(IndexLock::acquire(dir.path()).is_err());
    }
}
