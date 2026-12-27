use super::*;
use crate::workspace::Selected;
use std::{
    io::{Seek, Write},
    process::Stdio,
};

impl Repository {
    pub fn change_patch(&self, base: &Base, selection: &[Selected]) -> GitResult<String> {
        let snapshot = self.snapshot()?;
        if snapshot.blocked.as_deref() == Some("overlap") {
            return Err("overlap".into());
        }
        let changes = snapshot.selected_changes(base, selection)?;
        for old in changes.iter().filter_map(|c| c.original.as_deref()) {
            self.checked_file(old)?;
        }
        let paths = changes.iter().flat_map(|c| c.paths()).collect::<Vec<_>>();
        self.check_filters(None, &(paths.join("\0") + "\0"))?;
        let (staged, working): (Vec<_>, Vec<_>) = changes.into_iter().partition(|c| c.use_index());
        let mut patch = String::new();
        for (cached, changes) in [(true, staged), (false, working)] {
            // Keep both names of a rename in the same diff.
            for batch in path_batches(&changes, |c| {
                c.path.len() + c.original.as_ref().map_or(0, |p| p.len() + 3)
            }) {
                let paths = batch.iter().flat_map(|c| c.paths());
                let new_files = batch
                    .iter()
                    .filter(|c| matches!(c.status.as_str(), "??" | ".R"))
                    .map(|c| c.path.as_str())
                    .collect::<Vec<_>>();
                let mut cmd = worktree_command(&self.root)?;
                cmd.arg("diff").args(status::DIFF).args([
                    "--binary",
                    "--find-renames",
                    "--src-prefix=a/",
                    "--dst-prefix=b/",
                ]);
                let _index;
                if cached {
                    cmd.arg("--cached");
                } else if !new_files.is_empty() {
                    _index = self.intent_index(&mut cmd, new_files)?;
                }
                if let Some(oid) = &base.oid {
                    cmd.arg(oid);
                }
                patch.push_str(&output(
                    cmd.arg("--").args(paths),
                    PATCH_LIMIT - patch.len(),
                    false,
                )?);
            }
        }
        Ok(patch)
    }

    pub fn shelve_changes(&self, base: &Base, selection: &[Selected]) -> GitResult<()> {
        let snapshot = self.snapshot()?;
        if let Some(reason) = snapshot.blocked {
            return Err(reason);
        }
        let oid = base.oid.as_deref().ok_or("no_commits")?;
        let changes = snapshot.selected_changes(base, selection)?;
        if changes
            .iter()
            .any(|c| !matches!(c.status.as_str(), ".M" | ".D"))
        {
            return Err("shelve_unavailable".into());
        }
        command::check_policy(&self.root, &self.common, false)?;
        let paths: Vec<_> = changes.iter().map(|c| c.path.as_str()).collect();
        let names = paths.join("\0") + "\0";
        self.check_filters(None, &names)?;
        self.check_filters(Some(oid), &names)?;
        // A path-limited stash still records unrelated staged changes in its
        // index parent. Use HEAD as its private index and leave the real one alone.
        let temp = tempfile::tempdir().map_err(|_| FAILED)?;
        let index = temp.path().join("index");
        read(
            self.git()
                .env("GIT_INDEX_FILE", &index)
                .args(["read-tree", oid]),
        )?;
        let mut input = tempfile::tempfile_in(temp.path()).map_err(|_| FAILED)?;
        input.write_all(names.as_bytes()).map_err(|_| FAILED)?;
        input.rewind().map_err(|_| FAILED)?;
        read(
            worktree_command(&self.root)?
                .env("GIT_INDEX_FILE", index)
                .args([
                    "stash",
                    "push",
                    "-m",
                    "RustGit",
                    "--pathspec-from-file=-",
                    "--pathspec-file-nul",
                ])
                .stdin(Stdio::from(input)),
        )?;
        Ok(())
    }
}
