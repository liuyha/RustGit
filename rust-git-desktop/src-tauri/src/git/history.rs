use super::{
    status::{stats, DIFF},
    *,
};
use serde::Serialize;

mod filter;
pub use filter::{Facets, HistoryFilter};

#[derive(Debug, Serialize)]
pub struct Reference {
    pub name: String,
    pub oid: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub upstream: Option<String>,
    #[serde(skip)]
    pub(super) upstream_remote: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Commit {
    pub oid: String,
    pub parents: Vec<String>,
    pub author: String,
    pub timestamp: i64,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Serialize)]
pub struct History {
    pub commits: Vec<Commit>,
    pub more: bool,
    pub offset: usize,
    pub previous: Option<usize>,
}

#[derive(Serialize)]
pub struct Detail {
    pub files: Vec<HistoricalFile>,
}

#[derive(Serialize)]
pub struct HistoricalFile {
    path: String,
    status: String,
    added: Option<usize>,
    removed: Option<usize>,
}

const LOG_FORMAT: &str = "--format=%H%x00%P%x00%an%x00%at%x00%s%x00%b";
const PAGE: usize = 150;

fn parse_log(text: &str) -> GitResult<Vec<Commit>> {
    let mut fields = text.split_terminator('\0');
    let mut commits = Vec::new();
    while let Some(oid) = fields.next() {
        let parents: Vec<_> = fields
            .next()
            .ok_or(FAILED)?
            .split_whitespace()
            .map(str::to_string)
            .collect();
        if !valid_oid(oid) || parents.iter().any(|p| !valid_oid(p)) {
            return Err(FAILED.into());
        }
        commits.push(Commit {
            oid: oid.to_owned(),
            parents,
            author: fields.next().ok_or(FAILED)?.into(),
            timestamp: fields.next().ok_or(FAILED)?.parse().map_err(|_| FAILED)?,
            title: fields.next().ok_or(FAILED)?.into(),
            body: fields.next().ok_or(FAILED)?.trim_end().into(),
        });
    }
    Ok(commits)
}

impl Repository {
    pub(super) fn references(&self) -> GitResult<Vec<Reference>> {
        let data = self.run(&[
            "for-each-ref",
            "--format=%(refname)%00%(objectname)%00%(*objectname)%00%(symref)%00%(upstream:short)%00%(upstream:remotename)",
            "refs/heads/",
            "refs/remotes/",
            "refs/tags/",
        ])?;
        data.lines()
            .filter_map(|line| {
                let [name, oid, peeled, symref, upstream, remote] =
                    line.split('\0').collect::<Vec<_>>().try_into().ok()?;
                if !symref.is_empty() {
                    return None;
                }
                Some(Ok(Reference {
                    name: name.into(),
                    oid: if peeled.is_empty() { oid } else { peeled }.into(),
                    upstream: (!upstream.is_empty()).then(|| upstream.into()),
                    upstream_remote: (!remote.is_empty()).then(|| remote.into()),
                }))
            })
            .collect()
    }

    fn log(&self) -> Command {
        let mut cmd = self.git();
        cmd.args([
            "log",
            "--no-color",
            "--no-decorate",
            "--no-show-signature",
            "--topo-order",
            "--encoding=UTF-8",
            "-z",
            LOG_FORMAT,
        ]);
        cmd
    }

    fn scope(&self, cmd: &mut Command, reference: Option<&str>) -> GitResult<bool> {
        let has_head = matches!(reference, None | Some("HEAD"))
            && !output(
                self.git()
                    .args(["rev-parse", "--verify", "--quiet", "HEAD"]),
                128,
                true,
            )?
            .is_empty();
        match reference {
            Some("HEAD") if !has_head => return Ok(false),
            Some("HEAD") => {
                cmd.arg("HEAD");
            }
            Some(name) => {
                let r = self
                    .references()?
                    .into_iter()
                    .find(|r| r.name == name)
                    .ok_or("invalid_ref")?;
                cmd.arg(r.oid);
            }
            None => {
                cmd.args(["--branches", "--remotes", "--tags"]);
                if has_head {
                    cmd.arg("HEAD");
                }
            }
        }
        Ok(true)
    }
    pub fn path_history(&self, path: &str) -> GitResult<Vec<Commit>> {
        if !valid_path(path) {
            return Err(INVALID.into());
        }
        if self.head()?.oid.is_none() {
            return Ok(Vec::new());
        }
        parse_log(&read(self.log().args(["-100", "HEAD", "--", path]))?)
    }

