//! The in-process queue handles concurrent UI commands. OS file locks also
//! protect the same repository when another RustGit process is open. Empty
//! lock files can be reused and the kernel releases locks on process exit.
use super::*;
use std::fs::TryLockError;
use std::fs::{File, OpenOptions};

fn acquire(path: &Path, shared: bool) -> Result<File, String> {
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(path)
        .map_err(|_| STORAGE_ERROR)?;
    let result = if shared {
        file.try_lock_shared()
    } else {
        file.try_lock()
    };
    result.map_err(|e| match e {
        TryLockError::WouldBlock => "repository_busy",
        TryLockError::Error(_) => STORAGE_ERROR,
    })?;
    Ok(file)
}

fn directory(db: &Path) -> Result<std::path::PathBuf, String> {
    let prefix =
        dunce::canonicalize(db.parent().ok_or(STORAGE_ERROR)?).map_err(|_| STORAGE_ERROR)?;
    let locks = prefix.join("locks");
    fs::create_dir_all(&locks).map_err(|_| STORAGE_ERROR)?;
    if dunce::canonicalize(&locks).map_err(|_| STORAGE_ERROR)? != locks {
        return Err(STORAGE_ERROR.into());
    }
    Ok(locks)
}

pub(crate) fn catalog(db: &Path) -> Result<File, String> {
    acquire(&directory(db)?.join("catalog.lock"), false)
}

pub(crate) fn repository(db: &Path, common: &Path) -> Result<(File, File), String> {
    let dir = directory(db)?;
    let profile = acquire(&dir.join("catalog.lock"), true)?;
    // Linked worktrees share the canonical Git common directory.
    let name = blake3::hash(common.as_os_str().as_encoded_bytes()).to_hex();
    let repo = acquire(&dir.join(format!("{name}.lock")), false)?;
    Ok((profile, repo))
}
