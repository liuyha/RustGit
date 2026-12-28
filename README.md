<h1 align="center">
  <img src="rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>A desktop Git client built with Rust</strong>
</p>

<p align="center">
  <strong>English</strong> ·
  <a href="docs/readme/README.zh-CN.md">简体中文</a> ·
  <a href="docs/readme/README.zh-TW.md">繁體中文</a> ·
  <a href="docs/readme/README.ja.md">日本語</a> ·
  <a href="docs/readme/README.ko.md">한국어</a><br>
  <a href="docs/readme/README.id.md">Bahasa&nbsp;Indonesia</a> ·
  <a href="docs/readme/README.de.md">Deutsch</a> ·
  <a href="docs/readme/README.es.md">Español</a> ·
  <a href="docs/readme/README.fr.md">Français</a> ·
  <a href="docs/readme/README.it.md">Italiano</a> ·
  <a href="docs/readme/README.pt-BR.md">Português&nbsp;(Brasil)</a> ·
  <a href="docs/readme/README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#one-workspace-for-git">One workspace for Git</a> ·
  <a href="#ai-assisted-commits">AI-assisted commits</a> ·
  <a href="#quick-start"><strong>Quick start</strong></a>
</p>

## One workspace for Git

Manage multiple repositories in one window. Pick a branch on the left, inspect the history and diffs in the center, then select files and prepare your commit on the right. RustGit restores open files, commit drafts, and batch plans by worktree root path, even if you clone a repository again at the same location.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/images/workbench-en-dark.png">
  <img src="docs/readme/images/workbench-en.png" alt="RustGit with the search branch selected on the left, the commit graph and file changes in the center, and 5 of 7 files checked on the right.">
</picture>

- **Work in the background.** Closing the window keeps RustGit running. From the macOS menu bar or Windows system tray, choose **Show Main Window** to return or **Quit RustGit** to exit.
- **Switch repositories.** Create, clone, or open a repository. The tray menu lists your five most recent repositories.
- **Work with nested repositories.** Expand a repository in the title bar’s branch menu to see its local and remote branches. The Commit panel groups changes by repository. Select one repository at a time to generate a message, commit, or push. Each keeps its own draft and file selection.
- **Read project files.** Browse code with IntelliJ IDEA–style highlighting. Markdown opens in preview with a collapsible table of contents on the left. Choose **Source + Preview** to see both panes together.
- **Trace a change.** Filter commits by author, date, or path. Right-click a log entry to copy its ID, export a patch, browse the repository at that revision, compare it with local files, or move to a parent or child.
- **Manage branches.** Create a branch or tag from an earlier commit, cherry-pick or revert it, or start an interactive rebase. Compare branches, preview a merge, and resolve conflicts in a three-pane editor.
- **Choose what to commit.** Checking a file leaves the Git index untouched. For files marked **Index only**, RustGit commits the staged version and leaves later edits in your working tree.
- **Commit locally.** Check the selection and message, then click **Commit** or press `⌘Enter` / `Ctrl+Enter`. The commit runs immediately. The notification shows the file count and subject. Choose **Edit commit message…** there or select a commit in the log and press `F2`. Editing a message rewrites the affected history.
- **Open Notifications.** The bell opens a resizable panel in the same space as Repository info. In narrow windows it sits below the log.
- **Review a push.** Expand the outgoing commits and check the remote and target branch. If the push fails, your local commits stay intact. You can retry just the push. To leave newer commits local, right-click a commit in the log and choose **Push up to here…**.

## AI-assisted commits

