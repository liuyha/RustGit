use super::*;
use crate::git::{
    compare::Whitespace,
    merge::{Effect, MergeMode},
    write::Choice,
};

fn branches(diverge: bool, conflict: bool) -> (TempDir, Repository) {
    let (tmp, repo) = fixture();
    let root = &repo.root;
    git(root, &["switch", "-c", "feature"]);
    fs::write(root.join("a.txt"), "theirs\ntwo\n").unwrap();
    git(root, &["commit", "-am", "feature commit"]);
    git(root, &["switch", "main"]);
    if diverge {
        fs::write(
            root.join(if conflict { "a.txt" } else { "b.txt" }),
            "ours\ntwo\n",
        )
        .unwrap();
        git(root, &["commit", "-am", "main commit"]);
    }
    (tmp, repo)
}

fn start(repo: &Repository, mode: MergeMode) -> MergeRequest {
    MergeRequest::Start {
        base: repo.head().unwrap(),
        source: "refs/heads/feature".into(),
        oid: git(&repo.root, &["rev-parse", "feature"]),
        mode,
        no_commit: false,
        allow_unrelated: false,
        autostash: false,
        message: "合并 feature\n\n保留双方修改".into(),
    }
}

fn finish(repo: &Repository, abort: bool) -> MergeReview {
    let snapshot = repo.snapshot().unwrap();
    let base = snapshot.base;
    let heads = snapshot.merge.unwrap().heads;
    repo.review_merge(if abort {
        MergeRequest::Abort { base, heads }
    } else {
        MergeRequest::Finish {
            base,
            heads,
            message: "完成手动合并".into(),
        }
    })
    .unwrap()
}

fn choose(repo: &Repository, path: &str, choice: Choice) -> GitResult<()> {
    let item = repo.conflict(path)?;
    repo.resolve_conflicts(vec![Resolution {
        path: path.into(),
        version: item.version,
        choice,
    }])
}

#[test]
fn fast_forward_forced_commit_and_squash_have_distinct_history() {
    for (mode, effect) in [
        (MergeMode::Auto, Effect::FastForward),
        (MergeMode::FfOnly, Effect::FastForward),
        (MergeMode::NoFf, Effect::Commit),
        (MergeMode::Squash, Effect::Squash),
    ] {
        let (_tmp, repo) = branches(false, false);
        let old = repo.head().unwrap();
        let feature = git(&repo.root, &["rev-parse", "feature"]);
        let review = repo.review_merge(start(&repo, mode)).unwrap();
        assert_eq!(review.effect, effect);
        assert_eq!(review.files[0].path, "a.txt");
        assert_eq!(old, repo.head().unwrap());
        assert!(repo.snapshot().unwrap().changes.is_empty());
        repo.execute_merge(&review).unwrap();
        let after = repo.snapshot().unwrap();
        assert!(after.merge.is_none());
        match effect {
            Effect::Squash => {
                assert_eq!(after.base, old);
                assert_eq!(after.changes[0].status, "M.");
            }
            Effect::Commit => {
                assert_eq!(
                    git(&repo.root, &["show", "-s", "--format=%P"]),
                    format!("{} {feature}", old.oid.unwrap())
                );
                assert!(git(&repo.root, &["show", "-s", "--format=%B"]).contains("保留双方修改"));
            }
            _ => assert_eq!(after.base.oid, Some(feature)),
        }
    }
}

#[test]
fn diverged_preview_and_confirmation_are_bound_to_source_and_index() {
    let (_tmp, repo) = branches(true, false);
    let root = &repo.root;
    assert_eq!(
        repo.review_merge(start(&repo, MergeMode::FfOnly))
            .unwrap_err(),
        "not_fast_forward"
    );
    let plan = repo.review_merge(start(&repo, MergeMode::Auto)).unwrap();
    assert_eq!(plan.effect, Effect::Commit);
    assert_eq!(plan.files.len(), 1);
    assert_eq!(plan.files[0].path, "a.txt");
    fs::write(root.join("c.txt"), "staged\n").unwrap();
    git(root, &["add", "c.txt"]);
    assert_eq!(repo.execute_merge(&plan).unwrap_err(), "staged_merge");
    assert_eq!(git(root, &["show", ":c.txt"]), "staged");
    git(root, &["restore", "--staged", "--worktree", "c.txt"]);
    git(root, &["branch", "-f", "feature", "main"]);
    assert_eq!(repo.execute_merge(&plan).unwrap_err(), "selection_changed");
    assert_eq!(
        repo.review_merge(start(&repo, MergeMode::Auto))
            .unwrap()
            .effect,
        Effect::UpToDate
    );
}

