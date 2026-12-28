use super::*;
use crate::desktop::{Action, Desktop};

#[test]
fn tray_commits_and_pushes_a_recent_repository_without_switching_or_resetting_views() {
    let (temp, repo) = fixture();
    let (_other, foreground) = fixture();
    let bare = temp.path().join("origin.git");
    git(temp.path(), &["init", "--bare", "-b", "main", "origin.git"]);
    git(
        &repo.root,
        &["remote", "add", "origin", bare.to_str().unwrap()],
    );
    git(&repo.root, &["push", "-u", "origin", "main"]);
    fs::write(repo.root.join("a.txt"), "tray selection\n").unwrap();
    fs::write(foreground.root.join("a.txt"), "foreground only\n").unwrap();

    let desktop = Desktop::new(&temp.path().join("state.db")).unwrap();
    let mut settings = crate::workspace::Settings::default();
    settings.ai_profiles.global.client_id = "ollama".into();
    desktop.store().unwrap().apply(&settings).unwrap();
    let target = desktop.open(Some(&repo.root), None, true).unwrap();
    let id = target.workspace.id;
    let mut saved = target.saved;
    saved.view.tabs = vec!["a.txt".into()];
    saved.view.active_file = Some("a.txt".into());
    saved.view.terminal = "docked".into();
    saved.view.details = false;
    saved.revision = desktop.store().unwrap().save(&id, &saved).unwrap();
    let current = desktop.open(Some(&foreground.root), None, true).unwrap();
    let tray = |revision, kind| {
        let options = serde_json::from_str(r#"{"tray":true}"#).unwrap();
        desktop.review_input(id.clone(), revision, kind, options)
    };
    assert!(
        matches!(desktop.review(id.clone(), saved.revision, "commit"), Err(e) if e == "expired")
    );
    for kind in ["amend", "amend_push", "rollback", "pull", "fetch"] {
        assert!(matches!(tray(saved.revision, kind), Err(e) if e == "invalid_action"));
    }
    let agent = tray(saved.revision, "agent").unwrap();
    let input = desktop.agent_input(&id, &agent.token).unwrap();
    assert!(input.text.contains("+tray selection"));
    assert!(!input.text.contains("foreground only"));
    saved.commit.draft = "background commit".into();
    let revision = desktop.store().unwrap().save(&id, &saved).unwrap();
    let commit = tray(revision, "commit_push").unwrap();
    desktop.execute(&id, &commit.token).unwrap();
    let next = desktop.open(None, Some(&id), false).unwrap();
    assert!(next.saved.commit.draft.is_empty());
    assert_eq!(
        serde_json::to_value(next.saved.view).unwrap(),
        serde_json::to_value(saved.view).unwrap()
    );
    let push = tray(next.saved.revision, "push").unwrap();
    desktop.execute(&id, &push.token).unwrap();
    assert_eq!(
        git(&bare, &["log", "-1", "--format=%s"]),
        "background commit"
    );
    assert_eq!(foreground.head().unwrap(), current.snapshot.base);
    let store = desktop.store().unwrap();
    let catalog = store.catalog().unwrap();
    assert_eq!(catalog.active_id, current.catalog.active_id);
    assert_eq!(catalog.recency, current.catalog.recency);
    assert_eq!(
        store.load(&current.workspace.id).unwrap().revision,
        current.saved.revision
    );
}

#[test]
fn tray_review_and_execution_are_limited_to_the_five_most_recent_repositories() {
    let (temp, repo) = fixture();
    fs::write(repo.root.join("a.txt"), "tray selection\n").unwrap();
    let desktop = Desktop::new(&temp.path().join("state.db")).unwrap();
    let target = desktop.open(Some(&repo.root), None, true).unwrap();
    let id = target.workspace.id;
    let mut saved = target.saved;
    saved.commit.draft = "stale tray menu".into();
    let revision = desktop.store().unwrap().save(&id, &saved).unwrap();
    let tray = || {
        let options = serde_json::from_str(r#"{"tray":true}"#).unwrap();
        desktop.review_input(id.clone(), revision, "commit", options)
    };
    // Simulate another instance changing the recent list while a menu is open.
    let mut other = Store::open(&temp.path().join("state.db")).unwrap();
    for name in ["one", "two", "three", "four"] {
        other.bind(&temp.path().join(name), None).unwrap();
    }
    let commit = tray().unwrap();
    other.bind(&temp.path().join("five"), None).unwrap();
    assert_eq!(desktop.execute(&id, &commit.token).unwrap_err(), "expired");
    assert!(matches!(tray(), Err(e) if e == "expired"));
    assert_eq!(repo.head().unwrap(), target.snapshot.base);
}

#[test]
fn grouped_worktrees_include_gitfiles_ignored_and_untracked_roots_without_registering_them() {
    let (temp, parent) = fixture();
    let desktop = Desktop::new(&temp.path().join("state.db")).unwrap();
    let root = &parent.root;
    let path = root.join("apps/前端");
    fs::create_dir_all(&path).unwrap();
    fs::write(path.join("shared.txt"), "original").unwrap();
    git(root, &["add", "apps/前端/shared.txt"]);
    git(root, &["commit", "-m", "before nesting"]);
    git(&path, &["init", "-b", "develop"]);
    fs::write(path.join("shared.txt"), "now part of the child").unwrap();
    fs::write(path.join("a.txt"), "child only").unwrap();
    git(&path, &["init", "-b", "sdk", "sdk"]);
    fs::write(path.join("sdk/a.txt"), "grandchild only").unwrap();
    fs::write(root.join(".gitignore"), "vendor/\n").unwrap();
    let nested = root.join("vendor/modules/前端");
    fs::create_dir_all(&nested).unwrap();
    git(&nested, &["init", "-b", "test"]);
    git(root, &["worktree", "add", "-b", "linked", "checkout"]);
    assert!(root.join("checkout/.git").is_file());
    fs::create_dir(root.join("bad")).unwrap();
    fs::write(root.join("bad/.git"), "gitdir: missing").unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink(&path, root.join("alias")).unwrap();
    let main = desktop.open(Some(root), None, true).unwrap();
    let id = main.workspace.id;
    let groups = desktop.repository_groups(&id, "", None).unwrap();
    let names: Vec<_> = groups.iter().map(|g| g.path.as_str()).collect();
    assert_eq!(
        names,
        [
            "apps/前端",
            "apps/前端/sdk",
            "checkout",
            "vendor/modules/前端"
        ]
    );
    assert_eq!(groups[0].snapshot.changes.len(), 2);
    assert_eq!(groups[0].snapshot.changes[0].path, "a.txt");
    assert_eq!(groups[1].snapshot.changes.len(), 1);
    assert_eq!(groups[1].snapshot.changes[0].path, "a.txt");
    assert!(!main
        .snapshot
        .changes
        .iter()
        .any(|f| f.path.starts_with("apps/")));
    assert_eq!(
        desktop.store().unwrap().catalog().unwrap().recency,
        std::slice::from_ref(&id)
    );
    for invalid in ["apps", "bad", "alias", ".git", "../", "/tmp"] {
        assert!(desktop
            .open(Some(Path::new(invalid)), Some(&id), true)
            .is_err());
    }
    fs::rename(path.join(".git"), path.join("old-git")).unwrap();
    assert!(desktop
        .open(Some(Path::new("apps/前端")), Some(&id), true)
        .is_err());
    desktop.store().unwrap().require_active(&id).unwrap();
}

#[test]
fn nested_gitlink_branches_drafts_commits_and_pushes_stay_with_the_selected_worktree() {
    let (temp, parent) = fixture();
    let root = &parent.root;
    let child = root.join("iccs-admin-web");
    let remote = temp.path().join("web.git");
    let remote = remote.to_str().unwrap();
    git(root, &["init", "-b", "develop", "iccs-admin-web"]);
    git(&child, &["config", "user.name", "RustGit Test"]);
    git(&child, &["config", "user.email", "local@example.invalid"]);
    fs::write(child.join("a.txt"), "child before\n").unwrap();
    git(&child, &["add", "a.txt"]);
    git(&child, &["commit", "-m", "web"]);
    git(&child, &["init", "--bare", "-b", "develop", remote]);
    git(&child, &["remote", "add", "origin", remote]);
    git(&child, &["push", "-u", "origin", "develop"]);
    git(&child, &["branch", "topic"]);
    git(root, &["add", "iccs-admin-web"]);
    git(root, &["commit", "-m", "gitlink without .gitmodules"]);
    git(root, &["branch", "topic"]);
    fs::write(root.join("a.txt"), "parent only\n").unwrap();
    git(root, &["add", "a.txt"]);
    fs::write(child.join("a.txt"), "child only\n").unwrap();
    let original = parent.head().unwrap();
    let index = fs::read(parent.git_dir.join("index")).unwrap();

    let desktop = Desktop::new(&temp.path().join("work.db")).unwrap();
    let main = desktop.open(Some(root), None, true).unwrap();
    let id = main.workspace.id;
    let mut saved = main.saved;
    saved.commit.draft = "parent draft".to_owned();
    saved.revision = desktop.store().unwrap().save(&id, &saved).unwrap();
    let old = desktop
        .review(id.clone(), saved.revision, "commit")
        .unwrap();
    let groups = desktop.repository_groups(&id, "", None).unwrap();
    assert_eq!(groups.len(), 1);
    assert_eq!(groups[0].snapshot.base.branch.as_deref(), Some("develop"));
    assert!(groups[0]
        .snapshot
        .references
        .iter()
        .any(|r| r.name == "refs/remotes/origin/develop"));
    let target = Path::new(&groups[0].path);
    let web = desktop.open(Some(target), Some(&id), true).unwrap();
    let web_id = web.workspace.id;
    assert_ne!(web_id, id);
    assert_eq!(web.catalog.project_id.as_ref(), Some(&id));
    assert!(web.saved.commit.draft.is_empty());
    assert_eq!(desktop.execute(&id, &old.token).unwrap_err(), "expired");
    assert!(matches!(desktop.review(id.clone(), saved.revision, "push"), Err(e) if e == "expired"));
    let mut web_saved = web.saved;
    web_saved.commit.draft = "web draft".into();
    let revision = desktop.store().unwrap().save(&web_id, &web_saved).unwrap();
    let review = desktop
        .review(web_id.clone(), revision, "commit_push")
        .unwrap();
    let Action::Commit(commit) = &review.action else {
        panic!()
    };
    let files = &commit.batches[0].files;
    assert_eq!(files.len(), 1);
    assert!(files[0].patch.contains("+child only"));
    assert!(!files[0].patch.contains("parent only"));
    desktop.execute(&web_id, &review.token).unwrap();
    // Restoring the active child must preserve the enclosing project.
    drop(desktop);
    let desktop = Desktop::new(&temp.path().join("work.db")).unwrap();
    let updated = desktop.open(None, Some(&web_id), true).unwrap();
    assert_eq!(updated.catalog.project_id.as_ref(), Some(&id));
    let push = desktop
        .review(web_id.clone(), updated.saved.revision, "push")
        .unwrap();
    let Action::Push(preview) = &push.action else {
        panic!()
    };
    assert_eq!(preview.commits.len(), 1);
    assert_eq!(preview.commits[0].title, "web draft");
    desktop.execute(&web_id, &push.token).unwrap();
    assert_eq!(
        git(Path::new(remote), &["rev-parse", "develop"]),
        git(&child, &["rev-parse", "HEAD"])
    );
    let parents = desktop
        .repository_groups(&id, &groups[0].path, Some(vec![String::new()]))
        .unwrap();
    let pointer = parents[0]
        .snapshot
        .changes
        .iter()
        .find(|c| c.path == groups[0].path)
        .unwrap();
    assert_eq!(pointer.reason.as_deref(), Some("submodule"));
    assert!(pointer.fingerprint.is_none());
    let diff = parent
        .selected_patch(pointer, &parents[0].snapshot.base)
        .unwrap();
    assert!(diff.contains("-Subproject commit "));
    assert!(diff.contains(&format!(
        "+Subproject commit {}",
        git(&child, &["rev-parse", "HEAD"])
    )));
    assert!(!diff.contains("child only"));
    let topic = updated
        .snapshot
        .references
        .iter()
        .find(|r| r.name == "refs/heads/topic")
        .unwrap();
    desktop
        .switch_branch(
            &web_id,
            &SwitchRequest {
                revision: updated.saved.revision,
                base: updated.snapshot.base,
                branch: "topic".to_owned(),
                create: false,
                start: Some(topic.oid.clone()),
                remote: None,
            },
        )
        .unwrap();
    assert_eq!(git(&child, &["branch", "--show-current"]), "topic");
    let reopened = desktop.open(Some(Path::new("")), Some(&id), true).unwrap();
    assert_eq!(reopened.workspace.id, id);
    assert_eq!(reopened.catalog.project_id, None);
    assert_eq!(reopened.saved.commit, saved.commit);
    assert_eq!(parent.head().unwrap(), original);
    assert_eq!(fs::read(parent.git_dir.join("index")).unwrap(), index);
}
