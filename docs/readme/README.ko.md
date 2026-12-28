<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>Rust로 개발한 Git 데스크톱 클라이언트</strong>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <strong>한국어</strong><br>
  <a href="README.id.md">Bahasa&nbsp;Indonesia</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.pt-BR.md">Português&nbsp;(Brasil)</a> ·
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#한곳에서-관리하는-git">한곳에서 관리하는 Git</a> ·
  <a href="#ai-커밋-도우미">AI 커밋 도우미</a> ·
  <a href="#빠른-시작"><strong>빠른 시작</strong></a>
</p>

## 한곳에서 관리하는 Git

한 창에서 여러 저장소를 관리하세요. 왼쪽에서 브랜치를 선택하고 가운데에서 커밋 이력과 코드 차이를 살펴본 다음, 오른쪽에서 파일을 골라 커밋을 준비합니다. 프로젝트를 전환해도 RustGit은 작업 트리별로 열어 둔 파일과 커밋 메시지 초안, 분할 계획을 기억합니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="RustGit 작업 화면. 왼쪽에는 search 브랜치가 선택되어 있고 가운데에는 커밋 그래프와 파일 변경 내역이 보입니다. 오른쪽에는 파일 7개 중 5개가 선택되어 있습니다.">
</picture>

- **저장소 관리**　저장소를 만들거나 복제하고 기존 저장소를 열 수 있습니다. macOS 메뉴 막대나 Windows 시스템 트레이에서 최근 프로젝트로 바로 전환하세요. 창을 닫아도 RustGit은 백그라운드에서 계속 실행됩니다. 앱을 종료하려면 **Quit RustGit**을 선택하세요.
- **프로젝트 파일 읽기**　코드에 IntelliJ IDEA 스타일의 구문 강조가 적용됩니다. Markdown 파일은 기본적으로 미리 보기로 열리며 왼쪽 목차를 접을 수 있습니다. **Source + Preview**를 선택하면 원문과 미리 보기를 함께 볼 수 있습니다.
- **코드 변경 추적**　작성자, 날짜, 경로로 커밋을 필터링하세요. 특정 줄을 마지막으로 수정한 사람을 확인하고 두 버전을 나란히 비교할 수 있습니다.
- **브랜치 관리**　이전 커밋에서 브랜치를 만들고 두 브랜치의 차이와 병합 결과를 미리 확인하세요. 충돌은 세 개의 창으로 나뉜 편집기에서 해결할 수 있습니다.
- **커밋할 변경 사항 선택**　파일을 선택해도 Git 스테이징 영역은 바뀌지 않습니다. **Index only** 표시가 있는 파일은 스테이징된 내용만 커밋되며 이후 수정한 내용은 작업 트리에 남습니다.
- **푸시 전 확인**　푸시할 커밋 목록을 펼쳐 보고 원격 저장소와 대상 브랜치를 확인하세요. 푸시에 실패해도 로컬 커밋은 유지되므로 푸시만 다시 시도하면 됩니다.

## AI 커밋 도우미

