//! Workspaces are keyed by the canonical worktree root from Repository::discover.
//! Older databases also store directory IDs, which can change across reboots.

use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;
pub(crate) mod guards;
mod migration;
mod operations;
mod preferences;
pub use preferences::*;
mod state;
pub use operations::*;
pub use state::*;

const SCHEMA: &str = include_str!("../../../docs/workspace-v1.sql");
const STORAGE_ERROR: &str = "storage_unavailable";
const UNAVAILABLE: &str = "workspace_unavailable";
const CHANGED: &str = "workspace_changed";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub active_id: Option<String>,
    pub project_id: Option<String>,
    pub settings: Settings,
    pub workspaces: Vec<Workspace>,
    pub recency: Vec<String>,
    pub unbound: Vec<String>,
    pub pending_operations: std::collections::HashMap<String, String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Workspace {
    pub id: String,
    pub root: String,
    #[serde(rename = "lastBranch")]
    pub last_branch: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Relocation {
    pub id: String,
    pub old_root: String,
    pub new_root: String,
    pub existing_id: Option<String>,
}

pub struct Store {
    db: Connection,
    // Kept under the same mutex as the connection so reconnect swaps both at once.
    pub degraded_reason: Option<String>,
}

fn storage_error(_: rusqlite::Error) -> String {
    STORAGE_ERROR.to_owned()
}

impl Store {
    pub fn open(db_path: &Path) -> Result<Self, String> {
        let parent = db_path.parent().ok_or(STORAGE_ERROR)?;
        let mut builder = fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder
            .recursive(true)
            .create(parent)
            .map_err(|_| STORAGE_ERROR)?;
        let db = Connection::open(db_path).map_err(storage_error)?;
        Self::initialize(db, Some(db_path))
    }

    pub fn temporary() -> Result<Self, String> {
        Self::initialize(Connection::open_in_memory().map_err(storage_error)?, None)
    }

    fn initialize(mut db: Connection, path: Option<&Path>) -> Result<Self, String> {
        db.execute_batch("PRAGMA foreign_keys = ON;")
            .map_err(storage_error)?;
        migration::upgrade(&mut db, path)?;
        // Check write access and the required tables without altering stored state.
        db.execute_batch(
            "UPDATE workspace_state SET revision = revision WHERE 0;
             SELECT last_fetch_ms FROM workspace LIMIT 0;
             SELECT id FROM operation_log LIMIT 0;",
        )
        .map_err(storage_error)?;
        let store = Self {
            db,
            degraded_reason: None,
        };
        store.catalog()?;
        Ok(store)
    }

    pub fn last_fetch(&self, id: &str) -> Result<Option<i64>, String> {
        self.db
            .query_row(
                "SELECT last_fetch_ms FROM workspace WHERE id=?1",
                [id],
                |row| row.get(0),
            )
            .map_err(storage_error)
    }
    pub fn mark_fetched(&self, id: &str) -> Result<(), String> {
        let count = self
            .db
            .execute(
                "UPDATE workspace SET last_fetch_ms=?1 WHERE id=?2",
                params![state::now(), id],
            )
            .map_err(storage_error)?;
        if count != 1 {
            return Err(UNAVAILABLE.into());
        }
        Ok(())
    }

    pub fn frame(&self) -> Result<Option<crate::window::Frame>, String> {
        let raw: Option<String> = self
            .db
            .query_row(
                "SELECT json_extract(preferences_json,'$.window') FROM app_state WHERE singleton=1",
                [],
                |row| row.get(0),
            )
            .map_err(storage_error)?;
        Ok(raw.and_then(|s| serde_json::from_str(&s).ok()))
    }
    pub fn save_frame(&mut self, frame: crate::window::Frame) -> Result<(), String> {
        self.db.execute("UPDATE app_state SET preferences_json=json_set(preferences_json,'$.window',json(?1)) WHERE singleton=1",[state::encode(&frame)?]).map_err(storage_error)?;
        Ok(())
    }
    pub fn catalog(&self) -> Result<Catalog, String> {
        // Reading the directory must never contact all previously visited drives.
        let (active_id, project_id) = self
            .db
            .query_row(
                "SELECT active_workspace_id, json_extract(preferences_json,'$.projectId')
                 FROM app_state WHERE singleton = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .map_err(storage_error)?;
        let mut statement = self
            .db
            .prepare(
                "SELECT w.id, w.root_path,
                CASE WHEN json_valid(s.commit_json) THEN
                  CASE WHEN json_type(s.commit_json,'$.base.branch')='text'
                    THEN json_extract(s.commit_json,'$.base.branch')
                    WHEN json_type(s.commit_json,'$.base.oid')='text' THEN 'HEAD'
                  END
                END
              FROM workspace w LEFT JOIN workspace_state s ON s.workspace_id=w.id
              ORDER BY w.rowid DESC",
            )
            .map_err(storage_error)?;
        let workspaces = statement
            .query_map([], |row| {
                Ok(Workspace {
                    id: row.get(0)?,
                    root: row.get(1)?,
                    last_branch: row.get::<_, Option<String>>(2)?.filter(|b| {
                        !b.is_empty() && b.len() <= 4096 && !b.chars().any(char::is_control)
                    }),
                })
            })
            .map_err(storage_error)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(storage_error)?;
        let ids = |sql: &str| -> Result<Vec<String>, String> {
            self.db
                .prepare(sql)
                .map_err(storage_error)?
                .query_map([], |r| r.get(0))
                .map_err(storage_error)?
                .collect::<rusqlite::Result<_>>()
                .map_err(storage_error)
        };
        let pending_operations = self
            .db
            .prepare("SELECT workspace_id,id FROM operation_log WHERE outcome='pending'")
            .map_err(storage_error)?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(storage_error)?
            .collect::<rusqlite::Result<_>>()
            .map_err(storage_error)?;
        Ok(Catalog {
            active_id,
            project_id,
            recency: ids(
                "SELECT id FROM workspace WHERE root_key IS NOT NULL ORDER BY open_seq DESC",
            )?,
            unbound: ids("SELECT id FROM workspace WHERE root_key IS NULL")?,
            pending_operations,
            settings: self.settings()?,
            workspaces,
        })
    }

    pub fn group_state(&self, root: &str) -> Result<(Vec<ChangeList>, bool), String> {
        let Some(id) = matching_workspace(&self.db, root)? else {
            return Ok((vec![], false));
        };
        Ok((
            self.load(&id)?.view.change_lists,
            self.pending(&id)?.is_some(),
        ))
    }

    pub fn bind(&mut self, root: &Path, project_id: Option<&str>) -> Result<Workspace, String> {
        let root = root.to_str().ok_or(UNAVAILABLE)?;
        let settings = self.settings()?;
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        let sequence: i64 = tx
            .query_row(
                "SELECT coalesce(max(open_seq), 0) + 1 FROM workspace",
                [],
                |row| row.get(0),
            )
            .map_err(storage_error)?;

        let id = if let Some(id) = matching_workspace(&tx, root)? {
            // Do not let a malformed workspace become active or update recency.
            state::load_row(&tx, &id)?;
            tx.execute(
                "UPDATE workspace SET open_seq = ?1 WHERE id = ?2",
                params![sequence, id],
            )
            .map_err(storage_error)?;
            id
        } else {
            let id = Uuid::new_v4().to_string();
            // v1/v2 require a JSON object here. Existing values are left untouched.
            tx.execute(
                "INSERT INTO workspace(id, root_path, root_key, identity_json, open_seq)
                 VALUES (?1, ?2, ?2, '{}', ?3)",
                params![id, root, sequence],
            )
            .map_err(storage_error)?;
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis();
            tx.execute(
                "INSERT INTO workspace_state(workspace_id, saved_at_ms,view_json,commit_json) VALUES (?1, ?2,?3,?4)",
                params![id, now as i64,
                serde_json::json!({"showLeft":settings.left,"showRight":settings.right,"details":settings.details}).to_string(),
                serde_json::json!({"lastMode":settings.ai_profiles.global.default_mode}).to_string()],
            )
            .map_err(storage_error)?;
            id
        };
        // Reopening the last active child on startup keeps its enclosing project.
        tx.execute(
            "UPDATE app_state SET active_workspace_id = ?1,
             preferences_json = CASE
               WHEN ?2 IS NOT NULL THEN json_set(preferences_json,'$.projectId',?2)
               WHEN active_workspace_id = ?1 THEN preferences_json
               ELSE json_remove(preferences_json,'$.projectId')
             END WHERE singleton = 1",
            params![id, project_id],
        )
        .map_err(storage_error)?;
        tx.commit().map_err(storage_error)?;
        Ok(Workspace {
            id,
            root: root.to_owned(),
            last_branch: None,
        })
    }

    // Git may discover a parent if a nested repository loses its .git directory.
    pub fn verify(&self, id: &str, root: &Path) -> Result<(), String> {
        if matching_workspace(&self.db, root.to_str().ok_or(UNAVAILABLE)?)?.as_deref() != Some(id) {
            return Err(CHANGED.into());
        }
        Ok(())
    }

    pub fn locate(&self, id: &str, root: &Path) -> Result<Relocation, String> {
        location(&self.db, id, root)
    }

    /// Recheck the preview and preserve any independently registered destination.
    pub fn relocate(&mut self, expected: &Relocation, root: &Path) -> Result<String, String> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        let checked = location(&tx, &expected.id, root)?;
        if &checked != expected {
            return Err(CHANGED.into());
        }
        if let Some(existing) = checked.existing_id {
            return Ok(existing);
        }
        let rows = tx
            .execute(
                "UPDATE workspace SET root_key=?1,root_path=?1 WHERE id=?2 AND root_path=?3",
                params![checked.new_root, checked.id, checked.old_root],
            )
            .map_err(storage_error)?;
        if rows != 1 {
            return Err(CHANGED.into());
        }
        tx.commit().map_err(storage_error)?;
        Ok(checked.id)
    }
}

fn location(db: &Connection, id: &str, root: &Path) -> Result<Relocation, String> {
    let new_root = root.to_str().ok_or(UNAVAILABLE)?;
    let old_root = db
        .query_row("SELECT root_path FROM workspace WHERE id=?1", [id], |r| {
            r.get(0)
        })
        .optional()
        .map_err(storage_error)?
        .ok_or(UNAVAILABLE)?;
    let existing_id = matching_workspace(db, new_root)?.filter(|current| current != id);
    Ok(Relocation {
        id: id.to_owned(),
        old_root,
        new_root: new_root.to_owned(),
        existing_id,
    })
}

fn matching_workspace(db: &Connection, root: &str) -> Result<Option<String>, String> {
    let id: Option<String> = db
        .query_row(
            "SELECT id FROM workspace WHERE root_key = ?1",
            [root],
            |row| row.get(0),
        )
        .optional()
        .map_err(storage_error)?;
    if id.as_ref().is_some_and(|id| Uuid::parse_str(id).is_err()) {
        return Err("invalid_state".into());
    }
    Ok(id)
}

#[cfg(test)]
mod tests;
