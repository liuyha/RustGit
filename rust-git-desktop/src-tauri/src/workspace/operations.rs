//! A pending row records an interrupted operation, never a queue to replay.
use super::{
    state::{encode, ensure_idle, now, save_row, CONFLICT},
    *,
};
use crate::git::Base;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Basis {
    Commit {
        base: Base,
        expected: String,
        batch: Option<String>,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        amend: bool,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        tray: bool,
    },
    Push {
        base: Base,
        remote: String,
        target: String,
        previous: String,
        endpoint: String,
    },
}

#[derive(Debug, Clone, Serialize)]
pub struct Pending {
    pub id: String,
    pub basis: Basis,
}

impl Store {
    pub fn retry_push(&self, id: &str, base: &Base) -> Result<bool, String> {
        let row:Option<String>=self.db.query_row(
            "SELECT outcome FROM operation_log WHERE workspace_id=?1 AND kind='push' AND json_extract(basis_json,'$.base.branch') IS ?2 AND json_extract(basis_json,'$.base.oid') IS ?3 ORDER BY started_at_ms DESC,rowid DESC LIMIT 1",
            params![id,base.branch,base.oid],|r|r.get(0)
        ).optional().map_err(storage_error)?;
        Ok(row.as_deref() == Some("not_applied"))
    }

    pub fn pending(&self, id: &str) -> Result<Option<Pending>, String> {
        let row: Option<(String,String)> = self.db.query_row(
            "SELECT id, basis_json FROM operation_log WHERE workspace_id=?1 AND outcome='pending'",
            [id], |r| Ok((r.get(0)?, r.get(1)?)),
        ).optional().map_err(storage_error)?;
        row.map(|(id, json)| {
            Ok(Pending {
                id,
                basis: serde_json::from_str(&json).map_err(|_| "invalid_state")?,
            })
        })
        .transpose()
    }

    pub fn begin(&mut self, id: &str, revision: u64, basis: Basis) -> Result<Pending, String> {
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        ensure_idle(&tx, id)?;
        let current: u64 = tx
            .query_row(
                "SELECT revision FROM workspace_state WHERE workspace_id=?1",
                [id],
                |r| r.get(0),
            )
            .map_err(storage_error)?;
        if current != revision {
            return Err(CONFLICT.into());
        }
        let operation = Uuid::new_v4().to_string();
        let (kind, batch) = match &basis {
            Basis::Commit {
                batch: Some(batch), ..
            } => ("batch", Some(batch.as_str())),
            Basis::Commit { amend: true, .. } => ("amend", None),
            Basis::Commit { .. } => ("commit", None),
            Basis::Push { .. } => ("push", None),
        };
        tx.execute(
            "INSERT INTO operation_log (id, workspace_id, started_at_ms, kind, batch_id, basis_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![operation, id, now(), kind, batch, encode(&basis)?],
        ).map_err(storage_error)?;
        tx.commit().map_err(storage_error)?;
        Ok(Pending {
            id: operation,
            basis,
        })
    }

    pub fn finish(&mut self, id: &str, pending: &Pending, applied: bool) -> Result<(), String> {
        let mut saved = self.load(id)?;
        let settings = self.settings()?;
        let profile = settings.profile(id);
        let tx = self
            .db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(storage_error)?;
        let mut result = None;
        if applied {
            if let Basis::Commit {
                base,
                expected,
                batch,
                amend,
                tray,
            } = &pending.basis
            {
                result = Some(expected);
                if saved.commit.base.as_ref() != Some(base) {
                    return Err(CONFLICT.into());
                }
                let next = Base {
                    branch: base.branch.clone(),
                    oid: Some(expected.clone()),
                };
                let prep = &mut saved.commit;
                prep.base = Some(next.clone());
                if let Some(batch) = batch {
                    let plan = prep.plan.as_mut().ok_or(CONFLICT)?;
                    let index = plan
                        .batches
                        .iter()
                        .position(|b| b.id == *batch)
                        .ok_or(CONFLICT)?;
                    let done = plan.batches.remove(index);
                    plan.selection.retain(|f| !done.paths.contains(&f.path));
                    plan.base = next;
                    prep.selection = Some(plan.selection.clone());
                    if !plan.batches.iter().any(|b| b.enabled) {
                        prep.selection = Some(vec![]);
                        prep.plan = None;
                    }
                } else {
                    prep.selection = Some(vec![]);
                    prep.plan = None;
                    prep.hunks.clear();
                    if *amend {
                        prep.amend_draft = None;
                    } else {
                        prep.draft.clear();
                    }
                }
                if prep.plan.is_none() && !profile.remember_mode {
                    prep.last_mode = profile.default_mode.clone();
                }
                if !tray {
                    saved.view.active_file = None;
                    saved.view.details = true;
                    saved.view.terminal = "hidden".into();
                }
                save_row(&tx, id, &saved)?;
            }
        }
        let outcome = if applied { "succeeded" } else { "not_applied" };
        let rows = tx
            .execute(
                "UPDATE operation_log SET outcome=?1, result_oid=?2
             WHERE id=?3 AND workspace_id=?4 AND outcome='pending' AND basis_json=?5",
                params![outcome, result, pending.id, id, encode(&pending.basis)?],
            )
            .map_err(storage_error)?;
        if rows != 1 {
            return Err(CONFLICT.into());
        }
        tx.commit().map_err(storage_error)
    }
}
