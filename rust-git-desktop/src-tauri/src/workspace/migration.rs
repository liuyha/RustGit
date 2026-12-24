//! Upgrades are serialized by SQLite, including the interval spent copying
//! the old database. Never overwrite a backup, even after a failed attempt.
use super::*;
use rusqlite::OpenFlags;

const V2: &str = include_str!("../../../../docs/workspace-v2.sql");
const UPGRADE_FAILED: &str = "storage_migration";

fn version(db: &Connection) -> Result<i64, String> {
    db.pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(storage_error)
}

fn backup(path: &Path) -> Result<(), String> {
    let parent = path.parent().ok_or(UPGRADE_FAILED)?;
    let folder = parent.join("backups");
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .recursive(true)
        .create(&folder)
        .map_err(|_| UPGRADE_FAILED)?;
    let expected = dunce::canonicalize(parent)
        .map_err(|_| UPGRADE_FAILED)?
        .join("backups");
    if dunce::canonicalize(&folder).map_err(|_| UPGRADE_FAILED)? != expected {
        return Err(UPGRADE_FAILED.into());
    }
    let scratch = tempfile::NamedTempFile::new_in(&folder)
        .map_err(|_| UPGRADE_FAILED)?
        .into_temp_path();
    // Another connection holds BEGIN IMMEDIATE. Read the committed snapshot
    // with SQLite's backup API so pages still in WAL are included as well.
    let read = |file: &Path| {
        Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|_| UPGRADE_FAILED)
    };
    read(path)?
        .backup(rusqlite::MAIN_DB, &scratch, None)
        .map_err(|_| UPGRADE_FAILED)?;
    {
        let copy = Connection::open_with_flags(&scratch, OpenFlags::SQLITE_OPEN_READ_WRITE)
            .map_err(|_| UPGRADE_FAILED)?;
        // Store a self-contained file. Do not leave WAL sidecars behind
        // under a temporary name when the snapshot is promoted.
        let journal: String = copy
            .query_row("PRAGMA journal_mode=DELETE", [], |row| row.get(0))
            .map_err(|_| UPGRADE_FAILED)?;
        if journal != "delete" {
            return Err(UPGRADE_FAILED.into());
        }
        let check: String = copy
            .query_row("PRAGMA quick_check", [], |row| row.get(0))
            .map_err(|_| UPGRADE_FAILED)?;
        if version(&copy)? != 1 || check != "ok" {
            return Err(UPGRADE_FAILED.into());
        }
    }
    let destination = folder.join(format!(
        "rust-git-v1-{}-{}.sqlite3",
        state::now(),
        Uuid::new_v4()
    ));
    scratch
        .persist_noclobber(destination)
        .map_err(|_| UPGRADE_FAILED)?;
    Ok(())
}

pub(super) fn upgrade(db: &mut Connection, path: Option<&Path>) -> Result<(), String> {
    let fresh = match version(db)? {
        0 => {
            let non_empty: bool = db
                .query_row("SELECT EXISTS(SELECT 1 FROM sqlite_schema)", [], |row| {
                    row.get(0)
                })
                .map_err(storage_error)?;
            if non_empty {
                return Err("storage_incompatible".into());
            }
            db.execute_batch(SCHEMA).map_err(storage_error)?;
            true
        }
        1 => false,
        2 => return Ok(()),
        _ => return Err("storage_incompatible".into()),
    };
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(storage_error)?;
    match version(&tx)? {
        2 => return Ok(()), // A second process already finished the upgrade.
        1 => {}
        _ => return Err("storage_incompatible".into()),
    }
    if !fresh {
        backup(path.ok_or(UPGRADE_FAILED)?)?;
    }
    tx.execute_batch(V2).map_err(|_| UPGRADE_FAILED)?;
    if version(&tx)? != 2 {
        return Err(UPGRADE_FAILED.into());
    }
    tx.commit().map_err(|_| UPGRADE_FAILED.into())
}
