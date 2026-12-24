-- RustGit 桌面版工作空间设计稿。仅在空库初始化时执行，后续版本使用迁移。
-- 每条连接都要在事务外启用外键。
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

CREATE TABLE workspace (
  id            TEXT PRIMARY KEY,
  root_path     TEXT NOT NULL,
  root_key      TEXT UNIQUE,  -- 解除绑定后为 NULL，保留原路径供重新定位
  identity_json TEXT NOT NULL CHECK (json_valid(identity_json) AND json_type(identity_json) = 'object'),
  open_seq      INTEGER NOT NULL UNIQUE CHECK (open_seq > 0),
  config_json   TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config_json) AND json_type(config_json) = 'object')
) STRICT;

CREATE TABLE app_state (
  singleton           INTEGER PRIMARY KEY CHECK (singleton = 1),
  active_workspace_id TEXT REFERENCES workspace(id) ON DELETE SET NULL,
  preferences_json    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(preferences_json) AND json_type(preferences_json) = 'object')
) STRICT;

INSERT INTO app_state (singleton) VALUES (1);

CREATE TABLE workspace_state (
  workspace_id TEXT PRIMARY KEY REFERENCES workspace(id) ON DELETE CASCADE,
  revision     INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  saved_at_ms  INTEGER NOT NULL,
  view_json    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(view_json) AND json_type(view_json) = 'object'),
  commit_json  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(commit_json) AND json_type(commit_json) = 'object')
) STRICT;

-- 每次本地提交（含每一批）和推送各记一行。pending 只供核对，绝不作为任务队列。
CREATE TABLE operation_log (
  id            TEXT PRIMARY KEY,
  workspace_id  TEXT NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
  started_at_ms INTEGER NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('commit', 'amend', 'batch', 'push')),
  batch_id      TEXT,
  basis_json    TEXT NOT NULL CHECK (json_valid(basis_json) AND json_type(basis_json) = 'object'),
  outcome       TEXT NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending', 'succeeded', 'not_applied')),
  result_oid    TEXT,
  CHECK ((kind = 'batch') = (batch_id IS NOT NULL)),
  CHECK (outcome <> 'succeeded' OR kind = 'push' OR result_oid IS NOT NULL)
) STRICT;

CREATE UNIQUE INDEX one_pending_operation ON operation_log(workspace_id) WHERE outcome = 'pending';
CREATE INDEX workspace_operations ON operation_log(workspace_id, started_at_ms DESC);

-- 避免普通的移除操作连带清除尚未核对的提交或推送。
CREATE TRIGGER protect_pending_operation
BEFORE DELETE ON workspace
WHEN EXISTS (
  SELECT 1 FROM operation_log WHERE workspace_id = OLD.id AND outcome = 'pending'
)
BEGIN
  SELECT RAISE(ABORT, 'workspace_has_pending_operation');
END;

PRAGMA user_version = 1;
COMMIT;
