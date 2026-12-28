use super::*;
use crate::workspace::Basis;
use serde_json::{json, Value};

fn add_file(repo: &Repository, name: &str, contents: &str, message: &str) -> String {
    fs::write(repo.root.join(name), contents).unwrap();
    git(&repo.root, &["add", "--", name]);
    git(&repo.root, &["commit", "-m", message]);
    git(&repo.root, &["rev-parse", "HEAD"])
}

fn act(repo: &Repository, oid: &str, request: Value) -> GitResult<()> {
    repo.revision_action(&repo.head()?, oid, serde_json::from_value(request).unwrap())
}

#[test]
fn historical_files_patch_and_children_use_the_clicked_object() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let first = git(root, &["rev-parse", "HEAD"]);
    let next = add_file(&repo, "a.txt", "updated\n", "update");
    git(root, &["switch", "-c", "other", &first]);
    let side = add_file(&repo, "第三.txt", "side\n", "other branch");
    let info = repo.revision_context(&first).unwrap();
    assert!(info.on_branch);
    assert_eq!(info.children.len(), 2);
    assert!(info.children.contains(&next) && info.children.contains(&side));
    assert!(!repo.revision_context(&next).unwrap().on_branch);
    assert!(repo.revision_context(&side).unwrap().children.is_empty());
    assert!(repo
        .revision_files(&first)
        .unwrap()
        .contains(&"汉 字.md".into()));
    assert!(!repo
        .revision_files(&first)
        .unwrap()
        .contains(&"第三.txt".into()));
    assert_eq!(repo.revision_source(&next, "a.txt").unwrap(), "updated\n");
    assert_eq!(repo.revision_source(&first, "a.txt").unwrap(), "one\ntwo\n");
    assert_eq!(
        repo.revision_source(&first, "../a.txt").unwrap_err(),
        INVALID
    );
    assert!(repo
        .revision_patch(&first)
        .unwrap()
        .contains("new file mode"));
    let patch = repo.revision_patch(&next).unwrap();
    assert!(patch.contains("+updated") && !patch.contains("side"));
    assert!(repo.revision_patch("--all").is_err());
    assert!(repo.revision_files("HEAD").is_err());
}

#[test]
fn revision_patch_recreates_the_selected_tree_with_renames_and_binary_data() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    git(root, &["mv", "汉 字.md", "历史 版本.md"]);
    fs::write(root.join("图像.bin"), [0, 42, 255]).unwrap();
    git(root, &["add", "图像.bin"]);
    git(root, &["commit", "-m", "move and add"]);
    let oid = git(root, &["rev-parse", "HEAD"]);
    add_file(&repo, "a.txt", "newer", "later");
    fs::write(root.join("图像.bin"), [0, 8, 3]).unwrap();
    let patch = repo.revision_patch(&oid).unwrap();
    let (_other, target) = fixture();
    fs::write(target.root.join("revision.patch"), patch).unwrap();
    git(&target.root, &["apply", "--index", "revision.patch"]);
    assert_eq!(
        git(&target.root, &["write-tree"]),
        git(root, &["rev-parse", &format!("{oid}^{{tree}}")])
    );
}

#[test]
fn checkout_is_detached_and_tags_do_not_move_or_overwrite_branches() {
    let (_temp, repo) = fixture();
    let base = repo.head().unwrap();
    let oid = base.oid.as_deref().unwrap();
    let tip = add_file(&repo, "b.txt", "after", "change");
    act(&repo, oid, json!({"kind":"tag", "name":"release/v1"})).unwrap();
    assert_eq!(git(&repo.root, &["rev-parse", "refs/tags/release/v1"]), oid);
    for bad in ["--force", "x..y", "release/v1", "", "bad name"] {
        assert_eq!(
            act(&repo, &tip, json!({"kind":"tag","name":bad})).unwrap_err(),
            "invalid_tag"
        );
    }
    assert_eq!(
        repo.revision_action(&base, oid, RevisionAction::Checkout)
            .unwrap_err(),
        "selection_changed"
    );
    act(&repo, oid, json!({"kind":"checkout"})).unwrap();
    assert_eq!(repo.head().unwrap().branch, None);
    assert_eq!(git(&repo.root, &["rev-parse", "main"]), tip);
    assert_eq!(git(&repo.root, &["rev-parse", "HEAD"]), oid);
    assert_eq!(
        act(&repo, &tip, json!({"kind":"revert"})).unwrap_err(),
        "detached"
    );
}

