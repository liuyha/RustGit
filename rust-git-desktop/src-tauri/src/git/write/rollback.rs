//! Selective restore. Only reviewed paths can be replaced. No reset --hard,
//! clean, stash, or replay of an earlier command. Undo is process-local.
use super::*;
use std::{collections::BTreeMap, fs::Permissions};
use tempfile::{Builder, NamedTempFile};

const CHANGED: &str = "selection_changed";
const MAX_BACKUP: usize = 32 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
pub struct RollbackReview {
    pub base: Base,
    pub files: Vec<String>,
    pub untracked: Vec<String>,
    pub staged: Vec<String>,
    #[serde(skip)]
    pub selection: Vec<Selected>,
}

pub(super) struct Content {
    pub bytes: Vec<u8>,
    pub permissions: Permissions,
}
type Files = BTreeMap<String, Option<Content>>;

pub(super) struct Version {
    pub files: Files,
    pub entries: String,
}

pub struct Undo {
    base: Base,
    original: Version,
    restored: Version,
    pub selection: Vec<Selected>,
}

fn same(a: Option<&Content>, b: Option<&Content>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => a.bytes == b.bytes && a.permissions == b.permissions,
        (None, None) => true,
        _ => false,
    }
}

pub(super) fn contents(p: &Path) -> GitResult<Content> {
    let meta = fs::symlink_metadata(p).map_err(|_| INVALID)?;
    if !meta.is_file() || link(&meta) {
        return Err(INVALID.into());
    }
    let mut bytes = vec![];
    File::open(p)
        .map_err(|_| INVALID)?
        .take(FILE_LIMIT as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| INVALID)?;
    if bytes.len() > FILE_LIMIT {
        return Err("tooLarge".into());
    }
    Ok(Content {
        bytes,
        permissions: meta.permissions(),
    })
}

impl Repository {
    pub fn review_rollback(&self, prep: &Preparation) -> GitResult<RollbackReview> {
        let state = self.snapshot()?;
        verify_writable(&state, prep, false)?;
        if !prep.hunks.is_empty() {
            return Err("whole_only".into());
        }
        let mut review = RollbackReview {
            base: state.base.clone(),
            files: vec![],
            untracked: vec![],
            staged: vec![],
            selection: prep.selection.clone().ok_or("no_selection")?,
        };
        for c in state.selected_changes(&review.base, &review.selection)? {
            if c.index_only() {
                return Err("whole_only".into());
            }
            if matches!(c.status.as_str(), "??" | ".R") {
                review.untracked.push(c.path.clone());
            } else if !c.status.starts_with('.') {
                review.staged.push(c.path.clone());
            }
            for path in c.paths() {
                self.checked_file(path)?;
                review.files.push(path.into());
            }
        }
        review.files.sort();
        let names = review.files.join("\0") + "\0";
        self.check_filters(None, &names)?;
        if let Some(oid) = &review.base.oid {
            self.check_filters(Some(oid), &names)?;
        }
        Ok(review)
    }

    fn read_entries(&self, paths: &[&str], index: &Path) -> GitResult<String> {
        let mut entries = String::new();
        for batch in path_batches(paths, |path| path.len()) {
            entries.push_str(&read(
                self.git()
                    .env("GIT_INDEX_FILE", index)
                    .args(["ls-files", "--stage", "-z", "--"])
                    .args(batch),
            )?);
        }
        Ok(entries)
    }

    pub(super) fn capture(&self, paths: &[&str]) -> GitResult<Version> {
        let mut files = Files::new();
        let mut size = 0;
        for &path in paths {
            let file = self
                .checked_file(path)?
                .as_deref()
                .map(contents)
                .transpose()?;
            size += file.as_ref().map_or(0, |f| f.bytes.len());
            if size > MAX_BACKUP {
                return Err("tooLarge".into());
            }
            files.insert(path.to_string(), file);
        }
        // Use the same sorted order for capture and comparison across command lines.
        let paths: Vec<_> = files.keys().map(String::as_str).collect();
        let entries = self.read_entries(&paths, &self.git_dir.join("index"))?;
        Ok(Version { files, entries })
    }

    fn checkout_at(&self, base: &Base, paths: &[&str]) -> GitResult<Version> {
        let temp = tempdir_in(&self.git_dir).map_err(|_| FAILED)?;
        let index = temp.path().join("tree");
        let mut files: Files = paths.iter().map(|&p| (p.to_owned(), None)).collect();
        let Some(oid) = base.oid.as_deref() else {
            return Ok(Version {
                files,
                entries: String::new(),
            });
        };
        let mut listing = String::new();
        for batch in path_batches(paths, |path| path.len()) {
            listing.push_str(&read(
                self.git()
                    .args(["ls-tree", "-l", "-z", oid, "--"])
                    .args(batch),
            )?);
        }
        let mut extract = vec![];
        let mut size = 0usize;
        for record in listing.split_terminator('\0') {
            let (meta, path) = record.split_once('\t').ok_or(FAILED)?;
            let mut fields = meta.split_whitespace();
            if !matches!(fields.next(), Some("100644" | "100755")) || !files.contains_key(path) {
                return Err(INVALID.into());
            }
            let len = fields
                .next_back()
                .ok_or(FAILED)?
                .parse::<usize>()
                .map_err(|_| FAILED)?;
            if len > FILE_LIMIT || len > MAX_BACKUP - size {
                return Err("tooLarge".into());
            }
            size += len;
            extract.push(path);
        }
        if extract.is_empty() {
            return Ok(Version {
                files,
                entries: String::new(),
            });
        }
        read(
            self.git()
                .env("GIT_INDEX_FILE", &index)
                .args(["read-tree", oid]),
        )?;
        let entries = self.read_entries(paths, &index)?;
        let dest = temp.path().join("work");
        fs::create_dir(&dest).map_err(|_| FAILED)?;
        let prefix = format!(
            "--prefix={}/",
            dest.to_str().ok_or(INVALID)?.replace('\\', "/")
        );
        for batch in path_batches(&extract, |path| path.len()) {
            read(
                worktree_command(&self.root)?
                    .env("GIT_INDEX_FILE", &index)
                    .args(["checkout-index", &prefix, "--"])
                    .args(batch),
            )?;
        }
        for p in extract {
            files.insert(p.into(), Some(contents(&dest.join(p))?));
        }
        Ok(Version { files, entries })
    }