#[test]
fn smart_merge_pauses_then_restores_unstaged_changes_after_commit() {
    let (_tmp, repo) = branches(true, false);
    let root = &repo.root;
    fs::write(root.join("c.txt"), "local edits\n").unwrap();
    let mut request = start(&repo, MergeMode::Auto);
    assert_eq!(
        repo.review_merge(request.clone()).unwrap_err(),
        "dirty_merge"
    );
    if let MergeRequest::Start {
        no_commit,
        autostash,
        ..
    } = &mut request
    {
        *no_commit = true;
        *autostash = true;
    }
    let paused = repo.review_merge(request).unwrap();
    assert_eq!(paused.effect, Effect::Pending);
    repo.execute_merge(&paused).unwrap();
    let snapshot = repo.snapshot().unwrap();
    assert!(snapshot.merge.unwrap().autostash);
    let plan = finish(&repo, false);
    assert_eq!(plan.files.len(), 1);
    assert_eq!(plan.files[0].path, "a.txt");
    repo.execute_merge(&plan).unwrap();
    assert_eq!(
        fs::read_to_string(root.join("c.txt")).unwrap(),
        "local edits\n"
    );
    assert_eq!(git(root, &["status", "--short"]), " M c.txt");
    assert_eq!(git(root, &["show", "-s", "--format=%s"]), "完成手动合并");
    assert!(git(root, &["stash", "list"]).is_empty());
}

#[test]
fn conflict_reopens_after_restart_then_manual_result_creates_two_parent_commit() {
    let (_tmp, repo) = branches(true, true);
    let root = &repo.root;
    let plan = repo.review_merge(start(&repo, MergeMode::Auto)).unwrap();
    assert_eq!(plan.conflicts, ["a.txt"]);
    assert_eq!(plan.effect, Effect::Pending);
    repo.execute_merge(&plan).unwrap();
    let repo = Repository::discover(root).unwrap();
    let snapshot = repo.snapshot().unwrap();
    let state = snapshot.merge.unwrap();
    assert_eq!(state.message, "合并 feature\n\n保留双方修改");
    assert_eq!(snapshot.changes[0].reason.as_deref(), Some("conflict"));
    assert_eq!(
        repo.review_merge(MergeRequest::Finish {
            base: snapshot.base,
            heads: state.heads,
            message: "未完成".into()
        })
        .unwrap_err(),
        "conflict"
    );
    let info = repo.conflict("a.txt").unwrap();
    for (left, right) in [(":index", ":worktree"), ("HEAD", ":index")] {
        let comparison = repo
            .compare(&CompareRequest {
                left: left.into(),
                right: right.into(),
                common: false,
            })
            .unwrap();
        assert_eq!(comparison.files.len(), 1);
        assert_eq!(comparison.files[0].status, "U");
        assert_eq!(comparison.files[0].added, None);
    }
    assert_eq!(info.ancestor.unwrap().text.unwrap(), "one\ntwo\n");
    assert_eq!(info.ours.unwrap().text.unwrap(), "ours\ntwo\n");
    assert_eq!(info.theirs.unwrap().text.unwrap(), "theirs\ntwo\n");
    choose(&repo, "a.txt", Choice::Theirs).unwrap();
    assert_eq!(git(root, &["show", ":a.txt"]), "theirs\ntwo");
    assert_eq!(repo.snapshot().unwrap().merge.unwrap().resolved, ["a.txt"]);
    choose(&repo, "a.txt", Choice::Reopen).unwrap();
    assert!(!repo.conflict("a.txt").unwrap().resolved);
    assert_eq!(
        choose(
            &repo,
            "a.txt",
            Choice::Manual {
                text: "<<<<<<< HEAD\n".into()
            }
        )
        .unwrap_err(),
        "conflict_markers"
    );
    choose(
        &repo,
        "a.txt",
        Choice::Manual {
            text: "合并\nsecond".into(),
        },
    )
    .unwrap();
    let finish_plan = finish(&repo, false);
    fs::write(root.join("a.txt"), "unstaged").unwrap();
    assert_eq!(
        repo.execute_merge(&finish_plan).unwrap_err(),
        "selection_changed"
    );
    repo.execute_merge(&finish(&repo, false)).unwrap();
    assert_eq!(git(root, &["show", "HEAD:a.txt"]), "合并\nsecond");
    assert_eq!(
        git(root, &["show", "-s", "--format=%P"]).split(' ').count(),
        2
    );
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "unstaged");
    assert!(repo.snapshot().unwrap().blocked.is_none());
}

