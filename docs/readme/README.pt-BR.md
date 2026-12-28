<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>Um cliente Git para desktop desenvolvido em Rust</strong>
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
  <a href="README.it.md">Italiano</a> ·
  <strong>Português&nbsp;(Brasil)</strong> ·
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#git-em-um-só-lugar">Git em um só lugar</a> ·
  <a href="#commits-com-ia">Commits com IA</a> ·
  <a href="#início-rápido"><strong>Início rápido</strong></a>
</p>

## Git em um só lugar

Gerencie vários repositórios em uma única janela. Escolha a branch à esquerda, confira o histórico e as diferenças no centro e selecione os arquivos para o commit à direita. Quando você troca de projeto, o RustGit mantém os arquivos abertos, os rascunhos de mensagens e os planos de commit de cada árvore de trabalho.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="Janela do RustGit com a branch search selecionada à esquerda, o grafo de commits e as alterações no centro e 5 dos 7 arquivos marcados à direita.">
</picture>

- **Gerencie repositórios.** Crie, clone ou abra um repositório. Acesse os projetos recentes pela barra de menus do macOS ou pela bandeja do sistema do Windows. Ao fechar a janela, o RustGit continua em segundo plano. Para sair do aplicativo, escolha **Quit RustGit**.
- **Leia os arquivos do projeto.** O código usa realce de sintaxe no estilo do IntelliJ IDEA. Os arquivos Markdown abrem na prévia com um sumário recolhível à esquerda. Selecione **Source + Preview** para ver também o código-fonte.
- **Rastreie alterações.** Filtre os commits por autor, data ou caminho. Veja quem fez a última alteração em uma linha e compare duas versões lado a lado.
- **Gerencie branches.** Crie uma branch a partir de um commit anterior, compare duas branches, confira a prévia do merge e resolva conflitos em um editor de três painéis.
- **Escolha o que incluir no commit.** Marcar um arquivo não altera o índice do Git. Nos arquivos com a indicação **Index only**, o RustGit inclui no commit apenas a versão que já está na área de preparação. As edições posteriores ficam na árvore de trabalho.
- **Revise o push.** Expanda a lista de commits a enviar e confira o repositório remoto e a branch de destino. Se o push falhar, os commits locais ficam salvos. Basta repetir o push.

## Commits com IA

