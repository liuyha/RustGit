<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>Un client Git per desktop sviluppato in Rust</strong>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a><br>
  <a href="README.id.md">Bahasa&nbsp;Indonesia</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <strong>Italiano</strong> ·
  <a href="README.pt-BR.md">Português&nbsp;(Brasil)</a> ·
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#git-in-un-solo-posto">Git in un solo posto</a> ·
  <a href="#commit-assistiti-dallia">Commit assistiti dall’IA</a> ·
  <a href="#guida-rapida"><strong>Guida rapida</strong></a>
</p>

## Git in un solo posto

Gestisci più repository in una sola finestra. Scegli il branch a sinistra, esamina la cronologia e le differenze al centro, poi seleziona i file e prepara il commit a destra. Quando cambi progetto, RustGit conserva per ogni worktree i file aperti, le bozze dei messaggi e i piani di suddivisione dei commit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="Finestra di RustGit con il branch search selezionato a sinistra, il grafo dei commit e le modifiche ai file al centro e 5 file selezionati su 7 a destra.">
</picture>

- **Gestisci i repository.** Crea, clona o apri un repository. Torna ai progetti recenti dalla barra dei menu di macOS o dall’area di notifica di Windows. Quando chiudi la finestra, RustGit continua a funzionare in background. Per uscire dall’app, scegli **Quit RustGit**.
- **Leggi i file del progetto.** Il codice usa l’evidenziazione della sintassi in stile IntelliJ IDEA. I file Markdown si aprono in anteprima con un indice comprimibile a sinistra. Scegli **Source + Preview** per vedere anche il sorgente.
- **Ricostruisci le modifiche.** Filtra i commit per autore, data o percorso. Scopri chi ha modificato per ultimo una riga e confronta due versioni affiancate.
- **Gestisci i branch.** Crea un branch da un commit precedente, confronta due branch, visualizza un’anteprima del merge e risolvi i conflitti in un editor a tre riquadri.
- **Scegli cosa includere.** Selezionare un file non modifica l’indice di Git. Per i file contrassegnati con **Index only**, RustGit include nel commit solo la versione già presente nell’indice. Le modifiche successive restano nel worktree.
- **Controlla il push.** Espandi l’elenco dei commit in uscita e verifica il repository remoto e il branch di destinazione. Se il push non riesce, i commit locali restano intatti. Ti basta ripetere il push.

## Commit assistiti dall’IA

