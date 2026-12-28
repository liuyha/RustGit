use super::*;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Base {
    // No branch = detached. No oid = a branch without its first commit.
    pub branch: Option<String>,
    pub oid: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub base: Base,
    pub upstream: Option<String>,
    pub remotes: Vec<RemoteAddress>,
    pub ahead: Option<usize>,
    pub behind: Option<usize>,
    pub changes: Vec<Change>,
    pub references: Vec<Reference>,
    pub blocked: Option<String>,
    pub merge: Option<MergeState>,
    pub operation: Option<&'static str>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub path: String,
    pub original: Option<String>,
    pub status: String,
    pub fingerprint: Option<String>,
    pub reason: Option<String>,
    pub added: Option<usize>,
    pub removed: Option<usize>,
}

fn staged_only(status: &str) -> bool {
    matches!(status, "MM" | "AM")
}

impl Change {
    pub fn index_only(&self) -> bool {
        staged_only(&self.status) && self.fingerprint.is_some()
    }

    pub(super) fn use_index(&self) -> bool {
        self.index_only() || self.status.ends_with('.')
    }

    pub fn paths(&self) -> impl Iterator<Item = &str> {
        self.original
            .as_deref()
            .into_iter()
            .chain(std::iter::once(self.path.as_str()))
    }
}

pub(super) type Stats = HashMap<String, (Option<usize>, Option<usize>)>;

pub(super) fn stats(data: &str) -> GitResult<Stats> {
    data.split_terminator('\0')
        .map(|record| {
            let mut parts = record.splitn(3, '\t');
            let added = parts.next().ok_or(FAILED)?.parse().ok();
            let removed = parts.next().ok_or(FAILED)?.parse().ok();
            Ok((parts.next().ok_or(FAILED)?.to_string(), (added, removed)))
        })
        .collect()
}

pub(super) const DIFF: &[&str] = &[
    "--no-color",
    "--no-ext-diff",
    "--no-textconv",
    "--no-renames",
    "--ignore-submodules=all",
    "--no-relative",
];

const PATCH_OPTIONS: &[&str] = &[
    "--src-prefix=a/",
    "--dst-prefix=b/",
    "--unified=3",
    "--no-indent-heuristic",
    "--diff-algorithm=myers",
];

fn untracked_lines(bytes: &[u8]) -> Option<usize> {
    if bytes.contains(&0) {
        None
    } else {
        Some(
            bytes.iter().filter(|b| **b == b'\n').count()
                + usize::from(!bytes.is_empty() && !bytes.ends_with(b"\n")),
        )
    }
}

