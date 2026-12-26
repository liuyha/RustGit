use super::*;
use crate::git::{Base, Change, Snapshot};
use tempfile::tempdir;

fn snapshot() -> Snapshot {
    let change = |path: &str, status: &str| Change {
        path: path.into(),
        status: status.into(),
        fingerprint: Some("a".repeat(64)),
        original: None,
        added: Some(1),
        removed: Some(1),
        reason: None,
    };
    Snapshot {
        base: Base {
            branch: Some("main".into()),
            oid: Some("1".repeat(40)),
        },
        upstream: None,
        remotes: vec![],
        ahead: None,
        behind: None,
        blocked: None,
        operation: None,
        merge: None,
        references: vec![],
        changes: vec![
            change("a.txt", ".M"),
            change("b.txt", ".M"),
            change("c.txt", "??"),
        ],
    }
}

#[test]
fn settings_and_independent_drafts_survive_reopen() {
    let temp = tempdir().unwrap();
    let db = temp.path().join("db.sqlite3");
    let mut store = Store::open(&db).unwrap();
    let mut ids = Vec::new();
    for i in 0..11 {
        let root = temp.path().join(i.to_string());
        fs::create_dir_all(root.join(".git")).unwrap();
        let space = store.activate(&root, &root.join(".git")).unwrap();
        let mut saved = store.load(&space.id).unwrap();
        saved.commit.draft = format!("draft {i}");
        saved.commit.selection = Some(vec![]);
        saved.view.tabs = vec!["folder/file.ts".into()];
        store.save(&space.id, &saved).unwrap();
        assert_eq!(
            store.save(&space.id, &saved).unwrap_err(),
            "revision_conflict"
        );
        ids.push(space.id);
    }
    store
        .apply(&Settings {
            ui_language: "en".into(),
            auto_merge_edits: true,
            ..Default::default()
        })
        .unwrap();
    drop(store);
    let mut store = Store::open(&db).unwrap();
    let catalog = store.catalog().unwrap();
    assert_eq!(catalog.settings.ui_language, "en");
    assert!(catalog.settings.auto_merge_edits);
    assert_eq!(catalog.workspaces.len(), 11);
    assert_eq!(catalog.active_id, Some(ids[10].clone()));
    assert_eq!(catalog.workspaces[0].id, ids[10]);
    let first = temp.path().join("0");
    assert_eq!(
        store
            .activate(&first.join("."), &first.join(".git"))
            .unwrap()
            .id,
        ids[0]
    );
    let catalog = store.catalog().unwrap();
    assert_eq!(catalog.recency[0], ids[0]);
    assert_eq!(catalog.workspaces[0].id, ids[10]);
    let mut saved = store.load(&ids[0]).unwrap();
    assert_eq!(saved.commit.draft, "draft 0");
    saved.commit.reconcile(&snapshot());
    assert!(saved.commit.selection.unwrap().is_empty());
    assert_eq!(saved.view.tabs, ["folder/file.ts"]);
    assert_eq!(store.load(&ids[10]).unwrap().commit.draft, "draft 10");
    fs::rename(first.join(".git"), first.join("old")).unwrap();
    fs::create_dir(first.join(".git")).unwrap();
    assert_eq!(
        store
            .verify(&ids[0], &first, &first.join(".git"))
            .unwrap_err(),
        CHANGED
    );
    assert_eq!(
        store.activate(&first, &first.join(".git")).unwrap_err(),
        CHANGED
    );
    assert_eq!(store.load(&ids[0]).unwrap().commit.draft, "draft 0");
}

