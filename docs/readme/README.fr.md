<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>Un client Git de bureau développé en Rust</strong>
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
  <strong>Français</strong> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.pt-BR.md">Português&nbsp;(Brasil)</a> ·
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#tout-git-dans-une-seule-fenêtre">Tout Git dans une seule fenêtre</a> ·
  <a href="#commits-assistés-par-ia">Commits assistés par IA</a> ·
  <a href="#démarrage-rapide"><strong>Démarrage rapide</strong></a>
</p>

## Tout Git dans une seule fenêtre

Gérez plusieurs dépôts dans la même fenêtre. Choisissez une branche à gauche, examinez l’historique et les différences au centre, puis sélectionnez les fichiers et préparez votre commit à droite. Quand vous changez de projet, RustGit conserve les fichiers ouverts, les brouillons de messages et les plans de commits de chaque arbre de travail.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="Fenêtre de RustGit avec la branche search sélectionnée à gauche, le graphe des commits et les modifications au centre, et 5 fichiers cochés sur 7 à droite.">
</picture>

- **Gérez vos dépôts.** Créez, clonez ou ouvrez un dépôt. Retrouvez vos projets récents dans la barre des menus de macOS ou la zone de notification de Windows. RustGit continue de fonctionner en arrière-plan quand vous fermez la fenêtre. Pour quitter l’application, choisissez **Quit RustGit**.
- **Consultez les fichiers du projet.** Le code reprend la coloration syntaxique d’IntelliJ IDEA. Les fichiers Markdown s’ouvrent en mode aperçu avec un sommaire repliable à gauche. Sélectionnez **Source + Preview** pour afficher aussi le texte source.
- **Retracez une modification.** Filtrez les commits par auteur, date ou chemin. Identifiez la dernière personne à avoir modifié une ligne et comparez deux versions côte à côte.
- **Gérez les branches.** Créez une branche à partir d’un ancien commit, comparez deux branches, prévisualisez le résultat d’une fusion et résolvez les conflits dans un éditeur à trois volets.
- **Choisissez les modifications à inclure.** Cocher un fichier ne modifie pas l’index de Git. Pour les fichiers marqués **Index only**, RustGit inclut uniquement la version indexée dans le commit. Les modifications ultérieures restent dans l’arbre de travail.
- **Vérifiez l’envoi.** Dépliez la liste des commits à envoyer et vérifiez le dépôt distant et la branche cible. Si le push échoue, vos commits locaux sont conservés. Vous pouvez relancer uniquement le push.

## Commits assistés par IA

