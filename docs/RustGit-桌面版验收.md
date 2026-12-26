# RustGit 桌面版验收清单

适用于 0.2.0 桌面版。参照[产品设计第 01、07、09 节](RustGit-产品设计文档.md)及[工作空间设计第 6 节](RustGit-工作空间持久化设计.md)。实际提交号、作者、时间、上游和文件内容来自 Git。原型里的固定提交号、模拟全屏和重置演示数据只在浏览器原型中验证。

## 如何复验

以下命令在 Windows 项目根目录执行。第二行适用于本机 D 盘的工具链，其他环境可参阅[桌面版构建说明](../rust-git-desktop/README.md)。

```powershell
cd rust-git-desktop
. .\scripts\windows-env.ps1
npm ci
npm run typecheck
npm test
npm run test:rust
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets --all-features -- -D warnings
npm run test:desktop
npm run package:windows
```

[桌面测试入口](../rust-git-desktop/tests/run-desktop.mjs)逐组启动带 `e2e` 特性的调试应用。使用临时用户目录、独立 SQLite、隔离的 WebView2 数据和临时 Git 仓库。远端为本地裸仓库。智能体使用[模拟 CLI](../rust-git-desktop/tests/mock_agent.rs)和本机临时 HTTP 服务。不要把自己的工作树、密钥或远端地址填入测试脚本。

- `npm run test:desktop` 先构建，再运行全部窗口流程。构建后可用 `node tests/desktop.e2e.mjs delivery` 复验单组，省略组名运行主流程。
- 截图保存在 `rust-git-desktop/.test-output/`，失败时优先检查 `failure.png` 和对应终端输出。测试关闭后临时工作树会被清理。
- 打包脚本检查版本、x64 架构、发布版调试入口和压缩包内文件哈希。可用 `Get-FileHash -Algorithm SHA256 .\src-tauri\target\release\RustGit-windows-x64.zip` 与同目录的 `.zip.sha256` 文件对照。

## 第 01 节的样本列表交付

[delivery](../rust-git-desktop/tests/delivery.flow.mjs) 在独立的 `develop` 分支重建 5 个已修改文件和 2 个未跟踪文件。用系统 Git 读取 HEAD、文件清单和远端引用核对实际结果。

| 步骤 | 核对点 |
| --- | --- |
| 打开仓库、查看 `review.ts` 全文和工作区差异 | 默认勾选 5 项，新增 26 行、删除 7 行。查看差异不改变勾选。 |
| 取消 `.env.test`、`package.json`，选择 `SampleList.tsx` | 4 项，新增 42 行、删除 4 行。跨目录包含页面、样式、接口、组件。智能体实际输入排除未选路径和配置内容。 |
| 取消首次提交确认 | HEAD、草稿和勾选保持原值。 |
| 仅本地提交，随后确认推送 | 只有 4 个源码文件进入一条提交，推送前远端仍为原提交。推送后 `git status -sb` 剩下修改的 `.env.test`、`package.json` 与未跟踪的 `.openidea/.gitignore`，待推数归零。 |
| 另开一份工作树选择 6 项 | 新增 46 行、删除 7 行。生成后直接显示 3 个批次及空白说明，悬停查看分组理由。底部唯一按钮为「一键生成提交说明」。各批的统计和补丁分开，依次为源码 4 项、环境 1 项、依赖 1 项。 |
| 模拟错误和重试 | 漏分、重复和混入未选路径都会被拒绝。生成第 2 批说明失败时停止发送，重开计划后第 1 批结果仍在。暂缓第 3 批，只补齐第 2 批。重新启用第 3 批后只补齐该批。随后暂缓环境配置，让第 2 个启用批次的操作记录写入失败。检查远端未推进，重试后第 1 批仍只出现一次，最后单独确认推送。 |

建议对照 `delivery.png`、`delivery-result.png`、`delivery-groups.png`、`interrupted-messages.png` 和 `delivery-batches.png`。两批计划在生成说明前、生成中和完成后的界面分别见 `plan-empty.png`、`plan-progress.png` 和 `plan-filled.png`。模拟客户端暂停在第 2 批时，第 1 批说明应已回填，此时底部只有「取消生成」。取消后第 1 批说明保留，重试只请求第 2 批。

## 第 09 节的工作台与提交模式

