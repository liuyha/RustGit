import type { Text } from './locale'

const reasons: Record<string, [string, string]> = {
  ignore_write_failed: [
    '无法写入忽略规则，请检查文件权限。',
    'Cannot write ignore rules. Check file permissions.',
  ],
  patch_write_failed: ['无法保存补丁，请检查文件权限。', 'Cannot save patch. Check file permissions.'],
  shelve_unavailable: [
    '仅可搁置已跟踪文件的未暂存修改或删除。',
    'Only unstaged modifications and deletions of tracked files can be shelved.',
  ],
  invalid_settings: [
    '设置格式无效，请检查客户端、提示词、代理和目录。',
    'Check clients, templates, proxy and repository directory.',
  ],
  whole_only: [
    '回滚需要选择完整文件。请在差异页选中全部代码块。',
    'Choose all hunks to restore entire files.',
  ],
  restore_recovery: [
    '有文件在回滚期间被外部修改，请检查同级 .rustgit-restore- 目录内的 previous 备份。',
    'Concurrent edits detected. Inspect previous in the adjacent .rustgit-restore- recovery folder.',
  ],
  invalid_hunks: [
    '代码块已变化或无法单独提交，请刷新并重新选择。',
    'The selected hunks changed or cannot be applied independently. Refresh and reselect.',
  ],
  invalid_amend: [
    '无法修订当前提交，请检查分支、HEAD 和提交模式。',
    'Check the branch, HEAD and commit mode before amending.',
  ],
  gitUnavailable: ['找不到 Git，请检查 PATH。', 'Git could not be found on PATH.'],
  git_startup: [
    'Git 进程无法初始化，请稍后刷新并检查运行权限。',
    'Git could not start. Refresh in a moment and check execution permissions.',
  ],
  not_repository: [
    '此目录不在 Git 工作树中。请选择仓库或其子目录。',
    'Choose a Git working tree or a folder inside it.',
  ],
  workspace_unavailable: [
    '目录不可用。请检查路径和访问权限。',
    'The folder is unavailable. Check its path and permissions.',
  ],
  workspace_changed: [
    '仓库根路径与工作空间记录不匹配。请检查路径后重试。',
    'The repository root does not match the workspace record. Check the path and retry.',
  ],
  location_mismatch: [
    '所选目录是仓库的子目录。请选择仓库根目录。',
    'Select the repository root instead of a subfolder.',
  ],
  location_changed: [
    '仓库地址已变化，请刷新后重试。',
    'The repository address changed. Refresh and retry.',
  ],
  location_unavailable: ['仓库目录不存在或无法访问。', 'Repository folder not found or inaccessible.'],
  clipboard_unavailable: ['无法复制到剪贴板。', 'Could not copy to clipboard.'],
  location_open_failed: [
    '无法打开仓库地址，请复制地址后手动打开。',
    'Could not open this location. Copy the address to open it manually.',
  ],
  storage_unavailable: [
    '工作空间数据库不可写。请检查目录权限。',
    'The workspace database is not writable. Check folder permissions.',
  ],
  storage_migration: [
    '数据库备份或升级失败，原数据已保留。请检查存储空间和 backups 目录权限。',
    'Backup or upgrade failed. The original data was preserved. Check free space and permissions for the backups folder.',
  ],
  fetch_metadata: [
    '已抓取上游，但无法保存抓取时间。本地分支未更新。',
    'Fetched upstream, but the timestamp could not be saved. The local branch was left unchanged.',
  ],
  storage_incompatible: [
    '无法使用这个版本的数据库，原文件已保留。',
    'Unsupported database version. The original file was preserved.',
  ],
  invalid_state: [
    '工作空间数据无效，已保留原记录。',
    'Invalid workspace data. The original record was preserved.',
  ],
  revision_conflict: [
    '另一窗口已修改工作空间。请先复制草稿，再重新载入。',
    'This workspace changed in another window. Copy the draft before reloading.',
  ],
  selection_changed: [
    '分支或所选内容已变化。请刷新后重新核对。',
    'The branch or selected changes have changed. Refresh and review again.',
  ],
  invalid_path: [
    '路径不可用。请选择工作树内的普通文件或目录，避开符号链接。',
    'Choose a regular file or directory inside this worktree. Links cannot be opened.',
  ],
  invalid_project_name: [
    '请输入有效的新名称，不能包含路径分隔符或使用 .git。',
    'Enter a valid name without path separators. The name .git is reserved.',
  ],
  project_entry_exists: [
    '当前目录已有同名文件或文件夹，请换一个名称。',
    'A file or folder with this name already exists. Choose a different name.',
  ],
  project_create_failed: [
    '无法创建，请检查名称和目录写入权限。',
    'Could not create this item. Check the name and folder permissions.',
  ],
  project_rename_failed: [
    '无法重命名，请检查名称、文件占用和目录权限。',
    'Could not rename this item. Check its name, permissions and whether it is in use.',
  ],
  project_trash_failed: [
    '无法移入系统回收站，请检查访问权限以及该磁盘是否支持回收站。',
    'Could not move this item to the trash. Check permissions and whether this volume supports trash.',
  ],
  directory_exists: [
    '无法创建目录，请检查同名目录或权限。',
    'Cannot create this folder. Check for an existing folder or missing permissions.',
  ],
  invalid_regex: ['正则表达式无效', 'Invalid regular expression'],
  unknown_revision: ['版本不存在或缩写不唯一。', 'Unknown or ambiguous revision.'],
  invalid_tag: ['标记名无效或已存在，请换一个名称。', 'The tag name is invalid or already in use.'],
  not_on_branch: ['所选提交不在当前分支上。', 'The selected commit is not on the current branch.'],
  nonlinear_history: [
    '只能改写当前分支上连续的提交。请选择合并点之后的记录，或先切换到对应分支。',
    'Select a linear range on the current branch after the last merge, or switch to the corresponding branch.',
  ],
  invalid_rebase: [
    '变基计划无效。请检查提交顺序和要合并的记录。',
    'Invalid rebase plan. Check the order and the commits to combine.',
  ],
  replay_conflict: [
    '应用提交时发生冲突。分支、暂存区和工作区均未改变。',
    'The patch conflicts with the target. The branch, index and working tree are unchanged.',
  ],
  empty_revision: ['应用后没有变化，未创建提交。', 'No changes to apply. No commit was created.'],
  staged_revision: [
    '暂存区有其他更改，请先提交或取消暂存。',
    'Commit or unstage existing staged changes first.',
  ],
  revision_obstructed: [
    '本地文件会被覆盖或无法更新，请先检查工作区。',
    'Local files would be overwritten or could not be updated. Check the working tree first.',
  ],
  invalid_ref: [
    '分支名无效、已被占用或引用已失效。',
    'Invalid or duplicate branch name, or the reference no longer exists.',
  ],
  switch_failed: [
    '无法切换分支。请确认改动不会被覆盖，且分支未被其他工作树占用。',
    'Cannot switch. Check local edits and whether another worktree uses this branch.',
  ],
  file_missing: [
    '文件已移除或内容发生变化，请刷新。',
    'This file changed or was removed. Refresh to continue.',
  ],
  binary: ['此文件为二进制文件。', 'This is a binary file.'],
  blame_too_large: [
    '文件超过 10 万行或注解数据过大，无法显示 Git 追溯注解。',
    'This file exceeds 100,000 lines or its Git annotations are too large to display.',
  ],
  invalidEncoding: ['无法按 UTF-8 读取此内容。', 'This content is not valid UTF-8.'],
  tooLarge: [
    '内容超过预览上限。单个文件支持 2 MiB，补丁支持 4 MiB。',
    'Preview limit exceeded. Files up to 2 MiB and patches up to 4 MiB are supported.',
  ],
  conflict: ['请先解决 Git 冲突。', 'Resolve Git conflicts first.'],
  diff_read_only: [
    '此项仅可比较，请在 Git 中核对文件类型或模式。',
    'Read-only difference. Check the file type and mode in Git.',
  ],
  apply_diff_failed: [
    '无法应用这段差异。请重新比较，检查工作区文件和换行符。',
    'Cannot apply this change. Compare again and check the working file and line endings.',
  ],
  not_conflicted: ['冲突状态已变化，请刷新仓库。', 'Conflict state changed. Refresh the repository.'],
  conflict_markers: [
    '结果仍含冲突标记，请清除后再应用。',
    'Remove the remaining conflict markers before applying.',
  ],
  cannot_reopen: [
    '无法重开此冲突，请先检查未暂存的编辑和删除状态。',
    'Cannot reopen this conflict. Check unstaged edits and deletions.',
  ],
  no_merge: ['当前没有可继续的合并，请刷新仓库。', 'No merge in progress. Refresh the repository.'],
  unrelated: [
    '两个版本没有共同祖先。合并独立历史需要单独勾选确认。',
    'No common ancestor. Enable unrelated histories explicitly to merge.',
  ],
  not_fast_forward: [
    '两个分支已分叉，无法仅快进。请选择其他合并方式。',
    'These branches have diverged. Choose another merge mode.',
  ],
  dirty_merge: [
    '请先处理本地改动，或启用智能合并以临时储藏未暂存的改动。',
    'Commit your changes or use smart merge to temporarily stash unstaged edits.',
  ],
  staged_merge: [
    '暂存区已有内容，请先提交或整理暂存区。',
    'The index has staged changes. Commit or unstage them before merging.',
  ],
  merge_preview_failed: [
    '无法计算合并结果。请检查仓库状态和 Git 版本，需要 Git 2.38 或更新版本。',
    'Cannot preview the merge. Check the repository and use Git 2.38 or newer.',
  ],
  merge_failed: [
    '合并未完成。请检查未跟踪文件、忽略文件及仓库状态后重试。',
    'Merge failed. Check for untracked or ignored files that may be overwritten.',
  ],
  abort_failed: [
    '中止合并失败，请检查合并期间的本地修改。',
    'Could not abort. Check edits made during the merge.',
  ],
  merge_obstructed: [
    '目标路径已被本地文件或目录占用。请先备份并移开，再重新预览。',
    'Local files or directories occupy target paths. Move them to a safe location and preview again.',
  ],
  merge_commit_failed: [
    '无法创建合并提交。请检查 Git 作者设置和暂存区后继续。',
    'Cannot create the merge commit. Check your Git identity and the index before continuing.',
  ],
  partial: [
    '此文件同时有暂存和未暂存改动。请先在 Git 中整理暂存范围。',
    'This file has both staged and unstaged changes. Review it in Git first.',
  ],
  overlap: [
    '变更路径重叠，可能涉及文件与目录互换。请先用 Git 处理这些路径。',
    'These paths overlap, possibly because a file replaced a directory or vice versa. Resolve them in Git first.',
  ],
  detached: [
    '当前处于分离 HEAD，请先切换或新建分支。',
    'Detached HEAD. Switch to a branch or create one first.',
  ],
  in_progress: ['请先完成正在进行的 Git 操作。', 'Finish the current Git operation first.'],
  submodule: ['请单独处理子模块。', 'Manage submodules separately.'],
  filter: [
    '文件需要 Git 过滤器，请使用原有 Git 流程处理。',
    'A selected file requires a Git filter. Use your existing Git workflow.',
  ],
  signed_push: [
    '此仓库配置了签名推送，请使用原有 Git 签名流程。',
    'This repository uses signed pushes. Use your existing Git signing workflow.',
  ],
  signing: [
    '此操作涉及签名，请使用原有 Git 签名流程。',
    'This operation involves signatures. Use your Git signing workflow.',
  ],
  hooks: [
    '仓库配置了钩子或自定义命令，请使用原有 Git 流程。',
    'This repository has hooks or custom commands. Use your existing Git workflow.',
  ],
  repository_busy: [
    '另一窗口正在写入此仓库。请等操作结束后再试。',
    'Another RustGit window is writing to this repository. Try again when it finishes.',
  ],
  index_locked: [
    '索引已锁定，请先检查其他 Git 操作。',
    'The index is locked. Check other Git operations first.',
  ],
  index_recovery: [
    '分支已更新，索引写回失败。新索引保留在 index.lock，请先核对暂存区。',
    'Branch updated. The prepared index is in index.lock. Inspect the index before proceeding.',
  ],
  invalid_message: [
    '请填写提交消息首行。每条消息最多 64 KiB，不能包含空字符。',
    'Each commit message needs a title on the first line, at most 64 KiB and no NUL characters.',
  ],
  identity_missing: [
    '未配置提交身份，请先在 Git 中设置用户名和邮箱。',
    'Set your Git author name and email before committing.',
  ],
  no_selection: ['请选择至少一个文件。', 'Select at least one file.'],
  tray_amend: ['请先在提交面板取消修订。', 'Turn off Amend in the Commit panel first.'],
  amend_published: [
    '原提交已推送。修订会改写历史，请先单独核对本地修订。',
    'HEAD is already published. Review the local amendment separately before rewriting history.',
  ],
  upstream_not_set: [
    '已推送，未能设置跟踪分支。请在 Git 中核对上游，无需再次推送。',
    'Pushed, but tracking could not be set. Check the upstream in Git. No repeat push is needed.',
  ],
  no_remote: ['尚未配置远端', 'No remote configured'],
  no_upstream: [
    '没有明确的推送或抓取目标。请在 Git 中配置远端和上游分支。',
    'Set and fetch an upstream tracking branch in Git first.',
  ],
  no_commits: ['此分支还没有提交。', 'This branch has no commits yet.'],
  diverged: [
    '本地没有包含上游的全部提交，请先同步。',
    'Your branch is behind or has diverged. Synchronize it first.',
  ],
  remote_changed: ['远端与预览不一致。请重新抓取并核对。', 'The remote changed. Fetch and review again.'],
  invalid_remote: [
    '需要单一且不含凭据的 HTTPS、SSH 或本地远端。',
    'Choose a single HTTPS, SSH or local remote without embedded credentials.',
  ],
  dirty_pull: [
    '拉取前请先处理工作区、暂存区和未跟踪文件。仍可单独抓取。',
    'Resolve local, staged and untracked files before pulling. Fetch is still available.',
  ],
  pull_diverged: [
    '已抓取。分支已分叉，请比较差异后选择合并方式。',
    'Fetched. Branches have diverged. Compare the changes and choose a merge strategy.',
  ],
  pull_failed: [
    '已抓取，无法安全快进。请检查本地文件和 Git 配置。',
    'Fetched. Fast-forward failed. Check local files and Git configuration.',
  ],
  up_to_date: ['没有待推送提交。', 'Nothing to push.'],
  network: [
    '无法核对远端，请检查连接、凭据和访问权限。',
    'Could not verify the remote. Check connectivity and credentials.',
  ],
  push_unknown: ['推送结果待核对，本地提交已保留。', 'Push outcome unknown. Local commits are safe.'],
  operation_pending: ['请先核对上次操作结果。', 'Check the previous operation before proceeding.'],
  stale_plan: [
    '文件或分支已变化，请重新分组。',
    'Changes or branch differ from the plan. Regroup the files.',
  ],
  expired: ['预览已失效，请重新核对。', 'The preview expired. Review again.'],
  agent_missing: [
    '未找到所选客户端。请在「设置 → AI → LLM 客户端」中核对配置，本机 CLI 可填写程序的绝对路径。',
    'Client not found. Check Settings → AI → LLM Clients. For a local CLI, enter the absolute path to the executable.',
  ],
  agent_key: [
    '未读取到配置的密钥环境变量。请检查变量名。',
    'The configured key environment variable is not set.',
  ],
  agent_insecure: [
    '仅允许向 HTTPS 或本机回环地址发送密钥。',
    'Use HTTPS or loopback to send an access key.',
  ],
  agent_auth: [
    '服务拒绝访问，请核对密钥引用和模型权限。',
    'Check the API key reference and access to this model.',
  ],
  agent_busy: ['服务请求受限，请稍后重试。', 'The service is rate-limited. Try later.'],
  agent_unsupported: [
    '本机客户端支持 codex 或 claude 的可执行文件。',
    'Select a native codex or claude executable.',
  ],
  agent_failed: [
    '生成失败。请检查客户端登录状态，原草稿已保留。',
    'Generation failed. Check your client sign-in. Your draft is unchanged.',
  ],
  agent_cancelled: ['已取消生成，保留原草稿。', 'Generation cancelled. Draft preserved.'],
  agent_timeout: ['生成超时，保留原草稿。', 'Generation timed out. Draft preserved.'],
  agent_plan: ['生成的分组无效，保留原计划。', 'Invalid grouping. The previous plan was kept.'],
  agent_response_limit: [
    '智能体返回内容过长，原草稿已保留。请缩短输出后重试。',
    'The agent response was too long. Your draft is unchanged. Request a shorter response and try again.',
  ],
  agent_limit: ['输入超过 192 KiB，请减少勾选的文件。', 'Input exceeds 192 KiB. Select fewer files.'],
  state_busy: ['操作正在执行，请稍后重试。', 'An operation is running. Try again shortly.'],
}
export function explain(t: Text, reason: unknown) {
  const stash = /^stash_recovery:([0-9a-f]{40,64})$/.exec(String(reason))
  if (stash)
    return (
      t(
        '中止失败，临时储藏尚未恢复。请保留储藏提交号 ',
        'Abort failed. Keep this autostash commit ID for recovery ',
      ) + stash[1]
    )
  const pair = reasons[String(reason)]
  return pair
    ? t(...pair)
    : t('Git 操作失败。请刷新并检查仓库状态。', 'Git operation failed. Refresh and check the repository.')
}
