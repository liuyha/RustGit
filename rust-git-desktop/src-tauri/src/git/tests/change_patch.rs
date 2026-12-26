use super::*;

#[test]
fn exported_patch_applies_selected_blobs_and_keeps_the_real_index() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    fs::write(root.join("a.txt"), "staged\n").unwrap();
    git(root, &["add", "a.txt"]);
    fs::write(root.join("a.txt"), "working\n").unwrap();
    fs::write(root.join("b.txt"), "unselected\n").unwrap();
    fs::rename(root.join("c.txt"), root.join("new path.txt")).unwrap();
    fs::write(root.join("[glob].txt"), "edited\n").unwrap();
    fs::write(root.join("新文件.bin"), [0, 255, 42]).unwrap();
    let before = git(root, &["ls-files", "--stage"]);
    let prep = select(
        &repo,
        &["a.txt", "new path.txt", "[glob].txt", "新文件.bin"],
    );
    let patch = repo
        .change_patch(
            prep.base.as_ref().unwrap(),
            prep.selection.as_ref().unwrap(),
        )
        .unwrap();
    assert_eq!(before, git(root, &["ls-files", "--stage"]));

    let (_other, target) = fixture();
    let dest = &target.root;
    fs::write(dest.join("changes.patch"), patch).unwrap();
    git(dest, &["apply", "changes.patch"]);
    assert_eq!(fs::read(dest.join("a.txt")).unwrap(), b"staged\n");
    assert_eq!(fs::read(dest.join("b.txt")).unwrap(), b"one\ntwo\n");
    assert!(!dest.join("c.txt").exists());
    assert_eq!(fs::read(dest.join("new path.txt")).unwrap(), b"one\ntwo\n");
    assert_eq!(fs::read(dest.join("[glob].txt")).unwrap(), b"edited\n");
    assert_eq!(fs::read(dest.join("新文件.bin")).unwrap(), [0, 255, 42]);
}

#[test]
fn export_before_the_first_commit_does_not_create_an_index() {
    let (_temp, repo) = init();
    fs::write(repo.root.join("new.txt"), "first\n").unwrap();
    let prep = select(&repo, &["new.txt"]);
    let patch = repo
        .change_patch(
            prep.base.as_ref().unwrap(),
            prep.selection.as_ref().unwrap(),
        )
        .unwrap();
    assert!(patch.contains("+first\n"));
    assert!(!repo.git_dir.join("index").exists());
}

#[test]
fn shelve_only_the_requested_paths_and_restore_with_stash_apply() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    fs::write(root.join("b.txt"), "staged\n").unwrap();
    git(root, &["add", "b.txt"]);
    fs::write(root.join("b.txt"), "working\n").unwrap();
    fs::write(root.join("[glob].txt"), "selected\n").unwrap();
    fs::write(root.join("g.txt"), "unselected\n").unwrap();
    fs::remove_file(root.join("a.txt")).unwrap();
    let before = git(root, &["ls-files", "--stage"]);
    let prep = select(&repo, &["a.txt", "[glob].txt"]);
    repo.shelve_changes(
        prep.base.as_ref().unwrap(),
        prep.selection.as_ref().unwrap(),
    )
    .unwrap();
    assert_eq!(before, git(root, &["ls-files", "--stage"]));
    assert_eq!(fs::read(root.join("a.txt")).unwrap(), b"one\ntwo\n");
    assert_eq!(fs::read(root.join("[glob].txt")).unwrap(), b"one\ntwo\n");
    assert_eq!(fs::read(root.join("b.txt")).unwrap(), b"working\n");
    assert_eq!(fs::read(root.join("g.txt")).unwrap(), b"unselected\n");
    assert_eq!(
        git(root, &["stash", "show", "--name-only"]),
        "[glob].txt\na.txt"
    );
    git(root, &["stash", "apply", "stash@{0}"]);
    assert!(!root.join("a.txt").exists());
    assert_eq!(fs::read(root.join("[glob].txt")).unwrap(), b"selected\n");
    assert_eq!(before, git(root, &["ls-files", "--stage"]));
}

#[test]
fn refuse_stale_and_staged_shelving() {
    let (_temp, repo) = fixture();
    fs::write(repo.root.join("a.txt"), "first\n").unwrap();
    let prep = select(&repo, &["a.txt"]);
    git(&repo.root, &["add", "a.txt"]);
    let base = prep.base.as_ref().unwrap();
    let stale = prep.selection.as_ref().unwrap();
    assert_eq!(
        repo.shelve_changes(base, stale).unwrap_err(),
        "selection_changed"
    );
    assert_eq!(
        repo.change_patch(base, stale).unwrap_err(),
        "selection_changed"
    );
    let staged = select(&repo, &["a.txt"]).selection.unwrap();
    assert_eq!(
        repo.shelve_changes(base, &staged).unwrap_err(),
        "shelve_unavailable"
    );
    assert!(git(&repo.root, &["stash", "list"]).is_empty());
}
