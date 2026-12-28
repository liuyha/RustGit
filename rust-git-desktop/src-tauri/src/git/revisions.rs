//! Commit log actions operate on full object IDs. Build a replay in private
//! indexes so a conflict cannot leave a half-rewritten branch or staged files.
use super::{command::check_policy, *};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Seek, Write},
    process::Stdio,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RevisionContext {
    pub on_branch: bool,
    pub children: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Revision {
    pub oid: String,
    pub parents: Vec<String>,
    pub message: String,
    #[serde(skip)]
    tree: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ResetMode {
    Soft,
    Mixed,
    Keep,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum StepAction {
    Pick,
    Reword,
    Drop,
    Fixup,
    Squash,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    oid: String,
    action: StepAction,
    message: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum RevisionAction {
    Checkout,
    Tag { name: String },
    Reset { mode: ResetMode },
    Undo,
    CherryPick,
    Revert,
    Rebase { steps: Vec<Step> },
}

impl Repository {
    fn check_revision(&self, oid: &str) -> GitResult<()> {
        if !valid_oid(oid) || self.run(&["cat-file", "-t", oid])?.trim() != "commit" {
            return Err("invalid_ref".into());
        }
        Ok(())
    }

    pub fn revision_context(&self, oid: &str) -> GitResult<RevisionContext> {
        self.check_revision(oid)?;
        let head = self.head()?;
        let on_branch = head.oid.as_ref().is_some_and(|tip| self.includes(tip, oid));
        // A filtered or paged log can omit children. Walk the same refs as
        // the full log, stopping as soon as Git has emitted this record.
        let mut cmd = self.git();
        cmd.args([
            "rev-list",
            "--topo-order",
            "--children",
            "--branches",
            "--tags",
            "--remotes",
        ]);
        if let Some(tip) = head.oid {
            cmd.arg(tip);
        }
        let _slot = command::process_slot()?;
        let mut child = command::launch(cmd.arg("--"))?;
        let lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let mut children = Vec::new();
        for line in lines.map_while(Result::ok) {
            let mut ids = line.split_ascii_whitespace();
            if ids.next() == Some(oid) {
                children.extend(ids.map(str::to_owned));
                break;
            }
        }
        let _ = child.kill();
        let _ = child.wait();
        Ok(RevisionContext {
            on_branch,
            children,
        })
    }

    pub fn revision_files(&self, oid: &str) -> GitResult<Vec<String>> {
        self.check_revision(oid)?;
        let listing = self.run(&["ls-tree", "-rz", oid, "--"])?;
        Ok(listing
            .split_terminator('\0')
            .filter_map(|entry| {
                let (header, path) = entry.split_once('\t')?;
                (header.starts_with("100") && valid_path(path)).then(|| path.to_owned())
            })
            .collect())
    }

    pub fn revision_source(&self, oid: &str, path: &str) -> GitResult<String> {
        if !valid_oid(oid) || !valid_path(path) {
            return Err(INVALID.into());
        }
        let text = output(
            self.git()
                .args(["cat-file", "blob", &format!("{oid}:{path}")]),
            FILE_LIMIT,
            false,
        )?;
        if text.contains('\0') {
            return Err("binary".into());
        }
        Ok(text)
    }

    pub fn revision_patch(&self, oid: &str) -> GitResult<String> {
        let mut cmd = self.tree_diff(
            oid,
            &[
                "-p",
                "--binary",
                "--full-index",
                "--ignore-submodules=none",
                "--src-prefix=a/",
                "--dst-prefix=b/",
            ],
        )?;
        output(&mut cmd, PATCH_LIMIT, false)
    }

    // Include the selected commit. Limit traversal to the current branch's
    // first-parent chain so a side branch can never be flattened by accident.
    pub fn revision_range(&self, base: &Base, oid: &str) -> GitResult<Vec<Revision>> {
        let tip = base.oid.as_deref().ok_or("no_commits")?;
        if self.head()? != *base {
            return Err("selection_changed".into());
        }
        self.check_revision(oid)?;
        let log = self.run(&[
            "log",
            "-z",
            "--first-parent",
            "--reverse",
            "--no-show-signature",
            "--encoding=UTF-8",
            "--format=%H%x00%P%x00%T%x00%B",
            tip,
            "--not",
            &format!("{oid}^@"),
            "--",
        ])?;
        let mut fields = log.split_terminator('\0');
        let mut commits = Vec::new();
        while let Some(id) = fields.next() {
            let parents = fields
                .next()
                .ok_or(FAILED)?
                .split_ascii_whitespace()
                .map(str::to_owned)
                .collect();
            commits.push(Revision {
                oid: id.to_owned(),
                parents,
                tree: fields.next().ok_or(FAILED)?.to_owned(),
                message: fields.next().ok_or(FAILED)?.trim_end().to_owned(),
            });
        }
        if commits.first().is_none_or(|entry| entry.oid != oid)
            || commits.iter().skip(1).any(|entry| entry.parents.len() != 1)
        {
            return Err("nonlinear_history".into());
        }
        Ok(commits)
    }

    fn apply_revision(&self, onto: &str, oid: &str, reverse: bool) -> GitResult<String> {
        let patch = self.revision_patch(oid)?;
        let temp = tempfile::tempdir().map_err(|_| FAILED)?;
        let index = temp.path().join("index");
        let git = || -> GitResult<Command> {
            let mut cmd = worktree_command(&self.root)?;
            cmd.env("GIT_INDEX_FILE", &index);
            Ok(cmd)
        };
        read(git()?.args(["read-tree", onto]))?;
        if !patch.is_empty() {
            let mut input = tempfile::tempfile_in(temp.path()).map_err(|_| FAILED)?;
            input.write_all(patch.as_bytes()).map_err(|_| FAILED)?;
            input.rewind().map_err(|_| FAILED)?;
            let mut apply = git()?;
            apply.args(["apply", "--cached", "--3way", "--whitespace=nowarn"]);
            if reverse {
                apply.arg("--reverse");
            }
            read(apply.arg("-").stdin(Stdio::from(input))).map_err(|_| "replay_conflict")?;
        }
        Ok(read(git()?.arg("write-tree"))?.trim().to_owned())
    }

    fn replay(&self, base: &Base, oid: &str, steps: Vec<Step>) -> GitResult<String> {
        let range = self.revision_range(base, oid)?;
        let invalid = "invalid_rebase";
        if range.len() != steps.len() {
            return Err(invalid.into());
        }
        let mut parents = range[0].parents.clone();
        // Keep the initial parents intact, including shallow or merge parents.
        if (parents.len() != 1 && (steps[0].oid != oid || steps[0].action == StepAction::Drop))
            || range[0].parents.is_empty()
                && self.run(&["rev-parse", "--is-shallow-repository"])?.trim() == "true"
        {
            return Err("nonlinear_history".into());
        }
        let mut source: HashMap<_, _> = range
            .iter()
            .map(|entry| (entry.oid.as_str(), entry))
            .collect();
        let mut groups: Vec<(Vec<&Revision>, String)> = Vec::new();
        for step in steps {
            let entry = source.remove(step.oid.as_str()).ok_or(invalid)?;
            match step.action {
                StepAction::Drop => continue,
                StepAction::Fixup | StepAction::Squash => {
                    let (group, text) = groups.last_mut().ok_or(invalid)?;
                    group.push(entry);
                    if step.action == StepAction::Squash {
                        text.push_str("\n\n");
                        text.push_str(&entry.message);
                    }
                }
                StepAction::Pick => groups.push((vec![entry], entry.message.clone())),
                StepAction::Reword => groups.push((vec![entry], step.message.ok_or(invalid)?)),
            }
        }
        if groups.is_empty() && parents.len() != 1 {
            return Err(invalid.into());
        }
        // Unchanged order (including reword and squash) can reuse exact trees.
        let mut unchanged = true;
        let mut next = 0;
        for (group, message) in groups {
            // Keep the original objects up to the first edit in an interactive plan.
            if unchanged
                && group.len() == 1
                && group[0].oid == range[next].oid
                && group[0].parents == parents
                && message == group[0].message
            {
                parents = vec![group[0].oid.clone()];
                next += 1;
                continue;
            }
            if !crate::workspace::valid_message(&message)
                || message.lines().next().is_none_or(|s| s.trim().is_empty())
            {
                return Err("invalid_message".into());
            }
            let author = &group[0].oid;
            let mut tree = parents.first().cloned().unwrap_or_default();
            for entry in group {
                unchanged &= range[next].oid == entry.oid;
                tree = if unchanged {
                    entry.tree.clone()
                } else {
                    self.apply_revision(&tree, &entry.oid, false)?
                };
                next += 1;
            }
            let commit = self.write_commit(&tree, &message, Some(author), Some(&parents))?;
            parents = vec![commit];
        }
        Ok(parents.remove(0))
    }

    pub fn revision_action(&self, base: &Base, oid: &str, action: RevisionAction) -> GitResult<()> {
        use RevisionAction::*;
        let snapshot = self.snapshot()?;
        if &snapshot.base != base {
            return Err("selection_changed".into());
        }
        if snapshot.operation.is_some() {
            return Err("in_progress".into());
        }
        if !matches!(action, Rebase { .. }) {
            self.check_revision(oid)?;
        }
        if matches!(action, CherryPick | Revert | Rebase { .. }) {
            self.check_merge_policy()?;
        } else {
            check_policy(&self.root, &self.common, false)?;
        }
        if let Tag { name } = action {
            if name.starts_with('-') || name.is_empty() || name.len() > 512 || name.contains('\0') {
                return Err("invalid_tag".into());
            }
            if output(
                self.git()
                    .args(["config", "--bool", "--get", "tag.gpgsign"]),
                16,
                true,
            )?
            .trim()
                == "true"
            {
                return Err("signing".into());
            }
            self.run(&["check-ref-format", &format!("refs/tags/{name}")])
                .map_err(|_| "invalid_tag")?;
            return self
                .run(&["tag", "--", &name, oid])
                .map(|_| ())
                .map_err(|_| "invalid_tag".into());
        }
        if matches!(action, Checkout) {
            if self.common.join("hooks/post-checkout").exists() {
                return Err("hooks".into());
            }
            self.check_checkout(base.oid.as_deref(), oid)?;
            read(worktree_command(&self.root)?.args([
                "switch",
                "--detach",
                "--no-recurse-submodules",
                "--no-overwrite-ignore",
                oid,
            ]))
            .map_err(|_| "switch_failed")?;
            return Ok(());
        }
        if let Some(reason) = snapshot.blocked {
            return Err(reason);
        }
        let branch = base.branch.as_deref().ok_or("detached")?;
        let tip = base.oid.as_deref().ok_or("no_commits")?;
        let mut mode = ResetMode::Keep;
        let next = match action {
            Checkout | Tag { .. } => unreachable!(),
            Reset { mode: requested } => {
                mode = requested;
                oid.to_owned()
            }
            Undo => {
                if oid != tip {
                    return Err("invalid_action".into());
                }
                mode = ResetMode::Soft;
                self.run(&["rev-parse", "--verify", "HEAD^1"])?
                    .trim()
                    .to_owned()
            }
            CherryPick | Revert => {
                let reverse = matches!(action, Revert);
                let tree = self.apply_revision(tip, oid, reverse)?;
                if self.run(&["rev-parse", "HEAD^{tree}"])?.trim() == tree {
                    return Err("empty_revision".into());
                }
                let message = self.run(&[
                    "show",
                    "-s",
                    "--no-show-signature",
                    "--format=%B",
                    "--encoding=UTF-8",
                    oid,
                    "--",
                ])?;
                let message = if reverse {
                    format!(
                        "Revert \"{}\"\n\nThis reverts commit {oid}.",
                        message.lines().next().unwrap_or("")
                    )
                } else {
                    message
                };
                self.write_commit(
                    &tree,
                    &message,
                    (!reverse).then_some(oid),
                    Some(base.oid.as_slice()),
                )?
            }
            Rebase { steps } => self.replay(base, oid, steps)?,
        };
        let same_tree = self.run(&["rev-parse", &format!("{next}^{{tree}}")])?
            == self.run(&["rev-parse", &format!("{tip}^{{tree}}")])?;
        if matches!(mode, ResetMode::Keep) && !same_tree {
            // --keep also resets unrelated staged paths. Refuse to unstage them.
            if snapshot
                .changes
                .iter()
                .any(|c| c.status != "??" && !c.status.starts_with('.'))
            {
                return Err("staged_revision".into());
            }
            // reset --keep silently overwrites ignored files and directories.
            let additions = self.run(&[
                "diff-tree",
                "-r",
                "--no-commit-id",
                "--no-renames",
                "--diff-filter=A",
                "--name-only",
                "-z",
                tip,
                &next,
                "--",
            ])?;
            if additions
                .split_terminator('\0')
                .any(|path| !matches!(self.checked_file(path), Ok(None)))
            {
                return Err("revision_obstructed".into());
            }
            self.check_checkout(Some(tip), &next)?;
        }
        if self.head()? != *base {
            return Err("selection_changed".into());
        }
        if matches!(mode, ResetMode::Soft) || (same_tree && matches!(mode, ResetMode::Keep)) {
            self.run(&[
                "update-ref",
                "--no-deref",
                "-m",
                "RustGit: edit history",
                &format!("refs/heads/{branch}"),
                &next,
                tip,
            ])?;
        } else {
            let flag = if matches!(mode, ResetMode::Mixed) {
                "--mixed"
            } else {
                "--keep"
            };
            read(worktree_command(&self.root)?.args([
                "reset",
                "--no-recurse-submodules",
                flag,
                &next,
                "--",
            ]))
            .map_err(|_| "revision_obstructed")?;
        }
        Ok(())
    }
}
