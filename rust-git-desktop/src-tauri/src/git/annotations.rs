//! Commit summaries for the repository and file previews. The more
//! expensive, opt-in line annotations are a separate read.
use super::*;
use serde::Serialize;
use std::{
    collections::HashMap,
    io::{Seek, Write},
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FileCommit {
    pub oid: String,
    pub author: String,
    pub timestamp: i64,
    pub title: String,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct BlameRange {
    pub count: usize,
    pub commit: Option<FileCommit>,
}

const BLAME_LIMIT: &str = "blame_too_large";

impl Repository {
    // A pathspec restricted to the new name hides the source of a staged
    // rename. Ask only for additions and renames, without scanning the worktree.
    fn committed_path(&self, path: &str, tracked: bool) -> GitResult<Option<String>> {
        if !tracked {
            return Ok(None);
        }
        let changes = self.run(&[
            "diff",
            "--cached",
            "--no-ext-diff",
            "--no-textconv",
            "--ignore-submodules=all",
            "--name-status",
            "--find-renames",
            "--diff-filter=AR",
            "-z",
            "--",
        ])?;
        let mut fields = changes.split_terminator('\0');
        while let Some(status) = fields.next() {
            let name = fields.next().ok_or(FAILED)?;
            if status == "A" && name == path {
                // Includes staged files on a branch with no first commit.
                return Ok(None);
            }
            if status.starts_with('R') && fields.next().ok_or(FAILED)? == path {
                if !valid_path(name) {
                    return Err(INVALID.into());
                }
                return Ok(Some(name.to_owned()));
            }
        }
        Ok(Some(path.to_owned()))
    }

    pub fn head_commit(&self) -> GitResult<Option<FileCommit>> {
        self.latest_commit(None)
    }

    pub fn file_commit(&self, path: &str) -> GitResult<Option<FileCommit>> {
        let (_, tracked) = self.project_text(path)?;
        let Some(name) = self.committed_path(path, tracked)? else {
            return Ok(None);
        };
        self.latest_commit(Some(&name))
    }

    fn latest_commit(&self, path: Option<&str>) -> GitResult<Option<FileCommit>> {
        let mut cmd = self.git();
        cmd.args([
            "log",
            "-1",
            "--no-color",
            "--no-decorate",
            "--no-show-signature",
            "--no-notes",
            "--no-ext-diff",
            "--no-textconv",
            "--encoding=UTF-8",
            "--format=%H%x00%an%x00%at%x00%s",
            "-z",
        ]);
        if path.is_none() {
            // An unborn branch has no HEAD commit.
            cmd.arg("--ignore-missing");
        }
        let log = read(cmd.args(["HEAD", "--"]).args(path))?;
        let mut fields = log.split_terminator('\0');
        let Some(oid) = fields.next() else {
            return Ok(None);
        };
        if !valid_oid(oid) {
            return Err(FAILED.into());
        }
        Ok(Some(FileCommit {
            oid: oid.into(),
            author: fields.next().ok_or(FAILED)?.into(),
            timestamp: fields.next().ok_or(FAILED)?.parse().map_err(|_| FAILED)?,
            title: fields.next().ok_or(FAILED)?.into(),
        }))
    }

    pub fn file_blame(&self, path: &str, source: &str) -> GitResult<Vec<BlameRange>> {
        let (current, tracked) = self.project_text(path)?;
        if current != source {
            return Err("file_missing".into());
        }
        let count = source.lines().count();
        if count == 0 {
            return Ok(vec![]);
        }
        if count > 100_000 {
            return Err(BLAME_LIMIT.into());
        }
        let Some(name) = self.committed_path(path, tracked)? else {
            return Ok(vec![BlameRange {
                count,
                commit: None,
            }]);
        };

        // Pin the final image to the exact text being displayed, including
        // unstaged edits. Never let the renderer choose a --contents file.
        let mut input = tempfile::tempfile().map_err(|_| FAILED)?;
        input.write_all(current.as_bytes()).map_err(|_| FAILED)?;
        input.rewind().map_err(|_| FAILED)?;
        let output = read(
            worktree_command(&self.root)?
                .args([
                    "blame",
                    "--no-textconv",
                    "--ignore-revs-file=",
                    "--encoding=UTF-8",
                    "--incremental",
                    "--contents",
                    "-",
                    "--",
                    &name,
                ])
                .stdin(input),
        )
        .map_err(|e| {
            if e == "tooLarge" {
                BLAME_LIMIT.into()
            } else {
                e
            }
        })?;
        parse_blame(&output, count)
    }
}

// --incremental emits unsorted runs, omits file contents, and only describes
// each commit once. Restore display order and merge adjacent runs of one ID.
fn parse_blame(output: &str, count: usize) -> GitResult<Vec<BlameRange>> {
    let mut ids = vec![""; count];
    let mut commits = HashMap::new();
    let mut lines = output.lines();
    while let Some(header) = lines.next() {
        let mut fields = header.split_ascii_whitespace();
        let oid = fields.next().ok_or(FAILED)?;
        let start: usize = fields.nth(1).ok_or(FAILED)?.parse().map_err(|_| FAILED)?;
        let len: usize = fields.next().ok_or(FAILED)?.parse().map_err(|_| FAILED)?;
        if !valid_oid(oid) || start == 0 || len == 0 {
            return Err(FAILED.into());
        }
        let run = ids
            .get_mut(start - 1..)
            .and_then(|tail| tail.get_mut(..len))
            .ok_or(FAILED)?;
        if run.iter().any(|s| !s.is_empty()) {
            return Err(FAILED.into());
        }
        run.fill(oid);
        let (mut author, mut timestamp, mut title) = (None, None, "");
        loop {
            let field = lines.next().ok_or(FAILED)?;
            if field.starts_with("filename ") {
                break;
            } else if let Some(value) = field.strip_prefix("author ") {
                author = Some(value);
            } else if let Some(value) = field.strip_prefix("author-time ") {
                timestamp = Some(value.parse().map_err(|_| FAILED)?);
            } else if let Some(value) = field.strip_prefix("summary ") {
                title = value;
            }
        }
        if let Some(author) = author {
            commits.insert(
                oid,
                FileCommit {
                    oid: oid.into(),
                    author: author.into(),
                    timestamp: timestamp.ok_or(FAILED)?,
                    title: title.into(),
                },
            );
        }
    }

    // A long subject may recur across many disjoint runs. Bound the expanded
    // metadata as well as the size of Git's compressed output.
    let mut budget = 16 * 1024 * 1024usize;
    ids.chunk_by(|a, b| a == b)
        .map(|run| {
            let oid = run[0];
            let commit = if !oid.is_empty() && oid.bytes().all(|b| b == b'0') {
                None
            } else {
                let info = commits.get(oid).ok_or(FAILED)?;
                budget = budget
                    .checked_sub(info.title.len() + info.author.len() + 128)
                    .ok_or(BLAME_LIMIT)?;
                Some(info.clone())
            };
            Ok(BlameRange {
                count: run.len(),
                commit,
            })
        })
        .collect()
}
