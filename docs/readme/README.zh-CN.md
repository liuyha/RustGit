<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>一个基于 Rust 开发的 Git 桌面客户端</strong>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a><br>
  <a href="README.id.md">Bahasa&nbsp;Indonesia</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.pt-BR.md">Português&nbsp;(Brasil)</a> ·
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#一站式-git-管理">一站式 Git 管理</a> ·
  <a href="#ai-驱动提交">AI 驱动提交</a> ·
  <a href="#快速上手"><strong>快速上手</strong></a>
</p>

## 一站式 Git 管理

在一个窗口里管理多个仓库。左侧选分支，中间看提交历史和代码差异，右侧勾选文件、准备提交。RustGit 按工作树根路径恢复打开的文件、提交草稿和分批计划。在原路径重新克隆仓库也会沿用已有记录。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-zh-dark.png">
  <img src="images/workbench-zh.png" alt="RustGit 工作台。左侧选中 search 分支，中间显示提交图和文件变更，右侧勾选了 7 个文件中的 5 个。">
</picture>

- **后台运行**　关闭窗口后，RustGit 继续运行。在 macOS 菜单栏或 Windows 系统托盘中选择 **显示主窗口** 可恢复窗口，选择 **退出 RustGit** 可结束应用。
- **管理仓库**　新建、克隆或打开仓库。系统状态栏菜单列出最近使用的 5 个仓库。
- **处理嵌套仓库**　在标题栏的分支菜单中展开仓库，查看本地和远端分支。提交面板按仓库分组，每次只为选中的仓库生成提交消息、提交或推送。各仓库分别保留草稿和勾选。
- **阅读文件**　代码使用 IntelliJ IDEA 风格的语法高亮。Markdown 默认显示渲染后的正文，左侧目录可收起。选择「源码 + 查看」可对照原文和渲染结果。
- **追溯代码**　按作者、日期或路径筛选提交，右键日志记录，可复制修订号、创建补丁、浏览历史版本、与本地比较或跳转到父子提交。
- **管理分支**　从历史提交新建分支或标记，优选、还原提交或发起交互式变基。合并前可预览改动，在三栏编辑器中解决冲突。
- **选择改动**　勾选文件不会改变 Git 暂存区。标有「仅暂存」的文件只提交已暂存的内容，后续修改留在工作区。
- **本地提交**　核对文件和提交消息后，点击 **提交** 或按 `⌘Enter` / `Ctrl+Enter` 即可直接提交。成功提醒会显示文件数和消息首行。点击 **编辑提交消息…** 或在日志中选中记录后按 `F2` 可改写消息。改写历史会产生新的提交号。
- **查看通知**　点击铃铛，通知会在仓库信息所在的侧栏打开。可拖动分隔条调整宽度，窄窗口下显示在日志下方。
- **核对推送**　展开待推送的提交，检查远端和目标分支。推送失败后，本地提交仍然保留，可以单独重试推送。要保留较新的本地提交，在日志中右键目标提交，选择 **推送此前所有提交…**。

## AI 驱动提交

