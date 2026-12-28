mod agent;
mod desktop;
mod git;
mod location;
mod watch;
mod window;
mod workspace;

use agent::Suggestion;
use desktop::{Approval, Bootstrap, Desktop, Session};
use git::{Base, Detail, GitResult, History, Repository};
use std::{
    path::PathBuf,
    sync::{atomic::Ordering, Arc},
};
use tauri::{ipc::Channel, Manager, State};
use workspace::{Catalog, Preparation, Relocation, Saved, Selected, Settings, View};

type App<'a> = State<'a, Arc<Desktop>>;

// Only use executables in explicit, absolute PATH entries. In particular
// never let the application's current directory supply git.exe on Windows.
fn executable(name: &str) -> Option<PathBuf> {
    let file = format!("{name}{}", std::env::consts::EXE_SUFFIX);
    std::env::split_paths(&std::env::var_os("PATH")?)
        .filter(|p| p.is_absolute())
        .map(|p| p.join(&file))
        .find(|p| p.is_file())
}

async fn blocking<T: Send + 'static>(
    app: &App<'_>,
    task: impl FnOnce(&Desktop) -> GitResult<T> + Send + 'static,
) -> GitResult<T> {
    let desktop = Arc::clone(app.inner());
    tokio::task::spawn_blocking(move || task(&desktop))
        .await
        .map_err(|_| "state_busy")?
}

#[tauri::command]
async fn watch_workspace(
    app: App<'_>,
    watcher: State<'_, Arc<watch::Foreground>>,
    window: tauri::WebviewWindow,
    id: Option<String>,
    paths: Option<Vec<String>>,
) -> GitResult<()> {
    let watcher = Arc::clone(watcher.inner());
    blocking(&app, move |d| {
        watcher.watch(window, d, id, paths.unwrap_or_default())
    })
    .await
}
#[tauri::command]
async fn observe(app: App<'_>, id: String, tabs: Vec<String>) -> GitResult<watch::Observation> {
    blocking(&app, move |d| watch::observe(d, &id, tabs)).await
}

#[tauri::command]
async fn save_window(app: App<'_>, window: tauri::WebviewWindow) -> GitResult<()> {
    blocking(&app, move |d| window::save(&window, d)).await
}

#[tauri::command]
async fn bootstrap(app: App<'_>) -> GitResult<Bootstrap> {
    blocking(&app, Desktop::bootstrap).await
}

#[tauri::command]
async fn temporary_drafts(app: App<'_>) -> GitResult<Vec<(String, Preparation)>> {
    blocking(&app, Desktop::temporary_drafts).await
}

#[tauri::command]
async fn retry_storage(app: App<'_>) -> GitResult<Bootstrap> {
    blocking(&app, Desktop::retry_storage).await
}

#[tauri::command]
async fn repository_groups(
    app: App<'_>,
    id: String,
    active: String,
    paths: Option<Vec<String>>,
) -> GitResult<Vec<desktop::RepositoryGroup>> {
    blocking(&app, move |d| d.repository_groups(&id, &active, paths)).await
}

#[tauri::command]
async fn open_workspace(
    app: App<'_>,
    path: Option<PathBuf>,
    id: Option<String>,
    activate: bool,
) -> GitResult<Session> {
    blocking(&app, move |d| {
        d.open(path.as_deref(), id.as_deref(), activate)
    })
    .await
}

#[tauri::command]
async fn tray_push_preview(app: App<'_>, id: String) -> GitResult<git::PushReview> {
    // Reading the local outgoing range must not replace a pending approval.
    blocking(&app, move |d| {
        d.require_review_target(&id, true)?;
        d.repository(&id)?.preview_push(true, false)
    })
    .await
}

#[tauri::command]
fn copy_repository_path(app: App<'_>, id: String) -> GitResult<()> {
    // Native menu actions have no browser clipboard gesture, especially while hidden.
    let path = app.store()?.root(&id)?;
    arboard::Clipboard::new()
        .and_then(|mut clipboard| clipboard.set_text(path))
        .map_err(|_| "clipboard_unavailable".into())
}

#[tauri::command]
async fn open_repository_location(
    app: App<'_>,
    id: String,
    remote: Option<String>,
    url: String,
) -> GitResult<()> {
    blocking(&app, move |d| {
        let repo = d.repository(&id)?;
        location::resolve(&repo, remote.as_deref(), &url)?.open()
    })
    .await
}