    pub fn rollback(&self, prep: &Preparation, review: &RollbackReview) -> GitResult<Undo> {
        let lock = IndexLock::acquire(&self.git_dir)?;
        let fresh = self.review_rollback(prep)?;
        if review.base != fresh.base || review.files != fresh.files {
            return Err(CHANGED.into());
        }
        let paths: Vec<_> = review.files.iter().map(String::as_str).collect();
        let original = self.capture(&paths)?;
        let restored = self.checkout_at(&review.base, &paths)?;
        verify_writable(&self.snapshot()?, prep, false)?;
        self.replace_version(&review.base, &original, &restored, lock)?;
        Ok(Undo {
            base: review.base.clone(),
            original,
            restored,
            selection: prep.selection.clone().unwrap_or_default(),
        })
    }

    pub fn undo(&self, undo: &Undo) -> GitResult<()> {
        let lock = IndexLock::acquire(&self.git_dir)?;
        if self.snapshot()?.blocked.is_some() {
            return Err("in_progress".into());
        }
        self.replace_version(&undo.base, &undo.restored, &undo.original, lock)
    }

    pub(super) fn replace_version(
        &self,
        base: &Base,
        from: &Version,
        to: &Version,
        mut lock: IndexLock,
    ) -> GitResult<()> {
        let paths: Vec<_> = from.files.keys().map(String::as_str).collect();
        let index = self.git_dir.join("index");
        if self.head()? != *base
            || self.read_entries(&paths, &index)? != from.entries
            || !from.files.keys().eq(to.files.keys())
        {
            return Err(CHANGED.into());
        }
        let update = from.entries != to.entries;
        if update {
            let temp = tempdir_in(&self.git_dir).map_err(|_| FAILED)?;
            let next = temp.path().join("next");
            if index.exists() {
                fs::copy(&index, &next).map_err(|_| FAILED)?;
            }
            let zero = "0".repeat(
                if self.run(&["rev-parse", "--show-object-format"])?.trim() == "sha256" {
                    64
                } else {
                    40
                },
            );
            let mut input = tempfile::tempfile_in(temp.path()).map_err(|_| FAILED)?;
            for p in &paths {
                write!(input, "0 {zero}\t{p}\0").map_err(|_| FAILED)?;
            }
            input.write_all(to.entries.as_bytes()).map_err(|_| FAILED)?;
            input.rewind().map_err(|_| FAILED)?;
            read(
                self.git()
                    .env("GIT_INDEX_FILE", &next)
                    .args(["update-index", "-z", "--index-info"])
                    .stdin(Stdio::from(input)),
            )?;
            lock.write(&next)?;
        }
        let mut changes = Vec::new();
        let result = (|| {
            for (path, before) in &from.files {
                let actual = self
                    .checked_file(path)?
                    .as_deref()
                    .map(contents)
                    .transpose()?;
                if !same(before.as_ref(), actual.as_ref()) {
                    return Err(CHANGED.into());
                }
                let after = to.files[path].as_ref();
                if same(before.as_ref(), after) {
                    continue;
                }
                let target = self.root.join(path);
                let parent = target.parent().ok_or(INVALID)?;
                fs::create_dir_all(parent).map_err(|_| INVALID)?;
                self.checked_file(path)?;
                let dir = Builder::new()
                    .prefix(".rustgit-restore-")
                    .tempdir_in(parent)
                    .map_err(|_| FAILED)?;
                let backup = dir.path().join("previous");
                if before.is_some() {
                    fs::rename(&target, &backup).map_err(|_| CHANGED)?;
                }
                changes.push((dir, target.clone(), false, after));
                if before.is_some() && !same(before.as_ref(), Some(&contents(&backup)?)) {
                    return Err(CHANGED.into());
                }
                if let Some(new) = after {
                    let mut file = NamedTempFile::new_in(parent).map_err(|_| FAILED)?;
                    file.write_all(&new.bytes).map_err(|_| FAILED)?;
                    file.as_file()
                        .set_permissions(new.permissions.clone())
                        .map_err(|_| FAILED)?;
                    file.persist_noclobber(&target).map_err(|_| CHANGED)?;
                    changes.last_mut().unwrap().2 = true;
                }
            }
            if self.head()? != *base {
                return Err(CHANGED.into());
            }
            if update {
                lock.publish(&index)?;
            }
            Ok(())
        })();
        if result.is_err() {
            // Restore in reverse order. A concurrent edit wins over our recovery.
            // In that case leave the previous file in its sibling recovery folder.
            let mut conflict = false;
            for (dir, target, written, after) in changes.into_iter().rev() {
                let old = dir.path().join("previous");
                if written
                    && (!same(contents(&target).ok().as_ref(), after)
                        || fs::remove_file(&target).is_err())
                    || old.exists() && (target.exists() || fs::rename(&old, &target).is_err())
                {
                    let _ = dir.keep();
                    conflict = true;
                }
            }
            if conflict {
                return Err("restore_recovery".into());
            }
        }
        result
    }
}
