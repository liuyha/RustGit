use super::*;

#[test]
fn replacing_files_with_directories_cannot_silently_delete_unselected_files() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    fs::create_dir(root.join("section")).unwrap();
    fs::write(root.join("section/title"), "original title").unwrap();
    git(root, &["add", "section/title"]);
    git(root, &["commit", "-m", "section"]);
    fs::remove_file(root.join("a.txt")).unwrap();
    fs::create_dir(root.join("a.txt")).unwrap();
    fs::write(root.join("a.txt/child"), "new file").unwrap();
    fs::remove_file(root.join("section/title")).unwrap();
    fs::remove_dir(root.join("section")).unwrap();
    fs::write(root.join("section"), "replacement").unwrap();
    fs::write(root.join("b.txt"), "unrelated").unwrap();
    let snapshot = repo.snapshot().unwrap();
    for path in ["a.txt", "a.txt/child", "section", "section/title"] {
        let change = snapshot.changes.iter().find(|f| f.path == path).unwrap();
        assert_eq!(change.reason.as_deref(), Some("overlap"), "{path}");
        assert!(change.fingerprint.is_none());
    }
    commit(&repo, &["b.txt"]);
    assert_eq!(
        git(root, &["diff", "--name-only", "HEAD^", "HEAD"]),
        "b.txt"
    );
}

#[test]
fn mixed_patches_follow_selection_and_match_individual_previews() {
    let (_dir, repo) = fixture();
    let root = &repo.root;
    fs::write(root.join("a.txt"), "index only\n").unwrap();
    git(root, &["add", "a.txt"]);
    fs::write(root.join("a.txt"), "keep private\n").unwrap();
    fs::write(root.join("b.txt"), "not selected\n").unwrap();
    git(root, &["add", "b.txt"]);
    git(root, &["mv", "c.txt", "renamed file"]);
    fs::write(root.join("汉 字.md"), "diff --git a/a b/b\n@@ example").unwrap();
    fs::write(root.join("[glob].txt"), "literal\n").unwrap();
    fs::write(root.join("binary"), [0, 1, 255]).unwrap();
    fs::write(root.join("empty file"), "").unwrap();
    fs::remove_file(root.join("-.txt")).unwrap();
    fs::write(root.join("order"), "binary\n*.md\n").unwrap();
    git(root, &["config", "diff.orderFile", "order"]);
    let paths = [
        "汉 字.md",
        "a.txt",
        "renamed file",
        "[glob].txt",
        "empty file",
        "-.txt",
        "binary",
    ];
    let prep = select(&repo, &paths);
    let state = repo.snapshot().unwrap();
    let before = fs::read(repo.git_dir.join("index")).unwrap();
    let mut batch = repo.review_commit(&prep).unwrap().batches.remove(0);
    assert_eq!(batch.files.len(), paths.len());
    for (file, path) in batch.files.iter().zip(paths) {
        assert_eq!(file.path, path);
        let change = state.changes.iter().find(|c| c.path == path).unwrap();
        assert_eq!(
            file.patch,
            repo.selected_patch(change, &state.base).unwrap()
        );
        assert!(!file.patch.contains("keep private") && !file.patch.contains("not selected"));
    }
    batch.files[0].patch.push_str("modified");
    assert!(matches!(repo.prepare(&prep, &batch), Err(e) if e == "selection_changed"));
    assert_eq!(fs::read(repo.git_dir.join("index")).unwrap(), before);
    assert_eq!(repo.head().unwrap(), state.base);
}

#[test]
fn mixed_commit_keeps_unselected_hunks_working_edits_and_other_staging() {
    let (_dir, repo) = fixture();
    let root = &repo.root;
    let original = (0..35).map(|n| format!("line{n}\n")).collect::<String>();
    fs::write(root.join("a.txt"), &original).unwrap();
    git(root, &["commit", "-am", "base"]);
    let selected = original.replace("line32\n", "last\n");
    fs::write(root.join("a.txt"), selected.replace("line2\n", "first\n")).unwrap();
    fs::write(root.join("b.txt"), "staged\n").unwrap();
    fs::write(root.join("unrelated"), "keep staged\n").unwrap();
    git(root, &["add", "b.txt", "unrelated"]);
    fs::write(root.join("b.txt"), "later\n").unwrap();
    fs::write(root.join("c.txt"), "whole\n").unwrap();
    fs::write(root.join("new"), "new content\n").unwrap();
    let mut prep = select(&repo, &["a.txt", "b.txt", "new", "c.txt"]);
    prep.hunks.insert("a.txt".into(), vec![1]);
    let batch = repo.review_commit(&prep).unwrap().batches.remove(0);
    let pending = repo.prepare(&prep, &batch).unwrap();
    repo.publish(pending, &prep).unwrap();
    assert_eq!(git(root, &["show", "HEAD:a.txt"]), selected.trim_end());
    assert_eq!(git(root, &["show", "HEAD:b.txt"]), "staged");
    assert_eq!(git(root, &["show", "HEAD:new"]), "new content");
    assert_eq!(git(root, &["show", "HEAD:c.txt"]), "whole");
    assert!(git(root, &["diff", "--", "a.txt"]).contains("+first"));
    assert!(git(root, &["diff", "--", "b.txt"]).contains("+later"));
    assert_eq!(git(root, &["diff", "--cached", "--name-only"]), "unrelated");
    assert_eq!(git(root, &["show", ":unrelated"]), "keep staged");
}