#[tauri::command]
async fn create_workspace(
    app: App<'_>,
    parent: PathBuf,
    name: String,
    branch: String,
) -> GitResult<Session> {
    blocking(&app, move |d| {
        if d.store()?.degraded_reason.is_some() {
            return Err("storage_unavailable".into());
        }
        let repo = Repository::init(&parent, &name, &branch)?;
        d.open(Some(&repo.root), None, true)
    })
    .await
}

#[tauri::command]
async fn clone_workspace(
    app: App<'_>,
    parent: PathBuf,
    name: String,
    url: String,
) -> GitResult<Session> {
    blocking(&app, move |d| {
        if d.store()?.degraded_reason.is_some() {
            return Err("storage_unavailable".into());
        }
        let proxy = d.store()?.settings()?.proxy;
        let repo = Repository::clone_with_proxy(&parent, &name, &url, &proxy)?;
        d.open(Some(&repo.root), None, true)
    })
    .await
}

#[tauri::command]
async fn check_location(app: App<'_>, id: String, path: PathBuf) -> GitResult<Relocation> {
    blocking(&app, move |d| {
        let repo = Repository::discover(&path)?;
        if dunce::canonicalize(&path).map_err(|_| "workspace_unavailable")? != repo.root {
            return Err("location_mismatch".into());
        }
        d.store()?.locate(&id, &repo.root)
    })
    .await
}

#[tauri::command]
async fn relocate_workspace(app: App<'_>, location: Relocation) -> GitResult<Session> {
    blocking(&app, move |d| {
        let repo = Repository::discover(std::path::Path::new(&location.new_root))?;
        let id = {
            let _change = d.catalog_change()?;
            d.store()?.relocate(&location, &repo.root)?
        };
        d.open(None, Some(&id), true)
    })
    .await
}

#[tauri::command]
async fn remove_workspace(app: App<'_>, id: String, abandon: Option<String>) -> GitResult<Catalog> {
    blocking(&app, move |d| d.remove(&id, abandon.as_deref())).await
}

#[tauri::command]
async fn save_workspace(
    app: App<'_>,
    id: String,
    revision: u64,
    view: View,
    commit: Preparation,
) -> GitResult<u64> {
    blocking(&app, move |d| {
        d.store()?.save(
            &id,
            &Saved {
                revision,
                view,
                commit,
            },
        )
    })
    .await
}

#[tauri::command]
async fn set_ui_language(app: App<'_>, language: String) -> GitResult<()> {
    blocking(&app, move |d| d.store()?.set_ui_language(&language)).await
}

#[tauri::command]
async fn apply_settings(
    app: App<'_>,
    settings: Settings,
    reset: bool,
    panels: Option<workspace::PanelEdits>,
) -> GitResult<()> {
    blocking(&app, move |d| {
        d.store()?.apply_layout(&settings, reset, panels)
    })
    .await
}
#[tauri::command]
async fn reset_records(app: App<'_>) -> GitResult<Catalog> {
    blocking(&app, Desktop::reset_records).await
}

#[tauri::command]
async fn history(
    app: App<'_>,
    id: String,
    reference: Option<String>,
    offset: usize,
    filter: Option<git::HistoryFilter>,
) -> GitResult<History> {
    blocking(&app, move |d| {
        d.repository(&id)?
            .search_history(reference.as_deref(), offset, &filter.unwrap_or_default())
    })
    .await
}

#[tauri::command]
async fn search_commits(app: App<'_>, id: String, query: String) -> GitResult<History> {
    let generation = app.commit_search.fetch_add(1, Ordering::Relaxed) + 1;
    blocking(&app, move |d| {
        d.repository(&id)?.search_commits(query, || {
            d.commit_search.load(Ordering::Relaxed) != generation
        })
    })
    .await
}

#[tauri::command]
fn cancel_commit_search(app: App<'_>) {
    app.commit_search.fetch_add(1, Ordering::Relaxed);
}

#[tauri::command]
async fn history_options(
    app: App<'_>,
    id: String,
    reference: Option<String>,
) -> GitResult<git::Facets> {
    blocking(&app, move |d| {
        d.repository(&id)?.facets(reference.as_deref())
    })
    .await
}
#[tauri::command]
async fn compare(
    app: App<'_>,
    id: String,
    request: git::CompareRequest,
) -> GitResult<git::Comparison> {
    blocking(&app, move |d| d.repository(&id)?.compare(&request)).await
}

