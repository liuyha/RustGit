//! Pin ref names to objects once. Subsequent file and commit reads use the
//! displayed object IDs, even when a branch has moved in the meantime.
use super::*;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    io::{Seek, Write},
    process::Stdio,
};

const WORKTREE: &str = ":worktree";
pub(super) const INDEX: &str = ":index";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CompareRequest {
    pub left: String,
    pub right: String,
    pub common: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ComparedFile {
    pub path: String,
    pub original: Option<String>,
    pub status: String,
    pub added: Option<usize>,
    pub removed: Option<usize>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Comparison {
    pub left: String,
    pub right: String,
    pub ancestor: Option<String>,
    pub left_only: usize,
    pub right_only: usize,
    pub files: Vec<ComparedFile>,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Whitespace {
    Exact,
    End,
    Change,
    All,
    Blank,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DiffRequest {
    pub left: String,
    pub right: String,
    pub path: String,
    pub original: Option<String>,
    pub untracked: bool,
    pub whitespace: Whitespace,
    pub full: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DiffEdit {
    pub base: Base,
    pub left: String,
    pub path: String,
    pub expected: String,
    pub hunk: Option<usize>,
}

impl Repository {
    pub(super) fn ancestor(&self, left: &str, right: &str) -> GitResult<Option<String>> {
        let data = output(self.git().args(["merge-base", left, right]), 128, true)?;
        Ok((!data.is_empty()).then(|| data.trim().to_owned()))
    }

    pub fn compare(&self, request: &CompareRequest) -> GitResult<Comparison> {
        let left = if request.left == INDEX && request.right == WORKTREE {
            INDEX.to_string()
        } else {
            self.revision(&request.left)?
        };
        let (right, ancestor, left_only, right_only) =
            if matches!(request.right.as_str(), INDEX | WORKTREE) {
                (request.right.clone(), None, 0, 0)
            } else {
                let right = self.revision(&request.right)?;
                let ancestor = self.ancestor(&left, &right)?;
                let counts = self.run(&[
                    "rev-list",
                    "--left-right",
                    "--count",
                    &format!("{left}...{right}"),
                    "--",
                ])?;
                let (a, b) = counts.trim().split_once('\t').ok_or(FAILED)?;
                (
                    right,
                    ancestor,
                    a.parse().map_err(|_| FAILED)?,
                    b.parse().map_err(|_| FAILED)?,
                )
            };
        let from = if request.common {
            ancestor.as_deref().ok_or("unrelated")?
        } else {
            &left
        };
        let files = self.compared_files(from, &right)?;
        Ok(Comparison {
            left,
            right,
            ancestor,
            left_only,
            right_only,
            files,
        })
    }

    fn diff_range(&self, left: &str, right: &str) -> GitResult<Command> {
        let mut cmd = if right == WORKTREE {
            worktree_command(&self.root)?
        } else {
            self.git()
        };
        cmd.arg("diff")
            .args(status::DIFF)
            .args(["--find-renames", "--ignore-submodules=dirty"]);
        if left == INDEX && right == WORKTREE {
            return Ok(cmd);
        }
        if !valid_oid(left) {
            return Err("invalid_ref".into());
        }
        cmd.arg(left);
        match right {
            WORKTREE => {}
            INDEX => {
                cmd.arg("--cached");
            }
            oid if valid_oid(oid) => {
                cmd.arg(oid);
            }
            _ => return Err("invalid_ref".into()),
        }
        Ok(cmd)
    }

    // Git's rename detector needs both paths in the diff. Expose untracked
    // destinations as intent-to-add in a disposable copy of the user's index.
    pub(super) fn intent_index<'a>(
        &self,
        cmd: &mut Command,
        paths: impl IntoIterator<Item = &'a str>,
    ) -> GitResult<tempfile::TempDir> {
        let temp = tempfile::tempdir().map_err(|_| FAILED)?;
        let index = temp.path().join("index");
        let current = self.git_dir.join("index");
        if current.try_exists().map_err(|_| FAILED)? {
            fs::copy(current, &index).map_err(|_| FAILED)?;
        }
        let mut input = tempfile::tempfile().map_err(|_| FAILED)?;
        for path in paths {
            write!(input, "{path}\0").map_err(|_| FAILED)?;
        }
        input.rewind().map_err(|_| FAILED)?;
        read(
            worktree_command(&self.root)?
                .env("GIT_INDEX_FILE", &index)
                // add -N also writes an empty blob. Keep it out of the repository.
                .env("GIT_OBJECT_DIRECTORY", temp.path())
                .env(
                    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
                    self.common.join("objects"),
                )
                .args(["add", "-N", "--pathspec-from-file=-", "--pathspec-file-nul"])
                .stdin(Stdio::from(input)),
        )?;
        cmd.env("GIT_INDEX_FILE", index);
        Ok(temp)
    }

    pub(super) fn worktree_renames(
        &self,
        left: &str,
        deleted: HashSet<&str>,
        others: HashSet<&str>,
    ) -> GitResult<Vec<ComparedFile>> {
        if deleted.is_empty() || others.is_empty() {
            return Ok(Vec::new());
        }
        let mut cmd = self.diff_range(left, WORKTREE)?;
        let _index = self.intent_index(&mut cmd, others.iter().copied())?;
        let mut renames = Self::diff_files(cmd.arg("--diff-filter=R"))?;
        renames.retain(|file| {
            others.contains(file.path.as_str())
                && file
                    .original
                    .as_deref()
                    .is_some_and(|p| deleted.contains(p))
        });
        Ok(renames)
    }

    fn diff_files(cmd: &mut Command) -> GitResult<Vec<ComparedFile>> {
        // --raw and --numstat describe the same diff queue. Parse NUL fields
        // (including both sides of a rename) so tabs and newlines are literal.
        let data = read(cmd.args(["--raw", "--numstat", "-z", "--"]))?;
        let mut records = data.split_terminator('\0').peekable();
        let mut files = Vec::new();
        while records.peek().is_some_and(|r| r.starts_with(':')) {
            let status = records
                .next()
                .and_then(|r| r.rsplit(' ').next())
                .ok_or(FAILED)?;
            let original = if status.starts_with(['R', 'C']) {
                Some(records.next().ok_or(FAILED)?.into())
            } else {
                None
            };
            files.push(ComparedFile {
                path: records.next().ok_or(FAILED)?.into(),
                status: status.into(),
                original,
                added: None,
                removed: None,
            });
        }
        for file in &mut files {
            let mut fields = records.next().ok_or(FAILED)?.splitn(3, '\t');
            file.added = fields.next().ok_or(FAILED)?.parse().ok();
            file.removed = fields.next().ok_or(FAILED)?.parse().ok();
            if file.status == "U" {
                file.added = None;
                file.removed = None;
            }
            if fields.next() == Some("") {
                records.next();
                records.next();
            }
        }
        Ok(files)
    }

    pub(super) fn compared_files(&self, left: &str, right: &str) -> GitResult<Vec<ComparedFile>> {
        let mut files = Self::diff_files(&mut self.diff_range(left, right)?)?;
        if right == WORKTREE {
            let others = self.run(&["ls-files", "--others", "--exclude-standard", "-z"])?;
            let mut untracked: HashSet<_> = others.split_terminator('\0').collect();
            if !untracked.is_empty() && files.iter().any(|f| f.status == "D") {
                let deleted = files
                    .iter()
                    .filter(|f| f.status == "D")
                    .map(|f| f.path.as_str())
                    .collect();
                let candidates = untracked
                    .iter()
                    .copied()
                    .filter(|p| matches!(self.checked_file(p), Ok(Some(_))))
                    .collect();
                let renames = self.worktree_renames(left, deleted, candidates)?;
                let moved: HashSet<_> = renames
                    .iter()
                    .filter_map(|f| f.original.as_deref())
                    .collect();
                files.retain(|f| !moved.contains(f.path.as_str()));
                for file in renames {
                    untracked.remove(file.path.as_str());
                    files.push(file);
                }
            }
            files.extend(untracked.into_iter().map(|path| ComparedFile {
                path: path.into(),
                status: "??".into(),
                original: None,
                added: None,
                removed: None,
            }));
            files.sort_by(|a, b| a.path.cmp(&b.path));
            if left == INDEX {
                // Git reports U and the stage-2 worktree delta for one path.
                files.dedup_by(|next, previous| {
                    previous.status == "U" && previous.path == next.path
                });
            }
        }
        Ok(files)
    }

    pub fn compare_patch(&self, request: &DiffRequest) -> GitResult<String> {
        let DiffRequest {
            left,
            right,
            path,
            original,
            untracked,
            whitespace,
            full,
        } = request;
        if !valid_path(path) || original.as_deref().is_some_and(|p| !valid_path(p)) {
            return Err(INVALID.into());
        }
        let mut cmd = if *untracked {
            if right != WORKTREE
                || original.is_some()
                || !self
                    .run(&[
                        "ls-files",
                        "--others",
                        "--exclude-standard",
                        "-z",
                        "--",
                        path,
                    ])?
                    .split_terminator('\0')
                    .any(|name| name == path)
            {
                return Err("selection_changed".into());
            }
            self.checked_file(path)?.ok_or("file_missing")?;
            let mut cmd = worktree_command(&self.root)?;
            cmd.args([
                "diff",
                "--no-index",
                "--no-color",
                "--no-ext-diff",
                "--no-textconv",
            ]);
            cmd
        } else {
            self.diff_range(left, right)?
        };
        let _index;
        if right == WORKTREE && original.is_some() && self.checked_file(path)?.is_some() {
            _index = self.intent_index(&mut cmd, [path.as_str()])?;
        }
        match whitespace {
            Whitespace::Exact => {}
            Whitespace::End => {
                cmd.arg("--ignore-space-at-eol");
            }
            Whitespace::Change => {
                cmd.arg("--ignore-space-change");
            }
            Whitespace::All => {
                cmd.arg("--ignore-all-space");
            }
            Whitespace::Blank => {
                cmd.args(["--ignore-all-space", "--ignore-blank-lines"]);
            }
        }
        cmd.args([
            "--src-prefix=a/",
            "--dst-prefix=b/",
            if *full {
                "--unified=10000000"
            } else {
                "--unified=3"
            },
            "--",
        ]);
        if *untracked {
            cmd.arg("/dev/null");
        }
        cmd.args(original).arg(path);
        output(&mut cmd, PATCH_LIMIT, *untracked)
    }

    /// The comparison runs from a pinned tree (or index) to the worktree.
    /// Reverse only Git's fresh patch. Never execute patch text from the UI.
    pub fn apply_diff(&self, edit: DiffEdit) -> GitResult<()> {
        let state = self.snapshot()?;
        if state.base != edit.base {
            return Err("selection_changed".into());
        }
        if let Some(reason) = state.blocked {
            return Err(reason);
        }
        command::check_policy(&self.root, &self.common, false)?;
        let present = self.checked_file(&edit.path)?.is_some();
        let files = self.compared_files(&edit.left, WORKTREE)?;
        let file = files
            .iter()
            .find(|f| f.path == edit.path)
            .ok_or("selection_changed")?;
        if !matches!((file.status.as_str(), present), ("M", true) | ("D", false))
            || file.added.is_none()
        {
            return Err("diff_read_only".into());
        }
        self.check_filters(None, &format!("{}\0", edit.path))?;
        let patch = self.compare_patch(&DiffRequest {
            left: edit.left,
            right: WORKTREE.into(),
            path: edit.path,
            original: None,
            untracked: false,
            whitespace: Whitespace::Exact,
            full: false,
        })?;
        if patch != edit.expected {
            return Err("selection_changed".into());
        }
        if patch.contains("\nold mode ")
            || patch.contains("\ndeleted file mode 120000")
            || patch.contains("\ndeleted file mode 160000")
        {
            return Err("diff_read_only".into());
        }
        let mut input = tempfile::tempfile().map_err(|_| FAILED)?;
        if let Some(n) = edit.hunk {
            let starts: Vec<_> = patch
                .match_indices("\n@@ ")
                .map(|(pos, _)| pos + 1)
                .collect();
            let start = *starts.get(n).ok_or("invalid_hunks")?;
            if file.status != "M" {
                return Err("invalid_hunks".into());
            }
            let end = starts.get(n + 1).copied().unwrap_or(patch.len());
            input
                .write_all(&patch.as_bytes()[..starts[0]])
                .map_err(|_| FAILED)?;
            input
                .write_all(&patch.as_bytes()[start..end])
                .map_err(|_| FAILED)?;
        } else {
            input.write_all(patch.as_bytes()).map_err(|_| FAILED)?;
        }
        input.rewind().map_err(|_| FAILED)?;
        read(
            worktree_command(&self.root)?
                .args(["apply", "--reverse", "--whitespace=nowarn", "-"])
                .stdin(Stdio::from(input)),
        )
        .map_err(|_| "apply_diff_failed")?;
        Ok(())
    }
}