Conecte o [Codex CLI, o Claude Code, o Ollama ou outro cliente](#ia-e-privacidade) para que a IA escreva uma mensagem de commit com base nas alterações selecionadas ou agrupe primeiro os arquivos por objetivo. Você pode editar os grupos e as mensagens. Na janela principal, **Commit** cria o commit local imediatamente. Antes do push, confira o destino e os commits pendentes.

No menu da bandeja do sistema, **Commit** e **Commit and Push** geram uma nova mensagem com base nas alterações marcadas e criam automaticamente um commit local nos modos **Normal** e **Aggregate**. **One-Click Batch Commit** gera uma mensagem e cria um commit local por grupo sem fazer push. As três ações são executadas em segundo plano sem abrir a janela principal.

Confira no menu o repositório remoto, a branch de destino e os commits pendentes de envio. Ao escolher **Commit and Push**, você confirma o envio do novo commit e de todos os commits da lista. O RustGit faz o push sem pedir outra confirmação.

Você adicionou a navegação por teclado aos resultados de busca e aproveitou para atualizar o número da versão e as notas de lançamento. Como distribuir esses **7 arquivos** entre os commits?

| Modo | Resultado neste exemplo |
| --- | --- |
| [Modo normal](#modo-normal) | Um commit com os 5 arquivos da funcionalidade. As alterações do lançamento ficam na árvore de trabalho. |
| [Modo agregado](#modo-agregado) | Um único commit com os 7 arquivos e dois tópicos no corpo da mensagem. |
| [Divisão inteligente](#divisão-inteligente) | Dois commits, um para a funcionalidade e outro para o lançamento. Você pode revisá-los ou revertê-los separadamente. |

### Modo normal

No modo **Normal**, marque apenas os 5 arquivos da navegação por teclado e clique em **Generate message**. O modelo padrão **Conventional commits** gera um título de uma linha. Confira os arquivos e as diferenças, edite o título se necessário e clique em **Commit**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="Janela completa do RustGit com o modo normal em destaque no canto inferior direito. O título gerado para os 5 arquivos selecionados é “💥 feat(search): navigate results with arrow keys”.">
</picture>

### Modo agregado

Marque os 7 arquivos, mude para **Aggregate** e clique em **Generate message**. A IA resume as alterações em um título e descreve em tópicos separados a navegação por teclado e a preparação da versão 1.4.0. Ao clicar em **Commit**, você adiciona um único commit ao histórico do Git.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="Janela completa do RustGit com o modo agregado em destaque no canto inferior direito. Os 7 arquivos estão selecionados. Abaixo do título “Add keyboard navigation and prepare 1.4.0” aparecem dois tópicos sobre a busca e a atualização de versão.">
</picture>

> Os modos normal e agregado também permitem fazer commits por blocos de alterações. Se um arquivo de texto tiver várias alterações independentes fora da área de preparação, marque apenas os blocos desejados na visualização de diferenças.

### Divisão inteligente

#### Etapa 1. Gere o plano de commits

Marque os 7 arquivos e escolha **Smart batches → Suggest batches**. A IA agrupa arquivos inteiros. O primeiro grupo reúne o código da funcionalidade, os testes e a documentação. O segundo contém o número da versão e as notas de lançamento. Confira a composição e a ordem dos grupos antes de gerar as mensagens à direita.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="Janela completa do RustGit com dois grupos em destaque à esquerda do plano de commits. O primeiro contém os 5 arquivos da navegação por teclado e o segundo contém package.json e CHANGELOG.md.">
</picture>

O RustGit pede que você confira o arquivo `package.json`. Neste caso, só o número da versão mudou. Você pode deixar esse arquivo junto com `CHANGELOG.md` até o dia do lançamento. Se ele também adicionar uma dependência necessária à nova funcionalidade, arraste-o para o primeiro grupo ou junte os dois grupos.

#### Etapa 2. Gere uma mensagem para cada grupo

Clique em **Generate all messages**. O RustGit percorre, em ordem, os grupos marcados que ainda não têm título. A cada solicitação, envia apenas as diferenças do grupo atual. Você pode editar ou gerar novamente uma mensagem específica. Se o processo for interrompido, as mensagens prontas ficam salvas. Clique de novo para gerar as que faltam.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="Janela completa do RustGit com as duas mensagens em destaque à direita do plano. A do primeiro grupo é “💥 feat(search): navigate results with arrow keys” e a do segundo é “🏰 chore(release): bump to 1.4.0 and add notes”.">
</picture>

- **Faça os dois commits agora.** Revise as alterações e clique em **Commit 2 groups**. Os dois commits entram no histórico do Git na ordem exibida.
- **Faça o commit da funcionalidade hoje e publique na sexta-feira.** Desmarque o segundo grupo e clique em **Commit 1 group**. As alterações em `package.json` e `CHANGELOG.md` ficam na árvore de trabalho.

## Início rápido

Use o [aplicativo para desktop](#aplicativo-para-desktop) para trabalhar com um repositório local ou experimente dividir as alterações em vários commits com os dados de exemplo da [demonstração no navegador](#demonstração-no-navegador).

Instale o Git, o Node.js 22.13 ou superior e o npm. Em seguida, clone o repositório. Se já tiver o código-fonte, entre na pasta raiz do projeto e escolha uma das opções abaixo.

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### Aplicativo para desktop

O RustGit funciona em Macs com chip Apple e no Windows x64. Instale a versão estável do Rust e siga o [guia de pré-requisitos do Tauri 2](https://v2.tauri.app/start/prerequisites/) para configurar as dependências do sistema. No Windows, você também precisa do WebView2.

Execute os comandos a seguir na raiz do projeto.

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

O aplicativo para desktop executa comandos reais do Git. Para começar, abra um repositório de teste e pressione `⌘K` no macOS ou `Ctrl+K` no Windows para acessar o painel de commit. Escreva a mensagem ou [configure o assistente de commit](#ia-e-privacidade).

Pressione `Shift` duas vezes para abrir o **Search Everywhere**. Você pode buscar arquivos, símbolos, texto e ações ou pesquisar no histórico do Git. Pressione `Tab` para mudar de categoria e `Enter` para abrir o resultado selecionado ou executar a ação.

Em **Settings → Appearance & Behavior → Appearance & Layout → Interface language**, escolha inglês, chinês simplificado ou o idioma do sistema. Você pode definir o idioma das respostas da IA separadamente.

Para fazer pull, a árvore de trabalho precisa estar limpa e o merge deve ser do tipo fast-forward. O RustGit nunca força um push. [Saiba mais sobre as operações do Git e as proteções](../../rust-git-desktop/README.md#git-操作与保护).

### Demonstração no navegador

A demonstração usa um repositório de exemplo em memória e simula os grupos e as mensagens com base nos caminhos dos arquivos. Você não precisa instalar o Rust nem configurar a IA. A demonstração não executa comandos do Git, não acessa repositórios remotos nem faz chamadas a modelos.

Execute os comandos a seguir na raiz do projeto.

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Abra o endereço local exibido pelo Vite e tente deixar um grupo de alterações para depois.

1. Em `iccs-admin-web`, mantenha os cinco arquivos selecionados e marque também `SampleList.tsx`.
2. Escolha **Smart batches → Generate commit plan**. Revise os três grupos gerados na demonstração e as mensagens de cada um.
3. Desmarque o grupo de `.env.test` e clique em **Commit 2 batches**. O histórico ganha dois commits. `.env.test` e `.openidea/.gitignore` ficam na árvore de trabalho.

Recarregue a página para restaurar o exemplo. Para testar offline, execute `npm run build` em `rust-git-prototype/` e abra `dist/RustGit.html`.

## IA e privacidade

1. **Configure o cliente.** Para usar o Codex CLI ou o Claude Code, faça login primeiro no seu computador. Para Ollama, APIs compatíveis com OpenAI, Azure OpenAI ou Anthropic, adicione ou edite a conexão em **Settings → AI → LLM Clients**. Se for preciso usar uma chave, informe o nome da variável de ambiente que a armazena.
2. **Escolha os modelos de mensagem.** Em **Settings → AI → Commit Assistant**, selecione o cliente, o idioma de saída e os prompts para todos os projetos ou apenas para a árvore de trabalho atual. Você pode usar modelos diferentes para os modos normal e agregado, o plano de commits e as mensagens de cada grupo.
3. **Confira o que será enviado.** No menu ao lado do botão de geração, escolha **Preview current input… → Review actual diff…** para verificar o conteúdo e o destino. A prévia não chama o modelo.

> **Ao gerar um plano ou uma mensagem, o RustGit envia as diferenças selecionadas diretamente ao cliente configurado.** Mesmo uma CLI local pode usar serviços em nuvem. Os rascunhos de commit são salvos em texto simples em `~/.rust-git/rust-git.sqlite3`. Os backups do banco de dados também não são criptografados.

## Desenvolvimento e documentação

O aplicativo usa Tauri 2, Rust, React e TypeScript. Em `rust-git-desktop/`, rode `npm test` e `npm run test:rust` para executar os testes. Use `npm run desktop:build` para gerar o executável de produção. O [guia de compilação](../../rust-git-desktop/README.md#运行与构建) explica como criar o pacote do macOS ou um ZIP para Windows.

Ao [relatar um problema](https://github.com/liuyha/RustGit/issues), informe o sistema operacional, a versão do Git e os passos para reproduzi-lo.

[Aplicativo para desktop](../../rust-git-desktop/README.md) · [Demonstração](../../rust-git-prototype/README.md) · [Projeto do produto](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [Armazenamento local](../../docs/RustGit-工作空间持久化设计.md) · [Testes de aceitação](../../docs/RustGit-桌面版验收.md) · [Como contribuir](../../AGENTS.md)