#[tauri::command]
async fn unique_commits(
    app: App<'_>,
    id: String,
    from: String,
    to: String,
    offset: usize,
) -> GitResult<History> {
    blocking(&app, move |d| {
        d.repository(&id)?.unique_commits(&from, &to, offset)
    })
    .await
}

#[tauri::command]
async fn compare_patch(app: App<'_>, id: String, request: git::DiffRequest) -> GitResult<String> {
    blocking(&app, move |d| d.repository(&id)?.compare_patch(&request)).await
}

#[tauri::command]
async fn apply_diff(app: App<'_>, id: String, revision: u64, edit: git::DiffEdit) -> GitResult<()> {
    blocking(&app, move |d| {
        d.serial(&id, |repo| {
            d.require_current(&id, revision)?;
            repo.apply_diff(edit)
        })
    })
    .await
}

#[tauri::command]
async fn conflict(app: App<'_>, id: String, path: String) -> GitResult<git::Conflict> {
    blocking(&app, move |d| d.repository(&id)?.conflict(&path)).await
}

#[tauri::command]
async fn resolve_conflict(
    app: App<'_>,
    id: String,
    revision: u64,
    request: Vec<git::Resolution>,
) -> GitResult<()> {
    blocking(&app, move |d| {
        d.serial(&id, |repo| {
            d.require_current(&id, revision)?;
            repo.resolve_conflicts(request)
        })
    })
    .await
}

#[tauri::command]
async fn review_merge(
    app: App<'_>,
    id: String,
    revision: u64,
    request: git::MergeRequest,
) -> GitResult<Approval> {
    blocking(&app, move |d| d.review_merge(&id, revision, request)).await
}

#[tauri::command]
async fn detail(app: App<'_>, id: String, oid: String) -> GitResult<Detail> {
    blocking(&app, move |d| d.repository(&id)?.detail(&oid)).await
}

#[tauri::command]
async fn revision_context(
    app: App<'_>,
    id: String,
    oid: String,
) -> GitResult<git::RevisionContext> {
    blocking(&app, move |d| d.repository(&id)?.revision_context(&oid)).await
}

#[tauri::command]
async fn revision_files(app: App<'_>, id: String, oid: String) -> GitResult<Vec<String>> {
    blocking(&app, move |d| d.repository(&id)?.revision_files(&oid)).await
}

#[tauri::command]
async fn revision_source(app: App<'_>, id: String, oid: String, path: String) -> GitResult<String> {
    blocking(&app, move |d| {
        d.repository(&id)?.revision_source(&oid, &path)
    })
    .await
}

#[tauri::command]
async fn revision_range(
    app: App<'_>,
    id: String,
    base: Base,
    oid: String,
) -> GitResult<Vec<git::Revision>> {
    blocking(&app, move |d| {
        d.repository(&id)?.revision_range(&base, &oid)
    })
    .await
}

#[tauri::command]
async fn revision_action(
    app: App<'_>,
    id: String,
    revision: u64,
    base: Base,
    oid: String,
    action: git::RevisionAction,
) -> GitResult<()> {
    blocking(&app, move |d| {
        d.serial(&id, |repo| {
            let mut saved = d.require_current(&id, revision)?;
            let prep = &mut saved.commit;
            if matches!(action, git::RevisionAction::Undo) && prep.draft.is_empty() {
                let message = repo.head_message(&base)?;
                if workspace::valid_message(&message) {
                    prep.draft = message;
                }
            }
            repo.revision_action(&base, &oid, action)?;
            let next = repo.head()?;
            // An intentional history change should retain unaffected selections.
            // Opening the refreshed session still checks every file fingerprint.
            if next != base && prep.base.as_ref() == Some(&base) {
                prep.base = Some(next);
                d.store()?.save(&id, &saved)?;
            }
            Ok(())
        })
    })
    .await
}

#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
enum ChangeAction {
    Stage,
    Ignore {
        directory: Option<String>,
        local: bool,
    },
    Shelve,
    Trash,
}

