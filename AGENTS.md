# 仓库贡献指南

## 项目结构与模块划分

RustGit 是一款由智能体驱动的 Git 仓库管理桌面应用。当前仓库包含交互原型和产品文档，桌面版仍在规划中。项目定位、运行方式和技术规划见[根目录 README](README.md)。

- `docs/` 存放[产品设计文档与验收场景](docs/RustGit-产品设计文档.md)及其 Word 版。
- `rust-git-prototype/` 是 React 19、TypeScript 和 Vite 原型。修改该目录前请阅读[原型开发说明](rust-git-prototype/AGENTS.md)。下文的 `src/`、`tests/` 和 `dist/` 均相对此目录。
- `src/App.tsx` 协调各面板，`model.ts` 管理示例仓库，`projectFiles.ts` 提供文件内容，`shell.ts` 解析模拟命令，`CommitPanel.tsx` 处理文件勾选和提交说明生成。
- 共用控件放在 `src/components/ui/`，样式写在 `src/*.css` 中，文件图标映射在 `src/FileIcon.tsx` 中维护。

## 原型与桌面版的开发边界

**交互原型**只能操作内存中的演示数据。保留基于文件路径的提交说明生成规则，禁止将终端输入传给系统 Shell，或从原型调用真实 Git、远端和智能体。

**桌面版规划**采用 Tauri 2 和 Rust。实现时应将真实操作与原型数据隔离，并遵循以下约定。

- 前端通过明确的接口请求仓库操作。由 Rust 后端校验仓库、分支和参数，调用系统 Git。按仓库串行执行写操作，保留用户已有的暂存内容。
- 通过统一接口适配 Codex、Claude Code 等本机 CLI。让用户核对将发送的差异，提示智能体可能使用云端服务。生成结果作为可编辑草稿，调用失败时保留手动提交入口。
- 提交前复核分支和待提交内容。推送前展示远端、目标分支及全部待推送提交，等待用户确认。提交成功后若推送失败，只重试推送。

## 构建、测试与开发命令

以下命令用于交互原型。使用 Node.js 22.13 或更高版本，在仓库根目录执行 `cd rust-git-prototype`，再运行 npm 命令。

| 命令 | 用途 |
| --- | --- |
| `npm ci` | 按照 `package-lock.json` 安装依赖。 |
| `npm run dev` | 启动本地 Vite 开发服务器。 |
| `npm run typecheck` | 执行 TypeScript 严格类型检查，不生成文件。 |
| `npm test` | 运行仓库、项目文件和终端相关的测试。 |
| `npm run build` | 执行类型检查，生成 Sites 部署包和离线页面 `dist/RustGit.html`。 |
| `npm run test:sites` | 构建完成后，验证 Worker 路由和打包产物。 |

## 代码风格与命名规范

运行 `npm run format`，使用 Prettier 格式化代码。每级缩进用两个空格，使用单引号和尾随逗号，省略分号。Prettier 的目标行宽为 106 列。功能组件使用大驼峰命名法（如 `CommitPanel.tsx`），函数和逻辑模块使用小驼峰命名法（如 `projectFiles.ts`）。

## 测试指南

- 原型测试放在 `tests/*.test.mjs`，使用 `node:test` 和 `node:assert/strict`。按可观察行为命名，如 `提交时仅包含已勾选的文件`。将新增单元测试文件的路径加入 `package.json` 的 `test` 脚本。当前未设置覆盖率门槛。
- 修改界面后，对照产品设计文档第 09 节验证相关流程。交付 Sites 前依次运行 `npm run build` 和 `npm run test:sites`。
- 桌面版的 Git 集成测试应使用临时仓库和本地测试远端。用模拟智能体验证取消、超时和草稿保留，避免改动用户仓库或发送真实代码。

## 提交与拉取请求指南

建议用简短的祈使句作为提交标题，例如 `切换分支时保留文件选择`。提交拉取请求时，请说明行为变化，附上相关议题链接，并列出已执行的检查。如果界面有可见变化，请附上截图。请勿提交 `dist/` 下的构建产物。

功能落地或运行方式变化时，同步更新根目录 `README.md`，区分可体验的功能和后续规划。