impl Repository {
    pub fn snapshot(&self) -> GitResult<Snapshot> {
        let raw = read(worktree_command(&self.root)?.args([
            "status",
            "--porcelain=v2",
            "-z",
            "--branch",
            "--ahead-behind",
            "--untracked-files=all",
            "--ignore-submodules=dirty",
            "--renames",
        ]))?;
        let mut result = Snapshot {
            base: Base {
                branch: None,
                oid: None,
            },
            upstream: None,
            remotes: self.remote_addresses()?,
            ahead: None,
            behind: None,
            changes: Vec::new(),
            references: Vec::new(),
            blocked: None,
            merge: None,
            operation: None,
        };
        let mut entries = raw.split_terminator('\0');
        let mut by_path = HashSet::new();
        let mut nested = HashMap::new();
        let mut numbers = Stats::new();
        let mut metadata = Vec::new();
        while let Some(record) = entries.next() {
            if let Some(header) = record.strip_prefix("# branch.") {
                if let Some(oid) = header.strip_prefix("oid ") {
                    if oid != "(initial)" {
                        if !valid_oid(oid) {
                            return Err(FAILED.into());
                        }
                        result.base.oid = Some(oid.into());
                    }
                } else if let Some(name) = header.strip_prefix("head ") {
                    if name != "(detached)" && name != "(unknown)" {
                        result.base.branch = Some(name.into());
                    }
                } else if let Some(upstream) = header.strip_prefix("upstream ") {
                    result.upstream = Some(upstream.into());
                } else if let Some(counts) = header.strip_prefix("ab +") {
                    if let Some((ahead, behind)) = counts.split_once(" -") {
                        result.ahead = ahead.parse().ok();
                        result.behind = behind.parse().ok();
                    }
                }
                continue;
            }
            let field_count = match record.as_bytes().first() {
                Some(b'?') => 2,
                Some(b'1') => 9,
                Some(b'2') => 10,
                Some(b'u') => 11,
                Some(b'#') => continue,
                _ => return Err(FAILED.into()),
            };
            let fields: Vec<_> = record.splitn(field_count, ' ').collect();
            if fields.len() != field_count {
                return Err(FAILED.into());
            }
            let path = fields[field_count - 1];
            let original = if fields[0] == "2" {
                Some(entries.next().ok_or(FAILED)?)
            } else {
                None
            };
            // With -uall, Git reports an untracked worktree as one "dir/"
            // record. A directory already tracked by the parent may instead
            // list individual files. Leave those to the nearest worktree.
            if (fields[0] == "?" && path.ends_with('/'))
                || (fields[0] != "u"
                    && [Some(path), original].into_iter().flatten().any(|name| {
                        name.match_indices('/').any(|(end, _)| {
                            let dir = &name[..end];
                            *nested.entry(dir).or_insert_with(|| {
                                self.root.join(dir).join(".git").exists()
                                    && self.worktree(dir).is_ok()
                            })
                        })
                    }))
            {
                continue;
            }
            if !by_path.insert(path) || original.is_some_and(|old| !by_path.insert(old)) {
                // e.g. staged deletion followed by a new untracked file at the same path
                result.blocked = Some("overlap".into());
            }
            if fields[0] == "u" {
                result.blocked = Some("conflict".into());
            }
            metadata.push((record, fields, original));
        }
        // When a file becomes a directory (or vice versa), Git cannot add the
        // replacement without deleting the other side. Keep unrelated files usable.
        let mut overlaps = HashSet::new();
        for &path in &by_path {
            for (end, _) in path.match_indices('/') {
                if by_path.contains(&path[..end]) {
                    overlaps.insert(&path[..end]);
                    overlaps.insert(path);
                }
            }
        }
        result.operation = [
            ("rebase-merge", "rebase"),
            ("rebase-apply", "rebase"),
            ("REVERT_HEAD", "revert"),
            ("CHERRY_PICK_HEAD", "cherry-pick"),
            ("sequencer", "sequencer"),
            ("BISECT_LOG", "bisect"),
            ("MERGE_HEAD", "merge"),
        ]
        .into_iter()
        .find_map(|(name, kind)| self.git_dir.join(name).exists().then_some(kind));
        if result.operation == Some("merge") {
            result.merge = self.merge_state();
        }
        if result.base.branch.is_none() {
            result.blocked = Some("detached".into());
        } else if result.operation.is_some() {
            result.blocked = Some("in_progress".into());
        }
        if let Some(oid) = &result.base.oid {
            if metadata.iter().any(|(_, f, _)| f[0] != "?") {
                let data = read(worktree_command(&self.root)?.arg("diff").args(DIFF).args([
                    "--numstat",
                    "-z",
                    oid,
                    "--",
                ]))?;
                numbers = stats(&data)?;
            }
        }

        // For a file modified on both sides of the index the reviewed unit is
        // exactly its staged blob, never the current working copy.
        let cached = if metadata
            .iter()
            .any(|(_, fields, _)| fields[0] == "1" && staged_only(fields[1]))
        {
            let mut cmd = worktree_command(&self.root)?;
            cmd.arg("diff")
                .args(DIFF)
                .args(["--cached", "--numstat", "-z"]);
            if let Some(oid) = &result.base.oid {
                cmd.arg(oid);
            }
            stats(&read(cmd.arg("--"))?)?
        } else {
            Stats::new()
        };
        for (record, fields, original) in metadata {
            let path = fields.last().ok_or(FAILED)?;
            let status = if fields[0] == "?" { "??" } else { fields[1] };
            let index_only =
                fields[0] == "1" && staged_only(status) && fields[4].starts_with("100");
            let mut reason = if fields[0] == "u" {
                Some("conflict")
            } else if status != "??" && fields[2].starts_with('S') {
                Some("submodule")
            } else if overlaps.contains(*path) || original.is_some_and(|p| overlaps.contains(p)) {
                Some("overlap")
            } else if status != "??" && !status.contains('.') && !index_only {
                Some("partial")
            } else if original.is_some_and(|p| !valid_path(p)) || status.contains('C') {
                Some(INVALID)
            } else {
                None
            };
            let (mut added, mut removed) = (if index_only { &cached } else { &numbers })
                .get(*path)
                .copied()
                .unwrap_or((Some(0), Some(0)));
            if let Some(old) = original {
                if let Some((a, r)) = numbers.get(old) {
                    added = added.zip(*a).map(|(a, b)| a + b);
                    removed = removed.zip(*r).map(|(a, b)| a + b);
                }
            }
            let fingerprint = if reason.is_none() {
                let mut h = blake3::Hasher::new();
                // Porcelain v2 includes both modes and index/HEAD blob IDs.
                h.update(record.as_bytes());
                h.update(&[0]);
                h.update(original.unwrap_or("").as_bytes());
                h.update(&[0]);
                match self.bytes(path) {
                    Ok(Some(bytes)) => {
                        if status == "??" || (result.base.oid.is_none() && !index_only) {
                            added = untracked_lines(&bytes);
                            removed = added.map(|_| 0);
                        }
                        h.update(b"present\0");
                        h.update(&bytes);
                        Some(h.finalize().to_hex().to_string())
                    }
                    Ok(None) if status.contains('D') => {
                        h.update(b"absent");
                        Some(h.finalize().to_hex().to_string())
                    }
                    Err(e) if e == "tooLarge" => {
                        reason = Some("tooLarge");
                        None
                    }
                    _ => {
                        reason = Some(INVALID);
                        None
                    }
                }
            } else {
                None
            };
            result.changes.push(Change {
                path: path.to_string(),
                original: original.map(str::to_owned),
                status: status.to_string(),
                fingerprint,
                reason: reason.map(str::to_string),
                added,
                removed,
            });
        }
        // Only combine ordinary unstaged deletions with untracked files.
        // Oversized files still get a name and status, but remain read-only.
        if result.blocked.as_deref() != Some("overlap")
            && result.changes.iter().any(|f| f.status == ".D")
        {
            let mut deleted = HashMap::new();
            let mut others = HashSet::new();
            for change in &result.changes {
                match (change.status.as_str(), &change.fingerprint) {
                    (".D", Some(fingerprint)) => {
                        deleted.insert(change.path.clone(), fingerprint.clone());
                    }
                    ("??", _) if matches!(change.reason.as_deref(), None | Some("tooLarge")) => {
                        others.insert(change.path.as_str());
                    }
                    _ => {}
                }
            }
            let sources = deleted.keys().map(String::as_str).collect();
            let renames = self.worktree_renames(compare::INDEX, sources, others)?;
            let mut moved = HashSet::new();
            let mut targets = HashMap::new();
            for file in renames {
                let old = file.original.ok_or(FAILED)?;
                moved.insert(old.clone());
                targets.insert(file.path, (old, file.added, file.removed));
            }
            result.changes.retain_mut(|change| {
                if let Some((old, added, removed)) = targets.remove(&change.path) {
                    change.fingerprint = change.fingerprint.as_ref().map(|new| {
                        let mut hash = blake3::Hasher::new();
                        hash.update(deleted[&old].as_bytes());
                        hash.update(new.as_bytes());
                        hash.finalize().to_hex().to_string()
                    });
                    change.status = ".R".into();
                    change.original = Some(old);
                    change.added = added;
                    change.removed = removed;
                }
                !moved.contains(&change.path)
            });
        }
        result.references = self.references()?;
        // The status bar shows the first remote. Use Git's exact tracking
        // remote, since both branch and remote names can contain slashes.
        if result.remotes.len() > 1 {
            let tracked = result.base.branch.as_ref().and_then(|branch| {
                let head = format!("refs/heads/{branch}");
                result
                    .references
                    .iter()
                    .find(|r| r.name == head)?
                    .upstream_remote
                    .as_deref()
            });
            result
                .remotes
                .sort_by_key(|r| (Some(r.name.as_str()) != tracked, r.name != "origin"));
        }
        Ok(result)
    }

