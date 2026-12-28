<h1 align="center">
  <img src="../../rust-git-desktop/src-tauri/icons/icon.png" width="72" height="72" alt=""><br>
  RustGit
</h1>

<p align="center">
  <strong>Un cliente de escritorio para Git desarrollado en Rust</strong>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.ko.md">한국어</a><br>
  <a href="README.id.md">Bahasa&nbsp;Indonesia</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <strong>Español</strong> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.it.md">Italiano</a> ·
  <a href="README.pt-BR.md">Português&nbsp;(Brasil)</a> ·
  <a href="README.ru.md">Русский</a>
</p>

<p align="center">
  <a href="#git-en-un-solo-lugar">Git en un solo lugar</a> ·
  <a href="#commits-con-ia">Commits con IA</a> ·
  <a href="#inicio-rápido"><strong>Inicio rápido</strong></a>
</p>

## Git en un solo lugar

Gestiona varios repositorios en una sola ventana. Elige una rama a la izquierda, revisa el historial y las diferencias en el centro y selecciona los archivos para el commit a la derecha. Al cambiar de proyecto, RustGit conserva los archivos abiertos, los borradores de mensajes y los planes de commits de cada árbol de trabajo.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/workbench-en-dark.png">
  <img src="images/workbench-en.png" alt="Ventana de RustGit con la rama search seleccionada a la izquierda, el grafo de commits y los cambios en el centro y 5 de 7 archivos marcados a la derecha.">
</picture>

- **Gestiona tus repositorios.** Crea, clona o abre un repositorio. Vuelve a un proyecto reciente desde la barra de menús de macOS o la bandeja del sistema de Windows. Al cerrar la ventana, RustGit sigue en segundo plano. Para salir de la aplicación, elige **Quit RustGit**.
- **Lee archivos del proyecto.** El código se muestra con resaltado de sintaxis al estilo de IntelliJ IDEA. Los archivos Markdown se abren en vista previa con un índice plegable a la izquierda. Elige **Source + Preview** para ver también el código fuente.
- **Rastrea los cambios.** Filtra los commits por autor, fecha o ruta. Averigua quién modificó una línea por última vez y compara dos versiones en paralelo.
- **Gestiona las ramas.** Crea una rama a partir de un commit anterior, compara ramas, previsualiza el resultado de una fusión y resuelve conflictos en un editor de tres paneles.
- **Elige qué incluir.** Marcar un archivo no modifica el índice de Git. En los archivos con la etiqueta **Index only**, RustGit incluye solo la versión preparada y deja los cambios posteriores en el árbol de trabajo.
- **Revisa el envío.** Despliega la lista de commits pendientes y comprueba el repositorio remoto y la rama de destino. Si falla el envío, los commits locales se conservan y puedes reintentar solo el push.

## Commits con IA

