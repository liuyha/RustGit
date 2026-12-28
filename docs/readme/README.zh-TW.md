<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>一個以 Rust 開發的 Git 桌面用戶端</strong>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <strong>繁體中文</strong> ·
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
  <a href="#ai-輔助提交">AI 輔助提交</a> ·
  <a href="#快速上手"><strong>快速上手</strong></a>
</p>

## 一站式 Git 管理

在同一個視窗管理多個儲存庫。左側選擇分支，中間檢視提交紀錄與程式碼差異，右側勾選檔案、準備提交。切換專案時，RustGit 會為每個工作樹保留已開啟的檔案、提交草稿和分批計畫。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="RustGit 工作區。左側選取了 search 分支，中間顯示提交圖與檔案變更，右側勾選了 7 個檔案中的 5 個。">
</picture>

- **管理儲存庫**　建立、複製或開啟儲存庫，從 macOS 選單列或 Windows 系統匣切換到最近使用的專案。關閉視窗後，RustGit 會繼續在背景執行。選擇 **Quit RustGit** 即可結束應用程式。
- **閱讀檔案**　程式碼採用 IntelliJ IDEA 風格的語法醒目提示。Markdown 預設顯示預覽，左側目錄可收合。選擇 **Source + Preview** 即可對照原始碼和預覽。
- **追溯程式碼**　依作者、日期或路徑篩選提交，查看某一行最後是誰修改的，再並排比較兩個版本。
- **管理分支**　從過去的提交建立分支，比較兩個分支的差異，預覽合併結果，並在三欄式編輯器中解決衝突。
- **選擇變更**　勾選檔案不會更動 Git 暫存區。標示為 **Index only** 的檔案只會提交已暫存的內容，後續修改會保留在工作樹中。
- **確認推送內容**　展開待推送的提交，檢查遠端儲存庫和目標分支。即使推送失敗，本機提交仍會保留，只需重新推送。

## AI 輔助提交

