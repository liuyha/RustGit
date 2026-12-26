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