#[tauri::command]
async fn change_action(
    app: App<'_>,
    id: String,
    revision: u64,
    base: Base,
    selection: Vec<Selected>,
    action: ChangeAction,
) -> GitResult<()> {
    blocking(&app, move |d| {
        d.serial(&id, |repo| {
            d.require_current(&id, revision)?;
            match action {
                ChangeAction::Stage => repo.stage_changes(&base, &selection),
                ChangeAction::Ignore { directory, local } => {
                    repo.ignore_changes(&base, &selection, directory.as_deref(), local)
                }
                ChangeAction::Shelve => repo.shelve_changes(&base, &selection),
                ChangeAction::Trash => repo.trash_changes(&base, &selection),
            }
        })
    })
    .await
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
enum PatchTarget {
    Clipboard,
    File,
    Preview,
}

#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
enum PatchSource {
    Selection {
        base: Base,
        selection: Vec<Selected>,
    },
    Revision {
        oid: String,
    },
}

#[tauri::command]
async fn change_patch(
    app: App<'_>,
    window: tauri::WebviewWindow,
    id: String,
    source: PatchSource,
    target: PatchTarget,
) -> GitResult<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    blocking(&app, move |d| {
        let repo = d.repository(&id)?;
        let (patch, filename) = match source {
            PatchSource::Selection { base, selection } => (
                repo.change_patch(&base, &selection)?,
                "changes.patch".into(),
            ),
            PatchSource::Revision { oid } => {
                (repo.revision_patch(&oid)?, format!("{}.patch", &oid[..8]))
            }
        };
        match target {
            PatchTarget::Preview => return Ok(Some(patch)),
            PatchTarget::Clipboard => {
                arboard::Clipboard::new()
                    .and_then(|mut clipboard| clipboard.set_text(patch))
                    .map_err(|_| "clipboard_unavailable")?;
            }
            PatchTarget::File => {
                let Some(file) = window
                    .dialog()
                    .file()
                    .set_parent(&window)
                    .set_file_name(filename)
                    .add_filter("Git patch", &["patch", "diff"])
                    .blocking_save_file()
                else {
                    return Ok(None);
                };
                let path = file.into_path().map_err(|_| "invalid_path")?;
                std::fs::write(path, patch).map_err(|_| "patch_write_failed")?;
            }
        }
        Ok(Some(String::new()))
    })
    .await
}

#[tauri::command]
async fn path_history(app: App<'_>, id: String, path: String) -> GitResult<Vec<git::Commit>> {
    blocking(&app, move |d| d.repository(&id)?.path_history(&path)).await
}

#[tauri::command]
async fn project_entries(
    app: App<'_>,
    id: String,
    expanded: Option<std::collections::HashSet<String>>,
    compact: bool,
) -> GitResult<Vec<git::ProjectEntry>> {
    blocking(&app, move |d| {
        d.repository(&id)?.project_entries(expanded, compact)
    })
    .await
}

#[tauri::command]
async fn search_project(
    app: App<'_>,
    id: String,
    request: git::ProjectSearch,
) -> GitResult<git::ProjectResults> {
    let generation = app.project_search.fetch_add(1, Ordering::Relaxed) + 1;
    blocking(&app, move |d| {
        d.repository(&id)?.search_project(request, || {
            d.project_search.load(Ordering::Relaxed) != generation
        })
    })
    .await
}

#[tauri::command]
fn cancel_project_search(app: App<'_>) {
    app.project_search.fetch_add(1, Ordering::Relaxed);
}

#[tauri::command]
async fn open_project_directory(app: App<'_>, id: String, path: String) -> GitResult<()> {
    blocking(&app, move |d| {
        let directory = d.repository(&id)?.project_directory(&path)?;
        location::Location::Folder(directory).open()
    })
    .await
}

#[tauri::command]
async fn create_project_entry(
    app: App<'_>,
    id: String,
    revision: u64,
    path: String,
    name: String,
    directory: bool,
) -> GitResult<String> {
    blocking(&app, move |d| {
        d.serial(&id, |repo| {
            d.require_current(&id, revision)?;
            repo.create_project_entry(&path, &name, directory)
        })
    })
    .await
}

#[tauri::command]
async fn rename_project_entry(
    app: App<'_>,
    id: String,
    revision: u64,
    path: String,
    name: String,
) -> GitResult<String> {
    blocking(&app, move |d| {
        d.serial(&id, |repo| {
            d.require_current(&id, revision)?;
            repo.rename_project_entry(&path, &name)
        })
    })
    .await
}

