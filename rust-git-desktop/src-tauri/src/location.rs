use crate::git::{GitResult, Repository};
use std::path::PathBuf;

#[derive(Debug, PartialEq)]
pub enum Location {
    Folder(PathBuf),
    Web(String),
}

// Only open the known worktree or a current remote. The displayed address
// identifies the user's selection, never an arbitrary launcher argument.
pub fn resolve(repo: &Repository, remote: Option<&str>, url: &str) -> GitResult<Location> {
    let Some(name) = remote else {
        if repo.root.to_str() != Some(url) {
            return Err("location_changed".into());
        }
        return Ok(Location::Folder(repo.root.clone()));
    };
    let address = repo
        .remote_addresses()?
        .into_iter()
        .find(|r| r.name == name && r.url.as_deref() == Some(url))
        .ok_or("location_changed")?;
    if let Some(page) = address.web_url {
        return Ok(Location::Web(page));
    }
    let path = dunce::canonicalize(repo.root.join(url)).map_err(|_| "location_unavailable")?;
    if !path.is_dir() {
        return Err("location_unavailable".into());
    }
    Ok(Location::Folder(path))
}

impl Location {
    pub fn open(self) -> GitResult<()> {
        match self {
            Self::Web(page) => open::that_detached(page),
            // A directory can also be an application bundle on macOS.
            #[cfg(target_os = "macos")]
            Self::Folder(path) => open::with(path, "Finder"),
            #[cfg(not(target_os = "macos"))]
            Self::Folder(path) => open::that_detached(path),
        }
        .map_err(|_| "location_open_failed".into())
    }
}