Collega [Codex CLI, Claude Code, Ollama o un altro client](#ia-e-privacy). L’IA può scrivere un messaggio di commit a partire dalle modifiche selezionate oppure raggruppare prima i file per obiettivo. Puoi modificare sia i gruppi sia i messaggi. Nella finestra principale, **Commit** crea subito un commit locale. Prima del push, verifica la destinazione e i commit da inviare.

Nel menu dell’area di notifica, **Commit** e **Commit and Push** generano un nuovo messaggio dalle modifiche selezionate e creano automaticamente un commit locale nelle modalità **Normal** e **Aggregate**. **One-Click Batch Commit** genera un messaggio e crea un commit locale per ogni gruppo senza eseguire il push. Le tre operazioni si svolgono in background senza aprire la finestra principale.

Controlla nel menu il repository remoto, il branch di destinazione e i commit in attesa di invio. Scegliendo **Commit and Push** confermi il push del nuovo commit insieme a tutti quelli elencati. RustGit lo esegue senza chiedere altre conferme.

Hai aggiunto la navigazione da tastiera ai risultati di ricerca e hai anche aggiornato il numero di versione e le note di rilascio. Come distribuiresti questi **7 file** tra i commit?

| Modalità | Risultato in questo esempio |
| --- | --- |
| [Modalità normale](#modalità-normale) | Un commit per i 5 file della funzionalità. Le modifiche per il rilascio restano nel worktree. |
| [Modalità aggregata](#modalità-aggregata) | Un solo commit per tutti e 7 i file, con due punti elenco nel corpo del messaggio. |
| [Suddivisione intelligente](#suddivisione-intelligente) | Due commit, uno per la funzionalità e uno per il rilascio. Puoi esaminarli o annullarli separatamente. |

### Modalità normale

In modalità **Normal**, seleziona solo i 5 file della navigazione da tastiera e fai clic su **Generate message**. Il modello predefinito **Conventional commits** genera un titolo di una riga. Verifica i file e le differenze, modifica il titolo se necessario e fai clic su **Commit**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="Finestra completa di RustGit con la modalità normale evidenziata in basso a destra. Per i 5 file selezionati è stato generato il titolo «💥 feat(search): navigate results with arrow keys».">
</picture>

### Modalità aggregata

Seleziona tutti e 7 i file, passa alla modalità **Aggregate** e fai clic su **Generate message**. L’IA riassume le modifiche in un titolo e descrive in due punti distinti la navigazione da tastiera e i preparativi per la versione 1.4.0. Un clic su **Commit** aggiunge un solo commit alla cronologia di Git.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="Finestra completa di RustGit con la modalità aggregata evidenziata in basso a destra. Sono selezionati 7 file. Sotto il titolo «Add keyboard navigation and prepare 1.4.0» compaiono due voci per la ricerca e il rilascio.">
</picture>

> Nelle modalità normale e aggregata puoi anche creare commit per blocchi di modifiche (hunk). Se un file di testo ha più modifiche indipendenti ancora fuori dall’indice, seleziona solo quelle che ti interessano nella vista delle differenze.

### Suddivisione intelligente

#### Passaggio 1. Genera un piano di commit

Seleziona tutti e 7 i file e scegli **Smart batches → Suggest batches**. L’IA raggruppa i file interi. Il primo gruppo include il codice della funzionalità, i test e la documentazione. Il secondo contiene il numero di versione e le note di rilascio. Verifica i gruppi e il loro ordine prima di generare i messaggi sulla destra.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="Finestra completa di RustGit con due gruppi evidenziati a sinistra nel piano di commit. Il primo contiene i 5 file della navigazione da tastiera, il secondo package.json e CHANGELOG.md.">
</picture>

RustGit ti invita a controllare `package.json`. Qui cambia solo il numero di versione, quindi puoi lasciarlo insieme a `CHANGELOG.md` fino al rilascio. Se il file aggiunge anche una dipendenza necessaria alla nuova funzionalità, trascinalo nel primo gruppo oppure unisci i due gruppi.

#### Passaggio 2. Genera un messaggio per ogni gruppo

Fai clic su **Generate all messages**. RustGit elabora in ordine i gruppi selezionati che non hanno ancora un titolo, inviando ogni volta solo le differenze del gruppo corrente. Puoi modificare o rigenerare un singolo messaggio. Se la generazione si interrompe, i messaggi già pronti vengono conservati. Fai di nuovo clic per completare quelli mancanti.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="Finestra completa di RustGit con i due messaggi evidenziati a destra nel piano. Il primo gruppo riporta «💥 feat(search): navigate results with arrow keys» e il secondo «🏰 chore(release): bump to 1.4.0 and add notes».">
</picture>

- **Crea entrambi i commit adesso.** Controlla le modifiche e fai clic su **Commit 2 groups**. Nella cronologia di Git compaiono due commit nell’ordine indicato.
- **Salva la funzionalità oggi e pubblica venerdì.** Deseleziona il secondo gruppo e fai clic su **Commit 1 group**. Le modifiche a `package.json` e `CHANGELOG.md` rimangono nel worktree.

## Guida rapida

Usa l’[applicazione desktop](#applicazione-desktop) con i repository locali o prova a suddividere le modifiche in più commit con i dati di esempio della [demo nel browser](#demo-nel-browser).

Installa Git, Node.js 22.13 o successivo e npm, quindi clona il repository. Se hai già il codice sorgente, passa alla directory principale del progetto e scegli una delle due modalità di avvio.

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### Applicazione desktop

RustGit supporta i Mac con chip Apple e Windows x64. Installa la versione stabile di Rust e segui la [guida ai prerequisiti di Tauri 2](https://v2.tauri.app/start/prerequisites/) per configurare le dipendenze di sistema. Su Windows serve anche WebView2.

Esegui questi comandi dalla directory principale del progetto.

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

L’applicazione desktop esegue comandi Git reali. Per iniziare, apri un repository di prova e premi `⌘K` su macOS o `Ctrl+K` su Windows per passare al pannello dei commit. Puoi scrivere il messaggio a mano o [configurare l’assistente per i commit](#ia-e-privacy).

Premi due volte `Shift` per aprire **Search Everywhere**. Puoi cercare file, simboli, testo e azioni o fare una ricerca nella cronologia di Git. Usa `Tab` per cambiare categoria e `Enter` per aprire il risultato selezionato o eseguire l’azione.

In **Settings → Appearance & Behavior → Appearance & Layout → Interface language** puoi scegliere l’inglese, il cinese semplificato o la lingua di sistema. Puoi impostare separatamente la lingua delle risposte dell’IA.

Il pull richiede un worktree pulito ed è consentito solo se è possibile un merge fast-forward. RustGit non forza mai il push. [Consulta le operazioni Git e le misure di protezione](../../rust-git-desktop/README.md#git-操作与保护).

### Demo nel browser

La demo usa un repository di esempio in memoria e simula il raggruppamento e la generazione dei messaggi in base ai percorsi dei file. Non serve installare Rust né configurare l’IA. La demo non esegue comandi Git, non accede a repository remoti e non invoca modelli.

Esegui questi comandi dalla directory principale del progetto.

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Apri l’indirizzo locale mostrato da Vite e prova a rimandare il commit di un gruppo.

1. In `iccs-admin-web`, lascia selezionati i cinque file iniziali e seleziona anche `SampleList.tsx`.
2. Scegli **Smart batches → Generate commit plan**. Controlla i tre gruppi proposti dalla demo e i rispettivi messaggi.
3. Deseleziona il gruppo di `.env.test` e fai clic su **Commit 2 batches**. Nella cronologia compaiono due nuovi commit. `.env.test` e `.openidea/.gitignore` rimangono nel worktree.

Ricarica la pagina per ripristinare l’esempio. Per provarlo offline, esegui `npm run build` in `rust-git-prototype/` e apri `dist/RustGit.html`.

## IA e privacy

1. **Configura il client.** Per Codex CLI o Claude Code, accedi prima dal tuo computer. Per Ollama, API compatibili con OpenAI, Azure OpenAI o Anthropic, aggiungi o modifica la connessione in **Settings → AI → LLM Clients**. Se serve una chiave, inserisci il nome della variabile d’ambiente che la contiene.
2. **Scegli i modelli di messaggio.** In **Settings → AI → Commit Assistant**, scegli il client, la lingua di output e i prompt a livello globale o per il worktree corrente. Puoi usare modelli diversi per le modalità normale e aggregata, il piano di commit e i messaggi dei singoli gruppi.
3. **Controlla i dati da inviare.** Dal menu accanto al pulsante di generazione scegli **Preview current input… → Review actual diff…** per verificare il contenuto e la destinazione. L’anteprima non invoca il modello.

> **Quando generi un piano o un messaggio, RustGit invia le differenze selezionate direttamente al client configurato.** Anche una CLI locale può usare servizi cloud. Le bozze dei commit vengono salvate in chiaro in `~/.rust-git/rust-git.sqlite3`. Anche le copie di backup del database sono prive di cifratura.

## Sviluppo e documentazione

L’applicazione usa Tauri 2, Rust, React e TypeScript. In `rust-git-desktop/` avvia i test con `npm test` e `npm run test:rust`. Usa `npm run desktop:build` per compilare l’eseguibile di rilascio. La [guida alla compilazione](../../rust-git-desktop/README.md#运行与构建) spiega come creare un bundle per macOS o un archivio ZIP per Windows.

Quando [segnali un problema](https://github.com/liuyha/RustGit/issues), indica il sistema operativo, la versione di Git e i passaggi per riprodurlo.

[Applicazione desktop](../../rust-git-desktop/README.md) · [Demo](../../rust-git-prototype/README.md) · [Progettazione](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [Dati locali](../../docs/RustGit-工作空间持久化设计.md) · [Test di accettazione](../../docs/RustGit-桌面版验收.md) · [Come contribuire](../../AGENTS.md)
