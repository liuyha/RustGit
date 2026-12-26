use super::{
    command::check_policy,
    write::{endpoint_allowed, network},
    *,
};
use std::{
    io::{Seek, Write},
    process::Stdio,
};

fn destination(parent: &Path, name: &str) -> GitResult<PathBuf> {
    if !parent.is_absolute()
        || !parent.is_dir()
        || !valid_path(name)
        || name.contains('/')
        || name.trim() != name
        || name.chars().any(char::is_control)
    {
        return Err(INVALID.into());
    }
    let path = dunce::canonicalize(parent).map_err(|_| INVALID)?.join(name);
    if !matches!(fs::symlink_metadata(&path), Err(e) if e.kind()==std::io::ErrorKind::NotFound) {
        return Err("directory_exists".into());
    }
    Ok(path)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SwitchRequest {
    pub revision: u64,
    pub base: Base,
    pub branch: String,
    pub create: bool,
    pub start: Option<String>,
    pub remote: Option<String>,
}

fn branch_name(repo: &Repository, branch: &str) -> GitResult<()> {
    if branch.is_empty()
        || branch.starts_with(['-', '/'])
        || branch.starts_with("origin/")
        || matches!(branch, "@" | "HEAD")
        || branch.len() > 512
        || branch.chars().any(char::is_control)
    {
        return Err("invalid_ref".into());
    }
    repo.run(&["check-ref-format", &format!("refs/heads/{branch}")])
        .map_err(|_| "invalid_ref")?;
    Ok(())
}

impl Repository {
    pub fn init(parent: &Path, name: &str, branch: &str) -> GitResult<Self> {
        let new_dir = destination(parent, name)?;
        if branch.starts_with('-')
            || matches!(branch, "@" | "HEAD")
            || branch.starts_with("origin/")
        {
            return Err(INVALID.into());
        }
        read(command(parent).args(["check-ref-format", &format!("refs/heads/{branch}")]))
            .map_err(|_| "invalid_ref")?;
        fs::create_dir(&new_dir).map_err(|_| "directory_exists")?;
        read(command(&new_dir).args([
            "init",
            "--quiet",
            "--template=",
            "--initial-branch",
            branch,
        ]))?;
        Self::discover(&new_dir)
    }

    #[cfg(test)]
    pub fn clone_from(parent: &Path, name: &str, url: &str) -> GitResult<Self> {
        Self::clone_with_proxy(parent, name, url, &Default::default())
    }
    pub fn clone_with_proxy(
        parent: &Path,
        name: &str,
        url: &str,
        proxy: &crate::workspace::Proxy,
    ) -> GitResult<Self> {
        if !endpoint_allowed(url) {
            return Err("invalid_remote".into());
        }
        let target = destination(parent, name)?;
        let stage = tempfile::tempdir_in(target.parent().ok_or(INVALID)?).map_err(|_| INVALID)?;
        let staged = stage.path().join("checkout");
        let effective = read(command(stage.path()).args(["ls-remote", "--get-url", "--", url]))?;
        if effective.trim_end_matches(['\n', '\r']) != url {
            return Err("remote_changed".into());
        }
        // Inspect checkout attributes before any files can trigger filters.
        // A failed clone is confined to our own newly created temporary folder.
        network(
            proxy,
            url,
            None,
            command(stage.path())
                .args([
                    "clone",
                    "--quiet",
                    "--no-local",
                    "--no-checkout",
                    "--no-recurse-submodules",
                    "--template=",
                    "--",
                    url,
                ])
                .arg(&staged),
        )?;
        let repo = Self::discover(&staged)?;
        if let Some(oid) = repo.head()?.oid {
            repo.check_checkout(None, &oid)?;
            read(worktree_command(&repo.root)?.args(["read-tree", "-m", "-u", &oid]))?;
        }
        if destination(parent, name)? != target {
            return Err(INVALID.into());
        }
        fs::rename(&staged, &target).map_err(|_| "directory_exists")?;
        Self::discover(&target)
    }

    pub(super) fn check_checkout(&self, from: Option<&str>, to: &str) -> GitResult<()> {
        if !valid_oid(to) || from.is_some_and(|old| !valid_oid(old)) {
            return Err("invalid_ref".into());
        }
        if from == Some(to) {
            return Ok(());
        }
        let names = match from {
            Some(old) => self.run(&[
                "diff-tree",
                "--no-commit-id",
                "-r",
                "--no-renames",
                "--name-only",
                "-z",
                old,
                to,
                "--",
            ])?,
            None => self.run(&["ls-tree", "-r", "--name-only", "-z", to, "--"])?,
        };
        self.check_filters(Some(to), &names)
    }

    pub(super) fn check_filters(&self, source: Option<&str>, names: &str) -> GitResult<()> {
        if names.is_empty() {
            return Ok(());
        }
        let mut stdin = tempfile::tempfile().map_err(|_| FAILED)?;
        stdin.write_all(names.as_bytes()).map_err(|_| FAILED)?;
        stdin.rewind().map_err(|_| FAILED)?;
        let mut cmd = self.git();
        cmd.arg("check-attr");
        // Apple Git 2.39 lacks --source. Read the target tree's attributes
        // through a private index, without checking it out or touching ours.
        let temp;
        if let Some(oid) = source {
            temp = tempfile::tempdir().map_err(|_| FAILED)?;
            let index = temp.path().join("attributes");
            read(self.git().env("GIT_INDEX_FILE", &index).args([
                "read-tree",
                "--no-sparse-checkout",
                oid,
            ]))?;
            cmd.env("GIT_INDEX_FILE", index).arg("--cached");
        }
        let attrs = read(
            cmd.args(["--stdin", "-z", "filter"])
                .stdin(Stdio::from(stdin)),
        )?;
        if attrs
            .split_terminator('\0')
            .skip(2)
            .step_by(3)
            .any(|v| !matches!(v, "unspecified" | "unset"))
        {
            return Err("filter".into());
        }
        Ok(())
    }

    pub fn switch(
        &self,
        base: &Base,
        branch: &str,
        create: bool,
        start: Option<&str>,
        remote: Option<&str>,
    ) -> GitResult<()> {
        branch_name(self, branch)?;
        let snapshot = self.snapshot()?;
        if &snapshot.base != base {
            return Err("selection_changed".into());
        }
        if snapshot.blocked.as_deref().is_some_and(|s| s != "detached") {
            return Err("in_progress".into());
        }
        check_policy(&self.root, &self.common, false)?;
        if self.common.join("hooks/post-checkout").exists() {
            return Err("hooks".into());
        }
        let mut cmd = worktree_command(&self.root)?;
        cmd.args([
            "switch",
            "--no-guess",
            "--no-recurse-submodules",
            "--no-overwrite-ignore",
        ]);
        let target = snapshot
            .references
            .iter()
            .find(|r| r.name == format!("refs/heads/{branch}"));
        let expected = if create {
            if target.is_some()
                || snapshot
                    .references
                    .iter()
                    .any(|r| r.name == format!("refs/tags/{branch}"))
            {
                return Err("invalid_ref".into());
            }
            cmd.args(["-c", branch]);
            if let Some(source) = remote {
                let name = source
                    .strip_prefix("refs/remotes/")
                    .and_then(|r| r.split_once('/'))
                    .ok_or("invalid_ref")?;
                let r = snapshot
                    .references
                    .iter()
                    .find(|r| r.name == source)
                    .ok_or("invalid_ref")?;
                if name.1 != branch || name.0.is_empty() || start != Some(r.oid.as_str()) {
                    return Err("selection_changed".into());
                }
                self.check_checkout(base.oid.as_deref(), &r.oid)?;
                cmd.args(["--track=direct", source]);
            } else if let Some(oid) = start {
                if !valid_oid(oid) {
                    return Err("invalid_ref".into());
                }
                self.check_checkout(base.oid.as_deref(), oid)?;
                cmd.arg(oid);
            }
            start.or(base.oid.as_deref())
        } else {
            if remote.is_some() {
                return Err("invalid_ref".into());
            }
            let oid = &target.ok_or("invalid_ref")?.oid;
            if start.is_some_and(|value| value != oid) {
                return Err("selection_changed".into());
            }
            self.check_checkout(base.oid.as_deref(), oid)?;
            cmd.arg(branch);
            Some(oid.as_str())
        };
        if &self.head()? != base {
            return Err("selection_changed".into());
        }
        read(&mut cmd).map_err(|_| "switch_failed")?;
        let after = self.head()?;
        if after.branch.as_deref() != Some(branch) || after.oid.as_deref() != expected {
            return Err("selection_changed".into());
        }
        Ok(())
    }
}
