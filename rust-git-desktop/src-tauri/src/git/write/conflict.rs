//! Resolve reviewed index entries together. The stage IDs, worktree bytes and HEAD
//! are part of the version the editor must send back when applying a result.
use super::{
    rollback::{contents, Content, Version},
    *,
};
use serde::Deserialize;

#[derive(Debug, Serialize)]
pub struct Conflict {
    pub path: String,
    pub base: Base,
    pub version: String,
    pub ancestor: Option<Stage>,
    pub ours: Option<Stage>,
    pub theirs: Option<Stage>,
    pub working: Option<String>,
    pub resolved: bool,
}

#[derive(Debug, Serialize)]
pub struct Stage {
    pub oid: String,
    pub mode: String,
    // Null text means binary/non-UTF-8. A missing stage means deletion.
    pub text: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Resolution {
    pub path: String,
    pub version: String,
    pub choice: Choice,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Choice {
    Ours,
    Theirs,
    Manual { text: String },
    Reopen,
}

impl Repository {
    pub fn conflict(&self, path: &str) -> GitResult<Conflict> {
        let current = self.capture(&[path])?;
        self.read_conflict(
            path,
            &self.head()?,
            &current.entries,
            current.files[path].as_ref(),
        )
    }

    fn read_conflict(
        &self,
        path: &str,
        base: &Base,
        active: &str,
        file: Option<&Content>,
    ) -> GitResult<Conflict> {
        let resolved = active.is_empty()
            || active
                .split_once('\t')
                .is_some_and(|(m, _)| m.ends_with(" 0"));
        let entries = if resolved {
            if !self.git_dir.join("MERGE_HEAD").exists() {
                return Err("not_conflicted".into());
            }
            self.run(&["ls-files", "--resolve-undo", "-z", "--", path])?
        } else {
            active.to_string()
        };
        if entries.is_empty() {
            return Err("not_conflicted".into());
        }
        let mut stages = [None, None, None];
        for record in entries.split_terminator('\0') {
            let (info, name) = record.split_once('\t').ok_or(FAILED)?;
            let mut fields = info.split(' ');
            let mode = fields.next().ok_or(FAILED)?;
            let oid = fields.next().ok_or(FAILED)?;
            let stage = match fields.next() {
                Some("1") => 0,
                Some("2") => 1,
                Some("3") => 2,
                _ => return Err("not_conflicted".into()),
            };
            if path != name || !valid_oid(oid) || !matches!(mode, "100644" | "100755") {
                return Err(INVALID.into());
            }
            let text = match output(
                self.git().args(["cat-file", "blob", oid]),
                FILE_LIMIT,
                false,
            ) {
                Ok(s) => (!s.contains('\0')).then_some(s),
                Err(e) if e == "invalidEncoding" => None,
                Err(e) => return Err(e),
            };
            stages[stage] = Some(Stage {
                oid: oid.into(),
                mode: mode.into(),
                text,
            });
        }
        let mut digest = blake3::Hasher::new();
        digest.update(&serde_json::to_vec(base).map_err(|_| FAILED)?);
        digest.update(entries.as_bytes());
        digest.update(active.as_bytes());
        let working = file.and_then(|file| {
            digest.update(b"present\0");
            digest.update(&file.bytes);
            std::str::from_utf8(&file.bytes)
                .ok()
                .filter(|s| !s.contains('\0'))
                .map(str::to_owned)
        });
        let [ancestor, ours, theirs] = stages;
        Ok(Conflict {
            path: path.to_owned(),
            base: base.clone(),
            version: digest.finalize().to_hex().to_string(),
            ancestor,
            ours,
            theirs,
            working,
            resolved,
        })
    }

    pub fn resolve_conflicts(&self, requests: Vec<Resolution>) -> GitResult<()> {
        let paths: Vec<_> = requests.iter().map(|r| r.path.as_str()).collect();
        if paths.is_empty() || paths.iter().collect::<HashSet<_>>().len() != paths.len() {
            return Err("invalid_action".into());
        }
        self.check_merge_policy()?;
        let lock = IndexLock::acquire(&self.git_dir)?;
        let from = self.capture(&paths)?;
        self.check_filters(None, &(paths.join("\0") + "\0"))?;
        let base = self.head()?;
        let mut by_path = HashMap::<&str, String>::new();
        for entry in from.entries.split_terminator('\0') {
            let (_, path) = entry.split_once('\t').ok_or(FAILED)?;
            let stages = by_path.entry(path).or_default();
            stages.push_str(entry);
            stages.push('\0');
        }
        let mut to = Version {
            files: Default::default(),
            entries: String::new(),
        };
        let mut reopened_entries = None;
        for request in requests {
            let path = request.path.as_str();
            let active = by_path.get(path).map_or("", String::as_str);
            let conflict = self.read_conflict(path, &base, active, from.files[path].as_ref())?;
            if conflict.version != request.version
                || conflict.resolved != matches!(request.choice, Choice::Reopen)
            {
                return Err("selection_changed".into());
            }
            let selected = match request.choice {
                Choice::Ours => conflict.ours,
                Choice::Theirs => conflict.theirs,
                Choice::Manual { text } => {
                    if text.len() > FILE_LIMIT {
                        return Err("tooLarge".into());
                    }
                    if text.contains('\0')
                        || [&conflict.ours, &conflict.theirs]
                            .into_iter()
                            .flatten()
                            .any(|s| s.text.is_none())
                    {
                        return Err("binary".into());
                    }
                    if text
                        .lines()
                        .any(|s| s.starts_with("<<<<<<< ") || s.starts_with(">>>>>>> "))
                    {
                        return Err("conflict_markers".into());
                    }
                    let mut input = tempfile::tempfile().map_err(|_| FAILED)?;
                    input.write_all(text.as_bytes()).map_err(|_| FAILED)?;
                    input.rewind().map_err(|_| FAILED)?;
                    let oid = read(
                        worktree_command(&self.root)?
                            .args(["hash-object", "-w", "--stdin", &format!("--path={path}")])
                            .stdin(Stdio::from(input)),
                    )?;
                    let mode = conflict.ours.or(conflict.theirs).ok_or(INVALID)?.mode;
                    Some(Stage {
                        oid: oid.trim().into(),
                        mode,
                        text: None,
                    })
                }
                Choice::Reopen => {
                    if from.files.len() != 1
                        || !read(worktree_command(&self.root)?.args([
                            "diff",
                            "--name-only",
                            "--no-ext-diff",
                            "--no-textconv",
                            "--",
                            path,
                        ]))?
                        .is_empty()
                        || from.entries.is_empty() && from.files[path].is_some()
                    {
                        return Err("cannot_reopen".into());
                    }
                    if conflict.ours.is_some() && conflict.theirs.is_some() {
                        drop(lock);
                        read(worktree_command(&self.root)?.args(["checkout", "-m", "--", path]))
                            .map_err(|_| "cannot_reopen")?;
                        return Ok(());
                    }
                    // checkout -m needs both stages. A modify/delete conflict
                    // instead leaves the one remaining version in the worktree.
                    reopened_entries =
                        Some(self.run(&["ls-files", "--resolve-undo", "-z", "--", path])?);
                    conflict.ours.or(conflict.theirs)
                }
            };

            if let Some(stage) = selected {
                to.entries
                    .push_str(&format!("{} {} 0\t{path}\0", stage.mode, stage.oid));
            }
            to.files.insert(request.path, None);
        }
        // Checkout through a private index so Git restores executable bits
        // and line endings. Publish all reviewed paths in one index update.
        if !to.entries.is_empty() {
            let temp = tempdir_in(&self.git_dir).map_err(|_| FAILED)?;
            let index = temp.path().join("index");
            let dest = temp.path().join("out");
            fs::create_dir(&dest).map_err(|_| FAILED)?;
            let prefix = format!(
                "--prefix={}/",
                dest.to_str().ok_or(INVALID)?.replace('\\', "/")
            );
            let mut input = tempfile::tempfile_in(temp.path()).map_err(|_| FAILED)?;
            input.write_all(to.entries.as_bytes()).map_err(|_| FAILED)?;
            input.rewind().map_err(|_| FAILED)?;
            read(
                self.git()
                    .env("GIT_INDEX_FILE", &index)
                    .args(["update-index", "-z", "--index-info"])
                    .stdin(Stdio::from(input)),
            )?;
            read(
                worktree_command(&self.root)?
                    .env("GIT_INDEX_FILE", &index)
                    .args(["checkout-index", &prefix, "--all"]),
            )?;
            for entry in to.entries.split_terminator('\0') {
                let (_, path) = entry.split_once('\t').ok_or(FAILED)?;
                to.files
                    .insert(path.into(), Some(contents(&dest.join(path))?));
            }
        }
        if let Some(entries) = reopened_entries {
            to.entries = entries;
        }
        self.replace_version(&base, &from, &to, lock)
    }
}
