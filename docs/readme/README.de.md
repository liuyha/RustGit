<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>Ein in Rust entwickelter Git-Client für den Desktop</strong>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a><br>
  <a href="README.id.md">Bahasa&nbsp;Indonesia</a> ·
  <strong>Deutsch</strong> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.pt-BR.md">Português&nbsp;(Brasil)</a> ·
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#git-an-einem-ort">Git an einem Ort</a> ·
  <a href="#commits-mit-ki">Commits mit KI</a> ·
  <a href="#schnellstart"><strong>Schnellstart</strong></a>
</p>

## Git an einem Ort

Verwalte mehrere Repositorys in einem Fenster. Links wählst du den Branch, in der Mitte prüfst du Verlauf und Diffs, rechts wählst du Dateien aus und bereitest den Commit vor. Beim Projektwechsel merkt sich RustGit für jeden Worktree die offenen Dateien, Entwürfe für Commit-Nachrichten und die geplante Aufteilung der Änderungen.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="RustGit mit dem Branch search auf der linken Seite, Commit-Graph und Dateiänderungen in der Mitte und 5 von 7 ausgewählten Dateien rechts.">
</picture>

- **Repositorys verwalten.** Erstelle, klone oder öffne ein Repository. Über die macOS-Menüleiste oder den Infobereich von Windows wechselst du direkt zu den zuletzt verwendeten Projekten. Nach dem Schließen des Fensters läuft RustGit im Hintergrund weiter. Mit **Quit RustGit** beendest du die App.
- **Projektdateien lesen.** Code erscheint mit Syntaxhervorhebung im Stil von IntelliJ IDEA. Markdown öffnet sich in der Vorschau mit einem einklappbaren Inhaltsverzeichnis links. Mit **Source + Preview** siehst du Quelltext und Vorschau gleichzeitig.
- **Änderungen nachverfolgen.** Filtere Commits nach Autor, Datum oder Pfad. Sieh nach, wer eine Zeile zuletzt geändert hat, und vergleiche zwei Versionen nebeneinander.
- **Branches verwalten.** Erstelle einen Branch aus einem früheren Commit, vergleiche zwei Branches und prüfe die Merge-Vorschau. Konflikte löst du im dreispaltigen Editor.
- **Änderungen auswählen.** Wenn du Dateien markierst, bleibt der Git-Index unverändert. Bei Dateien mit dem Hinweis **Index only** übernimmt RustGit nur die Version aus dem Index in den Commit. Spätere Änderungen bleiben im Worktree.
- **Push prüfen.** Klappe die Liste der ausgehenden Commits auf und kontrolliere Remote und Zielbranch. Schlägt der Push fehl, bleiben deine lokalen Commits erhalten. Wiederhole einfach den Push.

## Commits mit KI