#[test]
fn abort_and_resolution_refuse_to_overwrite_new_edits() {
    let (_tmp, repo) = branches(true, true);
    let original = repo.head().unwrap();
    repo.execute_merge(&repo.review_merge(start(&repo, MergeMode::Auto)).unwrap())
        .unwrap();
    let info = repo.conflict("a.txt").unwrap();
    let abort = finish(&repo, true);
    fs::write(repo.root.join("a.txt"), "external").unwrap();
    assert_eq!(
        repo.resolve_conflicts(vec![Resolution {
            path: info.path,
            version: info.version,
            choice: Choice::Ours
        }])
        .unwrap_err(),
        "selection_changed"
    );
    assert_eq!(repo.execute_merge(&abort).unwrap_err(), "selection_changed");
    assert_eq!(
        fs::read_to_string(repo.root.join("a.txt")).unwrap(),
        "external"
    );
    repo.execute_merge(&finish(&repo, true)).unwrap();
    assert_eq!(repo.head().unwrap(), original);
    assert!(repo.snapshot().unwrap().changes.is_empty());
}

#[test]
fn binary_and_modify_delete_conflicts_use_the_actual_stage_or_deletion() {
    let (_tmp, repo) = fixture();
    let root = &repo.root;
    git(root, &["switch", "-c", "feature"]);
    fs::write(root.join("a.txt"), b"binary\0incoming").unwrap();
    git(root, &["rm", "--", "汉 字.md"]);
    git(root, &["commit", "-am", "delete"]);
    git(root, &["switch", "main"]);
    fs::write(root.join("a.txt"), b"binary\0ours").unwrap();
    fs::write(root.join("汉 字.md"), "local").unwrap();
    git(root, &["commit", "-am", "modify"]);
    repo.execute_merge(&repo.review_merge(start(&repo, MergeMode::Auto)).unwrap())
        .unwrap();
    assert!(repo.conflict("a.txt").unwrap().ours.unwrap().text.is_none());
    assert!(repo.conflict("汉 字.md").unwrap().theirs.is_none());
    choose(&repo, "汉 字.md", Choice::Theirs).unwrap();
    assert!(!root.join("汉 字.md").exists());
    choose(&repo, "汉 字.md", Choice::Reopen).unwrap();
    assert_eq!(fs::read_to_string(root.join("汉 字.md")).unwrap(), "local");
    assert!(repo.conflict("汉 字.md").unwrap().theirs.is_none());
    choose(&repo, "汉 字.md", Choice::Ours).unwrap();
    choose(&repo, "汉 字.md", Choice::Reopen).unwrap();
    choose(&repo, "汉 字.md", Choice::Theirs).unwrap();
    choose(&repo, "a.txt", Choice::Theirs).unwrap();
    choose(&repo, "a.txt", Choice::Reopen).unwrap();
    assert!(!repo.conflict("a.txt").unwrap().resolved);
    choose(&repo, "a.txt", Choice::Theirs).unwrap();
    assert_eq!(fs::read(root.join("a.txt")).unwrap(), b"binary\0incoming");
    repo.execute_merge(&finish(&repo, false)).unwrap();
    assert!(repo.snapshot().unwrap().changes.is_empty());
}