    pub fn selected_patch(&self, change: &Change, base: &Base) -> GitResult<String> {
        self.patch_against_base(change, base, change.use_index())
    }

    pub fn worktree_patch(&self, change: &Change, base: &Base) -> GitResult<String> {
        self.patch_against_base(change, base, false)
    }

    fn patch_against_base(&self, change: &Change, base: &Base, cached: bool) -> GitResult<String> {
        let path = &change.path;
        let gitlink = change.reason.as_deref() == Some("submodule");
        for name in change.paths() {
            self.checked_entry(name, gitlink)?;
        }
        let mut cmd = worktree_command(&self.root)?;
        cmd.arg("diff");
        let _index;
        if change.status == ".R" {
            _index = self.intent_index(&mut cmd, [path.as_str()])?;
        }
        let new_file = !gitlink && !cached && (change.status == "??" || base.oid.is_none());
        if new_file {
            cmd.args([
                "--no-index",
                "--no-color",
                "--no-ext-diff",
                "--no-textconv",
                "--",
                "/dev/null",
                path,
            ]);
        } else {
            cmd.args(DIFF).args(PATCH_OPTIONS);
            if gitlink {
                // Show only the recorded commit IDs, never the child worktree's files.
                cmd.args(["--ignore-submodules=dirty", "--submodule=short"]);
            }
            if change.original.is_some() {
                cmd.arg("--find-renames");
            }
            if cached {
                cmd.arg("--cached");
            }
            if let Some(oid) = &base.oid {
                cmd.arg(oid);
            }
            cmd.arg("--").args(change.paths());
        }
        output(&mut cmd, PATCH_LIMIT, new_file)
    }