連接 [Codex CLI、Claude Code 或 Ollama 等用戶端](#ai-與隱私)，讓 AI 根據勾選的差異產生提交訊息，或先依變更目的規劃分批提交。你可以編輯分組和訊息。在主視窗中按一下 **Commit** 即可直接在本機提交。推送前仍可核對目的地與待推送的提交。

從系統狀態列選擇 **Commit** 或 **Commit and Push** 時，普通模式和聚合模式都會依勾選的變更重新產生訊息並自動在本機提交。**One-Click Batch Commit** 會逐批產生訊息並依序在本機提交，不會推送。這三項操作都會在背景執行，不會開啟主視窗。

請先在選單中核對遠端儲存庫、目標分支和待推送的提交清單。選擇 **Commit and Push** 即表示同意將新提交連同清單中的所有提交一起推送，RustGit 不會再顯示確認視窗。

你在搜尋結果中加入了鍵盤導覽功能，順手更新了版本號碼和版本說明。工作樹中的 **7 個檔案** 該怎麼提交？

| 模式 | 這個範例的提交結果 |
| --- | --- |
| [一般模式](#一般模式) | 只提交與功能相關的 5 個檔案，將發行新版的變更留在工作樹中。 |
| [彙整模式](#彙整模式) | 將 7 個檔案合併成一筆提交，在訊息內文中分兩點說明。 |
| [智慧分批模式](#智慧分批模式) | 將功能和版本更新拆成兩筆提交，可以分別審查或還原。 |

### 一般模式

在 **Normal** 模式下，只勾選與鍵盤導覽相關的 5 個檔案，按一下 **Generate message**。預設的 **Conventional commits** 範本會產生一行標題。請先核對檔案與差異，視需要編輯標題，再按一下 **Commit**。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="RustGit 完整視窗，右下角以藍框標出一般模式。已選取 5 個檔案，產生的標題為「💥 feat(search): navigate results with arrow keys」。">
</picture>

### 彙整模式

勾選全部 7 個檔案，切換到 **Aggregate**，再按一下 **Generate message**。AI 會用一個標題概括所有變更，並在內文中分別說明鍵盤導覽和 1.4.0 版的發行準備。按一下 **Commit** 後，Git 紀錄只會新增一筆提交。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="RustGit 完整視窗，右下角以藍框標出彙整模式。已選取 7 個檔案，總標題為「Add keyboard navigation and prepare 1.4.0」，內文分別列出搜尋功能和版本更新。">
</picture>

> 一般模式和彙整模式都支援按區塊提交。如果文字檔有多處彼此獨立、尚未暫存的變更，可以在差異檢視中只勾選需要的部分。

### 智慧分批模式

#### 第一步，產生提交計畫

勾選全部 7 個檔案，選擇 **Smart batches → Suggest batches**。AI 以完整檔案為單位分組，把功能程式碼、測試和文件放在第 1 批，把版本號碼和版本說明放在第 2 批。先核對分組和順序，下一步再產生右側的提交訊息。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="RustGit 完整視窗，提交計畫左側以藍框標出兩組檔案。第 1 批包含鍵盤導覽的 5 個檔案，第 2 批包含 package.json 和 CHANGELOG.md。">
</picture>

圖中 RustGit 提醒你檢查 `package.json`。這次只改了版本號碼，可以和 `CHANGELOG.md` 一起留到發行新版時再提交。如果這個檔案也新增了功能所需的相依套件，可以把它拖到第 1 批，或合併兩個批次。

#### 第二步，逐批產生提交訊息

按一下 **Generate all messages**。RustGit 會依序為已勾選且尚無標題的批次產生訊息，每次只傳送該批檔案的差異。你可以單獨編輯或重新產生其中一則訊息。如果過程中斷，已完成的訊息會保留，再按一次即可補齊其餘批次。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="RustGit 完整視窗，提交計畫右側以藍框標出兩則產生的訊息。第 1 批是「💥 feat(search): navigate results with arrow keys」，第 2 批是「🏰 chore(release): bump to 1.4.0 and add notes」。">
</picture>

- **兩批一起提交**　核對內容後按一下 **Commit 2 groups**，Git 紀錄會依序新增兩筆提交。
- **今天提交功能，週五再發行新版**　取消勾選第 2 批，再按一下 **Commit 1 group**。`package.json` 和 `CHANGELOG.md` 的變更會留在工作樹中。

## 快速上手

使用[桌面版](#桌面版)操作本機儲存庫，或先在[瀏覽器原型](#瀏覽器原型)中用範例資料體驗分批提交。

安裝 Git、Node.js 22.13 以上版本和 npm，再複製儲存庫。如果已有原始碼，直接進入專案根目錄，選擇一種啟動方式即可。

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### 桌面版

支援搭載 Apple 晶片的 Mac 和 Windows x64。請安裝 Rust 穩定版，依照 [Tauri 2 環境設定指南](https://v2.tauri.app/start/prerequisites/) 安裝系統相依套件。Windows 還需要 WebView2。

在專案根目錄執行下列指令。

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

桌面版會執行實際的 Git 操作。初次使用時，建議先開啟測試用的儲存庫，按下 `⌘K`（macOS）或 `Ctrl+K`（Windows）切換到提交面板。你可以自行撰寫提交訊息，也可以先[設定提交助理](#ai-與隱私)。

連按兩次 `Shift` 開啟 **Search Everywhere**，即可搜尋檔案、符號、文字、Git 歷程記錄和操作。按 `Tab` 切換類別，按 `Enter` 開啟選取的結果或執行操作。

在 **Settings → Appearance & Behavior → Appearance & Layout → Interface language** 中，可以選擇簡體中文、英文或跟隨系統設定。AI 的輸出語言可以另外設定。

拉取前必須確保工作樹乾淨，且只支援快轉合併。RustGit 不會強制推送。[查看 Git 操作與保護機制](../../rust-git-desktop/README.md#git-操作与保护)

### 瀏覽器原型

原型使用記憶體中的範例儲存庫，依檔案路徑模擬分組和提交訊息。無須安裝 Rust 或設定 AI，原型也不會執行真正的 Git 指令、存取遠端儲存庫或呼叫模型。

在專案根目錄執行下列指令。

```sh
cd rust-git-prototype
npm ci
npm run dev
```

開啟 Vite 顯示的本機網址，試著暫緩提交其中一批變更。

1. 在 `iccs-admin-web` 保留預先勾選的 5 個檔案，再勾選 `SampleList.tsx`。
2. 選擇 **Smart batches → Generate commit plan**，核對原型產生的 3 個批次和各批次的訊息。
3. 取消勾選包含 `.env.test` 的批次，按一下 **Commit 2 batches**。紀錄會新增兩筆提交，`.env.test` 和 `.openidea/.gitignore` 會留在工作樹中。

重新整理頁面即可重設範例。若要離線體驗，請在 `rust-git-prototype/` 中執行 `npm run build`，再開啟 `dist/RustGit.html`。

## AI 與隱私

1. **設定用戶端**　使用 Codex CLI 或 Claude Code 時，請先在本機登入。若要使用 Ollama、與 OpenAI 相容的 API、Azure OpenAI 或 Anthropic，請在 **Settings → AI → LLM Clients** 新增或編輯連線。需要金鑰時，請填入儲存金鑰的環境變數名稱。
2. **選擇提交範本**　在 **Settings → AI → Commit Assistant** 選擇用戶端、輸出語言和提示詞。可套用至所有專案，或只設定目前的工作樹。一般模式、彙整模式、分批規劃和各批次的訊息可以使用不同的範本。
3. **核對傳送內容**　在產生按鈕旁的選單選擇 **Preview current input… → Review actual diff…**，查看即將傳送的內容和目的地。預覽不會呼叫模型。

> **按下產生按鈕後，RustGit 會將選取的差異直接傳送給設定的用戶端。** 本機 CLI 也可能使用雲端服務。提交草稿以明文儲存在 `~/.rust-git/rust-git.sqlite3` 中，資料庫備份也未加密。

## 開發與文件

桌面版採用 Tauri 2、Rust、React 和 TypeScript。在 `rust-git-desktop/` 中執行 `npm test` 和 `npm run test:rust` 進行測試。`npm run desktop:build` 會編譯發行版執行檔。建立 macOS 應用程式套件或 Windows ZIP 的步驟請見[建置指南](../../rust-git-desktop/README.md#运行与构建)。

[回報問題](https://github.com/liuyha/RustGit/issues)時，請附上作業系統、Git 版本和重現步驟。

[桌面版指南](../../rust-git-desktop/README.md) · [原型操作說明](../../rust-git-prototype/README.md) · [產品設計](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [工作區與儲存](../../docs/RustGit-工作空间持久化设计.md) · [桌面版驗收](../../docs/RustGit-桌面版验收.md) · [貢獻指南](../../AGENTS.md)