[Codex CLI, Claude Code, Ollama 등의 클라이언트](#ai와-개인정보-보호)를 연결하면 AI가 선택한 변경 사항을 바탕으로 커밋 메시지를 작성하거나 먼저 변경 목적에 따라 파일을 묶어 줍니다. 묶음과 메시지는 모두 수정할 수 있습니다. 기본 창에서 **Commit**을 누르면 즉시 로컬 커밋이 생성됩니다. 푸시하기 전에 대상과 보낼 커밋을 확인합니다.

시스템 트레이 메뉴에서 **Commit** 또는 **Commit and Push**를 선택하면 일반 모드와 통합 모드 모두 체크한 변경 사항을 바탕으로 메시지를 새로 생성하고 자동으로 로컬에 커밋합니다. **One-Click Batch Commit**은 묶음별로 메시지를 생성하고 로컬에만 커밋합니다. 세 작업 모두 기본 창을 열지 않고 백그라운드에서 실행됩니다.

메뉴에서 원격 저장소, 대상 브랜치, 아직 푸시하지 않은 커밋 목록을 확인하세요. **Commit and Push**를 선택하면 새 커밋과 목록에 있는 모든 커밋의 푸시를 승인하게 됩니다. RustGit은 추가 확인 없이 푸시합니다.

검색 결과를 방향키로 탐색할 수 있게 만들면서 버전 번호와 릴리스 노트도 업데이트했습니다. 변경한 **파일 7개**를 어떻게 커밋하시겠어요?

| 모드 | 이 예제의 커밋 결과 |
| --- | --- |
| [일반 모드](#일반-모드) | 기능 관련 파일 5개만 커밋하고 릴리스 관련 변경 사항은 작업 트리에 남깁니다. |
| [통합 모드](#통합-모드) | 파일 7개를 하나의 커밋으로 묶고 본문에서 두 항목으로 나누어 설명합니다. |
| [스마트 분할 모드](#스마트-분할-모드) | 기능과 릴리스를 두 커밋으로 분리해 각각 검토하거나 되돌릴 수 있습니다. |

### 일반 모드

**Normal** 모드에서 키보드 탐색 관련 파일 5개만 선택하고 **Generate message** 버튼을 누릅니다. 기본 **Conventional commits** 템플릿은 한 줄짜리 제목을 생성합니다. 파일과 변경 사항을 확인하고 필요하면 제목을 수정한 다음 **Commit**을 누르세요.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="RustGit 전체 창의 오른쪽 아래에 일반 모드가 강조되어 있습니다. 파일 5개를 선택해 생성한 제목은 ‘💥 feat(search): navigate results with arrow keys’입니다.">
</picture>

### 통합 모드

파일 7개를 모두 선택하고 **Aggregate** 모드로 전환한 다음 **Generate message** 버튼을 누릅니다. AI가 전체 변경 사항을 제목 한 줄로 요약하고 본문에 키보드 탐색과 1.4.0 릴리스 준비를 따로 설명합니다. **Commit**을 누르면 Git 이력에 커밋 하나가 추가됩니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="RustGit 전체 창의 오른쪽 아래에 통합 모드가 강조되어 있습니다. 파일 7개를 선택해 생성한 제목 ‘Add keyboard navigation and prepare 1.4.0’ 아래에 검색 기능과 버전 업데이트가 별도 항목으로 표시됩니다.">
</picture>

> 일반 모드와 통합 모드에서는 변경 블록(hunk) 단위로도 커밋할 수 있습니다. 텍스트 파일에 아직 스테이징하지 않은 변경 사항이 여러 곳에 나뉘어 있다면 diff 화면에서 필요한 부분만 선택하세요.

### 스마트 분할 모드

#### 1단계. 커밋 계획 생성

파일 7개를 모두 체크한 뒤 **Smart batches → Suggest batches** 메뉴를 선택합니다. AI는 파일 단위로 변경 사항을 분류합니다. 첫 번째 묶음에는 기능 코드, 테스트, 문서를 넣고 두 번째 묶음에는 버전 번호와 릴리스 노트를 넣습니다. 묶음의 구성과 순서를 확인한 후 다음 단계에서 오른쪽에 표시할 메시지를 생성하세요.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="RustGit 전체 창에서 커밋 계획 왼쪽의 두 묶음이 강조되어 있습니다. 첫 번째 묶음에는 키보드 탐색 관련 파일 5개가, 두 번째 묶음에는 package.json과 CHANGELOG.md가 들어 있습니다.">
</picture>

화면에서 RustGit은 `package.json` 파일을 확인하라고 알려 줍니다. 이번에는 버전 번호만 바뀌었으므로 `CHANGELOG.md` 파일과 함께 릴리스할 때 커밋해도 됩니다. 새 기능에 필요한 의존성도 추가했다면 `package.json` 파일을 첫 번째 묶음으로 끌어 놓거나 두 묶음을 합치세요.

#### 2단계. 묶음별 커밋 메시지 생성

**Generate all messages** 버튼을 누릅니다. RustGit은 선택한 묶음 중 제목이 비어 있는 묶음에만 순서대로 메시지를 생성하며 매번 해당 묶음의 변경 내용만 보냅니다. 메시지는 하나씩 수정하거나 다시 생성할 수 있습니다. 도중에 중단되어도 완성된 메시지는 유지됩니다. 버튼을 다시 누르면 나머지 메시지가 생성됩니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="RustGit 전체 창에서 커밋 계획 오른쪽에 생성된 두 메시지가 강조되어 있습니다. 첫 번째는 ‘💥 feat(search): navigate results with arrow keys’, 두 번째는 ‘🏰 chore(release): bump to 1.4.0 and add notes’입니다.">
</picture>

- **두 묶음 모두 커밋하기**　내용을 검토한 뒤 **Commit 2 groups**를 누르면 Git 이력에 커밋 두 개가 순서대로 추가됩니다.
- **오늘은 기능만 커밋하고 금요일에 릴리스하기**　두 번째 묶음의 선택을 해제하고 **Commit 1 group**을 누르세요. `package.json` 및 `CHANGELOG.md` 파일의 변경 사항은 작업 트리에 남습니다.

## 빠른 시작

[데스크톱 앱](#데스크톱-앱)으로 로컬 저장소에서 작업하거나 [브라우저 데모](#브라우저-데모)에서 예제 데이터로 커밋 분할을 먼저 체험해 보세요.

Git, Node.js 22.13 이상, npm을 설치하고 저장소를 복제합니다. 소스 코드가 이미 있다면 프로젝트 루트로 이동해 아래 실행 방법 중 하나를 선택하세요.

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### 데스크톱 앱

Apple Silicon을 탑재한 Mac과 Windows x64를 지원합니다. Rust 안정 버전을 설치하고 [Tauri 2 사전 준비 가이드](https://v2.tauri.app/start/prerequisites/)에 따라 시스템 의존성을 설치하세요. Windows에서는 WebView2도 필요합니다.

프로젝트 루트에서 다음 명령을 실행하세요.

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

데스크톱 앱은 실제 Git 명령을 실행합니다. 처음에는 테스트용 저장소를 열고 macOS에서는 `⌘K`, Windows에서는 `Ctrl+K`를 눌러 커밋 패널로 이동하세요. 메시지를 직접 작성하거나 [커밋 도우미를 설정](#ai와-개인정보-보호)할 수 있습니다.

`Shift`를 두 번 연속 누르면 **Search Everywhere**가 열립니다. 파일, 심볼, 텍스트, Git 기록, 작업을 검색할 수 있습니다. `Tab`으로 범주를 전환하고 `Enter`로 선택한 결과를 열거나 작업을 실행하세요.

**Settings → Appearance & Behavior → Appearance & Layout → Interface language**에서 영어, 중국어 간체 또는 시스템 언어를 선택하세요. AI 출력 언어는 따로 지정할 수 있습니다.

작업 트리가 깨끗하고 fast-forward 병합이 가능할 때만 원격 변경 사항을 가져와 병합할 수 있습니다. RustGit은 강제 푸시를 하지 않습니다. [Git 작업과 보호 기능 알아보기](../../rust-git-desktop/README.md#git-操作与保护)

### 브라우저 데모

데모는 메모리에 있는 예제 저장소를 사용하며 파일 경로를 기준으로 묶음 구성과 메시지 생성을 시뮬레이션합니다. Rust 설치나 AI 설정이 필요하지 않습니다. 실제 Git 명령을 실행하거나 원격 저장소에 접속하거나 모델을 호출하지 않습니다.

프로젝트 루트에서 다음 명령을 실행하세요.

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Vite가 표시한 로컬 주소를 열고 한 묶음의 커밋을 미뤄 보세요.

1. `iccs-admin-web`에서 기본으로 선택된 파일 5개에 `SampleList.tsx`를 추가로 선택합니다.
2. **Smart batches → Generate commit plan** 메뉴를 선택하고 데모에서 생성한 세 묶음과 각 메시지를 검토합니다.
3. `.env.test`가 있는 묶음의 선택을 해제하고 **Commit 2 batches**를 누릅니다. 커밋 두 개가 이력에 추가되고 `.env.test`와 `.openidea/.gitignore`는 작업 트리에 남습니다.

페이지를 새로 고치면 예제가 초기화됩니다. 오프라인에서 사용하려면 `rust-git-prototype/`에서 `npm run build`를 실행한 다음 `dist/RustGit.html`을 여세요.

## AI와 개인정보 보호

1. **클라이언트 설정**　Codex CLI나 Claude Code는 먼저 로컬에서 로그인하세요. Ollama, OpenAI 호환 API, Azure OpenAI, Anthropic은 **Settings → AI → LLM Clients** 메뉴에서 연결을 추가하거나 수정합니다. 키가 필요하면 키를 저장한 환경 변수의 이름을 입력하세요.
2. **커밋 템플릿 선택**　**Settings → AI → Commit Assistant** 메뉴에서 클라이언트, 출력 언어, 프롬프트를 전체 또는 현재 작업 트리에만 설정할 수 있습니다. 일반 모드, 통합 모드, 분할 계획, 묶음별 메시지에 각기 다른 템플릿을 사용할 수 있습니다.
3. **전송 내용 확인**　생성 버튼 옆 메뉴에서 **Preview current input… → Review actual diff…** 항목을 선택해 보낼 내용과 전송 대상을 확인하세요. 미리 보기에서는 모델을 호출하지 않습니다.

> **생성을 시작하면 선택한 변경 내용이 설정한 클라이언트로 직접 전송됩니다.** 로컬 CLI도 클라우드 서비스를 사용할 수 있습니다. 커밋 초안은 `~/.rust-git/rust-git.sqlite3`에 평문으로 저장되며 데이터베이스 백업도 암호화되지 않습니다.

## 개발 및 문서

데스크톱 앱은 Tauri 2, Rust, React, TypeScript로 개발했습니다. `rust-git-desktop/`에서 `npm test`와 `npm run test:rust`로 테스트하고 `npm run desktop:build`로 릴리스용 실행 파일을 빌드합니다. macOS 앱 번들이나 Windows ZIP을 만드는 방법은 [빌드 안내](../../rust-git-desktop/README.md#运行与构建)를 참고하세요.

[문제를 제보](https://github.com/liuyha/RustGit/issues)할 때 운영체제, Git 버전, 재현 절차를 함께 알려 주세요.

[데스크톱 안내](../../rust-git-desktop/README.md) · [데모 사용법](../../rust-git-prototype/README.md) · [제품 설계](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [작업 공간 저장 방식](../../docs/RustGit-工作空间持久化设计.md) · [인수 테스트](../../docs/RustGit-桌面版验收.md) · [기여 안내](../../AGENTS.md)