#[test]
fn batch_review_keeps_group_order_and_applies_one_size_limit_to_enabled_files() {
    let (_dir, repo) = fixture();
    let paths = ["c.txt", "b.txt", "a.txt"];
    for path in paths {
        fs::write(repo.root.join(path), vec![b'x'; 1_500_000]).unwrap();
    }
    let mut prep = select(&repo, &paths);
    prep.last_mode = Mode::Batch;
    prep.plan = Some(Plan {
        base: prep.base.clone().unwrap(),
        selection: prep.selection.clone().unwrap(),
        batches: ["a.txt", "b.txt", "c.txt"]
            .map(|path| Batch {
                id: Uuid::new_v4().to_string(),
                message: path.to_owned(),
                paths: vec![path.to_owned()],
                enabled: path != "b.txt",
                automatic: false,
            })
            .into(),
    });
    let review = repo.review_commit(&prep).unwrap();
    assert_eq!(review.batches.len(), 2);
    assert_eq!(review.batches[0].files[0].path, "a.txt");
    assert_eq!(review.batches[1].files[0].path, "c.txt");
    prep.plan.as_mut().unwrap().batches[1].enabled = true;
    assert_eq!(repo.review_commit(&prep).unwrap_err(), "tooLarge");
}

#[test]
fn first_commit_preserves_staged_mode_and_leaves_other_files_untracked() {
    let (_dir, repo) = init();
    let root = &repo.root;
    git(root, &["config", "core.filemode", "false"]);
    for path in ["run.sh", "new file", "other"] {
        fs::write(root.join(path), path).unwrap();
    }
    let prep = select(&repo, &["new file", "run.sh"]);
    let review = repo.review_commit(&prep).unwrap();
    assert_eq!(review.batches[0].files.len(), 2);
    assert!(!repo.git_dir.join("index").exists());
    git(root, &["add", "--chmod=+x", "run.sh"]);
    let prep = select(&repo, &["run.sh", "new file"]);
    let batch = repo.review_commit(&prep).unwrap().batches.remove(0);
    assert!(batch.files[0].patch.contains("new file mode 100755"));
    let prepared = repo.prepare(&prep, &batch).unwrap();
    repo.publish(prepared, &prep).unwrap();
    assert!(git(root, &["ls-tree", "HEAD", "run.sh"]).starts_with("100755"));
    assert_eq!(git(root, &["status", "--porcelain"]), "?? other");
}

#[test]
fn large_selection_spans_command_lines_without_touching_unselected_paths() {
    let (_temp, repo) = fixture();
    let files: Vec<_> = (0..400)
        .map(|i| format!("{} {i:03}.txt", "long".repeat(21)))
        .collect();
    for path in &files {
        fs::write(repo.root.join(path), path).unwrap();
    }
    fs::write(repo.root.join("a.txt"), "other\n").unwrap();
    git(&repo.root, &["add", "a.txt"]);
    let paths = files.iter().rev().map(String::as_str).collect::<Vec<_>>();
    let export = select(&repo, &paths);
    let patch = repo
        .change_patch(
            export.base.as_ref().unwrap(),
            export.selection.as_ref().unwrap(),
        )
        .unwrap();
    assert_eq!(patch.matches("diff --git ").count(), files.len());
    assert!(!patch.contains("other\n"));
    commit(&repo, &paths);
    assert_eq!(
        git(&repo.root, &["diff", "--cached", "--name-only"]),
        "a.txt"
    );
    assert_eq!(
        git(&repo.root, &["diff", "--name-only", "HEAD^", "HEAD"])
            .lines()
            .count(),
        files.len()
    );
    for path in &files {
        fs::write(repo.root.join(path), "change\n").unwrap();
    }
    git(&repo.root, &["add", "-u"]);
    let before = git(&repo.root, &["write-tree"]);
    let prep = select(&repo, &paths);
    let review = repo.review_rollback(&prep).unwrap();
    let undo = repo.rollback(&prep, &review).unwrap();
    assert_eq!(git(&repo.root, &["status", "--porcelain"]), "M  a.txt");
    repo.undo(&undo).unwrap();
    assert_eq!(git(&repo.root, &["write-tree"]), before);
    assert!(files
        .iter()
        .all(|p| fs::read(repo.root.join(p)).unwrap() == b"change\n"));
}

#[test]
fn restoring_tabs_keeps_only_readable_project_text() {
    let (tmp, repo) = fixture();
    let desktop = crate::desktop::Desktop::new(&tmp.path().join("state.sqlite")).unwrap();
    let mut s = desktop.open(Some(&repo.root), None, true).unwrap();
    let id = &s.workspace.id;
    s.saved.view.tabs = [
        "b.txt", "ignored", "a.txt", "missing", "binary", "invalid", "large", "new",
    ]
    .map(String::from)
    .into();
    s.saved.view.active_file = Some("ignored".into());
    desktop.store().unwrap().save(id, &s.saved).unwrap();
    fs::write(repo.root.join(".gitignore"), "ignored\n").unwrap();
    fs::write(repo.root.join("ignored"), "ignored").unwrap();
    fs::write(repo.root.join("binary"), [0]).unwrap();
    fs::write(repo.root.join("invalid"), [255]).unwrap();
    fs::write(repo.root.join("large"), vec![b'x'; FILE_LIMIT + 1]).unwrap();
    fs::write(repo.root.join("new"), "new text").unwrap();
    let reopened = desktop.open(None, Some(id), true).unwrap();
    assert_eq!(reopened.saved.view.tabs, ["b.txt", "a.txt", "new"]);
    assert!(reopened.saved.view.active_file.is_none());
}
