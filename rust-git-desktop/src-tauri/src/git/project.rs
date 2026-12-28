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
    // A gitlink need not have a .gitmodules entry. Independent repositories
    // can also be ignored by the enclosing worktree, so look for both forms
    // of .git on disk, without descending into Git metadata or linked folders.
    pub fn nested_paths(&self) -> Vec<String> {
        let mut paths = Vec::new();
        let mut entries = walkdir::WalkDir::new(&self.root)
            .min_depth(1)
            .follow_root_links(false)
            .into_iter();
        while let Some(entry) = entries.next() {
            let Ok(entry) = entry else { continue };
            let marker = entry.file_name().eq_ignore_ascii_case(".git");
            #[cfg(windows)]
            if entry.file_type().is_dir() && entry.metadata().is_ok_and(|meta| link(&meta)) {
                entries.skip_current_dir();
                continue;
            }
            if entry.file_type().is_dir()
                && (marker || entry.path() == self.git_dir || entry.path() == self.common)
            {
                entries.skip_current_dir();
            }
            if !marker || entry.depth() == 1 || entry.file_type().is_symlink() {
                continue;
            }
            let relative = entry.path().strip_prefix(&self.root).unwrap();
            if let Some(path) = relative.parent().and_then(Path::to_str) {
                paths.push(path.replace(std::path::MAIN_SEPARATOR, "/"));
            }
        }
        paths.sort_unstable();
        paths.dedup();
        paths
    }

    pub fn worktree(&self, path: &str) -> GitResult<Self> {
        if path.is_empty() {
            return Ok(self.clone());
        }
        let full = self
            .checked_entry(path, true)?
            .ok_or("workspace_unavailable")?;
        let marker = fs::symlink_metadata(full.join(".git")).map_err(|_| "not_repository")?;
        if link(&marker) {
            return Err(INVALID.into());
        }
        // Normal folder opening may resolve to an ancestor. A group must
        // never fall back to the parent if the selected repository is gone.
        let repo = Self::discover(&full)?;
        if repo.root != full {
            return Err("workspace_changed".into());
        }
        Ok(repo)
    }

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

    fn check_project_ancestors(&self, full: &Path) -> GitResult<()> {
        for parent in full.ancestors().skip(1).take_while(|p| *p != self.root) {
            if parent.join(".git").try_exists().map_err(|_| INVALID)? {
                return Err("submodule".into());
            }
        }
        Ok(())
    }

    fn editable_project_entry(&self, path: &str) -> GitResult<PathBuf> {
        let full = self.checked_entry(path, true)?.ok_or("file_missing")?;
        if self.git_dir.starts_with(&full) || self.common.starts_with(&full) {
            return Err(INVALID.into());
        }
        self.check_project_ancestors(&full)?;
        // Moving an enclosing folder would also move any nested worktrees.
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

    pub fn create_project_entry(
        &self,
        path: &str,
        name: &str,
        directory: bool,
    ) -> GitResult<String> {
        if !valid_name(name) || (!path.is_empty() && path.len() + 1 + name.len() > 4096) {
            return Err("invalid_project_name".into());
        }
        let (target, relative) = if path.is_empty() {
            (self.root.join(name), name.to_owned())
        } else {
            let parent = self.checked_entry(path, true)?.ok_or("file_missing")?;
            if !parent.is_dir() {
                return Err(INVALID.into());
            }
            (parent.join(name), format!("{path}/{name}"))
        };
        self.check_project_ancestors(&target)?;
        if directory {
            fs::create_dir(target)
        } else {
            File::create_new(target).map(drop)
        }
        .map_err(|error| match error.kind() {
            std::io::ErrorKind::AlreadyExists => "project_entry_exists",
            std::io::ErrorKind::NotFound => "file_missing",
            _ => "project_create_failed",
        })?;
        Ok(relative)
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
        compact: bool,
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
            let collapsed = expanded
                .as_ref()
                .is_some_and(|dirs| !dirs.contains(&parent));
            if collapsed && (!compact || parent.is_empty()) {
                continue;
            }
            let children = match fs::read_dir(self.root.join(&parent)) {
                Ok(children) => children,
                Err(_) if parent.is_empty() => return Err("workspace_unavailable".into()),
                Err(_) => continue,
            };
            let mut children = children.flatten();
            while let Some(child) = children.next() {
                // A collapsed compact row only needs its sole subfolder.
                // Stop at the second entry even in large ignored directories.
                if collapsed && children.next().is_some() {
                    break;
                }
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
                if collapsed && !directory {
                    break;
                }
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