#[test]
fn edited_worktree_rename_keeps_its_diff_and_can_be_rolled_back_and_undone() {
    let (_tmp, repo) = fixture();
    let root = &repo.root;
    fs::rename(root.join("a.txt"), root.join("new.txt")).unwrap();
    fs::write(root.join("new.txt"), "one\ntwo\nthree\n").unwrap();

    for left in [":index", "main"] {
        let diff = repo
            .compare(&CompareRequest {
                left: left.into(),
                right: ":worktree".into(),
                common: false,
            })
            .unwrap();
        assert_eq!(diff.files.len(), 1);
        let file = &diff.files[0];
        assert_eq!(file.path, "new.txt");
        assert_eq!(file.original.as_deref(), Some("a.txt"));
        assert_eq!((file.added, file.removed), (Some(1), Some(0)));
        let patch = repo
            .compare_patch(&DiffRequest {
                left: diff.left,
                right: diff.right,
                path: file.path.clone(),
                original: file.original.clone(),
                untracked: false,
                whitespace: Whitespace::Exact,
                full: false,
            })
            .unwrap();
        assert!(patch.contains("rename from a.txt\nrename to new.txt"));
        assert!(patch.contains("+three"));
    }

    let prep = select(&repo, &["new.txt"]);
    let review = repo.review_rollback(&prep).unwrap();
    assert_eq!(review.files, ["a.txt", "new.txt"]);
    assert_eq!(review.untracked, ["new.txt"]);
    let undo = repo.rollback(&prep, &review).unwrap();
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "one\ntwo\n"
    );
    assert!(!root.join("new.txt").exists());
    repo.undo(&undo).unwrap();
    assert!(!root.join("a.txt").exists());
    assert_eq!(
        fs::read_to_string(root.join("new.txt")).unwrap(),
        "one\ntwo\nthree\n"
    );
    assert_eq!(repo.snapshot().unwrap().changes[0].status, ".R");
    fs::write(root.join("new.txt"), "one\ntwo\nother\n").unwrap();
    assert_eq!(repo.review_commit(&prep).unwrap_err(), "selection_changed");
}

#[test]
fn comparisons_pin_tips_and_distinguish_branch_index_and_untracked_files() {
    let (_tmp, repo) = branches(true, false);
    let root = &repo.root;
    git(root, &["mv", "汉 字.md", "renamed.md"]);
    git(root, &["commit", "-m", "rename"]);
    let mut query = CompareRequest {
        left: "refs/heads/main".into(),
        right: "feature".into(),
        common: false,
    };
    let result = repo.compare(&query).unwrap();
    assert_eq!((result.left_only, result.right_only), (2, 1));
    assert_eq!(
        repo.unique_commits(&result.left, &result.right, 0)
            .unwrap()
            .commits[0]
            .title,
        "feature commit"
    );
    let renamed = result.files.iter().find(|f| f.original.is_some()).unwrap();
    assert_eq!(renamed.path, "汉 字.md");
    assert_eq!(renamed.original.as_deref(), Some("renamed.md"));
    let mut patch = DiffRequest {
        left: result.left,
        right: result.right,
        path: renamed.path.clone(),
        original: renamed.original.clone(),
        untracked: false,
        whitespace: Whitespace::Exact,
        full: false,
    };
    assert!(repo
        .compare_patch(&patch)
        .unwrap()
        .contains("rename from renamed.md"));
    query.common = true;
    let changes = repo.compare(&query).unwrap().files;
    assert_eq!(changes.len(), 1);
    assert_eq!(changes[0].path, "a.txt");
    fs::write(root.join("c.txt"), "one  \ntwo\n").unwrap();
    fs::write(root.join("new file"), "hello").unwrap();
    query.common = false;
    query.right = ":worktree".into();
    assert_eq!(repo.compare(&query).unwrap().files.len(), 2);
    patch.right = query.right.clone();
    patch.original = None;
    patch.path = "c.txt".into();
    assert!(repo.compare_patch(&patch).unwrap().contains("+one  "));
    patch.whitespace = Whitespace::End;
    assert!(repo.compare_patch(&patch).unwrap().is_empty());
    patch.path = "new file".into();
    patch.untracked = true;
    assert!(repo.compare_patch(&patch).unwrap().contains("+hello"));
    patch.path = ".git/config".into();
    assert!(repo.compare_patch(&patch).is_err());
    git(root, &["add", "c.txt"]);
    query.right = ":index".into();
    assert_eq!(repo.compare(&query).unwrap().files.len(), 1);
    query.left = "--help".into();
    assert_eq!(repo.compare(&query).unwrap_err(), "unknown_revision");
}

