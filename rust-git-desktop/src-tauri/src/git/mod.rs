//! The webview can request repository operations, never a command line.
mod addresses;
mod annotations;
mod change_actions;
mod change_patch;
mod command;
mod compare;
pub use compare::{CompareRequest, Comparison, DiffEdit, DiffRequest};
mod history;
mod merge;
pub use merge::{MergeRequest, MergeReview, MergeState};
mod inspect;
pub use inspect::Query;
mod navigation;
pub use navigation::SwitchRequest;
mod project;
pub use project::ProjectEntry;
mod revisions;
pub use revisions::{Revision, RevisionAction, RevisionContext};
mod search;
pub use search::{ProjectResults, ProjectSearch};
mod status;
mod write;

pub use addresses::RemoteAddress;
pub use annotations::{BlameRange, FileCommit};
use command::{command, output, read, worktree_command};
pub use history::{Commit, Detail, Facets, History, HistoryFilter, Reference};
#[cfg(test)]
pub use status::Change;
pub use status::{Base, Snapshot};
use std::{
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    process::Command,
};
pub use write::{CommitReview, Conflict, PushReview, Remote, Resolution, RollbackReview, Undo};

pub type GitResult<T> = Result<T, String>;
const INVALID: &str = "invalid_path";
const FAILED: &str = "gitFailed";
const FILE_LIMIT: usize = 2 * 1024 * 1024;
const PATCH_LIMIT: usize = 4 * 1024 * 1024;

#[derive(Clone, Debug)]
pub struct Repository {
    pub root: PathBuf,
    pub git_dir: PathBuf,
    pub common: PathBuf,
    pub proxy: crate::workspace::Proxy,
}

pub fn valid_oid(s: &str) -> bool {
    matches!(s.len(), 40 | 64) && s.bytes().all(|c| c.is_ascii_hexdigit())
}

pub fn valid_path(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= 4096
        && !path.contains(['\0', '\\'])
        && path.split('/').all(|part| {
            !matches!(part, "" | "." | "..")
                && !part.eq_ignore_ascii_case(".git")
                && (!cfg!(windows) || (!part.contains(':') && !part.ends_with(['.', ' '])))
        })
}

// Git diff and ls-files take paths on the command line. Leave room for the
// executable, flags and quoting within the Windows command-line limit.
fn path_batches<'a, T>(
    mut items: &'a [T],
    length: impl Fn(&T) -> usize + 'a,
) -> impl Iterator<Item = &'a [T]> {
    std::iter::from_fn(move || {
        if items.is_empty() {
            return None;
        }
        let mut bytes = 0;
        let count = items
            .iter()
            .take_while(|item| {
                bytes += length(item) + 3;
                bytes <= 24 * 1024
            })
            .count();
        let (batch, rest) = items.split_at(count);
        items = rest;
        Some(batch)
    })
}

fn valid_name(name: &str) -> bool {
    valid_path(name)
        && !name.contains('/')
        && name.trim() == name
        && !name.chars().any(char::is_control)
}

fn link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        meta.is_symlink()
    }
}

impl Repository {
    pub fn discover(path: &Path) -> GitResult<Self> {
        if !path.is_absolute() || !path.is_dir() {
            return Err("workspace_unavailable".into());
        }
        let location = read(command(path).args([
            "rev-parse",
            "--path-format=absolute",
            "--show-toplevel",
            "--absolute-git-dir",
            "--git-common-dir",
        ]))
        .map_err(|e| {
            if e == FAILED {
                "not_repository".to_string()
            } else {
                e
            }
        })?;
        let mut lines = location.lines();
        let mut next = || -> GitResult<PathBuf> {
            let p = Path::new(lines.next().ok_or(INVALID)?);
            if !p.is_absolute() || !p.is_dir() {
                return Err(INVALID.into());
            }
            dunce::canonicalize(p).map_err(|_| INVALID.into())
        };
        let repo = Self {
            root: next()?,
            git_dir: next()?,
            common: next()?,
            proxy: Default::default(),
        };
        if lines.next().is_some() {
            return Err(INVALID.into());
        }
        Ok(repo)
    }

    fn git(&self) -> Command {
        command(&self.root)
    }

    fn run(&self, args: &[&str]) -> GitResult<String> {
        read(self.git().args(args))
    }

    pub(crate) fn checked_file(&self, path: &str) -> GitResult<Option<PathBuf>> {
        self.checked_entry(path, false)
    }

    // Never follow a symlink or junction in a worktree path, including
    // intermediate directories. A deleted file has an explicit missing state.
    fn checked_entry(&self, path: &str, allow_directory: bool) -> GitResult<Option<PathBuf>> {
        if !valid_path(path) {
            return Err(INVALID.into());
        }
        let mut full = self.root.clone();
        let mut parts = path.split('/').peekable();
        while let Some(part) = parts.next() {
            full.push(part);
            match fs::symlink_metadata(&full) {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
                Ok(meta)
                    if !link(&meta)
                        && if parts.peek().is_some() {
                            meta.is_dir()
                        } else {
                            meta.is_file() || (allow_directory && meta.is_dir())
                        } => {}
                _ => return Err(INVALID.into()),
            }
        }
        let resolved = dunce::canonicalize(&full).map_err(|_| INVALID)?;
        if !resolved.starts_with(&self.root)
            || resolved.starts_with(&self.git_dir)
            || (self.common.starts_with(&self.root) && resolved.starts_with(&self.common))
        {
            return Err(INVALID.into());
        }
        Ok(Some(resolved))
    }