    // Git emits --raw -z and -p in the same order (which may be changed by
    // diff.orderFile). Use the raw path, never a quoted or space-delimited header.
    pub(super) fn collect_patches(
        &self,
        base: &Base,
        changes: &[&Change],
        patches: &mut HashMap<String, String>,
        remaining: &mut usize,
    ) -> GitResult<()> {
        let mut cmd = worktree_command(&self.root)?;
        cmd.arg("diff")
            .args(DIFF)
            .args(PATCH_OPTIONS)
            .args(["--raw", "-z", "-p"]);
        let _index;
        if changes[0].use_index() {
            cmd.arg("--cached");
        } else if changes.iter().any(|c| c.status == "??") {
            let new = changes
                .iter()
                .filter(|c| c.status == "??")
                .map(|c| c.path.as_str());
            _index = self.intent_index(&mut cmd, new)?;
        }
        if let Some(oid) = &base.oid {
            cmd.arg(oid);
        }
        cmd.arg("--").args(changes.iter().map(|c| &c.path));
        // --raw -z adds two modes, two object IDs (up to 64 hex digits
        // each), status, delimiters and the literal path before the patch.
        let data = output(
            &mut cmd,
            *remaining + changes.iter().map(|c| c.path.len() + 160).sum::<usize>(),
            false,
        )?;
        let (raw, body) = data.split_once("\0\0").ok_or("selection_changed")?;
        *remaining = remaining.checked_sub(body.len()).ok_or("tooLarge")?;
        let mut names = raw.split('\0').skip(1).step_by(2);
        let mut start = 0;
        for end in body
            .match_indices("\ndiff --git ")
            .map(|(at, _)| at + 1)
            .chain([body.len()])
        {
            let name = names.next().ok_or("selection_changed")?;
            patches.insert(name.to_owned(), body[start..end].to_owned());
            start = end;
        }
        if names.next().is_some() {
            return Err("selection_changed".into());
        }
        Ok(())
    }
}
