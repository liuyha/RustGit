use super::*;
use serde::Serialize;
use std::collections::HashSet;

#[derive(Debug, Serialize)]
pub struct ProjectEntry {
    pub path: String,
    pub directory: bool,
    pub ignored: bool,
    pub link: bool,
}

impl Repository {
    pub fn project_directory(&self, path: &str) -> GitResult<PathBuf> {
        if path.is_empty() {
            return Ok(self.root.clone());
        }
        let mut full = self.checked_entry(path, true)?.ok_or("file_missing")?;
        if full.is_file() {
            full.pop();
        }
        Ok(full)
    }

    fn editable_project_entry(&self, path: &str) -> GitResult<PathBuf> {
        let full = self.checked_entry(path, true)?.ok_or("file_missing")?;
        if self.git_dir.starts_with(&full) || self.common.starts_with(&full) {
            return Err(INVALID.into());
        }
        // Neither enter a nested worktree nor move it along with an enclosing folder.
        for parent in full.ancestors().skip(1).take_while(|p| *p != self.root) {
            if parent.join(".git").try_exists().map_err(|_| INVALID)? {
                return Err("submodule".into());
            }
        }
        if full.is_dir() {
            for child in walkdir::WalkDir::new(&full).follow_root_links(false) {
                if child
                    .map_err(|_| INVALID)?
                    .file_name()
                    .eq_ignore_ascii_case(".git")
                {
                    return Err("submodule".into());
                }
            }
        }
        Ok(full)
    }

    pub fn rename_project_entry(&self, path: &str, name: &str) -> GitResult<String> {
        let prefix = &path[..path.rfind('/').map_or(0, |i| i + 1)];
        if !valid_name(name) || prefix.len() + name.len() > 4096 {
            return Err("invalid_project_name".into());
        }
        let from = self.editable_project_entry(path)?;
        renamore::rename_exclusive(&from, from.with_file_name(name)).map_err(
            |error| match error.kind() {
                std::io::ErrorKind::AlreadyExists => "project_entry_exists",
                std::io::ErrorKind::NotFound => "file_missing",
                _ => "project_rename_failed",
            },
        )?;
        Ok(format!("{prefix}{name}"))
    }

    pub fn trash_project_entry(&self, path: &str) -> GitResult<()> {
        Self::trash_entries(vec![self.editable_project_entry(path)?])
    }

    pub fn trash_changes(
        &self,
        base: &Base,
        selection: &[crate::workspace::Selected],
    ) -> GitResult<()> {
        let snapshot = self.snapshot()?;
        if let Some(reason) = snapshot.blocked {
            return Err(reason);
        }
        // A directory row represents only the files in this filtered group.
        let files = snapshot
            .selected_changes(base, selection)?
            .into_iter()
            .map(|change| {
                let full = self.editable_project_entry(&change.path)?;
                if !full.is_file() || change.index_only() {
                    return Err("whole_only".into());
                }
                Ok(full)
            })
            .collect::<GitResult<_>>()?;
        Self::trash_entries(files)
    }

    fn trash_entries(files: Vec<PathBuf>) -> GitResult<()> {
        #[cfg(target_os = "macos")]
        let result = {
            // Use the native API without requesting permission to control Finder.
            use trash::macos::{DeleteMethod, TrashContextExtMacos};
            let mut context = trash::TrashContext::new();
            context.set_delete_method(DeleteMethod::NsFileManager);
            context.delete_all(files)
        };
        #[cfg(not(target_os = "macos"))]
        let result = trash::delete_all(files);
        result.map_err(|_| "project_trash_failed".into())
    }

    /// List names for the project sidebar only. This does not expand the set of
    /// files that source previews, terminal commands or commits can read.
    pub fn project_entries(
        &self,
        expanded: Option<HashSet<String>>,
    ) -> GitResult<Vec<ProjectEntry>> {
        // Git collapses ignored directories, but lists individual ignored paths
        // beside tracked files and exceptions to ignore rules.
        let ignored = self.run(&[
            "ls-files",
            "--others",
            "--ignored",
            "--directory",
            "--exclude-standard",
            "-z",
        ])?;
        let ignored: HashSet<_> = ignored
            .split_terminator('\0')
            .map(|path| path.trim_end_matches('/'))
            .collect();
        let mut entries = Vec::new();
        let mut pending = vec![(String::new(), false)];
        while let Some((parent, inherited)) = pending.pop() {
            // Only descend from the root through real directory entries. The
            // expansion state from the webview is a filter, never a disk path.
            if expanded
                .as_ref()
                .is_some_and(|dirs| !dirs.contains(&parent))
            {
                continue;
            }
            let children = match fs::read_dir(self.root.join(&parent)) {
                Ok(children) => children,
                Err(_) if parent.is_empty() => return Err("workspace_unavailable".into()),
                Err(_) => continue,
            };
            for child in children.flatten() {
                let Ok(name) = child.file_name().into_string() else {
                    continue;
                };
                let path = if parent.is_empty() {
                    name
                } else {
                    format!("{parent}/{name}")
                };
                if !valid_path(&path) {
                    continue;
                }
                let Ok(kind) = child.file_type() else {
                    continue;
                };
                #[cfg(windows)]
                let link = match child.metadata() {
                    Ok(meta) => link(&meta),
                    Err(_) => continue,
                };
                #[cfg(not(windows))]
                let link = kind.is_symlink();
                let directory = kind.is_dir() && !link;
                let ignored = inherited || ignored.contains(path.as_str());
                if directory {
                    let full = child.path();
                    if full == self.git_dir || full == self.common {
                        continue;
                    }
                    pending.push((path.clone(), ignored));
                }
                entries.push(ProjectEntry {
                    path,
                    directory,
                    ignored,
                    link,
                });
            }
        }
        Ok(entries)
    }
}
