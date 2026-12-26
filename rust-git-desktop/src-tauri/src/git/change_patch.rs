use super::*;
use crate::workspace::Selected;

impl Repository {
    pub fn change_patch(&self, base: &Base, selection: &[Selected]) -> GitResult<String> {
        let snapshot = self.snapshot()?;
        if snapshot.blocked.as_deref() == Some("overlap") {
            return Err("overlap".into());
        }
        let changes = snapshot.selected_changes(base, selection)?;
        let mut staged = Vec::new();
        let mut working = Vec::new();
        let mut new_files = Vec::new();
        for change in changes {
            if let Some(old) = &change.original {
                self.checked_file(old)?;
            }
            if matches!(change.status.as_str(), "??" | ".R") {
                new_files.push(change.path.as_str());
            }
            // Match the commit panel's index-only view for MM and AM.
            if change.status == "??" || change.status.starts_with('.') {
                working.extend(change.paths());
            } else {
                staged.extend(change.paths());
            }
        }
        let mut patch = String::new();
        for (cached, paths) in [(true, staged), (false, working)] {
            if paths.is_empty() {
                continue;
            }
            self.check_filters(None, &(paths.join("\0") + "\0"))?;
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
                _index = self.intent_index(&mut cmd, new_files.iter().copied())?;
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
        read(
            worktree_command(&self.root)?
                .env("GIT_INDEX_FILE", index)
                .args(["stash", "push", "-m", "RustGit", "--"])
                .args(paths),
        )?;
        Ok(())
    }
}