#[test]
fn relocation_checks_both_directories_and_never_overwrites_existing_drafts() {
    let temp = tempdir().unwrap();
    let mut db = Store::temporary().unwrap();
    let old = temp.path().join("original");
    let new = temp.path().join("moved");
    let other = temp.path().join("other");
    fs::create_dir_all(old.join(".git")).unwrap();
    fs::create_dir_all(other.join(".git")).unwrap();
    let id = db.activate(&old, &old.join(".git")).unwrap().id;
    let mut s = db.load(&id).unwrap();
    s.commit.draft = "未提交的说明".into();
    db.save(&id, &s).unwrap();
    fs::rename(&old, &new).unwrap();
    assert_eq!(
        db.locate(&id, &other, &other.join(".git")).unwrap_err(),
        "location_mismatch"
    );
    let preview = db.locate(&id, &new, &new.join(".git")).unwrap();
    assert_eq!(db.root(&id).unwrap(), preview.old_root);
    fs::rename(new.join(".git"), new.join("held")).unwrap();
    fs::create_dir(new.join(".git")).unwrap();
    assert_eq!(
        db.relocate(&preview, &new, &new.join(".git")).unwrap_err(),
        "location_mismatch"
    );
    fs::rename(new.join(".git"), new.join("unused")).unwrap();
    fs::rename(new.join("held"), new.join(".git")).unwrap();
    assert_eq!(db.relocate(&preview, &new, &new.join(".git")).unwrap(), id);
    assert_eq!(db.root(&id).unwrap(), preview.new_root);
    let another = db.activate(&other, &other.join(".git")).unwrap();
    let existing = db.locate(&id, &other, &other.join(".git")).unwrap();
    assert_eq!(
        db.relocate(&existing, &other, &other.join(".git")).unwrap(),
        another.id
    );
    assert!(db.load(&another.id).unwrap().commit.draft.is_empty());
    assert_eq!(db.load(&id).unwrap().commit.draft, "未提交的说明");
    assert_eq!(db.root(&id).unwrap(), preview.new_root);
}

#[test]
fn restore_checks_selection_content_and_branch_not_just_head() {
    let mut prep = Preparation {
        draft: "keep".into(),
        ..Default::default()
    };
    let mut snapshot = snapshot();
    prep.reconcile(&snapshot);
    assert_eq!(prep.selection.as_ref().unwrap().len(), 2);
    snapshot.changes[1].fingerprint = Some("b".repeat(64));
    assert_eq!(
        prep.validate_current(&snapshot).unwrap_err(),
        "selection_changed"
    );
    let recovery = prep.reconcile(&snapshot);
    assert_eq!(recovery.changed, ["b.txt"]);
    assert_eq!(prep.selection.as_ref().unwrap().len(), 1);
    snapshot.base.branch = Some("other".into());
    let recovery = prep.reconcile(&snapshot);
    assert_eq!(recovery.previous.unwrap().branch.unwrap(), "main");
    assert!(prep.selection.unwrap().is_empty());
    assert_eq!(prep.draft, "keep");
}

#[test]
fn pending_blocks_writes_and_removal_until_reconciled() {
    let temp = tempdir().unwrap();
    let path = temp.path().join("db.sqlite3");
    let mut store = Store::open(&path).unwrap();
    let id = store.activate(temp.path(), temp.path()).unwrap().id;
    let mut saved = store.load(&id).unwrap();
    saved.commit.reconcile(&snapshot());
    saved.commit.draft = "message".into();
    saved.revision = store.save(&id, &saved).unwrap();
    let basis = Basis::Commit {
        base: snapshot().base,
        expected: "2".repeat(40),
        batch: None,
        amend: false,
    };
    let pending = store.begin(&id, saved.revision, basis).unwrap();
    drop(store);
    let mut store = Store::open(&path).unwrap();
    assert_eq!(store.pending(&id).unwrap().unwrap().id, pending.id);
    assert_eq!(store.remove(&id).unwrap_err(), "operation_pending");
    assert_eq!(store.save(&id, &saved).unwrap_err(), "operation_pending");
    store.finish(&id, &pending, true).unwrap();
    assert!(store.pending(&id).unwrap().is_none());
    assert!(store.load(&id).unwrap().commit.draft.is_empty());
    store.remove(&id).unwrap();
    assert!(temp.path().is_dir());
}

