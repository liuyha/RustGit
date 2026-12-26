//! Merge plans are bound to the checked-out branch, source object, result tree
//! and local edits. Git's MERGE_HEAD remains the source of truth across restarts.
use super::{command::check_policy, compare::ComparedFile, *};
use serde::{Deserialize, Serialize};

const CHANGED: &str = "selection_changed";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MergeState {
    pub heads: Vec<String>,
    pub message: String,
    pub autostash: bool,
    pub resolved: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum MergeMode {
    Auto,
    NoFf,
    FfOnly,
    Squash,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum MergeRequest {
    Start {
        base: Base,
        source: String,
        oid: String,
        mode: MergeMode,
        no_commit: bool,
        allow_unrelated: bool,
        autostash: bool,
        message: String,
    },
    Finish {
        base: Base,
        heads: Vec<String>,
        message: String,
    },
    Abort {
        base: Base,
        heads: Vec<String>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    UpToDate,
    FastForward,
    Commit,
    Pending,
    Squash,
    Finish,
    Abort,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeReview {
    pub request: MergeRequest,
    pub effect: Effect,
    pub tree: String,
    pub files: Vec<ComparedFile>,
    pub conflicts: Vec<String>,
    pub obstructions: Vec<String>,
    pub local: Vec<status::Change>,
    pub autostash: bool,
    #[serde(skip)]
    unmerged: String,
    #[serde(skip)]
    stash: Option<String>,
}

impl Repository {
    pub(super) fn merge_state(&self) -> Option<MergeState> {
        let read_record = |name: &str| {
            let path = self.git_dir.join(name);
            let meta = fs::symlink_metadata(&path).ok()?;
            if !meta.is_file() || link(&meta) || meta.len() > 65536 {
                return None;
            }
            fs::read_to_string(path).ok()
        };
        let heads: Vec<_> = read_record("MERGE_HEAD")?
            .lines()
            .map(str::to_owned)
            .collect();
        if heads.is_empty() || heads.iter().any(|id| !valid_oid(id)) {
            return None;
        }
        let message = read_record("MERGE_MSG").unwrap_or_default();
        let message = message
            .split("\n# Conflicts:")
            .next()
            .unwrap_or_default()
            .trim_end()
            .to_owned();
        let undo = self
            .run(&["ls-files", "--resolve-undo", "-z"])
            .unwrap_or_default();
        let mut resolved: Vec<String> = undo
            .split_terminator('\0')
            .filter_map(|entry| entry.split_once('\t').map(|(_, p)| p.to_string()))
            .collect();
        resolved.dedup();
        Some(MergeState {
            heads,
            message,
            resolved,
            autostash: self.git_dir.join("MERGE_AUTOSTASH").is_file(),
        })
    }

    pub(super) fn check_merge_policy(&self) -> GitResult<()> {
        check_policy(&self.root, &self.common, false)?;
        if ["pre-merge-commit", "post-merge"]
            .iter()
            .any(|name| self.common.join("hooks").join(name).exists())
            || !output(
                self.git().args([
                    "config",
                    "--name-only",
                    "--get-regexp",
                    r"^merge\..*\.driver$",
                ]),
                65536,
                true,
            )?
            .is_empty()
        {
            return Err("hooks".into());
        }
        Ok(())
    }

    fn merge_command(&self, branch: &str) -> GitResult<Command> {
        let mut cmd = worktree_command(&self.root)?;
        cmd.args([
            "-c",
            &format!("branch.{branch}.mergeOptions="),
            "-c",
            "rerere.enabled=false",
            "-c",
            "maintenance.auto=false",
            "-c",
            "gc.auto=0",
            "-c",
            "merge.stat=false",
        ]);
        Ok(cmd)
    }

    pub fn review_merge(&self, request: MergeRequest) -> GitResult<MergeReview> {
        let snapshot = self.snapshot()?;
        let base = match &request {
            MergeRequest::Start { base, .. }
            | MergeRequest::Finish { base, .. }
            | MergeRequest::Abort { base, .. } => base,
        };
        if *base != snapshot.base {
            return Err(CHANGED.into());
        }
        let branch = base.branch.as_deref().ok_or("detached")?;
        let current = base.oid.as_deref().ok_or("no_commits")?;
        self.check_merge_policy()?;
        let mut local = snapshot
            .changes
            .into_iter()
            .filter(|f| f.status != "??")
            .collect::<Vec<_>>();
        let mut conflicts = vec![];
        let mut unmerged = String::new();
        let mut stash = None;
        let (effect, tree, autostash) = match &request {
            MergeRequest::Start {
                source,
                oid,
                mode,
                no_commit,
                allow_unrelated,
                autostash,
                ..
            } => {
                if let Some(reason) = snapshot.blocked {
                    return Err(reason);
                }
                if !(source.starts_with("refs/heads/") || source.starts_with("refs/remotes/"))
                    || *source == format!("refs/heads/{branch}")
                    || !valid_oid(oid)
                    || !snapshot
                        .references
                        .iter()
                        .any(|r| r.name == *source && r.oid == *oid)
                {
                    return Err(CHANGED.into());
                }
                if *no_commit && matches!(mode, MergeMode::FfOnly | MergeMode::Squash)
                    || *autostash && *mode == MergeMode::Squash
                {
                    return Err("invalid_action".into());
                }
                if local.iter().any(|c| !c.status.starts_with('.')) {
                    return Err("staged_merge".into());
                }
                if !local.is_empty() {
                    if !autostash || local.iter().any(|c| c.fingerprint.is_none()) {
                        return Err("dirty_merge".into());
                    }
                    let names = local
                        .iter()
                        .map(|f| f.path.as_str())
                        .collect::<Vec<_>>()
                        .join("\0")
                        + "\0";
                    self.check_filters(None, &names)?;
                }
                let ancestor = self.ancestor(current, oid)?;
                if ancestor.is_none() && !allow_unrelated {
                    return Err("unrelated".into());
                }
                let ff = ancestor.as_deref() == Some(current);
                if ancestor.as_deref() == Some(oid) {
                    (Effect::UpToDate, current.to_owned(), false)
                } else if *mode == MergeMode::FfOnly && !ff {
                    return Err("not_fast_forward".into());
                } else {
                    self.check_checkout(Some(current), oid)?;
                    let tree = if ff {
                        self.run(&["rev-parse", &format!("{oid}^{{tree}}")])?
                            .trim()
                            .into()
                    } else {
                        let mut cmd = self.merge_command(branch)?;
                        cmd.args([
                            "merge-tree",
                            "--write-tree",
                            "--no-messages",
                            "--name-only",
                            "-z",
                        ]);
                        if *allow_unrelated {
                            cmd.arg("--allow-unrelated-histories");
                        }
                        let result = output(cmd.args([current, oid]), 16 * 1024 * 1024, true)
                            .map_err(|_| "merge_preview_failed")?;
                        let mut fields = result.split_terminator('\0');
                        let tree = fields
                            .next()
                            .filter(|oid| valid_oid(oid))
                            .ok_or("merge_preview_failed")?;
                        conflicts.extend(fields.take_while(|s| !s.is_empty()).map(str::to_owned));
                        self.check_checkout(Some(current), tree)?;
                        tree.to_string()
                    };
                    let effect = match mode {
                        MergeMode::Squash => Effect::Squash,
                        _ if *no_commit || !conflicts.is_empty() => Effect::Pending,
                        MergeMode::Auto | MergeMode::FfOnly if ff => Effect::FastForward,
                        _ => Effect::Commit,
                    };
                    (effect, tree, *autostash)
                }
            }
            MergeRequest::Finish { heads, .. } | MergeRequest::Abort { heads, .. } => {
                let state = snapshot.merge.ok_or("no_merge")?;
                if state.heads != *heads {
                    return Err(CHANGED.into());
                }
                if state.autostash {
                    stash = Some(
                        self.run(&["rev-parse", "--verify", "MERGE_AUTOSTASH^{commit}"])?
                            .trim()
                            .to_owned(),
                    );
                }
                if matches!(request, MergeRequest::Finish { .. }) {
                    if local
                        .iter()
                        .any(|f| f.reason.as_deref() == Some("conflict"))
                    {
                        return Err("conflict".into());
                    }
                    (
                        Effect::Finish,
                        self.run(&["write-tree"])?.trim().to_string(),
                        state.autostash,
                    )
                } else {
                    unmerged = self.run(&["ls-files", "-u", "-z"])?;
                    for file in &mut local {
                        if file.reason.as_deref() == Some("conflict") {
                            conflicts.push(file.path.clone());
                            file.fingerprint = self
                                .bytes(&file.path)?
                                .map(|bytes| blake3::hash(&bytes).to_hex().to_string());
                        }
                    }
                    let names = local
                        .iter()
                        .flat_map(|c| c.paths())
                        .collect::<Vec<_>>()
                        .join("\0")
                        + "\0";
                    if !local.is_empty() {
                        self.check_filters(Some(current), &names)?;
                    }
                    (Effect::Abort, ":worktree".into(), state.autostash)
                }
            }
        };
        if matches!(effect, Effect::Commit | Effect::Finish | Effect::Pending) {
            let message = match &request {
                MergeRequest::Start { message, .. } | MergeRequest::Finish { message, .. } => {
                    message
                }
                _ => return Err("invalid_action".into()),
            };
            if message.len() > 16384
                || message.contains('\0')
                || message.lines().next().is_none_or(|s| s.trim().is_empty())
            {
                return Err("invalid_message".into());
            }
            self.run(&["var", "GIT_AUTHOR_IDENT"])
                .map_err(|_| "identity_missing")?;
            self.run(&["var", "GIT_COMMITTER_IDENT"])
                .map_err(|_| "identity_missing")?;
        }
        let mut files = self.compared_files(current, &tree)?;
        if effect == Effect::Abort {
            files.retain(|f| f.status != "??");
        }
        // ort can overwrite ignored files even with --no-overwrite-ignore.
        // Check the actual destinations, including a file blocking a directory.
        let obstructions = match &request {
            MergeRequest::Start { .. } => files
                .iter()
                .filter(|file| file.status.starts_with(['A', 'C', 'R']))
                .filter(|file| !matches!(self.checked_file(&file.path), Ok(None)))
                .map(|file| file.path.clone())
                .collect(),
            MergeRequest::Abort { .. } => local
                .iter()
                .filter(|file| file.status == "D.")
                .filter(|file| !matches!(self.checked_file(&file.path), Ok(None)))
                .map(|file| file.path.clone())
                .collect(),
            MergeRequest::Finish { .. } => vec![],
        };
        Ok(MergeReview {
            request,
            effect,
            tree,
            files,
            conflicts,
            obstructions,
            local,
            autostash,
            unmerged,
            stash,
        })
    }

    pub fn execute_merge(&self, review: &MergeReview) -> GitResult<()> {
        let current = self.review_merge(review.request.clone())?;
        if !current.obstructions.is_empty() {
            return Err("merge_obstructed".into());
        }
        if current != *review {
            return Err(CHANGED.into());
        }
        let message = match &review.request {
            MergeRequest::Abort { base, .. } => {
                // Entries restored via --index-info have no stat cache yet.
                // Refresh metadata only so Git can distinguish them from edits.
                read(worktree_command(&self.root)?.args([
                    "update-index",
                    "-q",
                    "--unmerged",
                    "--refresh",
                ]))?;
                if read(
                    self.merge_command(base.branch.as_deref().ok_or("detached")?)?
                        .args(["merge", "--abort"]),
                )
                .is_ok()
                {
                    return Ok(());
                }
                // Git can remove MERGE_AUTOSTASH before an abort fails on an
                // unstaged edit. Keep the original stash available for retry.
                if let Some(oid) = &review.stash {
                    if self.git_dir.join("MERGE_HEAD").is_file()
                        && !self.git_dir.join("MERGE_AUTOSTASH").exists()
                    {
                        self.run(&["update-ref", "MERGE_AUTOSTASH", oid, ""])
                            .map_err(|_| format!("stash_recovery:{oid}"))?;
                    }
                }
                return Err("abort_failed".into());
            }
            MergeRequest::Start {
                base,
                oid,
                allow_unrelated,
                message,
                ..
            } => {
                if review.effect == Effect::UpToDate {
                    return Ok(());
                }
                let mut cmd = self.merge_command(base.branch.as_deref().ok_or("detached")?)?;
                cmd.args([
                    "merge",
                    "--quiet",
                    "--no-edit",
                    "--no-stat",
                    "--no-log",
                    "--no-overwrite-ignore",
                    "--strategy=ort",
                    if review.autostash {
                        "--autostash"
                    } else {
                        "--no-autostash"
                    },
                ]);
                if *allow_unrelated {
                    cmd.arg("--allow-unrelated-histories");
                }
                match review.effect {
                    Effect::FastForward => {
                        cmd.arg("--ff-only");
                    }
                    Effect::Squash => {
                        cmd.args(["--ff", "--squash"]);
                    }
                    _ => {
                        cmd.args(["--no-ff", "--no-commit", "-m", message]);
                    }
                }
                if read(cmd.args(["--", oid])).is_err() {
                    if !self.run(&["ls-files", "-u", "-z"])?.is_empty() {
                        return Ok(());
                    }
                    return Err("merge_failed".into());
                }
                if review.effect != Effect::Commit {
                    return Ok(());
                }
                if self
                    .merge_state()
                    .is_none_or(|state| state.heads != [oid.as_str()])
                {
                    return Err(CHANGED.into());
                }
                message
            }
            MergeRequest::Finish { message, .. } => message,
        };
        // Even a clean merge stops before committing. Only publish the tree
        // the user saw, and let Git retain both parents and apply MERGE_AUTOSTASH.
        let base = match &review.request {
            MergeRequest::Start { base, .. } | MergeRequest::Finish { base, .. } => base,
            _ => return Err("invalid_action".into()),
        };
        if self.head()? != *base || self.run(&["write-tree"])?.trim() != review.tree {
            return Err(CHANGED.into());
        }
        read(
            self.merge_command(base.branch.as_deref().ok_or("detached")?)?
                .args([
                    "commit",
                    "--quiet",
                    "--no-edit",
                    "--cleanup=verbatim",
                    "-m",
                    message,
                ]),
        )
        .map(|_| ())
        .map_err(|_| "merge_commit_failed".into())
    }
}