Conecta [Codex CLI, Claude Code, Ollama u otro cliente](#ia-y-privacidad) para que la IA redacte el mensaje a partir de los cambios seleccionados o agrupe primero los archivos según su propósito. Puedes editar tanto los grupos como los mensajes. En la ventana principal, **Commit** crea el commit local de inmediato. Antes del push se revisan el destino y los commits pendientes.

En la bandeja del sistema, **Commit** y **Commit and Push** generan un mensaje nuevo a partir de los cambios marcados y crean un commit local automáticamente en los modos **Normal** y **Aggregate**. **One-Click Batch Commit** genera un mensaje y crea un commit local por grupo sin hacer push. Las tres acciones se ejecutan en segundo plano sin abrir la ventana principal.

Revisa en el menú el repositorio remoto, la rama de destino y los commits pendientes de envío. Al elegir **Commit and Push**, confirmas el envío del nuevo commit junto con los de la lista. RustGit los envía sin volver a pedir confirmación.

Has añadido navegación por teclado a los resultados de búsqueda y de paso has actualizado el número de versión y las notas de publicación. ¿Cómo repartirías esos **7 archivos** entre los commits?

| Modo | Resultado en este ejemplo |
| --- | --- |
| [Modo normal](#modo-normal) | Un commit con los 5 archivos de la función. Los cambios de la nueva versión quedan en el árbol de trabajo. |
| [Modo agrupado](#modo-agrupado) | Un solo commit con los 7 archivos y dos viñetas en el cuerpo del mensaje. |
| [División inteligente](#división-inteligente) | Dos commits, uno para la función y otro para la publicación. Puedes revisarlos o revertirlos por separado. |

### Modo normal

En **Normal**, marca solo los 5 archivos de navegación por teclado y pulsa **Generate message**. La plantilla predeterminada **Conventional commits** genera un título de una línea. Revisa los archivos y las diferencias, edita el título si hace falta y pulsa **Commit**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-normal-en-dark.png">
  <img src="images/commit-normal-en.png" alt="Ventana completa de RustGit con el modo normal resaltado abajo a la derecha. Para los 5 archivos seleccionados se ha generado el título «💥 feat(search): navigate results with arrow keys».">
</picture>

### Modo agrupado

Marca los 7 archivos, cambia a **Aggregate** y pulsa **Generate message**. La IA resume los cambios en un título y dedica un punto del mensaje a la navegación por teclado y otro a la preparación de la versión 1.4.0. Al pulsar **Commit**, solo se añade un commit al historial.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-aggregate-en-dark.png">
  <img src="images/commit-aggregate-en.png" alt="Ventana completa de RustGit con el modo agrupado resaltado abajo a la derecha. Hay 7 archivos seleccionados. Bajo el título «Add keyboard navigation and prepare 1.4.0» aparecen dos puntos sobre la búsqueda y la nueva versión.">
</picture>

> En los modos normal y agrupado también puedes hacer commits por bloques de cambios. Si un archivo de texto contiene varios cambios independientes aún sin preparar, marca solo los que quieras en la vista de diferencias.

### División inteligente

#### Paso 1. Genera el plan de commits

Marca los 7 archivos y selecciona **Smart batches → Suggest batches**. La IA agrupa archivos completos. El primer grupo incluye el código de la función, las pruebas y la documentación. El segundo contiene el número de versión y las notas de publicación. Revisa los grupos y su orden antes de generar los mensajes de la derecha.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-plan-en-dark.png">
  <img src="images/commit-plan-en.png" alt="Ventana completa de RustGit con dos grupos resaltados a la izquierda del plan. El primero contiene los 5 archivos de navegación por teclado y el segundo, package.json y CHANGELOG.md.">
</picture>

RustGit te avisa de que conviene revisar `package.json`. Aquí solo cambia el número de versión, así que puedes dejarlo junto a `CHANGELOG.md` para el día de la publicación. Si también añade una dependencia que necesita la función, arrástralo al primer grupo o une los dos grupos.

#### Paso 2. Genera un mensaje por grupo

Pulsa **Generate all messages**. RustGit procesa en orden los grupos marcados que aún no tienen título y envía únicamente las diferencias del grupo en curso. Puedes editar o volver a generar cualquier mensaje por separado. Si se interrumpe el proceso, se conservan los mensajes terminados. Vuelve a pulsar el botón para completar los que faltan.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/commit-messages-en-dark.png">
  <img src="images/commit-messages-en.png" alt="Ventana completa de RustGit con los dos mensajes resaltados a la derecha del plan. El primero es «💥 feat(search): navigate results with arrow keys» y el segundo, «🏰 chore(release): bump to 1.4.0 and add notes».">
</picture>

- **Haz los dos commits ahora.** Revisa los cambios y pulsa **Commit 2 groups**. Los dos commits se añaden al historial en el orden indicado.
- **Haz el commit de la función hoy y publica el viernes.** Desmarca el segundo grupo y pulsa **Commit 1 group**. Los cambios en `package.json` y `CHANGELOG.md` quedan en el árbol de trabajo.

## Inicio rápido

Usa la [aplicación de escritorio](#aplicación-de-escritorio) para trabajar con repositorios locales o prueba a dividir los cambios con datos de ejemplo en la [demo del navegador](#demo-del-navegador).

Instala Git, Node.js 22.13 o posterior y npm. Después clona el repositorio. Si ya tienes el código, ve al directorio raíz del proyecto y elige una de las dos opciones.

```sh
git clone https://github.com/liuyha/RustGit.git
cd RustGit
```

### Aplicación de escritorio

RustGit es compatible con los Mac con chip de Apple y con Windows x64. Instala la versión estable de Rust y sigue la [guía de requisitos de Tauri 2](https://v2.tauri.app/start/prerequisites/) para configurar las dependencias del sistema. En Windows también necesitas WebView2.

Ejecuta estos comandos desde la raíz del proyecto.

```sh
cd rust-git-desktop
npm ci
npm run desktop:dev
```

La aplicación de escritorio ejecuta comandos reales de Git. Para empezar, abre un repositorio de prueba y pulsa `⌘K` en macOS o `Ctrl+K` en Windows para ir al panel de commit. Puedes escribir el mensaje tú mismo o [configurar el asistente de commits](#ia-y-privacidad).

Pulsa `Shift` dos veces para abrir **Search Everywhere**. Puedes buscar archivos, símbolos, texto y acciones, o consultar el historial de Git. Pulsa `Tab` para cambiar de categoría y `Enter` para abrir el resultado seleccionado o ejecutar la acción.

En **Settings → Appearance & Behavior → Appearance & Layout → Interface language** puedes elegir inglés, chino simplificado o el idioma del sistema. El idioma de las respuestas de la IA se configura por separado.

Para hacer pull, el árbol de trabajo debe estar limpio y la fusión debe permitir un avance rápido (fast-forward). RustGit nunca fuerza un push. [Consulta las operaciones de Git y sus protecciones](../../rust-git-desktop/README.md#git-操作与保护).

### Demo del navegador

La demo usa un repositorio de ejemplo en memoria y simula la agrupación y los mensajes a partir de las rutas de los archivos. No hace falta instalar Rust ni configurar la IA. La demo no ejecuta Git, no accede a repositorios remotos ni llama a modelos.

Ejecuta estos comandos desde la raíz del proyecto.

```sh
cd rust-git-prototype
npm ci
npm run dev
```

Abre la dirección local que muestra Vite y prueba a dejar un grupo de cambios para más tarde.

1. En `iccs-admin-web`, mantén los cinco archivos seleccionados y marca también `SampleList.tsx`.
2. Elige **Smart batches → Generate commit plan**. Revisa los tres grupos de la demo y sus mensajes.
3. Desmarca el grupo de `.env.test` y pulsa **Commit 2 batches**. Aparecerán dos commits en el historial. `.env.test` y `.openidea/.gitignore` quedarán en el árbol de trabajo.

Recarga la página para restablecer el ejemplo. Para probarlo sin conexión, ejecuta `npm run build` en `rust-git-prototype/` y abre `dist/RustGit.html`.

## IA y privacidad

1. **Configura el cliente.** Para Codex CLI o Claude Code, inicia sesión primero en tu equipo. Para Ollama, una API compatible con OpenAI, Azure OpenAI o Anthropic, añade o edita la conexión en **Settings → AI → LLM Clients**. Si se requiere una clave, escribe el nombre de la variable de entorno que la contiene.
2. **Elige las plantillas.** En **Settings → AI → Commit Assistant**, selecciona el cliente, el idioma de salida y las instrucciones para todos los proyectos o solo para el árbol de trabajo actual. Puedes usar plantillas distintas para los modos normal y agrupado, el plan de commits y el mensaje de cada grupo.
3. **Revisa lo que vas a enviar.** Abre el menú junto al botón de generación y elige **Preview current input… → Review actual diff…** para comprobar el contenido y el destino. La vista previa no llama al modelo.

> **Al generar un plan o un mensaje, RustGit envía las diferencias seleccionadas directamente al cliente configurado.** Incluso una CLI local puede usar servicios en la nube. Los borradores se guardan en texto plano en `~/.rust-git/rust-git.sqlite3`. Las copias de seguridad de la base de datos tampoco están cifradas.

## Desarrollo y documentación

La aplicación usa Tauri 2, Rust, React y TypeScript. En `rust-git-desktop/`, ejecuta `npm test` y `npm run test:rust` para pasar las pruebas. El comando `npm run desktop:build` compila el ejecutable de producción. Consulta la [guía de compilación](../../rust-git-desktop/README.md#运行与构建) para crear una aplicación de macOS o un ZIP para Windows.

Al [informar de un problema](https://github.com/liuyha/RustGit/issues), indica tu sistema operativo, la versión de Git y los pasos para reproducirlo.

[Aplicación de escritorio](../../rust-git-desktop/README.md) · [Demo](../../rust-git-prototype/README.md) · [Diseño](../../docs/RustGit-产品设计文档.md) ([Word](../../docs/RustGit-产品设计文档.docx)) · [Almacenamiento local](../../docs/RustGit-工作空间持久化设计.md) · [Pruebas de aceptación](../../docs/RustGit-桌面版验收.md) · [Cómo contribuir](../../AGENTS.md)