#[test]
fn incompatible_database_is_never_reinitialized() {
    let temp = tempdir().unwrap();
    let db = temp.path().join("future.sqlite3");
    let c = Connection::open(&db).unwrap();
    c.execute_batch("PRAGMA user_version=100; CREATE TABLE future(value);")
        .unwrap();
    drop(c);
    assert!(matches!(Store::open(&db),Err(e) if e=="storage_incompatible"));
    Connection::open(&db)
        .unwrap()
        .execute("INSERT INTO future VALUES(42)", [])
        .unwrap();
}

#[test]
fn malformed_settings_tabs_and_batches_are_rejected() {
    let temp = tempdir().unwrap();
    let mut store = Store::temporary().unwrap();
    let id = store.activate(temp.path(), temp.path()).unwrap().id;
    let mut saved = store.load(&id).unwrap();
    saved.view.tabs.push("../.git/config".into());
    assert!(store.save(&id, &saved).is_err());
    assert!(store
        .apply(&Settings {
            font_size: 0,
            ..Default::default()
        })
        .is_err());
    saved.view.tabs.clear();
    saved.commit.reconcile(&snapshot());
    for paths in [
        vec!["a.txt", "a.txt"],
        vec!["a.txt"],
        vec!["a.txt", "c.txt"],
    ] {
        saved.commit.plan = Some(Plan {
            base: snapshot().base,
            selection: saved.commit.selection.clone().unwrap(),
            batches: vec![Batch {
                id: Uuid::new_v4().to_string(),
                paths: paths.into_iter().map(String::from).collect(),
                message: "message".into(),
                enabled: true,
                automatic: false,
            }],
        });
        assert!(store.save(&id, &saved).is_err());
    }
}

#[test]
fn ui_language_rejects_unsupported_values_without_replacing_the_last_choice() {
    let store = Store::temporary().unwrap();
    store.set_ui_language("zh").unwrap();
    for invalid in ["", "ja", "English", "zh-CN", " en"] {
        assert_eq!(
            store.set_ui_language(invalid).unwrap_err(),
            "invalid_settings"
        );
        assert_eq!(store.settings().unwrap().ui_language, "zh");
    }
    store.set_ui_language("system").unwrap();
    assert_eq!(store.settings().unwrap().ui_language, "system");
}