    pub fn history(&self, reference: Option<&str>, offset: usize) -> GitResult<History> {
        let mut cmd = self.log();
        cmd.arg(format!("--max-count={}", PAGE + 1))
            .arg(format!("--skip={offset}"));
        if !self.scope(&mut cmd, reference)? {
            return Ok(History {
                commits: vec![],
                more: false,
                offset,
                previous: None,
            });
        }
        self.log_page(cmd, offset)
    }

    pub fn unique_commits(&self, from: &str, to: &str, offset: usize) -> GitResult<History> {
        if !valid_oid(from) || !valid_oid(to) {
            return Err("invalid_ref".into());
        }
        let mut cmd = self.log();
        cmd.arg(format!("--max-count={}", PAGE + 1))
            .arg(format!("--skip={offset}"))
            .arg(format!("{from}..{to}"));
        self.log_page(cmd, offset)
    }

    fn log_page(&self, mut cmd: Command, offset: usize) -> GitResult<History> {
        let mut commits = parse_log(&read(cmd.arg("--"))?)?;
        let more = commits.len() > PAGE;
        commits.truncate(PAGE);
        Ok(History {
            commits,
            more,
            offset,
            previous: offset.checked_sub(PAGE),
        })
    }

    // No pagination on a push preview. Truncating it could hide outgoing commits.
    pub(super) fn outgoing(&self, from: &str, to: &str) -> GitResult<Vec<Commit>> {
        if from.is_empty() && valid_oid(to) {
            // New destination branch: the entire reachable history becomes
            // accessible through this ref, even if other remote refs share it.
            return parse_log(&read(self.log().args([to, "--"]))?);
        }
        if !valid_oid(from) || !valid_oid(to) {
            return Err("invalid_ref".into());
        }
        parse_log(&read(self.log().args([&format!("{from}..{to}"), "--"]))?)
    }

    pub(super) fn tree_diff(&self, oid: &str, mode: &[&str]) -> GitResult<Command> {
        if !valid_oid(oid) {
            return Err("invalid_ref".into());
        }
        // Let Git resolve the first parent in this invocation, including for
        // merges. --root keeps the initial commit comparable to an empty tree.
        let mut cmd = self.git();
        cmd.args([
            "diff-tree",
            "--root",
            "--diff-merges=first-parent",
            "-r",
            "--no-commit-id",
        ])
        .args(DIFF)
        .args(mode)
        .args([oid, "--"]);
        Ok(cmd)
    }

    pub fn detail(&self, oid: &str) -> GitResult<Detail> {
        let changes = read(&mut self.tree_diff(oid, &["--name-status", "-z"])?)?;
        let numbers = stats(&read(&mut self.tree_diff(oid, &["--numstat", "-z"])?)?)?;
        let mut files = Vec::new();
        let mut fields = changes.split_terminator('\0');
        while let Some(status) = fields.next() {
            let path = fields.next().ok_or(FAILED)?;
            let (added, removed) = numbers.get(path).copied().unwrap_or_default();
            files.push(HistoricalFile {
                path: path.into(),
                status: status.into(),
                added,
                removed,
            });
        }
        Ok(Detail { files })
    }

    pub fn historical_patch(&self, oid: &str, path: &str) -> GitResult<String> {
        if !valid_path(path) {
            return Err(INVALID.into());
        }
        output(self.tree_diff(oid, &["-p"])?.arg(path), PATCH_LIMIT, false)
    }
}