    fn bytes(&self, path: &str) -> GitResult<Option<Vec<u8>>> {
        let Some(file) = self.checked_file(path)? else {
            return Ok(None);
        };
        let file = File::open(file).map_err(|_| INVALID)?;
        if file.metadata().map_err(|_| INVALID)?.len() > FILE_LIMIT as u64 {
            return Err("tooLarge".into());
        }
        let mut bytes = Vec::new();
        file.take(FILE_LIMIT as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| INVALID)?;
        if bytes.len() > FILE_LIMIT {
            return Err("tooLarge".into());
        }
        Ok(Some(bytes))
    }

    pub fn project(&self) -> GitResult<Vec<String>> {
        let data = self.run(&[
            "ls-files",
            "--cached",
            "--others",
            "--exclude-standard",
            "-z",
        ])?;
        let mut files: Vec<_> = data
            .split_terminator('\0')
            .filter(|s| valid_path(s))
            .map(str::to_owned)
            .collect();
        files.sort_unstable();
        files.dedup();
        Ok(files)
    }

    // Advisory only. Inspect references in changed source files, without
    // evaluating project code, running a package manager or following links.
    pub fn dependencies(&self, paths: &[String]) -> GitResult<Vec<(String, String)>> {
        use std::collections::{BTreeSet, HashMap};
        let snap = self.snapshot()?;
        let mut modules: HashMap<String, Vec<&str>> = HashMap::new();
        for change in &snap.changes {
            if change.status.contains('D') {
                continue;
            }
            if let Some(key) = Path::new(&change.path).file_stem().and_then(|p| p.to_str()) {
                if !matches!(key, "index" | "mod" | "lib" | "main") {
                    modules
                        .entry(key.to_lowercase())
                        .or_default()
                        .push(&change.path);
                }
            }
        }
        let names: std::collections::HashSet<_> = paths.iter().collect();
        let identifier = regex::Regex::new(r"[\p{L}_][\p{L}0-9_-]*").unwrap();
        let mut refs = BTreeSet::new();
        for f in snap
            .changes
            .iter()
            .filter(|f| names.contains(&f.path) && f.fingerprint.is_some())
        {
            let content = if f.index_only() {
                output(
                    self.git()
                        .args(["cat-file", "blob", &format!(":{}", f.path)]),
                    PATCH_LIMIT,
                    false,
                )
            } else {
                let Ok(Some(data)) = self.bytes(&f.path) else {
                    continue;
                };
                String::from_utf8(data).map_err(|_| "invalidEncoding".into())
            };
            let Ok(text) = content else {
                continue;
            };
            for line in text.lines().filter(|l| {
                [
                    "import ", "from ", "require(", "use ", "mod ", "include", "export ",
                ]
                .iter()
                .any(|part| l.contains(part))
            }) {
                for token in identifier.find_iter(line) {
                    if let Some(links) = modules.get(&token.as_str().to_lowercase()) {
                        for &path in links {
                            if path != f.path && refs.len() < 512 {
                                refs.insert((f.path.clone(), path.to_owned()));
                            }
                        }
                    }
                }
            }
        }
        Ok(refs.into_iter().collect())
    }

    pub fn source(&self, path: &str) -> GitResult<String> {
        self.project_text(path).map(|(text, _)| text)
    }

    // Restoring tabs already has a single, sorted listing for the whole project.
    // Keep the same link, size and encoding checks as an individual source read.
    pub(crate) fn readable_tab(&self, project: &[String], path: &str) -> bool {
        project.binary_search_by(|p| p.as_str().cmp(path)).is_ok()
            && self
                .bytes(path)
                .is_ok_and(|data| data.is_some_and(|bytes| text_file(bytes).is_ok()))
    }

    pub fn markdown_image(&self, path: &str) -> GitResult<String> {
        use base64::prelude::*;

        let (bytes, _) = self.project_bytes(path)?;
        let format = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "png"
        } else if bytes.starts_with(b"\xff\xd8\xff") {
            "jpeg"
        } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
            "gif"
        } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
            "webp"
        } else {
            return Err("binary".into());
        };
        Ok(format!(
            "data:image/{format};base64,{}",
            BASE64_STANDARD.encode(bytes)
        ))
    }

    fn project_text(&self, path: &str) -> GitResult<(String, bool)> {
        let (bytes, tracked) = self.project_bytes(path)?;
        Ok((text_file(bytes)?, tracked))
    }

    // -t distinguishes untracked files from index entries, even if a different
    // file used to exist at this same path in history.
    fn project_bytes(&self, path: &str) -> GitResult<(Vec<u8>, bool)> {
        if !valid_path(path) {
            return Err(INVALID.into());
        }
        let listing = self.run(&[
            "ls-files",
            "-t",
            "--cached",
            "--others",
            "--exclude-standard",
            "-z",
            "--",
            path,
        ])?;
        let (tag, _) = listing
            .split_terminator('\0')
            .filter_map(|entry| entry.split_once(' '))
            .find(|(_, file)| *file == path)
            .ok_or(INVALID)?;
        let bytes = self.bytes(path)?.ok_or("file_missing")?;
        Ok((bytes, tag != "?"))
    }
}

fn text_file(bytes: Vec<u8>) -> GitResult<String> {
    if bytes.contains(&0) {
        return Err("binary".into());
    }
    String::from_utf8(bytes).map_err(|_| "invalidEncoding".into())
}

#[cfg(test)]
mod tests;