#[test]
fn ui_language_survives_restart_without_rewriting_unrelated_preferences_or_drafts() {
    let dir = tempdir().unwrap();
    let db = dir.path().join("state.db");
    let mut store = Store::open(&db).unwrap();
    let id = store.activate(dir.path(), dir.path()).unwrap().id;
    let mut state = store.load(&id).unwrap();
    state.commit.draft = "保留草稿".into();
    let revision = store.save(&id, &state).unwrap();
    let prefs = r#"{"theme":"dark","aiClients":[],"outputLanguage":"ja","window":{"x":42}}"#;
    store
        .db
        .execute("UPDATE app_state SET preferences_json=?1", [prefs])
        .unwrap();
    assert!(!store.settings().unwrap().valid());
    store.set_ui_language("en").unwrap();
    drop(store);

    let store = Store::open(&db).unwrap();
    assert_eq!(store.catalog().unwrap().settings.ui_language, "en");
    let remaining: String = store
        .db
        .query_row(
            "SELECT json_remove(preferences_json,'$.uiLanguage') FROM app_state",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(remaining, prefs);
    let saved = store.load(&id).unwrap();
    assert_eq!(saved.revision, revision);
    assert_eq!(saved.commit.draft, "保留草稿");
}

#[test]
fn typed_profiles_inherit_and_defaults_apply_atomically_across_restarts() {
    let dir = tempdir().unwrap();
    let db = dir.path().join("state.db");
    let a = dir.path().join("a");
    let b = dir.path().join("b");
    fs::create_dir(&a).unwrap();
    fs::create_dir(&b).unwrap();
    let mut store = Store::open(&db).unwrap();
    let id = store.activate(&a, &a).unwrap().id;
    let other = store.activate(&b, &b).unwrap().id;
    let mut prefs = store.settings().unwrap();
    assert!(prefs.show_icon_labels);
    prefs.show_icon_labels = false;
    let mut profile = prefs.profile(&id).clone();
    profile.language = "English".into();
    profile.remember_mode = false;
    profile.default_mode = Mode::Aggregate;
    prefs.ai_profiles.overrides.insert(id.clone(), profile);
    prefs.ai_profiles.global.language = "日本語".into();
    prefs.ui_language = "en".into();
    prefs.font_size = 15;
    store.apply(&prefs).unwrap();
    drop(store);
    let mut store = Store::open(&db).unwrap();
    let saved = store.settings().unwrap();
    assert_eq!(saved, prefs);
    assert_eq!(saved.profile(&id).language, "English");
    assert_eq!(saved.profile(&other).language, "日本語");
    assert_eq!(store.load(&id).unwrap().commit.last_mode, Mode::Aggregate);
    prefs.proxy = Proxy {
        mode: "manual".into(),
        host: "127.0.0.1".into(),
        port: "0".into(),
        bypass: "localhost， *.example.com".into(),
        ..Default::default()
    };
    prefs.font_size = 12;
    assert!(store.apply(&prefs).is_err());
    assert_eq!(store.settings().unwrap().font_size, 15);
    prefs.proxy.port = "7890".into();
    assert_eq!(
        prefs
            .proxy
            .route("https://git.example.com/a")
            .unwrap()
            .unwrap(),
        ""
    );
    assert_eq!(
        prefs.proxy.route("https://example.com/a").unwrap().unwrap(),
        "http://127.0.0.1:7890"
    );
    prefs.ai_profiles.overrides.clear();
    store.apply(&prefs).unwrap();
    assert_eq!(store.settings().unwrap().profile(&id).language, "日本語");
    prefs.ai_prompts[0].body = "{{diff}}".into();
    assert!(store.apply(&prefs).is_err());
    prefs.ai_prompts[0].body = "{{stats}}".into();
    prefs.ai_clients[0].endpoint = "codex --help".into();
    assert!(store.apply(&prefs).is_err());
    store.reset_records().unwrap();
    assert!(store.catalog().unwrap().workspaces.is_empty());
    assert_eq!(store.settings().unwrap().font_size, 12);
    assert!(a.exists() && b.exists());
}

#[test]
fn refreshes_only_unchanged_builtin_prompt_bodies_in_saved_libraries() {
    let mut store = Store::temporary().unwrap();
    let mut prefs = store.settings().unwrap();
    let templates = [
        (
            "conventional",
            preferences::PREVIOUS_CONVENTIONAL_BODY,
            "<emoji> <type>(<scope>): <subject>",
        ),
        (
            "changelog",
            preferences::PREVIOUS_CHANGELOG_BODY,
            "- <emoji> <type>(<scope>): <subject>",
        ),
        ("batch", preferences::PREVIOUS_BATCH_BODY, "按实际变更目的"),
    ];
    for (id, previous, marker) in templates {
        let prompt = prefs.ai_prompts.iter_mut().find(|p| p.id == id).unwrap();
        assert!(prompt.body.contains(marker));
        if id == "batch" {
            assert!(prompt.body.contains("不生成提交消息"));
        }
        prompt.name = format!("团队规范 {id}");
        prefs.ai_prompts.insert(
            0,
            Prompt {
                id: format!("{id}-copy"),
                name: format!("副本 {id}"),
                body: previous.into(),
            },
        );
    }
    prefs.ai_profiles.global.prompt_id = "conventional-copy".into();
    prefs.ai_profiles.global.aggregate_prompt_id = "changelog-copy".into();
    prefs.ai_profiles.global.batch_prompt_id = "batch-copy".into();
    let expected = prefs.clone();
    for (id, previous, _) in templates {
        let prompt = prefs.ai_prompts.iter_mut().find(|p| p.id == id).unwrap();
        prompt.body = previous.into();
    }
    store.apply(&prefs).unwrap();
    assert_eq!(store.settings().unwrap(), expected);

    for (id, _, _) in templates {
        let prompt = prefs.ai_prompts.iter_mut().find(|p| p.id == id).unwrap();
        prompt.body.push_str("\n保留工单号。");
    }
    store.apply(&prefs).unwrap();
    assert_eq!(store.settings().unwrap(), prefs);
}

#[test]
fn upgrades_legacy_preferences_without_destroying_workspace_data() {
    let mut store = Store::temporary().unwrap();
    store.db.execute("UPDATE app_state SET preferences_json=?1",[r#"{"uiLanguage":"en","agent":"claude","timeout":160,"outputLanguage":"ja","sideBySide":true}"#]).unwrap();
    let prefs = store.settings().unwrap();
    assert_eq!(prefs.ai_profiles.global.client_id, "claude");
    assert_eq!(prefs.ai_profiles.global.language, "日本語");
    assert_eq!(prefs.ai_clients[1].timeout, 160);
    assert!(prefs.default_split);
    assert!(!prefs.auto_merge_edits);
    assert!(prefs.show_icon_labels);
    store.apply(&prefs).unwrap();
    assert_eq!(prefs, store.settings().unwrap());
}

#[test]
fn replaced_worktree_requires_a_fresh_confirmation_and_retains_old_drafts() {
    let temp = tempdir().unwrap();
    let mut store = Store::temporary().unwrap();
    let root = temp.path().join("repo");
    let moved = temp.path().join("moved");
    let dot = root.join(".git");
    fs::create_dir_all(&dot).unwrap();
    let original = store.activate(&root, &dot).unwrap();
    let mut state = store.load(&original.id).unwrap();
    state.commit.draft = "original draft".into();
    store.save(&original.id, &state).unwrap();
    fs::rename(&root, &moved).unwrap();
    fs::create_dir_all(&dot).unwrap();
    let stale = store.replacement(&root, &dot).unwrap();
    fs::rename(&dot, root.join("other")).unwrap();
    fs::create_dir(&dot).unwrap();
    assert_eq!(store.bind(&root, &dot, Some(&stale)).unwrap_err(), CHANGED);
    assert!(store.catalog().unwrap().unbound.is_empty());
    let current = store.replacement(&root, &dot).unwrap();
    let other = store.bind(&root, &dot, Some(&current)).unwrap();
    assert_ne!(other.id, original.id);
    assert!(store.load(&other.id).unwrap().commit.draft.is_empty());
    assert_eq!(
        store.catalog().unwrap().unbound,
        std::slice::from_ref(&original.id)
    );
    assert_eq!(store.root(&original.id).unwrap_err(), UNAVAILABLE);
    let place = store
        .locate(&original.id, &moved, &moved.join(".git"))
        .unwrap();
    let id = store.relocate(&place, &moved, &moved.join(".git")).unwrap();
    assert_eq!(store.load(&id).unwrap().commit.draft, "original draft");
    assert!(store.catalog().unwrap().unbound.is_empty());
}

#[test]
fn lost_workspace_removal_matches_the_pending_operation_in_one_transaction() {
    let temp = tempdir().unwrap();
    let root = temp.path().join("repo");
    let dot = root.join(".git");
    fs::create_dir_all(&dot).unwrap();
    let d = crate::desktop::Desktop::new(&temp.path().join("prefs.db")).unwrap();
    let space = d.store().unwrap().activate(&root, &dot).unwrap();
    let op = d
        .store()
        .unwrap()
        .begin(
            &space.id,
            0,
            Basis::Commit {
                base: snapshot().base,
                expected: "a".repeat(40),
                batch: None,
                amend: false,
            },
        )
        .unwrap();
    fs::rename(&root, temp.path().join("lost")).unwrap();
    assert_eq!(d.remove(&space.id, None).unwrap_err(), "operation_pending");
    assert_eq!(d.remove(&space.id, Some("expired")).unwrap_err(), "expired");
    assert!(d.store().unwrap().pending(&space.id).unwrap().is_some());
    assert!(d
        .remove(&space.id, Some(&op.id))
        .unwrap()
        .workspaces
        .is_empty());
}

#[test]
fn quarantine_damaged_records_without_changing_the_active_workspace_or_original_json() {
    let bad = tempdir().unwrap();
    let good = tempdir().unwrap();
    let mut db = Store::temporary().unwrap();
    let id = db.activate(bad.path(), bad.path()).unwrap().id;
    let active = db.activate(good.path(), good.path()).unwrap().id;
    db.db
        .execute(
            "UPDATE workspace_state SET view_json=?1 WHERE workspace_id=?2",
            params![r#"{"tabs":["../outside"]}"#, id],
        )
        .unwrap();
    assert_eq!(
        db.activate(bad.path(), bad.path()).unwrap_err(),
        "invalid_state"
    );
    assert_eq!(db.catalog().unwrap().active_id, Some(active.clone()));
    db.apply_layout(&Settings::default(), true, None).unwrap();
    let raw: String = db
        .db
        .query_row(
            "SELECT view_json FROM workspace_state WHERE workspace_id=?1",
            [&id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(raw, r#"{"tabs":["../outside"]}"#);
    assert!(db.load(&active).is_ok());
    db.db
        .execute(
            "UPDATE workspace_state SET view_json='{}' WHERE workspace_id=?1",
            [&id],
        )
        .unwrap();
    db.db
        .execute(
            "UPDATE workspace SET config_json=?1 WHERE id=?2",
            params![r#"{"aiProfile":"invalid"}"#, id],
        )
        .unwrap();
    assert_eq!(
        db.activate(bad.path(), bad.path()).unwrap_err(),
        "invalid_state"
    );
    assert_eq!(db.catalog().unwrap().active_id, Some(active));
}
#[test]
fn empty_ai_libraries_require_explicit_rebinding_and_never_replace_drafts() {
    let temp = tempdir().unwrap();
    let mut db = Store::temporary().unwrap();
    let id = db.activate(temp.path(), temp.path()).unwrap().id;
    let mut draft = db.load(&id).unwrap();
    draft.commit.draft = "Keep this".into();
    db.save(&id, &draft).unwrap();
    db.db
        .execute(
            "UPDATE app_state SET preferences_json=?1",
            [r#"{"aiClients":[],"aiPrompts":[],"uiLanguage":"invalid"}"#],
        )
        .unwrap();
    let mut prefs = db.catalog().unwrap().settings;
    assert_eq!(prefs.ui_language, "system");
    assert!(!prefs.ai_clients.is_empty() && !prefs.ai_prompts.is_empty());
    assert!(prefs.profile(&id).client_id.is_empty());
    assert!(db.apply(&prefs).is_err());
    prefs.ai_profiles = Settings::default().ai_profiles;
    db.apply(&prefs).unwrap();
    assert_eq!(db.load(&id).unwrap().commit.draft, "Keep this");
}

#[test]
fn change_lists_persist_separately_from_layout_and_keep_empty_groups() {
    let dir = tempdir().unwrap();
    let mut store = Store::temporary().unwrap();
    let id = store.activate(dir.path(), dir.path()).unwrap().id;
    let mut saved = store.load(&id).unwrap();
    assert!(saved.view.change_lists.is_empty());
    saved.view.change_lists = vec![
        ChangeList {
            name: String::new(),
            paths: vec![],
        },
        ChangeList {
            name: "客户端".into(),
            paths: vec!["a.txt".into(), "done.txt".into()],
        },
        ChangeList {
            name: "服务端".into(),
            paths: vec!["removed.txt".into()],
        },
    ];
    store.save(&id, &saved).unwrap();
    let view: String = store
        .db
        .query_row(
            "SELECT view_json FROM workspace_state WHERE workspace_id=?1",
            [&id],
            |r| r.get(0),
        )
        .unwrap();
    assert!(!view.contains("changeLists"));
    store
        .apply_layout(&Settings::default(), true, None)
        .unwrap();
    let mut loaded = store.load(&id).unwrap();
    assert_eq!(loaded.view.change_lists, saved.view.change_lists);
    assert!(loaded.view.prune_change_lists(&snapshot()));
    assert!(!loaded.view.prune_change_lists(&snapshot()));
    assert_eq!(loaded.view.change_lists[1].paths, ["a.txt"]);
    assert!(loaded.view.change_lists[2].paths.is_empty());
    loaded.view.change_lists[0].name = "待提交".into();
    store.save(&id, &loaded).unwrap();
    assert_eq!(
        store.load(&id).unwrap().view.change_lists,
        loaded.view.change_lists
    );
}

#[test]
fn change_lists_require_unique_names_and_exclusive_valid_paths() {
    let dir = tempdir().unwrap();
    let mut store = Store::temporary().unwrap();
    let id = store.activate(dir.path(), dir.path()).unwrap().id;
    let mut saved = store.load(&id).unwrap();
    let list = |name: &str, paths: &[&str]| ChangeList {
        name: name.into(),
        paths: paths.iter().map(|p| p.to_string()).collect(),
    };
    for invalid in [
        vec![list("", &["a.txt"])],
        vec![list("默认", &[]), list("默认", &[])],
        vec![list("默认", &[]), list(" ", &[])],
        vec![list("", &[]), list(&"名".repeat(81), &[])],
        vec![list("", &[]), list("A", &["../outside"])],
        vec![list("", &[]), list("A", &["a.txt"]), list("B", &["a.txt"])],
        (0..101).map(|n| list(&n.to_string(), &[])).collect(),
    ] {
        saved.view.change_lists = invalid;
        assert_eq!(store.save(&id, &saved).unwrap_err(), "invalid_state");
    }
    saved.view.change_lists = vec![list("", &[]), list(&"名".repeat(80), &["a.txt"])];
    store.save(&id, &saved).unwrap();
}

#[test]
fn apply_panel_edits_is_atomic_and_separates_stacked_from_wide() {
    let dir = tempdir().unwrap();
    let mut store = Store::temporary().unwrap();
    let id = store.activate(dir.path(), dir.path()).unwrap().id;
    let mut saved = store.load(&id).unwrap();
    assert_eq!(saved.view.right_panel, "commit");
    assert!(!saved.view.compact_folders);
    saved.view.right_panel = "repository".into();
    saved.view.compact_folders = true;
    saved.view.terminal = "docked".into();
    saved.view.show_left = false;
    saved.commit.draft = "保留草稿".into();
    let before = saved.revision;
    let revision = store.save(&id, &saved).unwrap();
    let view: String = store
        .db
        .query_row(
            "SELECT view_json FROM workspace_state WHERE workspace_id=?1",
            [&id],
            |r| r.get(0),
        )
        .unwrap();
    assert!(!view.contains("rightPanel"));
    assert!(!view.contains("compactFolders"));
    let settings = Settings {
        font_size: 16,
        ..Default::default()
    };
    let edits = |revision| {
        Some(PanelEdits {
            id: id.clone(),
            revision,
            show_left: Some(true),
            show_right: None,
            details: None,
            stacked_details: Some(true),
        })
    };
    assert_eq!(
        store
            .apply_layout(&settings, false, edits(before))
            .unwrap_err(),
        "revision_conflict"
    );
    assert_ne!(store.settings().unwrap().font_size, 16);
    store
        .apply_layout(&settings, false, edits(revision))
        .unwrap();
    let updated = store.load(&id).unwrap();
    assert!(updated.view.show_left && updated.view.details && updated.view.stacked_details);
    assert_eq!(updated.view.terminal, "hidden");
    assert_eq!(updated.view.right_panel, "repository");
    assert!(updated.view.compact_folders);
    assert_eq!(updated.commit.draft, "保留草稿");
    store.apply_layout(&settings, true, None).unwrap();
    let reset = store.load(&id).unwrap().view;
    assert!(!reset.stacked_details);
    assert_eq!(reset.right_panel, "commit");
    assert!(!reset.compact_folders);
}

fn version(db: &Connection) -> i64 {
    db.pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap()
}

#[test]
fn migration_copies_committed_wal_and_preserves_drafts_and_revision() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("state.db");
    let root = dir.path().join("work");
    fs::create_dir_all(root.join(".git")).unwrap();
    let db = Connection::open(&path).unwrap();
    db.execute_batch(SCHEMA).unwrap();
    db.execute_batch("PRAGMA journal_mode=WAL;PRAGMA wal_autocheckpoint=0;")
        .unwrap();
    let mut old = Store {
        db,
        degraded_reason: None,
    };
    let id = old.activate(&root, &root.join(".git")).unwrap().id;
    let mut saved = old.load(&id).unwrap();
    saved.commit.draft = "升级前保留的草稿".into();
    saved.revision = old.save(&id, &saved).unwrap();
    // Keep the original connection open so uncheckpointed pages still exist.
    let current = Store::open(&path).unwrap();
    assert_eq!(version(&current.db), 2);
    let copies = dir.path().join("backups");
    let backup_path = fs::read_dir(&copies)
        .unwrap()
        .map(|e| e.unwrap().path())
        .find(|p| p.extension().is_some_and(|e| e == "sqlite3"))
        .unwrap();
    let backup = Store {
        db: Connection::open(&backup_path).unwrap(),
        degraded_reason: None,
    };
    assert_eq!(version(&backup.db), 1);
    assert_eq!(backup.load(&id).unwrap().commit.draft, saved.commit.draft);
    assert_eq!(current.last_fetch(&id).unwrap(), None);
    current.mark_fetched(&id).unwrap();
    assert_eq!(current.load(&id).unwrap().revision, saved.revision);
    let stamp = current.last_fetch(&id).unwrap().unwrap();
    drop(old);
    drop(current);
    drop(backup);
    let reopened = Store::open(&path).unwrap();
    assert_eq!(reopened.load(&id).unwrap().commit.draft, saved.commit.draft);
    assert_eq!(reopened.last_fetch(&id).unwrap(), Some(stamp));
    assert_eq!(fs::read_dir(copies).unwrap().count(), 1);
}

#[test]
fn migration_never_overwrites_the_source_on_backup_or_statement_failure() {
    let dir = tempdir().unwrap();
    for fail_backup in [true, false] {
        let parent = dir.path().join(if fail_backup { "backup" } else { "sql" });
        fs::create_dir(&parent).unwrap();
        let path = parent.join("old.sqlite3");
        let db = Connection::open(&path).unwrap();
        db.execute_batch(SCHEMA).unwrap();
        db.execute_batch(r#"UPDATE app_state SET preferences_json='{"uiLanguage":"en"}'"#)
            .unwrap();
        if fail_backup {
            fs::write(parent.join("backups"), "do not replace").unwrap();
        } else {
            db.execute_batch("CREATE INDEX workspace_push_history ON operation_log(workspace_id);")
                .unwrap();
        }
        drop(db);
        assert!(matches!(Store::open(&path),Err(e) if e=="storage_migration"));
        let old = Connection::open(&path).unwrap();
        assert_eq!(version(&old), 1);
        assert!(old.prepare("SELECT last_fetch_ms FROM workspace").is_err());
        let lang: String = old
            .query_row(
                "SELECT json_extract(preferences_json,'$.uiLanguage') FROM app_state",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(lang, "en");
        if fail_backup {
            assert_eq!(
                fs::read_to_string(parent.join("backups")).unwrap(),
                "do not replace"
            );
        } else {
            assert_eq!(fs::read_dir(parent.join("backups")).unwrap().count(), 1);
        }
    }
}