#[test]
fn apply_one_hunk_or_file_to_worktree_keeps_original_staging_and_blocks_stale_edits() {
    let (_tmp, repo) = fixture();
    let root = &repo.root;
    let original = (1..=20).map(|i| format!("line {i}\n")).collect::<String>();
    fs::write(root.join("a.txt"), &original).unwrap();
    git(root, &["commit", "-am", "test changes"]);
    fs::write(root.join("a.txt"), original.replace("line 1\n", "index\n")).unwrap();
    git(root, &["add", "a.txt"]);
    let staged = git(root, &["ls-files", "-s"]);
    let local = original
        .replace("line 1\n", "local\n")
        .replace("line 20\n", "end\n");
    fs::write(root.join("a.txt"), &local).unwrap();
    let edit = |name: &str, hunk| {
        let base = repo.head().unwrap();
        let left = base.oid.clone().unwrap();
        let expected = repo
            .compare_patch(&DiffRequest {
                left: left.clone(),
                right: ":worktree".into(),
                path: name.into(),
                original: None,
                untracked: false,
                whitespace: Whitespace::Exact,
                full: false,
            })
            .unwrap();
        DiffEdit {
            base,
            left,
            path: name.into(),
            expected,
            hunk,
        }
    };
    let stale = edit("a.txt", None);
    repo.apply_diff(edit("a.txt", Some(0))).unwrap();
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        original.replace("line 20\n", "end\n")
    );
    assert_eq!(repo.apply_diff(stale).unwrap_err(), "selection_changed");
    let mut forged = edit("a.txt", None);
    forged.expected.push_str("\n+++ b/b.txt\n");
    assert_eq!(repo.apply_diff(forged).unwrap_err(), "selection_changed");
    repo.apply_diff(edit("a.txt", None)).unwrap();
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), original);
    fs::remove_file(root.join("汉 字.md")).unwrap();
    repo.apply_diff(edit("汉 字.md", None)).unwrap();
    assert_eq!(
        fs::read_to_string(root.join("汉 字.md")).unwrap(),
        "one\ntwo\n"
    );
    assert_eq!(git(root, &["ls-files", "-s"]), staged);
}

#[test]
fn batch_resolution_is_all_or_nothing_and_handles_deletions() {
    let (_tmp, repo) = fixture();
    let root = &repo.root;
    git(root, &["switch", "-c", "feature"]);
    git(root, &["rm", "汉 字.md"]);
    fs::write(root.join("a.txt"), "feature a\n").unwrap();
    fs::write(root.join("c.txt"), "feature c\n").unwrap();
    git(root, &["commit", "-am", "feature changes"]);
    git(root, &["switch", "main"]);
    for path in ["a.txt", "c.txt", "汉 字.md"] {
        fs::write(root.join(path), "local\n").unwrap();
    }
    git(root, &["commit", "-am", "local changes"]);
    fs::write(root.join("b.txt"), "draft\n").unwrap();
    let mut req = start(&repo, MergeMode::Auto);
    if let MergeRequest::Start { autostash, .. } = &mut req {
        *autostash = true;
    }
    repo.execute_merge(&repo.review_merge(req).unwrap())
        .unwrap();
    let selected = || {
        ["汉 字.md", "a.txt"]
            .map(|path| Resolution {
                path: path.into(),
                version: repo.conflict(path).unwrap().version,
                choice: Choice::Theirs,
            })
            .into()
    };
    let original = git(root, &["ls-files", "-u"]);
    let stale = selected();
    fs::write(root.join("a.txt"), "changed while reviewing").unwrap();
    assert_eq!(
        repo.resolve_conflicts(stale).unwrap_err(),
        "selection_changed"
    );
    assert_eq!(git(root, &["ls-files", "-u"]), original);
    assert!(root.join("汉 字.md").is_file());
    repo.resolve_conflicts(selected()).unwrap();
    assert!(!root.join("汉 字.md").exists());
    assert_eq!(git(root, &["show", ":a.txt"]), "feature a");
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "feature a\n"
    );
    assert_eq!(
        git(root, &["diff", "--name-only", "--diff-filter=U"]),
        "c.txt"
    );
    assert_eq!(repo.snapshot().unwrap().merge.unwrap().resolved.len(), 2);
    // A post-resolution edit blocks abort without orphaning the autostash.
    let stash = git(root, &["rev-parse", "MERGE_AUTOSTASH"]);
    fs::write(root.join("a.txt"), "edited after resolving\n").unwrap();
    assert_eq!(
        repo.execute_merge(&finish(&repo, true)).unwrap_err(),
        "abort_failed"
    );
    assert_eq!(git(root, &["rev-parse", "MERGE_AUTOSTASH"]), stash);
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "edited after resolving\n"
    );
    fs::write(root.join("a.txt"), "feature a\n").unwrap();
    repo.execute_merge(&finish(&repo, true)).unwrap();
    assert_eq!(git(root, &["status", "--short"]), " M b.txt");
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "draft\n");
    assert_eq!(git(root, &["show", "HEAD:a.txt"]), "local");
}

