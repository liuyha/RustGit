# Prototype Instructions

- Keep the main window free of an application logo or wordmark.
- Support Simplified Chinese and English throughout the interface. Keep the Chinese UI consistently Chinese, including menus, tooltips, validation, accessibility labels, and help. Keep interface language independent of AI output preferences and preserve repository content, commands, and drafts when switching.
- Persist only the applied `uiLanguage` preference (`system`, `zh`, or `en`) in browser `localStorage`. Restore it on reload and reopen. Only `system` follows browser language changes. Use `system` on first run or when the saved value is missing or invalid. Keep language switching usable if storage is blocked. Cancel, layout reset, and demo reset preserve the last applied choice. Applying the default settings restores `system`.
- On Windows, use the top-left button to reveal the IDEA-style horizontal menu bar with 文件, 视图, Git, and 帮助. Hide the entire project toolbar while the menu is expanded and restore it when the menu closes. Keep minimize, maximize/restore, and close fixed on the far right in both states.
- Keep 文件 ordered as 新建 (新建仓库, 从 Git 服务器克隆), 打开, 最近的仓库 (up to 10, most recent first), 设置, 退出. Use a dedicated settings dialog shared by 文件 and the project toolbar.
- Support theme, font and proxy settings in the dialog. Default to JetBrains Mono at 13 px with a 1.2 line height, including in the offline build. Keep all proxy settings and checks in memory without connecting to a network or changing system settings.
- Keep settings in an IDEA-style expandable tree with multiple levels. Preserve the parent path when searching and retain pending edits while moving between pages.
- Keep a dedicated AI settings group with prompt management and LLM client configuration. Use the selected repository and checked files for previews. Keep client profiles and prompts in memory, use environment variable names for credentials, and preserve the path-based demo generator.
- Keep 普通模式 and 聚合模式 as single commits, with a bulleted body for 聚合模式. 智能分批模式 groups checked whole files by intent, requires an editable plan review, and excludes Amend. Keep per-mode prompts, preserve unchecked changes and confirm all pending commits before pushing.
- In AI → 提交助手, group related fields with IDEA-style section dividers. Place checkboxes before their option labels, with the full label clickable. Keep the batch planning prompt separate from the per-batch commit message prompt. Preview the whole selection for planning and only the relevant batch for message generation.
- Keep LLM 客户端 and 提示词库 in a shared split layout inside the settings tree. Give the grouped list on the left a full-width toolbar with a search field, funnel filter, Add, Delete, and Copy in that order on one line. Delete and Copy act on the highlighted item. Keep details, 编辑, and 使用 on the right. Browsing an item must leave the active configuration unchanged.
- On macOS, show the red, yellow, and green window controls on the left, followed directly by the project tools. Omit the title-bar menu button and horizontal operation menu.
- Keep the separate Console removed. Terminal is an interactive docked panel. Remember visibility and maximization per repository path. Switching to a repository with no open terminal must leave the panel hidden.
- Opening files from Project shows their full current source. The commit panel and history retain their diff views.
- Show the file's latest commit above the project source preview. Its context menu toggles Git annotations with the last change date and author to the left of each line. Keep uncommitted lines distinct.

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.
