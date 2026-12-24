-- RustGit v1 → v2。由 Rust 在备份完成后的 IMMEDIATE 事务内执行。
-- 最近抓取时间与编辑版本分开保存，避免更新时间使已打开的草稿失效。
ALTER TABLE workspace ADD COLUMN last_fetch_ms INTEGER CHECK (last_fetch_ms >= 0);

-- 按当前分支和 HEAD 查找上次推送结果，避免读取整份操作记录。
CREATE INDEX workspace_push_history ON operation_log (
  workspace_id,
  json_extract(basis_json, '$.base.branch'),
  json_extract(basis_json, '$.base.oid'),
  started_at_ms DESC
) WHERE kind = 'push';

PRAGMA user_version = 2;