#[test]
fn editing_a_message_preserves_trees_authors_staging_and_worktree() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let base = git(root, &["rev-parse", "HEAD"]);
    let first = add_file(&repo, "a.txt", "changed", "first\n\noriginal body");
    let last = add_file(&repo, "b.txt", "second", "second");
    let old = git(root, &["log", "--format=%an %ae %at %T"]);
    fs::write(root.join("b.txt"), "staged").unwrap();
    git(root, &["add", "b.txt"]);
    fs::write(root.join("b.txt"), "private").unwrap();
    let staged = git(root, &["write-tree"]);
    let range = repo.revision_range(&repo.head().unwrap(), &first).unwrap();
    assert_eq!(range.len(), 2);
    assert_eq!(range[0].message, "first\n\noriginal body");
    act(
        &repo,
        &first,
        json!({"kind":"rebase","steps":[
            {"oid":first,"action":"reword","message":"编辑记录\n\n正文"},
            {"oid":last,"action":"pick"}
        ]}),
    )
    .unwrap();
    assert_eq!(git(root, &["rev-parse", "HEAD^^"]), base);
    assert_eq!(git(root, &["log", "-2", "--format=%s"]), "second\n编辑记录");
    assert_eq!(git(root, &["log", "--format=%an %ae %at %T"]), old);
    assert_eq!(git(root, &["write-tree"]), staged);
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "private");
    let top = git(root, &["rev-parse", "HEAD"]);
    for message in ["\nno title", "bad\0message", &"x".repeat(65537)] {
        assert_eq!(
            act(
                &repo,
                &top,
                json!({"kind":"rebase","steps":[
                    {"oid":top,"action":"reword","message":message}
                ]})
            )
            .unwrap_err(),
            "invalid_message"
        );
    }
    assert_eq!(git(root, &["rev-parse", "HEAD"]), top);
}

#[test]
fn reword_preserves_root_and_merge_parents_and_never_flattens_a_merge() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let reword = |title: &str| {
        let oid = git(root, &["rev-parse", "HEAD"]);
        let before = git(root, &["log", "-1", "--format=%T %P"]);
        act(
            &repo,
            &oid,
            json!({"kind":"rebase","steps":[{"oid":oid,"action":"reword","message":title}]}),
        )
        .unwrap();
        assert_eq!(git(root, &["log", "-1", "--format=%T %P"]), before);
        assert_eq!(git(root, &["log", "-1", "--format=%s"]), title);
    };
    reword("edited root");
    git(root, &["switch", "-c", "side"]);
    let side = add_file(&repo, "b.txt", "branch", "branch");
    git(root, &["switch", "main"]);
    let main = add_file(&repo, "a.txt", "local", "local");
    git(root, &["merge", "--no-ff", "side", "-m", "merge"]);
    for start in [&side, &main] {
        assert_eq!(
            repo.revision_range(&repo.head().unwrap(), start)
                .unwrap_err(),
            "nonlinear_history"
        );
    }
    reword("edited merge");
}

#[test]
fn keep_and_revert_leave_unrelated_staged_edits_in_place() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let base = git(root, &["rev-parse", "HEAD"]);
    let tip = add_file(&repo, "a.txt", "new version", "edit a");
    fs::write(root.join("b.txt"), "staged").unwrap();
    git(root, &["add", "b.txt"]);
    fs::write(root.join("b.txt"), "unstaged").unwrap();
    let index = git(root, &["write-tree"]);
    assert_eq!(
        act(&repo, &base, json!({"kind":"reset","mode":"keep"})).unwrap_err(),
        "staged_revision"
    );
    assert_eq!(
        act(&repo, &tip, json!({"kind":"revert"})).unwrap_err(),
        "staged_revision"
    );
    assert_eq!(git(root, &["rev-parse", "HEAD"]), tip);
    assert_eq!(git(root, &["write-tree"]), index);
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "new version"
    );
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "unstaged");
}