| 测试入口 | 重点验收 |
| --- | --- |
| [主流程](../rust-git-desktop/tests/desktop.e2e.mjs) | F10、方向键、970 / 969 / 599 px 布局、分支筛选与检出、日志和差异、源码查找、终端补全和历史、切仓及重启。克隆、抓取、快进拉取、移动仓库、文件监听和外部切换。模拟 CLI 取消、超时、失败、直接回填和可选预览。验证生成图标晃动遵循系统减少动态效果设置。 |
| [history](../rust-git-desktop/tests/history.flow.mjs) | 超过 300 条记录时定位 HEAD，向前和向后翻页，组合筛选不局限于当前页，从选中历史提交检出新分支。 |
| [layout](../rust-git-desktop/tests/layout.flow.mjs) | 在中英文、不同窗口与字号下检查工具栏溢出、按钮遮挡和日志可见行数。验证抽屉焦点、分隔条键盘操作、筛选范围、终端字号及长路径下的输入空间。 |
| [change-list](../rust-git-desktop/tests/change-list.flow.mjs) | 1,005 个变更中跨屏勾选、折叠分组、键盘进入列表，按路径批量勾选后再单独取消一项，核对剩余勾选和暂存区。 |
| [performance](../rust-git-desktop/tests/performance.flow.mjs) | 加载 616 条历史、展开含 1,500 个文件的目录并打开 1,400 行差异。验证列表渲染数量、翻页位置与首尾键，并记录四种场景的草稿输入耗时。见[评测方法与数据](RustGit-体验与性能评测.md)。 |
| [file-history](../rust-git-desktop/tests/file-history.flow.mjs) | 打开文件时显示该文件的最近提交。右键开启、隐藏逐行追溯，区分不同作者、未提交行和未跟踪文件。检查窄窗口、关闭行号、查找及全选源码，确认工作树和暂存状态保持不变。 |
| [modes](../rust-git-desktop/tests/modes.flow.mjs) | 在三个独立仓库选择相同的 6 个文件。普通及聚合各写入 1 条，聚合保留手改的 3 条明细。拆出接口后单批输入为 3 项、+36 / −2，建议预览仍为 4 项、+42 / −4。合并回原批，取消预览，再执行 3 批，确认父子顺序和文件范围。 |
| [advanced](../rust-git-desktop/tests/advanced.flow.mjs) | 普通与聚合直接回填，智能分批列表在启用批次均有标题后才显示两个提交按钮，清空标题恢复一键生成。检查空选择、回滚和撤销、单批重新生成与取消、合并及调序、签署行、只改说明的修订、已有及拟推记录、部分代码块、仅提交暂存版本、失败后只重推。 |
| [settings](../rust-git-desktop/tests/settings.flow.mjs) | 搜索与单页撤销、跨页校验、应用与取消、代理排除、客户端与提示词库、删除引用、工作树独立配置和恢复继承。 |
| [preferences](../rust-git-desktop/tests/preferences.flow.mjs) | 手动与跟随系统语言、模拟语言变化、布局恢复、修订草稿、缺失引用的重新选择和 macOS 标题栏预览。 |
| [http](../rust-git-desktop/tests/http.flow.mjs) | 手动预览不发请求，直接生成时实际请求与预览一致。验证凭据不落库、超限处理、拒绝重定向。 |

## 工作空间与异常中断

| 场景 | 验证方式 |
| --- | --- |
| 切仓、重新打开、工作树隔离 | [recovery](../rust-git-desktop/tests/recovery.flow.mjs) 关闭并重启进程，核对同仓库的关联工作树、大小写路径复用、11 个仓库和最近 10 项、空选择、标签、终端仅恢复面板。 |
| 内容变了但行数不变、分支或目录被替换 | 检查失效选择和计划、丢失的活动文件、新工作树与旧草稿的隔离、重新定位以及只清除应用记录。 |
| 从 v1 升级、故障后重连 | [resilience](../rust-git-desktop/tests/resilience.flow.mjs) 检查独立备份、迁移失败回滚、保留高版本数据库、临时浏览和重试。另有 [SQLite 测试](../rust-git-desktop/src-tauri/src/workspace/tests.rs) 覆盖含 WAL 的备份、损坏记录隔离、修订冲突与操作记录。 |
| 在 Git 已成功、SQLite 尚未写回时强制退出 | 重启后核对提交对象，找回剩余批次和手写说明。停在推送确认框退出时不执行推送。若远端已更新但结果未知，须主动核对，不自动重推，普通移除操作被拦截。 |
| 保护用户索引及历史 | [Git 集成测试](../rust-git-desktop/src-tauri/src/git/tests.rs) 验证共享 Git 目录的线程与进程锁、首次提交和首次推送、暂存重命名、权限、混合暂存、修订时全部父提交、回滚后外部编辑、过期确认和分叉保护。 |

## macOS 工作台与推送核对

在 macOS 原生窗口中检查屏幕顶部的系统菜单栏。激活 RustGit 后应依次显示 **RustGit、文件、编辑、视图、Git、窗口、帮助**，窗口内不重复显示。切换界面语言后核对菜单标题。用 `⌘O` 打开仓库，从「视图」开关面板并检查勾选状态。在日志、源码中分别按 `⌘F`，确认焦点进入对应搜索框。从「Git」打开推送核对框后，确认「文件 → 打开…」已禁用。取消后编辑提交草稿，按 `⌘Q` 退出并重启，确认草稿恢复。

1. 在临时仓库打开工作台，切换浅色、深色、标准密度和紧凑密度。确认标题栏只有一组原生窗口按钮。对照 1120 和 1119 px 两种宽度，确认侧边工具栏收起后仍能切换面板、打开终端和查看通知。
2. 准备本地裸远端，用有上游的分支和未发布的分支各打开一次推送弹窗。前者对照 `git log @{upstream}..HEAD`，后者对照 `git log HEAD`。核对提交号、提交说明、用户和本地日期时间，每条都占一行。确认首次发布提示和目标分支可见。
3. 使用含正文、长标题和长作者名的记录，缩到 480 × 500 px。检查四列不重叠，点击或按 `Enter` 展开详情。大列表用 `Home` 和 `End` 核对首尾。取消后检查远端不变，再确认推送并比对两端提交号及跟踪关系。

## 适用范围

- 自动化窗口套件使用 Windows x64 与 WebView2。macOS 的工作台和推送流程另在 Apple 芯片的 Tauri / WebKit 窗口中验证。Linux 原生构建、Apple 开发者签名与公证未验证。
- HTTP 适配在回环地址上验证协议。本机 CLI 参数及输入通过替身验证。没有向公网发送源码。真实账号、服务端模型、认证、SSH 和企业代理需要在目标环境单独联调。
- 拉取只允许干净工作树上的快进。推送需明确确认。分批以整文件为单位，普通和聚合模式可对符合条件的未暂存文本选择代码块。依赖提醒基于本地静态检查。受限终端不执行系统 Shell。
- 数据库与备份中的草稿为明文。升级旧数据库时先校验备份，启动时不会自动续跑智能体、终端或推送。
