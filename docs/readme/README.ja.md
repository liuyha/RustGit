<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>Rust で開発されたデスクトップ向け Git クライアント</strong>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <strong>日本語</strong> ·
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
  <a href="#git-をひとつの画面で管理">Git をひとつの画面で管理</a> ·
  <a href="#ai-によるコミット支援">AI によるコミット支援</a> ·
  <a href="#クイックスタート"><strong>クイックスタート</strong></a>
</p>

## Git をひとつの画面で管理

複数のリポジトリをひとつのウィンドウで管理できます。左でブランチを選び、中央で履歴と差分を確認し、右でファイルを選んでコミットを準備します。プロジェクトを切り替えても、開いているファイル、コミットメッセージの下書き、分割プランはワークツリーごとに保存されます。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="RustGit の画面。左で search ブランチを選択し、中央にコミットグラフとファイルの変更を表示。右では 7 ファイル中 5 ファイルを選択しています。">
</picture>

- **リポジトリを切り替える**　新しいリポジトリを作成したり、既存のリポジトリをクローンして開いたりできます。最近のプロジェクトには macOS のメニューバーや Windows のシステムトレイから戻れます。ウィンドウを閉じても RustGit はバックグラウンドで動作します。アプリを終了するには **Quit RustGit** を選びます。
- **ファイルを読む**　コードは IntelliJ IDEA 風の配色でハイライトされます。Markdown は既定でプレビューが開き、左側の目次は折りたためます。**Source + Preview** を選ぶと、ソースとプレビューを同時に確認できます。
- **変更を追跡する**　作成者、日付、パスでコミットを絞り込み、ある行を最後に変更した人を調べたり、2 つのリビジョンを左右に並べて比較したりできます。
- **ブランチを管理する**　過去のコミットからブランチを作成し、ブランチ間の差分やマージ結果のプレビューを確認できます。競合は 3 ペインのエディターで解決できます。
- **コミットする変更を選ぶ**　ファイルにチェックを入れても Git のインデックスは変わりません。**Index only** と表示されたファイルはステージ済みの内容だけがコミットされ、その後の編集はワークツリーに残ります。
- **プッシュの内容を確認する**　送信予定のコミットを展開し、リモートと送信先のブランチを確認できます。プッシュに失敗してもローカルのコミットは残るので、プッシュだけを再試行できます。

## AI によるコミット支援