#[test]
fn unrelated_history_needs_consent_and_can_merge_a_remote_tracking_ref_offline() {
    let (_tmp, repo) = fixture();
    let root = &repo.root;
    git(root, &["switch", "--orphan", "feature"]);
    fs::write(root.join("foreign"), "incoming\n").unwrap();
    git(root, &["add", "foreign"]);
    git(root, &["commit", "-m", "other project"]);
    git(root, &["update-ref", "refs/remotes/origin/other", "HEAD"]);
    git(root, &["switch", "main"]);
    let mut req = start(&repo, MergeMode::Auto);
    if let MergeRequest::Start { source, .. } = &mut req {
        *source = "refs/remotes/origin/other".into();
    }
    assert_eq!(repo.review_merge(req.clone()).unwrap_err(), "unrelated");
    if let MergeRequest::Start {
        allow_unrelated, ..
    } = &mut req
    {
        *allow_unrelated = true;
    }
    let review = repo.review_merge(req).unwrap();
    assert_eq!(review.effect, Effect::Commit);
    repo.execute_merge(&review).unwrap();
    assert_eq!(
        git(root, &["rev-parse", "HEAD^2"]),
        git(root, &["rev-parse", "refs/remotes/origin/other"])
    );
    assert!(root.join("a.txt").is_file());
    assert!(root.join("foreign").is_file());
}

#[test]
fn reapplying_smart_merge_changes_can_leave_an_independent_stash_conflict() {
    let (_tmp, repo) = branches(false, false);
    let root = &repo.root;
    fs::write(root.join("a.txt"), "uncommitted\ntwo\n").unwrap();
    let mut req = start(&repo, MergeMode::Auto);
    if let MergeRequest::Start { autostash, .. } = &mut req {
        *autostash = true;
    }
    let review = repo.review_merge(req).unwrap();
    repo.execute_merge(&review).unwrap();
    let state = repo.snapshot().unwrap();
    assert_eq!(
        state.base.oid.unwrap(),
        git(root, &["rev-parse", "feature"])
    );
    assert!(state.merge.is_none());
    assert_eq!(state.changes[0].reason.as_deref(), Some("conflict"));
    assert!(!git(root, &["stash", "list"]).is_empty());
    choose(&repo, "a.txt", Choice::Theirs).unwrap();
    assert_eq!(git(root, &["show", ":a.txt"]), "uncommitted\ntwo");
}

#[test]
fn merge_review_checks_workspace_revision_and_only_consumes_confirmation_once() {
    let (tmp, repo) = branches(false, false);
    let desktop = crate::desktop::Desktop::new(&tmp.path().join("merge.db")).unwrap();
    let session = desktop.open(Some(&repo.root), None, true).unwrap();
    let id = &session.workspace.id;
    let rev = session.saved.revision;
    let req = start(&repo, MergeMode::Auto);
    assert!(matches!(desktop.review_merge(id,rev+1,req.clone()),Err(e) if e=="revision_conflict"));
    let discarded = desktop.review_merge(id, rev, req.clone()).unwrap();
    desktop.discard(&discarded.token).unwrap();
    assert_eq!(
        desktop.execute(id, &discarded.token).unwrap_err(),
        "expired"
    );
    let review = desktop.review_merge(id, rev, req).unwrap();
    assert_eq!(repo.head().unwrap(), session.snapshot.base);
    desktop.execute(id, &review.token).unwrap();
    assert_eq!(desktop.execute(id, &review.token).unwrap_err(), "expired");
    assert_eq!(
        git(&repo.root, &["rev-parse", "HEAD"]),
        git(&repo.root, &["rev-parse", "feature"])
    );
}