#[test]
fn cherry_pick_and_revert_do_not_take_other_edits_or_publish_conflicts() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let base = git(root, &["rev-parse", "HEAD"]);
    git(root, &["switch", "-c", "feature"]);
    git(root, &["config", "user.name", "Other Author"]);
    let feature = add_file(&repo, "a.txt", "feature\n", "feature title");
    git(root, &["switch", "main"]);
    git(root, &["config", "user.name", "Local User"]);
    add_file(&repo, "b.txt", "local\n", "local");
    fs::write(root.join("c.txt"), "preserve\n").unwrap();
    act(&repo, &feature, json!({"kind":"cherryPick"})).unwrap();
    assert_eq!(
        git(root, &["log", "-1", "--format=%s %an"]),
        "feature title Other Author"
    );
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "feature\n");
    assert_eq!(git(root, &["diff", "--name-only"]), "c.txt");
    act(&repo, &feature, json!({"kind":"revert"})).unwrap();
    assert_eq!(
        git(root, &["log", "-1", "--format=%s %an"]),
        "Revert \"feature title\" Local User"
    );
    assert_eq!(git(root, &["diff", "--name-only", &base, "HEAD"]), "b.txt");
    let tip = add_file(&repo, "a.txt", "conflict\n", "conflict");
    let state = git(root, &["status", "--porcelain"]);
    assert_eq!(
        act(&repo, &feature, json!({"kind":"cherryPick"})).unwrap_err(),
        "replay_conflict"
    );
    assert_eq!(git(root, &["rev-parse", "HEAD"]), tip);
    assert_eq!(git(root, &["status", "--porcelain"]), state);
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "conflict\n"
    );
    assert_eq!(
        fs::read_to_string(root.join("c.txt")).unwrap(),
        "preserve\n"
    );
}

#[test]
fn replay_reorders_squashes_fixes_up_and_drops_only_the_listed_range() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let base = git(root, &["rev-parse", "HEAD"]);
    let a = add_file(&repo, "a.txt", "new a\n", "A");
    let b = add_file(&repo, "b.txt", "new b\n", "B");
    let c = add_file(&repo, "c.txt", "new c\n", "C");
    let d = add_file(&repo, "d.txt", "new d\n", "D");
    let e = add_file(&repo, "e.txt", "new e\n", "E");
    let steps = json!([
        {"oid":b,"action":"pick"},
        {"oid":a,"action":"squash"},
        {"oid":c,"action":"fixup"},
        {"oid":d,"action":"drop"},
        {"oid":e,"action":"pick"}
    ]);
    let mut duplicate = steps.clone();
    duplicate[1]["oid"] = json!(b);
    assert_eq!(
        act(&repo, &a, json!({"kind":"rebase","steps":duplicate})).unwrap_err(),
        "invalid_rebase"
    );
    act(&repo, &a, json!({"kind":"rebase","steps":steps})).unwrap();
    assert_eq!(git(root, &["log", "-2", "--format=%s"]), "E\nB");
    assert_eq!(git(root, &["show", "-s", "--format=%B", "HEAD^"]), "B\n\nA");
    assert_eq!(git(root, &["rev-parse", "HEAD^^"]), base);
    assert_eq!(git(root, &["diff", "--name-only", &e, "HEAD"]), "d.txt");
    assert_eq!(git(root, &["status", "--porcelain"]), "");
}

#[test]
fn undo_keeps_changes_staged_and_mixed_reset_keeps_the_working_files() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let first = git(root, &["rev-parse", "HEAD"]);
    let second = add_file(&repo, "a.txt", "second", "two");
    let third = add_file(&repo, "b.txt", "third", "three");
    assert!(act(&repo, &second, json!({"kind":"undo"})).is_err());
    act(&repo, &third, json!({"kind":"undo"})).unwrap();
    assert_eq!(git(root, &["rev-parse", "HEAD"]), second);
    assert_eq!(git(root, &["diff", "--cached", "--name-only"]), "b.txt");
    act(&repo, &first, json!({"kind":"reset","mode":"mixed"})).unwrap();
    assert_eq!(git(root, &["diff", "--cached", "--name-only"]), "");
    assert_eq!(git(root, &["diff", "--name-only"]), "a.txt\nb.txt");
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "third");
}