[Codex CLI、Claude Code、Ollama などのクライアント](#ai-とプライバシー)を接続すると、AI が選択した差分からコミットメッセージを作成します。先に変更の目的ごとにファイルを分けることもできます。グループもメッセージも編集可能です。メインウィンドウで **Commit** をクリックすると、すぐにローカルにコミットされます。プッシュ前に送信先と対象のコミットを確認できます。

システムトレイの **Commit** と **Commit and Push** は、通常モードでも集約モードでも、チェックした変更からメッセージを新たに生成し、自動でローカルにコミットします。**One-Click Batch Commit** はグループごとにメッセージを生成してローカルにコミットし、プッシュは行いません。いずれもメインウィンドウを開かずにバックグラウンドで実行します。

メニューでリモート、プッシュ先のブランチ、未プッシュのコミット一覧を確認してください。**Commit and Push** を選ぶとプッシュが確定し、追加の確認画面は表示されません。RustGit は新しいコミットと一覧のすべてのコミットをまとめてプッシュします。

検索結果を矢印キーで移動できるようにし、バージョン番号とリリースノートも更新しました。変更した **7 ファイル** をどうコミットしますか？

| モード | この例でのコミット結果 |
| --- | --- |
| [通常モード](#通常モード) | 機能に関する 5 ファイルだけをコミットし、リリース準備の変更はワークツリーに残します。 |
| [集約モード](#集約モード) | 7 ファイルを 1 件のコミットにまとめ、メッセージの本文で 2 つの変更を箇条書きにします。 |
| [スマート分割モード](#スマート分割モード) | 機能とリリース準備を 2 件のコミットに分け、それぞれ個別にレビューや取り消しができます。 |

### 通常モード

**Normal** でキーボード操作に関する 5 ファイルだけを選び、**Generate message** をクリックします。既定の **Conventional commits** テンプレートでは 1 行の件名が生成されます。ファイルと差分を確認し、必要に応じて件名を編集して **Commit** をクリックします。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="RustGit のウィンドウ全体。右下の通常モードが強調されています。5 ファイルが選択され、件名「💥 feat(search): navigate results with arrow keys」が生成されています。">
</picture>

### 集約モード

7 ファイルすべてを選び、**Aggregate** に切り替えて **Generate message** をクリックします。AI が変更全体をひとつの件名にまとめ、本文にキーボード操作とバージョン 1.4.0 のリリース準備を分けて記載します。**Commit** をクリックすると、履歴に 1 件のコミットが追加されます。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="RustGit のウィンドウ全体。右下の集約モードが強調されています。7 ファイルを選択し、件名「Add keyboard navigation and prepare 1.4.0」の下に検索機能とバージョン更新が別々の項目として並んでいます。">
</picture>

> 通常モードと集約モードでは、差分のまとまり（ハンク）単位でもコミットできます。テキストファイルに独立した未ステージの変更が複数ある場合は、差分ビューで必要な箇所だけを選択できます。

### スマート分割モード

#### ステップ 1　コミットの分割プランを作成する

7 ファイルすべてを選び、**Smart batches → Suggest batches** をクリックします。AI がファイル単位で変更を分類し、機能のコード、テスト、ドキュメントをグループ 1 に、バージョン番号とリリースノートをグループ 2 にまとめます。グループの内容と順序を確認してから、次のステップで右側のメッセージを生成します。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="RustGit のウィンドウ全体。分割プランの左側で 2 グループが強調されています。グループ 1 はキーボード操作に関する 5 ファイル、グループ 2 は package.json と CHANGELOG.md です。">
</picture>

画面では RustGit が `package.json` の確認を促しています。今回はバージョン番号だけの変更なので、`CHANGELOG.md` と一緒にリリース時まで残せます。新機能に必要な依存パッケージも追加した場合は、`package.json` をグループ 1 にドラッグするか、2 つのグループを統合します。

#### ステップ 2　グループごとにメッセージを生成する

**Generate all messages** をクリックします。RustGit は選択中で件名が空のグループを順番に処理し、毎回そのグループの差分だけを送信します。メッセージは個別に編集、再生成できます。途中で中断しても生成済みのメッセージは残るので、もう一度クリックすれば残りを生成できます。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="RustGit のウィンドウ全体。プランの右側で、グループ 1 の「💥 feat(search): navigate results with arrow keys」とグループ 2 の「🏰 chore(release): bump to 1.4.0 and add notes」が強調されています。">
</picture>

- **両方を今すぐコミットする**　内容を確認して **Commit 2 groups** をクリックすると、表示順に 2 件のコミットが履歴に追加されます。
- **今日は機能だけをコミットし、金曜日にリリースする**　グループ 2 のチェックを外し、**Commit 1 group** をクリックします。`package.json` と `CHANGELOG.md` の変更はワークツリーに残ります。

## クイックスタート

ローカルのリポジトリには[デスクトップ版](#デスクトップ版)を使います。サンプルデータでコミットの分割を試すなら、[ブラウザー版のデモ](#ブラウザー版のデモ)から始められます。

Git、Node.js 22.13 以上、npm をインストールし、リポジトリをクローンします。ソースコードが手元にある場合は、プロジェクトのルートに移動して起動方法を選んでください。

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### デスクトップ版

Apple シリコン搭載 Mac と Windows x64 に対応しています。安定版の Rust をインストールし、[Tauri 2 の前提条件](https://v2.tauri.app/start/prerequisites/)に従って必要なシステム環境を整えます。Windows では WebView2 も必要です。

プロジェクトのルートで次のコマンドを実行します。

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

デスクトップ版は実際の Git コマンドを実行します。初めて使うときはテスト用リポジトリを開き、macOS では `⌘K`、Windows では `Ctrl+K` でコミットパネルに移動します。メッセージは手入力することも、[コミットアシスタントを設定](#ai-とプライバシー)して生成することもできます。

`Shift` を 2 回続けて押すと **Search Everywhere** が開き、ファイル、シンボル、テキスト、Git の履歴、アクションを検索できます。`Tab` でカテゴリを切り替え、`Enter` で選択した結果を開いたり、アクションを実行したりできます。

**Settings → Appearance & Behavior → Appearance & Layout → Interface language** で英語、簡体字中国語、またはシステムの言語を選択します。AI の出力言語は別に設定できます。

プルはワークツリーがクリーンで、ファストフォワードできる場合に限ります。RustGit は強制プッシュを行いません。[Git 操作と保護機能の詳細](../../rust-git-desktop/README.md#git-操作与保护)

### ブラウザー版のデモ

デモはメモリ上のサンプルリポジトリを使い、ファイルパスに基づいてグループ分けとメッセージ生成をシミュレートします。Rust のインストールや AI の設定は不要です。実際の Git コマンドの実行、リモートへのアクセス、モデルの呼び出しは行いません。

プロジェクトのルートで次のコマンドを実行します。

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Vite が表示するローカル URL を開き、1 グループだけコミットを後回しにしてみましょう。

1. `iccs-admin-web` で、初期選択の 5 ファイルに加えて `SampleList.tsx` にチェックを付けます。
2. **Smart batches → Generate commit plan** を選び、デモが作成した 3 つのグループと各メッセージを確認します。
3. `.env.test` を含むグループのチェックを外し、**Commit 2 batches** をクリックします。履歴に 2 件のコミットが追加され、`.env.test` と `.openidea/.gitignore` はワークツリーに残ります。

ページを再読み込みすると初期状態に戻ります。オフラインで試すには、`rust-git-prototype/` で `npm run build` を実行し、`dist/RustGit.html` を開きます。

## AI とプライバシー

1. **クライアントを設定する**　Codex CLI または Claude Code は、先にローカルでログインします。Ollama、OpenAI 互換 API、Azure OpenAI、Anthropic は **Settings → AI → LLM Clients** で接続を追加または編集します。キーが必要な場合は、キーを格納した環境変数の名前を入力します。
2. **テンプレートを選ぶ**　**Settings → AI → Commit Assistant** でクライアント、出力言語、プロンプトを全体または現在のワークツリーに設定します。通常モード、集約モード、分割プラン、グループ別メッセージにはそれぞれ異なるテンプレートを使えます。
3. **送信内容を確認する**　生成ボタンの横のメニューから **Preview current input… → Review actual diff…** を選ぶと、送信内容と送信先を確認できます。プレビューではモデルを呼び出しません。

> **生成を実行すると、選択した差分が設定済みのクライアントに直接送信されます。** ローカルの CLI もクラウドサービスを利用する場合があります。コミットの下書きは `~/.rust-git/rust-git.sqlite3` に平文で保存され、データベースのバックアップも暗号化されません。

## 開発とドキュメント

デスクトップ版は Tauri 2、Rust、React、TypeScript で構築しています。`rust-git-desktop/` で `npm test` と `npm run test:rust` を実行してテストします。`npm run desktop:build` でリリース用の実行ファイルをビルドできます。macOS アプリバンドルと Windows 用 ZIP の作成手順は[ビルドガイド](../../rust-git-desktop/README.md#运行与构建)をご覧ください。

[不具合を報告する](https://github.com/liuyha/RustGit/issues)際は、OS、Git のバージョン、再現手順を添えてください。

[デスクトップ版ガイド](../../rust-git-desktop/README.md) · [デモの操作方法](../../rust-git-prototype/README.md) · [製品設計](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [ワークスペースの永続化](../../docs/RustGit-工作空间持久化设计.md) · [受け入れテスト](../../docs/RustGit-桌面版验收.md) · [貢献ガイド](../../AGENTS.md)