Verbinde [Codex CLI, Claude Code, Ollama oder einen anderen Client](#ki-und-datenschutz). Die KI erstellt aus den ausgewählten Änderungen eine Commit-Nachricht oder gruppiert die Dateien vorab nach dem Zweck der Änderung. Du kannst Gruppen und Nachrichten bearbeiten. Im Hauptfenster erstellt **Commit** sofort einen lokalen Commit. Vor einem Push prüfst du das Ziel und die ausstehenden Commits.

Im Statusmenü erzeugen **Commit** und **Commit and Push** in den Modi **Normal** und **Aggregate** eine neue Nachricht für die ausgewählten Änderungen und erstellen automatisch einen lokalen Commit. **One-Click Batch Commit** generiert für jede Gruppe eine eigene Nachricht und erstellt den zugehörigen Commit nur lokal. Alle drei Aktionen laufen im Hintergrund, ohne das Hauptfenster zu öffnen.

Prüfe im Menü das Remote-Repository, den Zielbranch und die noch ausstehenden Commits. Mit **Commit and Push** bestätigst du den Push des neuen Commits und aller aufgeführten Commits. RustGit führt ihn ohne weitere Rückfrage aus.

Du hast die Navigation per Pfeiltasten in den Suchergebnissen ergänzt und gleich noch die Versionsnummer und die Release Notes aktualisiert. Wie verteilst du die **7 Dateien** auf Commits?

| Modus | Ergebnis in diesem Beispiel |
| --- | --- |
| [Normaler Modus](#normaler-modus) | Nur die 5 Dateien für die neue Funktion kommen in den Commit. Die Änderungen für das Release bleiben im Worktree. |
| [Kombinierter Commit](#kombinierter-commit) | Alle 7 Dateien kommen in einen Commit. Zwei Stichpunkte in der Nachricht beschreiben die Änderungen. |
| [Intelligente Aufteilung](#intelligente-aufteilung) | Funktion und Release werden zu zwei Commits, die du getrennt prüfen und rückgängig machen kannst. |

### Normaler Modus

Wähle im Modus **Normal** nur die 5 Dateien für die Tastaturnavigation aus und klicke auf **Generate message**. Die Standardvorlage **Conventional commits** erzeugt einen einzeiligen Betreff. Prüfe die Dateien und Diffs, passe den Betreff bei Bedarf an und klicke auf **Commit**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="Das gesamte RustGit-Fenster mit dem hervorgehobenen normalen Modus unten rechts. Für 5 ausgewählte Dateien wurde der Betreff „💥 feat(search): navigate results with arrow keys“ erstellt.">
</picture>

### Kombinierter Commit

Markiere alle 7 Dateien, wechsle zu **Aggregate** und klicke auf **Generate message**. Die KI fasst die Änderungen in einem Betreff zusammen. Darunter beschreibt sie die Tastaturnavigation und die Vorbereitungen für Version 1.4.0 in zwei Stichpunkten. Mit **Commit** legst du einen einzigen Commit an.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="Das gesamte RustGit-Fenster mit dem hervorgehobenen Modus Aggregate unten rechts. Für alle 7 Dateien steht unter dem Betreff „Add keyboard navigation and prepare 1.4.0“ je ein Punkt zur Suche und zum Release.">
</picture>

> In den Modi Normal und Aggregate kannst du auch einzelne Änderungsblöcke (Hunks) committen. Enthält eine Textdatei mehrere unabhängige Änderungen, die noch nicht im Index sind, markiere in der Diff-Ansicht nur die gewünschten Blöcke.

### Intelligente Aufteilung

#### Schritt 1. Commits planen

Markiere alle 7 Dateien und wähle **Smart batches → Suggest batches**. Die KI gruppiert ganze Dateien. Gruppe 1 enthält den Code der neuen Funktion samt Tests und Dokumentation, Gruppe 2 die Versionsnummer und die Release Notes. Prüfe zuerst die Aufteilung und Reihenfolge. Die Nachrichten auf der rechten Seite erstellst du im nächsten Schritt.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="Das gesamte RustGit-Fenster mit zwei hervorgehobenen Gruppen links im Commit-Plan. Gruppe 1 enthält die 5 Dateien für die Tastaturnavigation, Gruppe 2 enthält package.json und CHANGELOG.md.">
</picture>

RustGit weist dich darauf hin, `package.json` zu prüfen. Hier hat sich nur die Versionsnummer geändert. Die Datei kann also zusammen mit `CHANGELOG.md` bis zum Release warten. Kommt darin auch eine Abhängigkeit hinzu, die die neue Funktion braucht, ziehe die Datei in Gruppe 1 oder führe beide Gruppen zusammen.

#### Schritt 2. Eine Nachricht pro Gruppe erstellen

Klicke auf **Generate all messages**. RustGit geht die markierten Gruppen ohne Betreff der Reihe nach durch und sendet jeweils nur den Diff der aktuellen Gruppe. Du kannst jede Nachricht einzeln bearbeiten oder neu erstellen lassen. Bei einer Unterbrechung bleiben fertige Nachrichten erhalten. Klicke erneut, um die übrigen zu ergänzen.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="Das gesamte RustGit-Fenster mit den beiden hervorgehobenen Nachrichten rechts im Plan. Gruppe 1 hat den Betreff „💥 feat(search): navigate results with arrow keys“, Gruppe 2 den Betreff „🏰 chore(release): bump to 1.4.0 and add notes“.">
</picture>

- **Beide Gruppen jetzt committen.** Prüfe die Änderungen und klicke auf **Commit 2 groups**. Git legt zwei Commits in der angezeigten Reihenfolge an.
- **Heute die Funktion committen, am Freitag die Version veröffentlichen.** Entferne das Häkchen bei Gruppe 2 und klicke auf **Commit 1 group**. Die Änderungen an `package.json` und `CHANGELOG.md` bleiben im Worktree.

## Schnellstart

Arbeite mit der [Desktop-App](#desktop-app) in einem lokalen Repository oder probiere die Aufteilung in mehrere Commits mit Beispieldaten in der [Browser-Demo](#browser-demo) aus.

Installiere Git, Node.js 22.13 oder eine neuere Version sowie npm. Klone dann das Repository. Hast du den Quellcode schon, wechsle ins Projektverzeichnis und wähle eine der beiden Startmöglichkeiten.

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### Desktop-App

RustGit unterstützt Macs mit Apple-Chip und Windows x64. Installiere die stabile Rust-Version und richte die Systemabhängigkeiten nach der [Anleitung für Tauri 2](https://v2.tauri.app/start/prerequisites/) ein. Unter Windows brauchst du außerdem WebView2.

Führe im Stammverzeichnis des Projekts folgende Befehle aus.

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

Die Desktop-App führt echte Git-Befehle aus. Öffne zum Ausprobieren ein Test-Repository und wechsle mit `⌘K` unter macOS oder `Ctrl+K` unter Windows in den Commit-Bereich. Schreibe die Nachricht selbst oder [richte den Commit-Assistenten ein](#ki-und-datenschutz).

Drücke zweimal `Shift`, um **Search Everywhere** zu öffnen. Dort kannst du nach Dateien, Symbolen, Text und Aktionen suchen oder den Git-Verlauf durchsuchen. Mit `Tab` wechselst du die Kategorie, mit `Enter` öffnest du den ausgewählten Treffer oder führst die Aktion aus.

Unter **Settings → Appearance & Behavior → Appearance & Layout → Interface language** kannst du Englisch, vereinfachtes Chinesisch oder die Systemsprache wählen. Die Ausgabesprache der KI lässt sich separat einstellen.

Ein Pull setzt einen sauberen Worktree voraus und ist nur per Fast-Forward möglich. RustGit führt keine Force-Pushes aus. [Mehr zu Git-Aktionen und Schutzmaßnahmen](../../rust-git-desktop/README.md#git-操作与保护).

### Browser-Demo

Die Demo nutzt ein Beispiel-Repository im Arbeitsspeicher und simuliert die Gruppierung und die Nachrichten anhand der Dateipfade. Du brauchst weder Rust noch eine KI-Konfiguration. Die Demo führt keine Git-Befehle aus und greift weder auf Remotes noch auf Modelle zu.

Führe im Stammverzeichnis des Projekts folgende Befehle aus.

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Öffne die lokale URL, die Vite ausgibt, und versuche, eine Gruppe für später zurückzustellen.

1. Lass in `iccs-admin-web` die fünf vorausgewählten Dateien markiert und wähle zusätzlich `SampleList.tsx` aus.
2. Wähle **Smart batches → Generate commit plan**. Prüfe die drei vorgeschlagenen Gruppen und die zugehörigen Nachrichten.
3. Entferne das Häkchen bei der Gruppe mit `.env.test` und klicke auf **Commit 2 batches**. Im Verlauf erscheinen zwei neue Commits. `.env.test` und `.openidea/.gitignore` bleiben im Worktree.

Lade die Seite neu, um die Demo zurückzusetzen. Für die Offline-Nutzung führe in `rust-git-prototype/` den Befehl `npm run build` aus und öffne `dist/RustGit.html`.

## KI und Datenschutz

1. **Client einrichten.** Melde dich für Codex CLI oder Claude Code zunächst lokal an. Für Ollama, OpenAI-kompatible APIs, Azure OpenAI oder Anthropic kannst du unter **Settings → AI → LLM Clients** eine Verbindung hinzufügen oder bearbeiten. Falls ein Schlüssel nötig ist, gib den Namen der Umgebungsvariable an, die ihn enthält.
2. **Vorlagen auswählen.** Wähle unter **Settings → AI → Commit Assistant** den Client, die Ausgabesprache und die Prompts global oder für den aktuellen Worktree. Für Normal, Aggregate, die Aufteilung und die einzelnen Gruppennachrichten kannst du jeweils eigene Vorlagen verwenden.
3. **Übertragung prüfen.** Öffne das Menü neben der Schaltfläche zum Erstellen einer Nachricht oder eines Plans und wähle **Preview current input… → Review actual diff…**. So siehst du, welche Daten an welches Ziel gehen. Die Vorschau ruft kein Modell auf.

> **Beim Erstellen eines Plans oder einer Nachricht sendet RustGit den ausgewählten Diff direkt an den konfigurierten Client.** Auch eine lokale CLI kann Cloud-Dienste nutzen. Commit-Entwürfe liegen im Klartext in `~/.rust-git/rust-git.sqlite3`. Sicherungskopien der Datenbank sind ebenfalls unverschlüsselt.

## Entwicklung und Dokumentation

Die Desktop-App basiert auf Tauri 2, Rust, React und TypeScript. In `rust-git-desktop/` startest du die Tests mit `npm test` und `npm run test:rust`. Mit `npm run desktop:build` erstellst du die ausführbare Release-Datei. Die [Build-Anleitung](../../rust-git-desktop/README.md#运行与构建) beschreibt, wie du ein macOS-App-Bundle oder eine ZIP-Datei für Windows erstellst.

Wenn du [ein Problem meldest](https://github.com/liuyha/RustGit/issues), gib bitte dein Betriebssystem, die Git-Version und die Schritte zum Reproduzieren an.

[Desktop-App](../../rust-git-desktop/README.md) · [Browser-Demo](../../rust-git-prototype/README.md) · [Produktdesign](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [Lokale Speicherung](../../docs/RustGit-工作空间持久化设计.md) · [Abnahmetests](../../docs/RustGit-桌面版验收.md) · [Mitwirken](../../AGENTS.md)
