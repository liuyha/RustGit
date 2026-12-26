use super::*;

#[test]
fn stage_changes_updates_only_selected_files_including_both_ends_of_a_move() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    fs::write(root.join("c.txt"), "deleted later\n").unwrap();
    git(root, &["commit", "-am", "distinct content"]);
    fs::write(root.join("b.txt"), "staged\n").unwrap();
    git(root, &["add", "b.txt"]);
    fs::write(root.join("b.txt"), "unstaged\n").unwrap();
    fs::write(root.join("a.txt"), "edit\n").unwrap();
    fs::rename(root.join("-.txt"), root.join("moved.txt")).unwrap();
    fs::remove_file(root.join("c.txt")).unwrap();
    fs::write(root.join("[new].txt"), "new\n").unwrap();
    fs::write(root.join("n.txt"), "leave out\n").unwrap();
    let prep = select(&repo, &["a.txt", "c.txt", "[new].txt", "moved.txt"]);
    repo.stage_changes(&prep.base.unwrap(), &prep.selection.unwrap())
        .unwrap();
    assert_eq!(
        git(root, &["diff", "--cached", "--name-only", "--no-renames"]),
        "-.txt\n[new].txt\na.txt\nb.txt\nc.txt\nmoved.txt"
    );
    assert_eq!(git(root, &["show", ":b.txt"]), "staged");
    assert_eq!(git(root, &["diff", "--name-only"]), "b.txt");
}

#[test]
fn stage_changes_rejects_mixed_staging_stale_selections_and_duplicates() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    fs::write(root.join("a.txt"), "staged\n").unwrap();
    git(root, &["add", "a.txt"]);
    fs::write(root.join("a.txt"), "new edits\n").unwrap();
    fs::write(root.join("b.txt"), "other\n").unwrap();
    for paths in [["b.txt", "a.txt"], ["b.txt", "b.txt"]] {
        let prep = select(&repo, &paths);
        assert!(repo
            .stage_changes(&prep.base.unwrap(), &prep.selection.unwrap())
            .is_err());
    }
    let prep = select(&repo, &["b.txt"]);
    fs::write(root.join("b.txt"), "another edit\n").unwrap();
    assert_eq!(
        repo.stage_changes(&prep.base.unwrap(), &prep.selection.unwrap())
            .unwrap_err(),
        "selection_changed"
    );
    assert_eq!(git(root, &["show", ":a.txt"]), "staged");
    assert_eq!(git(root, &["diff", "--cached", "--name-only"]), "a.txt");
}

#[test]
fn ignore_changes_appends_literal_rooted_rules_and_can_exclude_a_folder_locally() {
    let (_temp, repo) = init();
    let root = &repo.root;
    fs::write(root.join(".gitignore"), "# keep\r\nold").unwrap();
    fs::create_dir(root.join("dir [1]")).unwrap();
    for name in [
        "!note [ab]",
        "!note a",
        "dir [1]/file",
        "dir [1]/!note [ab]",
    ] {
        fs::write(root.join(name), name).unwrap();
    }
    let prep = select(&repo, &["!note [ab]"]);
    repo.ignore_changes(&prep.base.unwrap(), &prep.selection.unwrap(), None, false)
        .unwrap();
    let rules = fs::read_to_string(root.join(".gitignore")).unwrap();
    assert_eq!(rules, "# keep\r\nold\r\n/!note\\ \\[ab\\]\r\n");
    assert_eq!(
        repo.project().unwrap(),
        [
            "!note a",
            ".gitignore",
            "dir [1]/!note [ab]",
            "dir [1]/file"
        ]
    );
    let prep = select(&repo, &["dir [1]/file"]);
    let (base, selection) = (prep.base.unwrap(), prep.selection.unwrap());
    assert_eq!(
        repo.ignore_changes(&base, &selection, Some("dir"), true)
            .unwrap_err(),
        INVALID
    );
    repo.ignore_changes(&base, &selection, Some("dir [1]"), true)
        .unwrap();
    assert_eq!(repo.project().unwrap(), ["!note a", ".gitignore"]);
    assert_eq!(fs::read_to_string(root.join(".gitignore")).unwrap(), rules);
}

#[cfg(unix)]
#[test]
fn ignore_changes_rejects_multiline_paths_and_linked_destinations() {
    let (_temp, repo) = init();
    let root = &repo.root;
    fs::write(root.join("name\n*"), "data").unwrap();
    let prep = select(&repo, &["name\n*"]);
    assert!(repo
        .ignore_changes(&prep.base.unwrap(), &prep.selection.unwrap(), None, false)
        .is_err());
    assert!(!root.join(".gitignore").exists());
    fs::write(root.join("safe"), "safe").unwrap();
    std::os::unix::fs::symlink("safe", root.join(".gitignore")).unwrap();
    let prep = select(&repo, &["safe"]);
    assert_eq!(
        repo.ignore_changes(&prep.base.unwrap(), &prep.selection.unwrap(), None, false)
            .unwrap_err(),
        INVALID
    );
    assert_eq!(fs::read_to_string(root.join("safe")).unwrap(), "safe");
}

