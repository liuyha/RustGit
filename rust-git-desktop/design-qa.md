# RustGit 冲突编辑器验收记录

2026-12-26 · macOS arm64 · RustGit 桌面版 0.2.0

## 复现方式

参照本机 `/Applications/IntelliJ IDEA.app` 2026.3.2（Build 263.9005.84）。在深色主题下打开 [billing-demo](.test-output/merge-editor/billing-demo.zip)，从 **Git → 解决冲突… → src/OrderSummary.java → 手动解决** 进入合并窗口。IDEA 的列表、默认窗口、放大窗口和未处理提示均通过本机应用实机截图核对。版本和交互说明可查阅 [JetBrains 下载页](https://www.jetbrains.com/idea/download/?section=mac) 与 [冲突处理说明](https://www.jetbrains.com/help/idea/resolve-conflicts.html)。

分别解压一份样例供两个应用试用。当前分支为 `main`（`1553733`），来源为 `feature/billing`（`19a83a9`）。文件状态应为 `UU`。打开 RustGit 的 **解决冲突…**，双击文件。关闭“自动应用不冲突的更改”时，应有 2 个更改和 2 个冲突。第 4 行只改了左侧，第 8、20 行两边均有修改，第 30 行右侧多出一行。

下面的链接均为 RustGit 实测画面。项目内 PNG 与样例在本次本地验收的输出目录中，不纳入源码。IDEA 原始截图仅在核对时查看，没有随包分发。

![RustGit 三栏编辑器，默认深色窗口](.test-output/merge-editor/dark-reference-1000.png)

## 画面对照

IDEA 截图使用原始像素尺寸。Chrome 载入生产构建，连接测试用 Rust 后端和临时 Git 仓库，`deviceScaleFactor = 1`。下表 RustGit 的 CSS 像素与输出 PNG 像素一一对应，没有二次缩放。原生窗口另用 Tauri WKWebView 集成测试测量 CSS 坐标。

| 状态 | IDEA 实机像素 | RustGit 实现像素 | 核对结果 |
| --- | --- | --- | --- |
| 首次打开文件列表 | 914 × 508 | [914 × 508](.test-output/merge-editor/dark-reference-group.png) | 两个版本列各 160 px，分组行默认选中，左右各有接受按钮。[全窗口](.test-output/merge-editor/dark-reference-list.png) |
| 初始编辑器 | 1000 × 700 | [1000 × 700](.test-output/merge-editor/dark-reference-1000.png) | 标题高 30 px，工具栏从 y=31 开始，高 40 px。栏头占 29 px，正文从 y=100 至 650，底部高 50 px。 |
| 放大编辑器 | 1920 × 962 | [1920 × 962](.test-output/merge-editor/dark-reference-1920.png) | 正文高 812 px，三个行号区约从 x=547、648、1301 开始。第 30 行连接带从一行延展到两行。 |
| 尚未完成时应用 | 370 × 147 | [370 × 148](.test-output/merge-editor/dark-reference-warning.png) | [全窗口](.test-output/merge-editor/dark-reference-prompt.png)中提示两组待处理数量和暂存影响。截图高度相差 1 px。 |

**局部核对**　[工具栏](.test-output/merge-editor/dark-reference-toolbar.png)从导航开始，依次提供同步、折叠、批量接受、简单冲突处理、撤销和设置。[第 8 行](.test-output/merge-editor/dark-reference-line.png)的三栏分别为 `0.09`、`0.05`、`0.13`。标准宽度下行号区占 72 / 44 / 72 px，悬浮滚动条时起点为 x=240、341、688。第 4、8、20 行的按钮均从 y=166、254、518 开始。

**文字与颜色**　macOS 界面使用 Inter 和苹方，标题 13 px、字重 600，控件以 12 至 13 px 为主。代码默认 JetBrains Mono 13 px、行高 22 px，中文使用系统回退字体。长标题单行省略，窄屏分支名和详情分行。深色编辑区为 `#1e1f22`，标题栏为 `#191a1c`。蓝、红褐、绿和灰区分修改、冲突、插入和删除，行内用更深的高亮补充范围。工具栏采用应用现有的矢量图标，按实际尺寸检查描边、清晰度和对齐。未使用截屏作为界面背景。

**其他尺寸**　[深色 1360 × 820](.test-output/merge-editor/dark-reference-1360.png) · [浅色 1360 × 820](.test-output/merge-editor/light-reference-1360.png) · [最小窗口 480 × 500](.test-output/merge-editor/dark-reference-480.png) · [英文窄屏换行](.test-output/merge-editor/english-wrap.png)。窄屏保留中栏行号和两侧操作，工具栏缩短标签。提交操作始终可达。

## 发现与复验

| 级别 | 发现 | 修复与证据 |
| --- | --- | --- |
| P1 | 旧界面分段编辑，中栏不能连续修改整份文件，单侧更改直接消失在结果中 | 改为只读双侧与可编辑的完整祖先文本。对照[初始状态](.test-output/merge-editor/dark-reference-1000.png)、[应用不冲突更改](.test-output/merge-editor/dark-reference-applied.png)、[处理一个冲突](.test-output/merge-editor/dark-reference-first.png)。 |
| P1 | 文件列表看不出双方修改状态，草稿和已暂存文件难以区分 | 改用分组表格，保留[进度](.test-output/merge-editor/dark-reference-progress.png)和[待暂存标识](.test-output/merge-editor/edit-merge-drafts.png)。两个文件批量确认前工作区及 Git 三阶段索引均保持原样。 |
| P1 | 合并连续输入的撤销操作会使后续区块偏移 | 还原整个输入组起始时的区块快照。用 `tests/diff.test.mjs` 验证撤销、重做与继续接受后续块的结果。 |
| P2 | 弹窗缩放时行间连接偏移，长行号被截断 | 固定编辑器开场布局，按列宽和位数计算行号区。[跳转至第 163 行](.test-output/merge-editor/edit-merge-scrolled.png)可核对同步滚动和三位数行号。 |
| P2 | 原生滚动条宽 11 px 时左栏按钮遮住行号 8 px | 根据滚动区域实测宽度调整横向偏移。WKWebView 中第 8 行按钮从 x=256 移至 245，数字前间距变为 3 px。[常驻滚动条下的第 163 行](.test-output/merge-editor/classic-merge-scrolled.png)也通过了按钮与数字边界断言。 |
| P2 | 搜索时按 Esc 可能退出编辑器 | 优先关闭搜索面板。通过 `tests/conflicts.flow.mjs` 复验搜索、Esc、F7、右键处理与保存进度。 |

## 交互与数据

- 通过方向键、回车和双击打开冲突。验证逐侧接受或忽略、按指定顺序保留双方、保留手改、重置、比较、查找、自动换行、折叠、跳转与同步滚动。
- “保存并关闭”在本窗口保留草稿。重开同一版本恢复进度。“应用更改”写回并暂存，未完成时先确认。自动应用开关默认关闭，保存在 SQLite。
- 在 macOS 原生 WKWebView 的 1000 × 700 和 480 × 500 窗口里用样例副本完成合并。两个窗口均核对了正文、提交的两个父节点和干净的 Git 工作区。独立的浏览器流程也覆盖分支比较、快进、智能合并、撤销冲突解决及中止恢复。
- Chrome 验收记录中未出现页面异常或控制台错误。54 项前端测试通过。Apple Git 2.39.5、Git 2.56.0 各通过 81 项 Rust 测试，采用串行执行。类型检查、生产构建、Clippy、格式检查和安装包解压签名校验通过。

## 验收范围

本次覆盖的场景中未发现遗留的 P0、P1 或 P2 问题。P3 差异包括 macOS 窗口装饰、字体抗锯齿和工具栏图标的细节。RustGit 使用语法高亮，不提供 IDEA 的项目级语义分析。Windows 与 Linux 原生窗口未经实机验证。

final result: passed