#[tauri::command]
async fn trash_project_entry(
    app: App<'_>,
    id: String,
    revision: u64,
    path: String,
) -> GitResult<()> {
    blocking(&app, move |d| {
        d.serial(&id, |repo| {
            d.require_current(&id, revision)?;
            repo.trash_project_entry(&path)
        })
    })
    .await
}

#[tauri::command]
async fn source(app: App<'_>, id: String, path: String) -> GitResult<String> {
    blocking(&app, move |d| d.repository(&id)?.source(&path)).await
}

#[tauri::command]
async fn markdown_image(app: App<'_>, id: String, path: String) -> GitResult<String> {
    blocking(&app, move |d| d.repository(&id)?.markdown_image(&path)).await
}

#[tauri::command]
async fn head_commit(app: App<'_>, id: String) -> GitResult<Option<git::FileCommit>> {
    blocking(&app, move |d| d.repository(&id)?.head_commit()).await
}

#[tauri::command]
async fn file_commit(app: App<'_>, id: String, path: String) -> GitResult<Option<git::FileCommit>> {
    blocking(&app, move |d| d.repository(&id)?.file_commit(&path)).await
}

#[tauri::command]
async fn file_blame(
    app: App<'_>,
    id: String,
    path: String,
    source: String,
) -> GitResult<Vec<git::BlameRange>> {
    blocking(&app, move |d| d.repository(&id)?.file_blame(&path, &source)).await
}

#[tauri::command]
async fn patch(
    app: App<'_>,
    id: String,
    path: String,
    oid: Option<String>,
    full: bool,
) -> GitResult<String> {
    blocking(&app, move |d| {
        let repo = d.repository(&id)?;
        if let Some(revision) = oid {
            return repo.historical_patch(&revision, &path);
        }
        let state = repo.snapshot()?;
        let change = state
            .changes
            .iter()
            .find(|f| f.path == path)
            .ok_or("file_missing")?;
        if full {
            repo.worktree_patch(change, &state.base)
        } else {
            repo.selected_patch(change, &state.base)
        }
    })
    .await
}

#[tauri::command]
async fn dependencies(
    app: App<'_>,
    id: String,
    paths: Vec<String>,
) -> GitResult<Vec<(String, String)>> {
    blocking(&app, move |d| d.repository(&id)?.dependencies(&paths)).await
}

#[tauri::command]
async fn inspect(app: App<'_>, id: String, query: git::Query) -> GitResult<String> {
    blocking(&app, move |d| d.repository(&id)?.inspect(&query)).await
}

#[tauri::command]
async fn switch_branch(app: App<'_>, id: String, request: git::SwitchRequest) -> GitResult<()> {
    blocking(&app, move |d| d.switch_branch(&id, &request)).await
}

#[tauri::command]
async fn review(
    app: App<'_>,
    id: String,
    revision: u64,
    kind: String,
    options: Option<desktop::ReviewOptions>,
) -> GitResult<Approval> {
    blocking(&app, move |d| {
        d.review_input(id, revision, &kind, options.unwrap_or_default())
    })
    .await
}

#[tauri::command]
async fn discard_review(app: App<'_>, token: String) -> GitResult<()> {
    blocking(&app, move |d| d.discard(&token)).await
}

#[tauri::command]
async fn confirm(app: App<'_>, id: String, token: String) -> GitResult<Option<String>> {
    blocking(&app, move |d| d.execute(&id, &token)).await
}

#[tauri::command]
async fn undo_rollback(app: App<'_>, id: String, token: String) -> GitResult<()> {
    blocking(&app, move |d| d.undo(&id, &token)).await
}
#[tauri::command]
async fn forget_undo(app: App<'_>, token: String) -> GitResult<()> {
    blocking(&app, move |d| d.forget_undo(&token)).await
}
#[tauri::command]
async fn commit_metadata(app: App<'_>, id: String, base: Base, kind: String) -> GitResult<String> {
    blocking(&app, move |d| {
        let repo = d.repository(&id)?;
        if repo.head()? != base {
            return Err("selection_changed".into());
        }
        match kind.as_str() {
            "signoff" => repo.signoff(),
            "amend" => repo.head_message(&base),
            _ => Err("invalid_action".into()),
        }
    })
    .await
}
#[tauri::command]
async fn reconcile(
    app: App<'_>,
    id: String,
    decision: Option<desktop::Decision>,
) -> GitResult<desktop::Reconciliation> {
    blocking(&app, move |d| d.check_outcome(&id, decision)).await
}