#[test]
fn context_rollback_targets_rows_independently_and_undo_restores_checkboxes() {
    let (temp, repo) = fixture();
    let root = &repo.root;
    for name in ["a.txt", "b.txt", "c.txt", "new.txt"] {
        fs::write(root.join(name), name).unwrap();
    }
    git(root, &["add", "b.txt"]);
    let index = git(root, &["ls-files", "--stage"]);
    let desktop = crate::desktop::Desktop::new(&temp.path().join("state.db")).unwrap();
    let session = desktop.open(Some(root), None, true).unwrap();
    let id = session.workspace.id;
    let checked = &session.saved.commit;
    assert_eq!(
        checked.selection,
        select(&repo, &["a.txt", "b.txt", "c.txt"]).selection
    );
    let options = serde_json::from_value(serde_json::json!({
        "rollbackSelection": select(&repo, &["a.txt", "new.txt"]).selection
    }))
    .unwrap();
    let approval = desktop
        .review_input(id.clone(), session.saved.revision, "rollback", options)
        .unwrap();
    let crate::desktop::Action::Rollback(review) = approval.action else {
        panic!()
    };
    assert_eq!(review.files, ["a.txt", "new.txt"]);
    assert_eq!(review.untracked, ["new.txt"]);
    assert_eq!(&desktop.store().unwrap().load(&id).unwrap().commit, checked);
    desktop.execute(&id, &approval.token).unwrap();
    let refreshed = desktop.open(None, Some(&id), false).unwrap();
    assert_eq!(
        refreshed.saved.commit.selection,
        select(&repo, &["b.txt", "c.txt"]).selection
    );
    assert_eq!(git(root, &["ls-files", "--stage"]), index);
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "one\ntwo\n"
    );
    assert!(!root.join("new.txt").exists());
    desktop.undo(&id, &approval.token).unwrap();
    assert_eq!(&desktop.store().unwrap().load(&id).unwrap().commit, checked);
    assert_eq!(git(root, &["ls-files", "--stage"]), index);
    assert_eq!(fs::read_to_string(root.join("new.txt")).unwrap(), "new.txt");
}

#[test]
fn discarded_or_stale_context_rollback_leaves_edits_and_selection_intact() {
    let (temp, repo) = fixture();
    let root = &repo.root;
    fs::write(root.join("a.txt"), "staged").unwrap();
    git(root, &["add", "a.txt"]);
    fs::write(root.join("new.txt"), "target").unwrap();
    let desktop = crate::desktop::Desktop::new(&temp.path().join("state.db")).unwrap();
    let session = desktop.open(Some(root), None, true).unwrap();
    let id = session.workspace.id;
    let review = || {
        let options = serde_json::from_value(serde_json::json!({
            "rollbackSelection": select(&repo, &["new.txt"]).selection
        }))
        .unwrap();
        desktop
            .review_input(id.clone(), session.saved.revision, "rollback", options)
            .unwrap()
    };
    let cancelled = review();
    desktop.discard(&cancelled.token).unwrap();
    assert_eq!(
        desktop.execute(&id, &cancelled.token).unwrap_err(),
        "expired"
    );
    assert_eq!(fs::read_to_string(root.join("new.txt")).unwrap(), "target");
    let stale = review();
    fs::write(root.join("new.txt"), "later edit").unwrap();
    assert_eq!(
        desktop.execute(&id, &stale.token).unwrap_err(),
        "selection_changed"
    );
    assert_eq!(
        fs::read_to_string(root.join("new.txt")).unwrap(),
        "later edit"
    );
    assert_eq!(git(root, &["show", ":a.txt"]), "staged");
    assert_eq!(
        desktop.store().unwrap().load(&id).unwrap().commit,
        session.saved.commit
    );
}

#[test]
fn path_history_limits_commits_to_a_literal_file_or_directory() {
    let (_temp, repo) = init();
    let root = &repo.root;
    assert!(repo.path_history("src").unwrap().is_empty());
    fs::create_dir(root.join("src")).unwrap();
    for (path, title) in [
        ("src/[ab].txt", "literal"),
        ("src/a.txt", "sibling"),
        ("other", "outside"),
    ] {
        fs::write(root.join(path), title).unwrap();
        git(root, &["add", "."]);
        git(root, &["commit", "-m", title]);
    }
    let titles = |path| {
        repo.path_history(path)
            .unwrap()
            .into_iter()
            .map(|c| c.title)
            .collect::<Vec<_>>()
    };
    assert_eq!(titles("src/[ab].txt"), ["literal"]);
    assert_eq!(titles("src/a.txt"), ["sibling"]);
    assert_eq!(titles("src"), ["sibling", "literal"]);
    assert_eq!(repo.path_history("../src").unwrap_err(), INVALID);
}