Connect [Codex CLI, Claude Code, Ollama, or another client](#ai-and-privacy) to draft a commit message from the selected changes or group files by purpose first. In the Commit panel, you can edit the groups and messages before committing.

In the tray menu, **Commit** and **Commit and Push** generate a fresh message from the selected repository’s checked changes, even if a draft exists. Choose **Other Modes → Aggregate** for a summary and a bulleted list in one commit. These actions run in the background without opening the window or switching your active repository. Open the tray menu to check progress, stop generation, or see the result.

Check the remote, target branch, and outgoing commits in the tray menu. **Commit and Push** confirms the new commit and all listed commits in one click. **Push Existing Commits Only** sends the listed commits without creating another one. The main window still asks you to review each push.

You added keyboard navigation to search results, bumped the version, and updated the release notes. How would you commit those **7 files**?

| Mode | Result in this example |
| --- | --- |
| [Normal](#normal) | Commit the 5 files for keyboard navigation. Leave the release changes for later. |
| [Aggregate](#aggregate) | Make one commit for all 7 files, with two bullet points in the message body. |
| [Smart batches](#smart-batches) | Split the feature and the release into two commits you can review or revert separately. |

### Normal

In **Normal**, select just the 5 files for keyboard navigation and click **Generate message**. The default **Conventional commits** template produces a one-line subject. Review the diffs, edit the message if needed, then click **Commit**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/images/commit-normal-en-dark.png">
  <img src="docs/readme/images/commit-normal-en.png" alt="Full RustGit window with Normal highlighted at the bottom right. Five files are selected and the generated subject reads “💥 feat(search): navigate results with arrow keys”.">
</picture>

### Aggregate

Select all 7 files, switch to **Aggregate**, and click **Generate message**. AI writes one subject for the entire change and separate bullets for keyboard navigation and the 1.4.0 release. Click **Commit** to record a single commit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/images/commit-aggregate-en-dark.png">
  <img src="docs/readme/images/commit-aggregate-en.png" alt="Full RustGit window with Aggregate highlighted at the bottom right. All 7 files are selected. The subject “Add keyboard navigation and prepare 1.4.0” is followed by separate bullets for search and the release.">
</picture>

> Normal and Aggregate also let you commit individual hunks. If a text file has several separate unstaged changes, select just the ones you want in the diff view.

### Smart batches

From a repository’s tray menu, choose **Other Modes → Smart batches → Generate Commit Plan** to save a plan in the background. Open **View Commit Plan…** when you’re ready to review it. **One-Click Batch Commit** generates a new plan and all messages from the checked files, then commits locally in order without opening the window. It never pushes.

#### Step 1. Generate a commit plan

Select all 7 files and choose **Smart batches → Suggest batches**. AI groups whole files by purpose. The first group contains the feature code, tests, and docs. The second contains the version bump and release notes. Check the groups and their order before generating the messages on the right.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/images/commit-plan-en-dark.png">
  <img src="docs/readme/images/commit-plan-en.png" alt="Full RustGit window with two groups highlighted on the left of the commit plan. Group 1 contains the 5 keyboard navigation files. Group 2 contains package.json and CHANGELOG.md.">
</picture>

RustGit flags `package.json` for review. Here, only the version changed, so you can leave it with `CHANGELOG.md` until release day. If it also adds a dependency the feature needs, drag it into the first group or merge the two groups.

#### Step 2. Generate a message for each group

Click **Generate all messages**. RustGit works through the checked groups that still need a subject, sending only that group’s diff each time. You can edit or regenerate any one message. If generation stops, RustGit keeps the completed messages. Click again to finish the rest.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/images/commit-messages-en-dark.png">
  <img src="docs/readme/images/commit-messages-en.png" alt="Full RustGit window with both generated messages highlighted on the right of the plan. Group 1 reads “💥 feat(search): navigate results with arrow keys” and group 2 reads “🏰 chore(release): bump to 1.4.0 and add notes”.">
</picture>

- **Commit both groups now.** Review the changes, then click **Commit 2 groups**. Git records two commits in the order shown.
- **Commit the feature today and release on Friday.** Uncheck the second group and click **Commit 1 group**. Changes to `package.json` and `CHANGELOG.md` stay in your working tree.

## Quick start

Use the [desktop app](#desktop-app) with a local repository or try splitting changes with sample data in the [browser demo](#browser-demo).

Install Git, Node.js 22.13 or later, and npm, then clone the repository. If you already have the source, start at the project root and choose one of the options below.

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### Desktop app

RustGit supports Macs with Apple silicon and Windows x64. Install stable Rust and follow the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Windows also needs WebView2.

Run these commands from the project root.

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

The desktop app runs real Git commands. Try it with a test repository first. Press `⌘K` on macOS or `Ctrl+K` on Windows to focus the Commit panel. Write your own message or [set up the Commit Assistant](#ai-and-privacy).

Press `Shift` twice to open **Search Everywhere**. Find files, symbols, text, and actions, or search Git history. Use `Tab` to switch categories and `Enter` to open the selected result or run an action.

Go to **Settings → Appearance & Behavior → Appearance & Layout → Interface language** to choose English, Simplified Chinese, or **Follow system**. You can set the AI output language separately.

RustGit only allows fast-forward pulls on a clean worktree and never force-pushes. [Read about Git operations and safeguards](rust-git-desktop/README.md#git-操作与保护).

### Browser demo

The demo uses file paths in an in-memory repository to simulate grouping and message generation. You can try it without installing Rust or setting up AI. It never runs Git, contacts a remote, or calls a model.

Run these commands from the project root.

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Open the local URL printed by Vite and try deferring one group of changes.

1. In `iccs-admin-web`, keep the five preselected files and check `SampleList.tsx`.
2. Select **Smart batches → Generate commit plan**. Review the three groups and their messages.
3. Uncheck the `.env.test` batch and click **Commit 2 batches**. Two new commits appear in the log. `.env.test` and `.openidea/.gitignore` stay in the working tree.

Reload the page to reset the sample. To try it offline, run `npm run build` in `rust-git-prototype/` and open `dist/RustGit.html`.

## AI and privacy

1. **Connect a client.** For Codex CLI or Claude Code, sign in locally first. For Ollama, OpenAI-compatible APIs, Azure OpenAI, or Anthropic, add or edit a connection in **Settings → AI → LLM Clients**. If a key is required, enter the name of the environment variable that holds it.
2. **Choose your templates.** In **Settings → AI → Commit Assistant**, choose a client, output language, and prompts globally or for the current worktree. Normal, Aggregate, batch planning, and per-group messages can each use a different template.
3. **Review what you send.** Open the menu next to the generation button and choose **Preview current input… → Review actual diff…** to see the input and its destination. The preview does not call the model.

> **Generating a plan or message sends the selected diff directly to the configured client.** Even a local CLI may use a cloud service. RustGit stores commit drafts in plain text in `~/.rust-git/rust-git.sqlite3`. Database backups are also unencrypted.

## Development and documentation

RustGit uses Tauri 2, Rust, React, and TypeScript. From `rust-git-desktop/`, run `npm test` and `npm run test:rust`. Build a release binary with `npm run desktop:build`. For a macOS app bundle or a Windows ZIP, see the [build guide](rust-git-desktop/README.md#运行与构建).

When you [report an issue](https://github.com/liuyha/RustGit/issues), include your operating system, Git version, and steps to reproduce the problem.

[Desktop guide](rust-git-desktop/README.md) · [Browser demo](rust-git-prototype/README.md) · [Product design](docs/RustGit-产品设计文档.md) ([Word](docs/RustGit-产品设计文档.docx)) · [Workspace storage](docs/RustGit-工作空间持久化设计.md) · [Acceptance tests](docs/RustGit-桌面版验收.md) · [Robustness and performance assessment](docs/RustGit-健壮性评测.md) · [Contributing](AGENTS.md)
