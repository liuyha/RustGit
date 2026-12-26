use super::*;
use crate::workspace::Selected;
use std::{
    collections::HashMap,
    io::{Seek, Write},
    process::Stdio,
};

impl Snapshot {
    pub(super) fn selected_changes(
        &self,
        base: &Base,
        selection: &[Selected],
    ) -> GitResult<Vec<&status::Change>> {
        if selection.is_empty() {
            return Err("no_selection".into());
        }
        if &self.base != base {
            return Err("selection_changed".into());
        }
        let mut indexed: HashMap<_, _> =
            self.changes.iter().map(|c| (c.path.as_str(), c)).collect();
        selection
            .iter()
            .map(|item| {
                indexed
                    .remove(item.path.as_str())
                    .filter(|c| c.fingerprint.as_ref() == Some(&item.fingerprint))
                    .ok_or_else(|| "selection_changed".into())
            })
            .collect()
    }
}

impl Repository {
    pub fn stage_changes(&self, base: &Base, selection: &[Selected]) -> GitResult<()> {
        let snapshot = self.snapshot()?;
        if let Some(reason) = snapshot.blocked {
            return Err(reason);
        }
        let changes = snapshot.selected_changes(base, selection)?;
        if changes
            .iter()
            .any(|c| !matches!(c.status.as_str(), "??" | ".M" | ".A" | ".D" | ".R"))
        {
            return Err("selection_changed".into());
        }
        command::check_policy(&self.root, &self.common, false)?;
        // Feed exact file names, including both ends of a move. Pathspecs can
        // also match tracked descendants when a file replaces a directory.
        let mut names = String::new();
        for path in changes.iter().flat_map(|c| c.paths()) {
            names.push_str(path);
            names.push('\0');
        }
        self.check_filters(None, &names)?;
        let mut input = tempfile::tempfile().map_err(|_| FAILED)?;
        input.write_all(names.as_bytes()).map_err(|_| FAILED)?;
        input.rewind().map_err(|_| FAILED)?;
        read(
            worktree_command(&self.root)?
                .args(["update-index", "--add", "--remove", "-z", "--stdin"])
                .stdin(Stdio::from(input)),
        )?;
        Ok(())
    }

    pub fn ignore_changes(
        &self,
        base: &Base,
        selection: &[Selected],
        directory: Option<&str>,
        local: bool,
    ) -> GitResult<()> {
        const WRITE_ERROR: &str = "ignore_write_failed";
        let snapshot = self.snapshot()?;
        if let Some(reason) = snapshot.blocked {
            return Err(reason);
        }
        let changes = snapshot.selected_changes(base, selection)?;
        if changes.iter().any(|c| c.status != "??") {
            return Err("selection_changed".into());
        }
        let paths = if let Some(dir) = directory {
            let prefix = format!("{dir}/");
            if changes.iter().any(|c| !c.path.starts_with(&prefix)) {
                return Err(INVALID.into());
            }
            vec![dir]
        } else {
            changes.iter().map(|c| c.path.as_str()).collect()
        };
        let target = if local {
            let info = self.common.join("info");
            fs::create_dir_all(&info).map_err(|_| WRITE_ERROR)?;
            if link(&fs::symlink_metadata(&info).map_err(|_| WRITE_ERROR)?) {
                return Err(INVALID.into());
            }
            info.join("exclude")
        } else {
            self.root.join(".gitignore")
        };
        let previous = match fs::symlink_metadata(&target) {
            Ok(meta) if !meta.is_file() || link(&meta) => return Err(INVALID.into()),
            Ok(meta) if meta.len() > FILE_LIMIT as u64 => return Err("tooLarge".into()),
            Ok(_) => fs::read(&target).map_err(|_| WRITE_ERROR)?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(_) => return Err(WRITE_ERROR.into()),
        };
        let newline = if previous.windows(2).any(|s| s == b"\r\n") {
            "\r\n"
        } else {
            "\n"
        };
        let mut rules = String::new();
        if !previous.is_empty() && !previous.ends_with(b"\n") {
            rules.push_str(newline);
        }
        for path in paths {
            if path.contains(['\r', '\n']) {
                return Err(INVALID.into());
            }
            rules.push('/');
            for c in path.chars() {
                if matches!(c, '*' | '?' | '[' | ']' | ' ') {
                    rules.push('\\');
                }
                rules.push(c);
            }
            if directory.is_some() {
                rules.push('/');
            }
            rules.push_str(newline);
        }
        File::options()
            .create(true)
            .append(true)
            .open(target)
            .and_then(|mut file| file.write_all(rules.as_bytes()))
            .map_err(|_| WRITE_ERROR.into())
    }
}