#[test]
fn merge_preview_refuses_hooks_and_custom_drivers_without_running_them() {
    let (_tmp, repo) = branches(true, true);
    let req = start(&repo, MergeMode::Auto);
    let root = &repo.root;
    git(root, &["config", "merge.company.driver", "false"]);
    assert_eq!(repo.review_merge(req.clone()).unwrap_err(), "hooks");
    git(root, &["config", "--unset", "merge.company.driver"]);
    let hook = repo.common.join("hooks/pre-merge-commit");
    fs::create_dir_all(hook.parent().unwrap()).unwrap();
    fs::write(hook, "exit 1\n").unwrap();
    assert_eq!(repo.review_merge(req).unwrap_err(), "hooks");
    assert!(git(root, &["status", "--porcelain"]).is_empty());
}

#[test]
fn merge_never_overwrites_an_ignored_or_untracked_destination() {
    let (_tmp, repo) = fixture();
    let root = &repo.root;
    fs::write(root.join(".gitignore"), "private.txt\n").unwrap();
    git(root, &["add", ".gitignore"]);
    git(root, &["commit", "-m", "ignore local configuration"]);
    git(root, &["switch", "-c", "feature"]);
    for path in ["private.txt", "note.txt"] {
        fs::write(root.join(path), "incoming").unwrap();
        git(root, &["add", "-f", path]);
    }
    git(root, &["commit", "-m", "new paths"]);
    git(root, &["switch", "main"]);
    git(root, &["commit", "--allow-empty", "-m", "diverge"]);
    let req = start(&repo, MergeMode::Auto);
    let review = repo.review_merge(req.clone()).unwrap();
    assert!(review.obstructions.is_empty());
    for path in ["private.txt", "note.txt"] {
        fs::write(root.join(path), "keep me").unwrap();
    }
    assert_eq!(repo.execute_merge(&review).unwrap_err(), "merge_obstructed");
    let blocked = repo.review_merge(req).unwrap();
    assert_eq!(blocked.obstructions, ["note.txt", "private.txt"]);
    assert_eq!(
        repo.execute_merge(&blocked).unwrap_err(),
        "merge_obstructed"
    );
    assert_eq!(
        fs::read_to_string(root.join("private.txt")).unwrap(),
        "keep me"
    );
    assert_eq!(
        fs::read_to_string(root.join("note.txt")).unwrap(),
        "keep me"
    );
    assert!(repo.snapshot().unwrap().merge.is_none());
}

#[test]
fn squash_conflicts_resolve_to_staging_without_inventing_a_merge_commit() {
    let (_tmp, repo) = branches(true, true);
    let root = &repo.root;
    let head = repo.head().unwrap();
    let plan = repo.review_merge(start(&repo, MergeMode::Squash)).unwrap();
    assert_eq!(plan.effect, Effect::Squash);
    assert_eq!(plan.conflicts, ["a.txt"]);
    repo.execute_merge(&plan).unwrap();
    let paused = repo.snapshot().unwrap();
    assert!(paused.merge.is_none());
    assert_eq!(paused.changes[0].reason.as_deref(), Some("conflict"));
    choose(&repo, "a.txt", Choice::Theirs).unwrap();
    let done = repo.snapshot().unwrap();
    assert!(done.blocked.is_none());
    assert_eq!(done.base, head);
    assert_eq!(done.changes[0].status, "M.");
    assert_eq!(git(root, &["show", ":a.txt"]), "theirs\ntwo");
    assert_eq!(repo.conflict("a.txt").unwrap_err(), "not_conflicted");
}

#[test]
fn external_cherry_pick_keeps_its_own_operation_and_index_until_continued() {
    let (_tmp, repo) = branches(true, true);
    let root = &repo.root;
    let original = repo.head().unwrap();
    assert!(repo.run(&["cherry-pick", "feature"]).is_err());
    let snapshot = repo.snapshot().unwrap();
    assert_eq!(snapshot.operation, Some("cherry-pick"));
    assert!(snapshot.merge.is_none());
    assert!(repo.review_merge(start(&repo, MergeMode::Auto)).is_err());
    choose(
        &repo,
        "a.txt",
        Choice::Manual {
            text: "resolved\n".into(),
        },
    )
    .unwrap();
    let done = repo.snapshot().unwrap();
    assert_eq!(done.operation, Some("cherry-pick"));
    assert_eq!(done.base, original);
    assert!(done.merge.is_none());
    assert_eq!(git(root, &["show", ":a.txt"]), "resolved");
    git(root, &["cherry-pick", "--continue"]);
    assert_eq!(
        git(root, &["show", "-s", "--format=%P"]),
        original.oid.unwrap()
    );
    assert!(repo.snapshot().unwrap().blocked.is_none());
}