#[test]
fn push_through_stops_at_the_selected_commit_and_verifies_the_actual_branch_tip() {
    let (temp, repo) = fixture();
    let root = &repo.root;
    let remote = temp.path().join("remote.git");
    git(
        root,
        &["init", "--bare", "-b", "main", remote.to_str().unwrap()],
    );
    git(root, &["remote", "add", "origin", remote.to_str().unwrap()]);
    let first = git(root, &["rev-parse", "HEAD"]);
    let target = add_file(&repo, "a.txt", "target", "push this");
    let latest = add_file(&repo, "b.txt", "later", "keep local");
    let review = repo.push_range(false, false, Some(&target)).unwrap();
    assert_eq!(review.commits.len(), 2);
    assert_eq!(review.commits[0].oid, target);
    assert_eq!(review.commits[1].oid, first);
    let Basis::Push { base, .. } = review.basis() else {
        panic!()
    };
    assert_eq!(base.oid, Some(target.clone()));
    repo.verify_push(&review).unwrap();
    repo.push(&review).unwrap();
    repo.finish_tracking(&review).unwrap();
    assert_eq!(git(&remote, &["rev-parse", "main"]), target);
    assert_eq!(git(root, &["rev-parse", "HEAD"]), latest);
    assert_eq!(repo.review_push().unwrap().commits.len(), 1);
    let changed = repo.push_range(false, false, Some(&latest)).unwrap();
    add_file(&repo, "c.txt", "more", "another");
    assert!(repo.verify_push(&changed).is_err());
}

#[test]
fn keep_reset_and_cherry_pick_never_replace_ignored_files_or_directories() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let target = add_file(&repo, ".env", "tracked", "environment");
    git(root, &["switch", "-c", "local", "HEAD^"]);
    let local = add_file(&repo, ".gitignore", ".env\n", "ignore env");
    for directory in [false, true] {
        let path = if directory {
            fs::create_dir(root.join(".env")).unwrap();
            root.join(".env/local")
        } else {
            root.join(".env")
        };
        fs::write(&path, "my config").unwrap();
        for request in [
            json!({"kind":"reset","mode":"keep"}),
            json!({"kind":"cherryPick"}),
        ] {
            assert_eq!(
                act(&repo, &target, request).unwrap_err(),
                "revision_obstructed"
            );
            assert_eq!(git(root, &["rev-parse", "HEAD"]), local);
            assert_eq!(git(root, &["status", "--porcelain"]), "");
            assert_eq!(fs::read_to_string(&path).unwrap(), "my config");
        }
        fs::remove_file(path).unwrap();
    }
}

#[test]
fn interactive_rebase_preserves_unchanged_prefix_and_conflicts_leave_no_partial_history() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let a = add_file(&repo, "a.txt", "changed\n", "A");
    let b = add_file(&repo, "a.txt", "dependent\n", "B");
    git(root, &["config", "user.name", "Different committer"]);
    let reword = json!({"kind":"rebase","steps":[
        {"oid":a,"action":"pick"},{"oid":b,"action":"reword","message":"new B"}
    ]});
    act(&repo, &a, reword).unwrap();
    assert_eq!(git(root, &["rev-parse", "HEAD^"]), a);
    let new_b = git(root, &["rev-parse", "HEAD"]);
    let before = git(root, &["write-tree"]);
    let reorder = json!({"kind":"rebase","steps":[
        {"oid":new_b,"action":"pick"},{"oid":a,"action":"pick"}
    ]});
    assert_eq!(act(&repo, &a, reorder).unwrap_err(), "replay_conflict");
    assert_eq!(git(root, &["rev-parse", "HEAD"]), new_b);
    assert_eq!(git(root, &["write-tree"]), before);
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "dependent\n"
    );
    assert!(repo.snapshot().unwrap().operation.is_none());
}