Connectez [Codex CLI, Claude Code, Ollama ou un autre client](#ia-et-confidentialité) pour que l’IA rédige un message à partir des différences sélectionnées ou regroupe d’abord les fichiers par objectif. Vous pouvez modifier les groupes et les messages. Dans la fenêtre principale, **Commit** crée immédiatement le commit local. Avant le push, vérifiez la destination et les commits à envoyer.

Dans le menu de la zone de notification, **Commit** et **Commit and Push** génèrent un nouveau message à partir des modifications cochées et créent automatiquement un commit local en mode **Normal** ou **Aggregate**. **One-Click Batch Commit** génère un message et crée un commit local par groupe sans effectuer de push. Ces trois actions s’exécutent en arrière-plan sans ouvrir la fenêtre principale.

Vérifiez dans le menu le dépôt distant, la branche cible et les commits en attente d’envoi. En choisissant **Commit and Push**, vous confirmez l’envoi du nouveau commit et de tous ceux de la liste. RustGit les envoie sans autre demande de confirmation.

Vous avez ajouté la navigation au clavier aux résultats de recherche et, au passage, mis à jour le numéro de version et les notes de publication. Comment répartir ces **7 fichiers** entre les commits ?

| Mode | Résultat dans cet exemple |
| --- | --- |
| [Mode normal](#mode-normal) | Un commit pour les 5 fichiers de la fonctionnalité. Les changements liés à la publication restent dans l’arbre de travail. |
| [Mode agrégé](#mode-agrégé) | Un seul commit pour les 7 fichiers, avec deux points dans le corps du message. |
| [Répartition intelligente](#répartition-intelligente) | Deux commits, un pour la fonctionnalité et un pour la publication. Vous pouvez les examiner ou les annuler séparément. |

### Mode normal

En mode **Normal**, cochez uniquement les 5 fichiers liés à la navigation au clavier et cliquez sur **Generate message**. Le modèle par défaut **Conventional commits** génère un titre sur une ligne. Vérifiez les fichiers et les différences, modifiez le titre si nécessaire, puis cliquez sur **Commit**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="Fenêtre complète de RustGit avec le mode normal en surbrillance en bas à droite. Le titre généré pour les 5 fichiers sélectionnés est « 💥 feat(search): navigate results with arrow keys ».">
</picture>

### Mode agrégé

Cochez les 7 fichiers, passez en mode **Aggregate** et cliquez sur **Generate message**. L’IA résume les modifications dans un titre, puis détaille en deux points la navigation au clavier et la préparation de la version 1.4.0. Un clic sur **Commit** ajoute un seul commit à l’historique.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="Fenêtre complète de RustGit avec le mode agrégé en surbrillance en bas à droite. Pour les 7 fichiers sélectionnés, le titre « Add keyboard navigation and prepare 1.4.0 » est suivi de deux points sur la recherche et la nouvelle version.">
</picture>

> Les modes normal et agrégé permettent aussi de créer des commits par bloc de modifications. Si un fichier texte contient plusieurs changements distincts qui ne sont pas encore indexés, cochez uniquement les blocs voulus dans la vue des différences.

### Répartition intelligente

#### Étape 1. Préparer le plan de commits

Cochez les 7 fichiers et choisissez **Smart batches → Suggest batches**. L’IA répartit les fichiers entiers en deux groupes. Le premier réunit le code de la fonctionnalité, les tests et la documentation. Le second contient le numéro de version et les notes de publication. Vérifiez la composition et l’ordre des groupes avant de générer les messages à droite.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="Fenêtre complète de RustGit avec deux groupes en surbrillance à gauche du plan. Le premier contient les 5 fichiers de navigation au clavier, le second contient package.json et CHANGELOG.md.">
</picture>

RustGit vous invite à vérifier `package.json`. Ici, seul le numéro de version change. Vous pouvez donc garder ce fichier avec `CHANGELOG.md` jusqu’à la publication. S’il ajoute aussi une dépendance nécessaire à la fonctionnalité, faites-le glisser dans le premier groupe ou fusionnez les deux groupes.

#### Étape 2. Générer un message par groupe

Cliquez sur **Generate all messages**. RustGit traite dans l’ordre les groupes cochés qui n’ont pas encore de titre. À chaque requête, seules les différences du groupe en cours sont envoyées. Vous pouvez modifier ou régénérer chaque message séparément. En cas d’interruption, les messages terminés sont conservés. Cliquez à nouveau pour générer ceux qui manquent.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="Fenêtre complète de RustGit avec les deux messages en surbrillance à droite du plan. Le premier groupe affiche « 💥 feat(search): navigate results with arrow keys » et le second « 🏰 chore(release): bump to 1.4.0 and add notes ».">
</picture>

- **Créer les deux commits maintenant.** Vérifiez les changements, puis cliquez sur **Commit 2 groups**. Les deux commits s’ajoutent à l’historique Git dans l’ordre indiqué.
- **Enregistrer la fonctionnalité aujourd’hui et publier vendredi.** Décochez le deuxième groupe et cliquez sur **Commit 1 group**. Les modifications de `package.json` et de `CHANGELOG.md` restent dans l’arbre de travail.

## Démarrage rapide

Travaillez sur un dépôt local avec l’[application de bureau](#application-de-bureau) ou testez la répartition des changements en plusieurs commits sur les données d’exemple de la [démo dans le navigateur](#démo-dans-le-navigateur).

Installez Git, Node.js 22.13 ou une version ultérieure et npm, puis clonez le dépôt. Si vous avez déjà le code source, placez-vous à la racine du projet et choisissez l’un des deux modes de lancement.

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### Application de bureau

RustGit fonctionne sur les Mac avec puce Apple et sous Windows x64. Installez la version stable de Rust et suivez le [guide des prérequis de Tauri 2](https://v2.tauri.app/start/prerequisites/) pour les dépendances système. Sous Windows, WebView2 est également nécessaire.

Exécutez les commandes suivantes à la racine du projet.

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

L’application de bureau exécute de vraies commandes Git. Pour commencer, ouvrez un dépôt de test et appuyez sur `⌘K` sous macOS ou `Ctrl+K` sous Windows pour accéder au panneau de commit. Rédigez votre message ou [configurez l’assistant de commit](#ia-et-confidentialité).

Appuyez deux fois sur `Shift` pour ouvrir **Search Everywhere**. Vous pouvez y rechercher des fichiers, des symboles, du texte et des actions, ou effectuer une recherche dans l’historique Git. Appuyez sur `Tab` pour changer de catégorie et sur `Enter` pour ouvrir le résultat sélectionné ou exécuter l’action.

Dans **Settings → Appearance & Behavior → Appearance & Layout → Interface language**, choisissez l’anglais, le chinois simplifié ou la langue du système. La langue de sortie de l’IA se règle séparément.

Un pull exige un arbre de travail propre et une fusion en avance rapide (fast-forward). RustGit ne force jamais un push. [Consulter les opérations Git et les protections](../../rust-git-desktop/README.md#git-操作与保护).

### Démo dans le navigateur

La démo utilise un dépôt d’exemple en mémoire. Elle simule les groupes et les messages à partir des chemins de fichiers. Inutile d’installer Rust ou de configurer l’IA. La démo n’exécute aucune commande Git, ne contacte aucun dépôt distant et ne fait appel à aucun modèle.

Exécutez les commandes suivantes à la racine du projet.

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Ouvrez l’adresse locale affichée par Vite et essayez de laisser un groupe de côté.

1. Dans `iccs-admin-web`, gardez les cinq fichiers présélectionnés et cochez aussi `SampleList.tsx`.
2. Choisissez **Smart batches → Generate commit plan**. Vérifiez les trois groupes proposés par la démo et leurs messages.
3. Décochez le groupe contenant `.env.test` et cliquez sur **Commit 2 batches**. Deux commits s’ajoutent à l’historique. `.env.test` et `.openidea/.gitignore` restent dans l’arbre de travail.

Rechargez la page pour réinitialiser l’exemple. Pour un essai hors ligne, exécutez `npm run build` dans `rust-git-prototype/`, puis ouvrez `dist/RustGit.html`.

## IA et confidentialité

1. **Configurer le client.** Pour Codex CLI ou Claude Code, connectez-vous d’abord sur votre machine. Pour Ollama, une API compatible avec OpenAI, Azure OpenAI ou Anthropic, ajoutez ou modifiez la connexion dans **Settings → AI → LLM Clients**. Si une clé est nécessaire, indiquez le nom de la variable d’environnement qui la contient.
2. **Choisir les modèles de message.** Dans **Settings → AI → Commit Assistant**, choisissez le client, la langue de sortie et les instructions pour tous les projets ou uniquement pour l’arbre de travail actuel. Vous pouvez utiliser des modèles distincts pour les modes normal et agrégé, le plan de commits et les messages de chaque groupe.
3. **Vérifier les données envoyées.** Dans le menu à côté du bouton de génération, choisissez **Preview current input… → Review actual diff…** pour voir le contenu et sa destination. L’aperçu ne sollicite pas le modèle.

> **La génération d’un plan ou d’un message envoie les différences sélectionnées directement au client configuré.** Même une interface en ligne de commande locale peut utiliser un service cloud. RustGit conserve les brouillons en clair dans `~/.rust-git/rust-git.sqlite3`. Les sauvegardes de la base de données ne sont pas chiffrées non plus.

## Développement et documentation

L’application repose sur Tauri 2, Rust, React et TypeScript. Dans `rust-git-desktop/`, lancez les tests avec `npm test` et `npm run test:rust`. La commande `npm run desktop:build` produit le binaire de distribution. Le [guide de compilation](../../rust-git-desktop/README.md#运行与构建) explique comment créer un paquet d’application macOS ou une archive ZIP pour Windows.

Pour [signaler un problème](https://github.com/liuyha/RustGit/issues), précisez votre système d’exploitation, la version de Git et les étapes pour reproduire le problème.

[Application de bureau](../../rust-git-desktop/README.md) · [Démo](../../rust-git-prototype/README.md) · [Conception](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [Stockage local](../../docs/RustGit-工作空间持久化设计.md) · [Tests d’acceptation](../../docs/RustGit-桌面版验收.md) · [Contribuer](../../AGENTS.md)
