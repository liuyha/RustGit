//! Structured read-only terminal requests. The renderer cannot supply Git
//! arguments, environment variables, shell commands or paths outside a worktree.
use super::*;
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BranchScope {
    Local,
    Remote,
    All,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiffKind {
    Patch,
    Stat,
    Names,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Query {
    Status {
        short: bool,
        branch: bool,
    },
    Diff {
        format: DiffKind,
        path: Option<String>,
        cached: bool,
    },
    Log {
        limit: u16,
        oneline: bool,
        all: bool,
        reference: Option<String>,
    },
    Branch {
        scope: BranchScope,
    },
    Tags,
    Remotes,
    Resolve {
        reference: String,
        short: bool,
    },
    Show {
        reference: String,
    },
}

impl Repository {
    pub(super) fn revision(&self, reference: &str) -> GitResult<String> {
        let error = "unknown_revision";
        if reference == "HEAD" {
            return self.head()?.oid.ok_or_else(|| error.into());
        }
        if reference.is_empty() || reference.starts_with('-') || reference.len() > 1024 {
            return Err(error.into());
        }
        let refs = self.references()?;
        let mut matches = refs.iter().filter(|r| {
            r.name == reference
                || ["refs/heads/", "refs/remotes/", "refs/tags/"]
                    .iter()
                    .any(|prefix| r.name.strip_prefix(prefix) == Some(reference))
        });
        let name = if let Some(entry) = matches.next() {
            if matches.next().is_some() || !valid_oid(&entry.oid) {
                return Err(error.into());
            }
            entry.oid.as_str()
        } else if (4..=64).contains(&reference.len())
            && reference.bytes().all(|b| b.is_ascii_hexdigit())
        {
            reference
        } else {
            return Err(error.into());
        };
        let oid = self
            .run(&[
                "rev-parse",
                "--verify",
                "--end-of-options",
                &format!("{name}^{{commit}}"),
            ])
            .map_err(|_| error)?;
        let oid = oid.trim();
        if !valid_oid(oid) {
            return Err(error.into());
        }
        Ok(oid.into())
    }

    pub fn inspect(&self, query: &Query) -> GitResult<String> {
        let mut cmd = worktree_command(&self.root)?;
        match query {
            Query::Status { short, branch } => {
                cmd.args([
                    "status",
                    "--ignore-submodules=dirty",
                    "--untracked-files=all",
                ]);
                if *short {
                    cmd.arg("--short");
                }
                if *branch {
                    cmd.arg("--branch");
                }
            }
            Query::Diff {
                format,
                path,
                cached,
            } => {
                cmd.args([
                    "diff",
                    "--no-color",
                    "--no-ext-diff",
                    "--no-textconv",
                    "--ignore-submodules=all",
                ]);
                if *cached {
                    cmd.arg("--cached");
                }
                match format {
                    DiffKind::Stat => {
                        cmd.arg("--stat");
                    }
                    DiffKind::Names => {
                        cmd.arg("--name-only");
                    }
                    DiffKind::Patch => {}
                };
                cmd.arg("--");
                if let Some(p) = path {
                    if !valid_path(p) {
                        return Err(INVALID.into());
                    }
                    let matches =
                        |x: &str| x == p || x.strip_prefix(p).is_some_and(|s| s.starts_with('/'));
                    // The index no longer lists a staged deletion or a rename's
                    // source. Accept such paths only if tracked by HEAD.
                    if !self.project()?.iter().any(|x| matches(x)) {
                        let oid = self.head()?.oid.ok_or(INVALID)?;
                        let previous =
                            self.run(&["ls-tree", "-r", "--name-only", "-z", &oid, "--", p])?;
                        if !previous.split_terminator('\0').any(matches) {
                            return Err(INVALID.into());
                        }
                    }
                    cmd.arg(p);
                }
            }
            Query::Log {
                limit,
                oneline,
                all,
                reference,
            } => {
                if !(1..=500).contains(limit) || (*all && reference.is_some()) {
                    return Err("invalid_action".into());
                }
                cmd.args([
                    "log",
                    "--no-decorate",
                    "--no-show-signature",
                    "--no-color",
                    "--encoding=UTF-8",
                ])
                .arg(format!("--max-count={limit}"))
                .arg(if *oneline {
                    "--oneline"
                } else {
                    "--format=medium"
                });
                if *all {
                    cmd.args(["--branches", "--remotes", "--tags"]);
                    if let Some(head) = self.head()?.oid {
                        cmd.arg(head);
                    }
                } else {
                    cmd.arg(self.revision(reference.as_deref().unwrap_or("HEAD"))?);
                }
                cmd.arg("--");
            }
            Query::Branch { scope } => {
                cmd.args(["branch", "--no-color", "--list"]);
                match scope {
                    BranchScope::All => {
                        cmd.arg("--all");
                    }
                    BranchScope::Remote => {
                        cmd.arg("--remotes");
                    }
                    BranchScope::Local => {}
                }
            }
            Query::Tags => {
                cmd.args(["tag", "--list", "--no-color"]);
            }
            Query::Remotes => {
                cmd.arg("remote");
            }
            Query::Resolve { reference, short } => {
                let oid = self.revision(reference)?;
                if !short {
                    return Ok(oid);
                }
                cmd.args([
                    "rev-parse",
                    "--short=8",
                    "--verify",
                    "--end-of-options",
                    &oid,
                ]);
            }
            Query::Show { reference } => {
                cmd.args([
                    "show",
                    "--format=medium",
                    "--no-ext-diff",
                    "--no-textconv",
                    "--no-show-signature",
                    "--no-color",
                    "--stat",
                    "--ignore-submodules=all",
                    &self.revision(reference)?,
                    "--",
                ]);
            }
        }
        output(&mut cmd, 512 * 1024, false)
    }
}