#[tauri::command]
async fn generate(
    app: App<'_>,
    on_batch: Channel<workspace::Batch>,
    id: String,
    token: String,
) -> GitResult<Suggestion> {
    let cancel = app.jobs.start(&token)?;
    let key = token.clone();
    let result = match blocking(&app, move |d| d.agent_input(&id, &key)).await {
        Ok(input) => {
            input
                .generate(cancel, |batch| {
                    let _ = on_batch.send(batch.clone());
                })
                .await
        }
        Err(e) => Err(e),
    };
    app.jobs.cancel(&token);
    result
}

#[tauri::command]
fn cancel_generation(app: App<'_>, token: String) {
    app.jobs.cancel(&token);
}

pub fn run() {
    let context = tauri::generate_context!();
    #[cfg(target_os = "macos")]
    let context = {
        let mut context = context;
        let window = &mut context.config_mut().app.windows[0];
        // Leave the window frame and traffic lights to AppKit, over the project toolbar.
        window.decorations = true;
        window.title_bar_style = tauri::TitleBarStyle::Overlay;
        window.hidden_title = true;
        window.traffic_light_position =
            Some(tauri::utils::config::LogicalPosition { x: 14., y: 20. });
        context
    };
    #[cfg(all(windows, debug_assertions, feature = "e2e"))]
    let context = {
        let mut context = context;
        if let (Some(home), Some(port)) = (
            std::env::var_os("RUSTGIT_TEST_HOME"),
            std::env::var("RUSTGIT_TEST_PORT")
                .ok()
                .and_then(|s| s.parse::<u16>().ok()),
        ) {
            let home = PathBuf::from(home);
            assert!(home.starts_with(std::env::temp_dir()) && port > 1024);
            let window = &mut context.config_mut().app.windows[0];
            window.additional_browser_args = Some(format!(
                "--remote-debugging-port={port} --remote-debugging-address=127.0.0.1"
            ));
            window.data_directory = Some(home.join("webview"));
        }
        context
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Arc::new(watch::Foreground::default()))
        .setup(|app| {
            let home = app.path().home_dir()?;
            #[cfg(all(debug_assertions, feature = "e2e"))]
            let home = std::env::var_os("RUSTGIT_TEST_HOME")
                .map(PathBuf::from)
                .unwrap_or(home);
            let desktop = Desktop::new(&home.join(".rust-git").join("rust-git.sqlite3"))?;
            let tray = tauri::tray::TrayIconBuilder::with_id("rustgit")
                .tooltip("RustGit")
                .show_menu_on_left_click(true);
            #[cfg(target_os = "macos")]
            let tray = tray
                .autosave_name("dev.rustgit.desktop.tray")
                .icon_templated(tauri::include_image!("icons/tray-macos.png"));
            #[cfg(not(target_os = "macos"))]
            let tray = tray.icon(tauri::include_image!("icons/icon.png"));
            tray.build(app)?;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window::restore(&window, &desktop);
                window.show()?;
            }
            app.manage(Arc::new(desktop));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bootstrap,
            retry_storage,
            temporary_drafts,
            save_window,
            observe,
            watch_workspace,
            repository_groups,
            open_workspace,
            tray_push_preview,
            copy_repository_path,
            open_repository_location,
            create_workspace,
            clone_workspace,
            check_location,
            relocate_workspace,
            remove_workspace,
            save_workspace,
            set_ui_language,
            apply_settings,
            reset_records,
            history,
            search_commits,
            cancel_commit_search,
            history_options,
            compare,
            unique_commits,
            compare_patch,
            apply_diff,
            conflict,
            resolve_conflict,
            review_merge,
            detail,
            revision_context,
            revision_files,
            revision_source,
            revision_range,
            revision_action,
            change_action,
            change_patch,
            path_history,
            project_entries,
            search_project,
            cancel_project_search,
            open_project_directory,
            create_project_entry,
            rename_project_entry,
            trash_project_entry,
            source,
            markdown_image,
            head_commit,
            file_commit,
            file_blame,
            patch,
            inspect,
            dependencies,
            switch_branch,
            review,
            discard_review,
            confirm,
            commit_metadata,
            undo_rollback,
            forget_undo,
            reconcile,
            generate,
            cancel_generation
        ])
        .build(context)
        .expect("Failed to build RustGit")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = _event
            {
                if let Some(window) = _app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        })
}