接入 [Codex CLI、Claude Code 或 Ollama 等客户端](#ai-与隐私)，让 AI 根据勾选的差异生成提交消息，或先按改动目的规划分批提交。在提交面板中，可以编辑分组和消息，再直接提交到本地。

在系统状态栏展开目标仓库，选择 **提交** 或 **提交并推送**，即使已有草稿，也会按该仓库的勾选重新生成提交消息并自动提交到本地。从 **其他模式 → 聚合模式** 执行时，总标题和分项说明会写入同一条提交。这些操作在后台执行，不唤起窗口，也不切换当前仓库。重新打开状态栏菜单可查看进度、取消生成或查看结果。

先在菜单中核对远端、目标分支和已有待推送提交。**点击「提交并推送」即确认推送新提交和列出的全部已有提交**，不会再弹窗。选择 **仅推送已有提交** 可直接推送列表中的记录。主窗口仍保留推送复核。

你给搜索结果加了键盘导航，顺手更新了版本号和发布说明。工作区里的 **7 个文件** 该怎么提交？

| 模式 | 本例的提交结果 |
| --- | --- |
| [普通模式](#普通模式) | 只提交 5 个功能文件，发版改动留在工作区。 |
| [聚合模式](#聚合模式) | 7 个文件合成 1 条提交，正文分两项说明。 |
| [智能分批模式](#智能分批模式) | 功能和发版分成 2 条提交，可分别审查、回退。 |

### 普通模式

只勾选键盘导航相关的 5 个文件，点击 **生成提交消息**。默认的「约定式提交」模板会生成一行标题。核对文件和差异、编辑标题后，点击 **提交**。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-zh-dark.png">
  <img src="images/commit-normal-zh.png" alt="RustGit 完整窗口，右下角高亮普通模式。已选 5 个文件，生成的标题为「💥 feat(search): 支持用上下方向键切换并高亮搜索结果」。">
</picture>

### 聚合模式

勾选全部 7 个文件，切换到 **聚合模式**，点击 **生成提交消息**。AI 用一个总标题概括改动，再在正文中分别说明键盘导航和 1.4.0 发版准备。点击 **提交** 后，Git 历史中只增加一条提交。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-zh-dark.png">
  <img src="images/commit-aggregate-zh.png" alt="RustGit 完整窗口，右下角高亮聚合模式。已选 7 个文件，生成的总标题为「为搜索结果添加键盘导航并准备 1.4.0 发布」，正文分别列出搜索功能和版本更新。">
</picture>

> 普通模式和聚合模式都支持按代码块提交。如果一个文本文件中有多处独立的未暂存改动，可以在差异视图中只勾选需要的部分。

### 智能分批模式

在系统状态栏展开目标仓库，选择 **其他模式 → 智能分批模式 → 生成提交计划** 可在后台生成并保存分组。完成后选择 **查看提交计划…** 可打开计划编辑。选择 **一键分批提交** 会按该仓库的勾选重新生成计划和各批消息，全部就绪后在后台按顺序提交到本地，不会推送。

#### 第一步，生成提交计划

勾选全部 7 个文件，切换到 **智能分批模式**，点击 **生成提交计划**。AI 按整文件分组，把功能代码、测试和文档放在第 1 批，把版本号和发布说明放在第 2 批。先核对分组和顺序，下一步再生成右侧的提交消息。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-zh-dark.png">
  <img src="images/commit-plan-zh.png" alt="RustGit 完整窗口，智能分批模式的提交计划左侧高亮两组文件。第 1 批包含键盘导航相关的 5 个文件，第 2 批包含 package.json 和 CHANGELOG.md。">
</picture>

图中 RustGit 提醒检查 `package.json`。这个文件只改了版本号，可以和 `CHANGELOG.md` 一起留到发版时提交。如果它还引入了新功能需要的依赖，可以把它拖到第 1 批，或合并两个批次。

#### 第二步，逐批生成提交消息

点击 **一键生成提交消息**。RustGit 按顺序为已勾选且缺少标题的批次生成消息，每次只发送该批文件的差异。你可以单独编辑或重新生成其中一条消息。如果生成中断，已完成的消息会保留，再次点击即可补齐剩余批次。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-zh-dark.png">
  <img src="images/commit-messages-zh.png" alt="RustGit 完整窗口，提交计划右侧高亮两条生成的消息。第 1 批是「💥 feat(search): 支持用上下方向键切换并高亮搜索结果」，第 2 批是「🏰 chore(release): 将版本号升至 1.4.0 并补充发布说明」。">
</picture>

- **两批一起提交**　核对各批文件和消息，点击 **提交 2 批**，Git 历史中会按顺序新增两条提交。
- **今天提交功能，周五再发版**　取消勾选第 2 批，点击 **提交 1 批**。`package.json` 和 `CHANGELOG.md` 的改动会留在工作区。

## 快速上手

使用[桌面版](#桌面版)操作本地仓库，或先在[浏览器原型](#浏览器原型)中用示例数据体验分批提交。

安装 Git、Node.js 22.13+ 和 npm，然后克隆仓库。如果已有源码，直接进入项目根目录，选择一种启动方式即可。

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### 桌面版

支持搭载 Apple 芯片的 Mac 和 Windows x64。安装 Rust 稳定版，并按 [Tauri 2 环境准备指南](https://v2.tauri.app/start/prerequisites/) 配置系统依赖。Windows 还需要 WebView2。

在项目根目录运行以下命令。

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

桌面版会执行真实的 Git 操作。首次体验建议打开测试仓库，按 `⌘K`（macOS）或 `Ctrl+K`（Windows）定位到提交面板。可以直接手写提交消息，也可以先[配置提交助手](#ai-与隐私)。

连按两次 `Shift` 打开**随处搜索**，可查找文件、符号、文本、Git 历史和操作。按 `Tab` 切换类别，按 `Enter` 打开选中的结果或执行操作。

在 **设置 → 外观与行为 → 外观与布局 → 界面语言** 中，可选简体中文、英文或跟随系统。AI 的输出语言可以单独设置。

拉取前需要保持工作树干净，且只支持快进合并。RustGit 不会强制推送。[查看 Git 操作与保护](../../rust-git-desktop/README.md#git-操作与保护)

### 浏览器原型

原型使用内存中的示例仓库，按文件路径模拟分组和提交消息。无需安装 Rust 或配置 AI，也不会执行真实的 Git 命令、访问远端仓库或调用模型。

在项目根目录运行以下命令。

```sh
cd rust-git-prototype
npm ci
npm run dev
```

打开 Vite 输出的本地地址，试着暂缓一批改动。

1. 在示例仓库 `iccs-admin-web` 中保留默认勾选的 5 个文件，再勾选 `SampleList.tsx`。
2. 选择 **智能分批模式 → 生成提交计划**，核对原型生成的 3 个批次和对应消息。
3. 取消勾选 `.env.test` 所在的批次，点击 **提交 2 批**。日志会新增两条提交，`.env.test` 和 `.openidea/.gitignore` 留在工作区。

刷新页面即可重置示例。要离线体验，在 `rust-git-prototype/` 中运行 `npm run build`，再打开 `dist/RustGit.html`。

## AI 与隐私

1. **配置客户端**　使用 Codex CLI 或 Claude Code 时，先在本机完成登录。接入 Ollama、OpenAI 兼容接口、Azure OpenAI 或 Anthropic 时，在 **设置 → AI → LLM 客户端** 中添加或编辑连接。需要密钥时，填写保存密钥的环境变量名。
2. **选择提交模板**　在 **设置 → AI → 提交助手** 中选择客户端、输出语言和提示词。可以全局设置，也可以为当前工作树单独设置。普通模式、聚合模式、分批规划和每批消息可以使用不同的模板。
3. **核对发送内容**　在生成按钮旁的菜单中选择 **预览本次输入… → 核对实际差异…**，查看将发送的内容和目标。预览不会调用模型。

> **点击生成会直接将选中的差异发送给配置的客户端。** 本机 CLI 也可能使用云端服务。提交草稿以明文保存在 `~/.rust-git/rust-git.sqlite3` 中，数据库备份也未加密。

## 开发与文档

桌面版使用 Tauri 2、Rust、React 和 TypeScript。在 `rust-git-desktop/` 中运行 `npm test` 和 `npm run test:rust` 执行测试。`npm run desktop:build` 用于编译发布版可执行文件。生成 macOS 应用包或 Windows ZIP 的步骤见[构建指南](../../rust-git-desktop/README.md#运行与构建)。

[反馈问题](https://github.com/liuyha/RustGit/issues)时，请附上操作系统、Git 版本和复现步骤。

[桌面版指南](../../rust-git-desktop/README.md) · [原型操作说明](../../rust-git-prototype/README.md) · [产品设计](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [工作空间与存储](../../docs/RustGit-工作空间持久化设计.md) · [桌面版验收](../../docs/RustGit-桌面版验收.md) · [贡献指南](../../AGENTS.md)
