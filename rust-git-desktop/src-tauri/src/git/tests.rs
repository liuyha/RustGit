use super::*;
use crate::workspace::{Batch, Mode, Plan, Preparation, Selected, Store};
use tempfile::{tempdir, TempDir};
use uuid::Uuid;

mod change_actions;
mod change_patch;
mod integration;
mod repositories;
mod review;
mod revisions;
mod search;

fn git(path: &Path, args: &[&str]) -> String {
    let _slot = command::process_slot().unwrap();
    let mut cmd = command::system_git();
    cmd.arg("-C")
        .arg(path)
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env(
            "GIT_CONFIG_GLOBAL",
            if cfg!(windows) { "NUL" } else { "/dev/null" },
        )
        .args(["-c", "core.hooksPath=/dev/null"])
        .args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    let output = command::launch(&mut cmd)
        .unwrap()
        .wait_with_output()
        .unwrap();
    assert!(
        output.status.success(),
        "{args:?} {:?}: {}",
        output.status.code(),
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout)
        .unwrap()
        .trim_end()
        .to_string()
}

fn init() -> (TempDir, Repository) {
    let temp = tempdir().unwrap();
    let root = temp.path().join("测试 git");
    fs::create_dir(&root).unwrap();
    git(&root, &["init", "-b", "main"]);
    git(&root, &["config", "user.name", "RustGit Test"]);
    git(&root, &["config", "user.email", "local@example.invalid"]);
    git(&root, &["config", "core.autocrlf", "false"]);
    git(&root, &["config", "commit.gpgsign", "false"]);
    let repo = Repository::discover(&root).unwrap();
    (temp, repo)
}

fn fixture() -> (TempDir, Repository) {
    let (temp, repo) = init();
    for file in ["a.txt", "b.txt", "c.txt", "汉 字.md", "-.txt", "[glob].txt"] {
        fs::write(repo.root.join(file), "one\ntwo\n").unwrap();
    }
    git(&repo.root, &["add", "."]);
    git(&repo.root, &["commit", "-m", "基础", "-m", "正文"]);
    (temp, repo)
}

fn select(repo: &Repository, paths: &[&str]) -> Preparation {
    let snapshot = repo.snapshot().unwrap();
    Preparation {
        base: Some(snapshot.base),
        draft: "测试提交\n\n- 修改内容".into(),
        selection: Some(
            paths
                .iter()
                .map(|p| {
                    let change = snapshot.changes.iter().find(|c| c.path == *p).unwrap();
                    Selected {
                        path: p.to_string(),
                        fingerprint: change.fingerprint.clone().unwrap(),
                    }
                })
                .collect(),
        ),
        ..Default::default()
    }
}

fn commit(repo: &Repository, paths: &[&str]) {
    let prep = select(repo, paths);
    let batch = repo.review_commit(&prep).unwrap().batches.remove(0);
    let pending = repo.prepare(&prep, &batch).unwrap();
    repo.publish(pending, &prep).unwrap();
}

#[test]
fn merge_history_compares_to_first_parent_only() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    git(root, &["switch", "-c", "feature"]);
    fs::write(root.join("b.txt"), "one\ntwo\nfrom feature\n").unwrap();
    git(root, &["commit", "-am", "feature file"]);
    git(root, &["switch", "main"]);
    fs::write(root.join("a.txt"), "main only\n").unwrap();
    git(root, &["commit", "-am", "main file"]);
    git(root, &["merge", "--no-ff", "-m", "merge", "feature"]);

    let oid = git(root, &["rev-parse", "HEAD"]);
    let files = repo.detail(&oid).unwrap().files;
    assert_eq!(files.len(), 1);
    assert_eq!(
        serde_json::to_value(&files[0]).unwrap(),
        serde_json::json!({"path": "b.txt", "status": "M", "added": 1, "removed": 0})
    );
    assert!(repo
        .historical_patch(&oid, "b.txt")
        .unwrap()
        .contains("+from feature"));
    assert!(repo.historical_patch(&oid, "a.txt").unwrap().is_empty());
}

#[test]
fn markdown_images_use_the_same_worktree_boundaries_as_source_files() {
    let (temp, repo) = init();
    let png = include_bytes!("../../icons/icon.png");
    fs::write(repo.root.join("示例 图.png"), png).unwrap();
    assert!(repo
        .markdown_image("示例 图.png")
        .unwrap()
        .starts_with("data:image/png;base64,iVBOR"));
    assert_eq!(repo.source("示例 图.png").unwrap_err(), "binary");
    git(&repo.root, &["add", "示例 图.png"]);
    fs::write(repo.root.join(".gitignore"), "*.png\n").unwrap();
    fs::write(repo.root.join("ignored.png"), png).unwrap();
    fs::write(repo.root.join("fake.jpg"), "<script>text</script>").unwrap();
    fs::write(temp.path().join("outside.png"), png).unwrap();
    assert!(repo.markdown_image("示例 图.png").is_ok());
    for path in ["ignored.png", "fake.jpg", "../outside.png", ".git/config"] {
        assert!(repo.markdown_image(path).is_err(), "{path}");
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(temp.path().join("outside.png"), repo.root.join("link.jpg"))
            .unwrap();
        assert!(repo.markdown_image("link.jpg").is_err());
    }
}

#[test]
fn discovery_history_patches_and_paths() {
    let (temp, repo) = fixture();
    let nested = repo.root.join("nested");
    fs::create_dir(&nested).unwrap();
    assert_eq!(Repository::discover(&nested).unwrap().root, repo.root);
    assert!(Repository::discover(temp.path()).is_err());
    let history = repo.history(None, 0).unwrap();
    assert_eq!(history.commits.len(), 1);
    let first = &history.commits[0];
    assert_eq!(first.title, "基础");
    assert_eq!(first.body, "正文");
    assert_eq!(repo.detail(&first.oid).unwrap().files.len(), 6);
    assert!(repo
        .historical_patch(&first.oid, "汉 字.md")
        .unwrap()
        .contains("+one"));
    assert!(repo.history(Some("--all"), 0).is_err());
    assert!(repo.detail("HEAD:secret").is_err());
    assert_eq!(repo.source("汉 字.md").unwrap(), "one\ntwo\n");
    fs::write(repo.root.join(".gitignore"), "secret\n").unwrap();
    fs::write(repo.root.join("secret"), "private").unwrap();
    for bad in [
        "../secret",
        "..\\secret",
        ".git/config",
        "nested/../a.txt",
        "secret",
        "/etc/passwd",
        "a.txt/",
    ] {
        assert!(repo.source(bad).is_err(), "{bad}");
    }
    fs::write(repo.root.join("a.txt"), "new\ntwo\n").unwrap();
    fs::write(repo.root.join("empty"), "").unwrap();
    fs::write(repo.root.join("new name"), "hello").unwrap();
    let before = fs::read(repo.git_dir.join("index")).unwrap();
    let snap = repo.snapshot().unwrap();
    let modified = snap.changes.iter().find(|c| c.path == "a.txt").unwrap();
    assert_eq!((modified.added, modified.removed), (Some(1), Some(1)));
    assert!(repo
        .worktree_patch(modified, &snap.base)
        .unwrap()
        .contains("+new"));
    let new = snap.changes.iter().find(|c| c.path == "new name").unwrap();
    assert!(repo
        .worktree_patch(new, &snap.base)
        .unwrap()
        .contains("+hello"));
    assert_eq!(fs::read(repo.git_dir.join("index")).unwrap(), before);
}

#[test]
fn project_tree_includes_empty_hidden_and_ignored_entries_without_enabling_reads() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    fs::create_dir_all(root.join("src/empty")).unwrap();
    fs::create_dir_all(root.join(".idea/cache")).unwrap();
    fs::create_dir_all(root.join("target/debug/deps")).unwrap();
    fs::write(root.join(".idea/cache/local.txt"), "private").unwrap();
    fs::write(root.join(".idea/shared.xml"), "ok").unwrap();
    fs::write(root.join("target/debug/deps/ignored"), "private").unwrap();
    fs::write(root.join("src/汉 字.rs"), "pub struct A;").unwrap();
    fs::write(root.join("src/.env"), "private").unwrap();
    fs::write(
        root.join(".gitignore"),
        "target/\n.idea/*\n!.idea/shared.xml\n.env\na.txt\n",
    )
    .unwrap();
    let index = fs::read(repo.git_dir.join("index")).unwrap();
    let visible = repo
        .project_entries(
            Some(["", "src", ".git", "../"].map(String::from).into()),
            false,
        )
        .unwrap();
    assert!(visible
        .iter()
        .any(|e| e.path == "target" && e.ignored && e.directory));
    assert!(visible
        .iter()
        .any(|e| e.path == "src/empty" && e.directory && !e.ignored));
    assert!(visible
        .iter()
        .any(|e| e.path == "src/.env" && e.ignored && !e.directory));
    assert!(visible
        .iter()
        .any(|e| e.path == "src/汉 字.rs" && !e.ignored));
    assert!(visible.iter().any(|e| e.path == "a.txt" && !e.ignored));
    assert!(!visible
        .iter()
        .any(|e| e.path.starts_with("target/") || e.path.starts_with(".idea/")));
    let all = repo.project_entries(None, false).unwrap();
    assert!(all.iter().all(|e| valid_path(&e.path)));
    assert!(all
        .iter()
        .any(|e| e.path == ".idea/shared.xml" && !e.ignored));
    for ignored in [
        ".idea/cache/local.txt",
        "target/debug/deps/ignored",
        "src/.env",
    ] {
        assert!(all.iter().any(|e| e.path == ignored && e.ignored));
        assert!(repo.source(ignored).is_err());
    }
    assert_eq!(fs::read(repo.git_dir.join("index")).unwrap(), index);
}

#[test]
fn compact_project_tree_probes_only_single_folder_chains() {
    let (_temp, repo) = init();
    for path in ["src/main/java", "mixed/one", "branches/one", "branches/two"] {
        fs::create_dir_all(repo.root.join(path)).unwrap();
    }
    fs::write(repo.root.join("src/main/java/App.java"), "").unwrap();
    fs::write(repo.root.join("mixed/.hidden"), "").unwrap();
    let entries = repo
        .project_entries(Some([String::new()].into()), true)
        .unwrap();
    let paths: std::collections::HashSet<_> = entries.iter().map(|e| e.path.as_str()).collect();
    assert_eq!(
        paths,
        ["src", "src/main", "src/main/java", "mixed", "branches"].into()
    );
    assert!(repo
        .project_entries(Some(Default::default()), true)
        .unwrap()
        .is_empty());
}

#[cfg(unix)]
#[test]
fn project_tree_shows_links_without_traversing_them() {
    let (temp, repo) = init();
    fs::write(temp.path().join("outside.txt"), "outside").unwrap();
    std::os::unix::fs::symlink(temp.path(), repo.root.join("jump")).unwrap();
    let entries = repo.project_entries(None, false).unwrap();
    assert_eq!(entries.len(), 1);
    assert!(entries[0].link && !entries[0].directory);
    assert_eq!(entries[0].path, "jump");
    assert!(repo.source("jump/outside.txt").is_err());
    for path in ["jump", "jump/outside.txt"] {
        assert_eq!(repo.project_directory(path).unwrap_err(), INVALID);
        assert_eq!(
            repo.create_project_entry(path, "new", false).unwrap_err(),
            INVALID
        );
        assert_eq!(
            repo.rename_project_entry(path, "moved").unwrap_err(),
            INVALID
        );
        assert_eq!(repo.trash_project_entry(path).unwrap_err(), INVALID);
    }
    assert_eq!(
        fs::read_to_string(temp.path().join("outside.txt")).unwrap(),
        "outside"
    );
}

#[test]
fn project_tree_creates_empty_files_and_folders_without_staging() {
    let (_temp, repo) = fixture();
    let index = fs::read(repo.git_dir.join("index")).unwrap();
    let folder = repo.create_project_entry("", "新 目录", true).unwrap();
    assert_eq!(folder, "新 目录");
    let file = repo
        .create_project_entry(&folder, "汉 字.md", false)
        .unwrap();
    assert_eq!(file, "新 目录/汉 字.md");
    assert!(fs::read(repo.root.join(&file)).unwrap().is_empty());
    assert!(repo.project().unwrap().contains(&file));
    assert_eq!(fs::read(repo.git_dir.join("index")).unwrap(), index);
    for (path, name, directory) in [("", "新 目录", true), ("", "a.txt", false)] {
        assert_eq!(
            repo.create_project_entry(path, name, directory)
                .unwrap_err(),
            "project_entry_exists"
        );
    }
    assert_eq!(
        fs::read_to_string(repo.root.join("a.txt")).unwrap(),
        "one\ntwo\n"
    );
}

#[test]
fn project_tree_renames_files_and_folders_in_place_without_staging() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let folder = root.join("示例");
    fs::create_dir(&folder).unwrap();
    fs::write(folder.join("one.txt"), "staged").unwrap();
    git(root, &["add", "示例/one.txt"]);
    fs::write(folder.join("one.txt"), "working").unwrap();
    let index = fs::read(repo.git_dir.join("index")).unwrap();
    assert_eq!(repo.project_directory("").unwrap(), *root);
    assert_eq!(repo.project_directory("示例").unwrap(), folder);
    assert_eq!(repo.project_directory("示例/one.txt").unwrap(), folder);
    assert_eq!(repo.project_directory("a.txt").unwrap(), *root);
    assert!(repo.checked_file("示例").is_err());
    assert_eq!(
        repo.rename_project_entry("示例/one.txt", "汉 字.md")
            .unwrap(),
        "示例/汉 字.md"
    );
    assert_eq!(repo.rename_project_entry("示例", "docs").unwrap(), "docs");
    assert!(!folder.exists());
    assert_eq!(
        fs::read_to_string(root.join("docs/汉 字.md")).unwrap(),
        "working"
    );
    assert_eq!(fs::read(repo.git_dir.join("index")).unwrap(), index);
}

#[test]
fn project_tree_tracked_rename_is_one_unstaged_change_and_commits_both_paths() {
    let (_temp, repo) = init();
    let root = &repo.root;
    fs::write(root.join("CLAUDE.md"), "# Guide\n").unwrap();
    git(root, &["add", "CLAUDE.md"]);
    git(root, &["commit", "-m", "guide"]);
    let index = fs::read(repo.git_dir.join("index")).unwrap();
    let objects = git(root, &["count-objects"]);
    repo.rename_project_entry("CLAUDE.md", "CLAUDE1.md")
        .unwrap();

    let snap = repo.snapshot().unwrap();
    assert_eq!(snap.changes.len(), 1);
    let change = &snap.changes[0];
    assert_eq!(change.status, ".R");
    assert_eq!(change.original.as_deref(), Some("CLAUDE.md"));
    assert_eq!(change.path, "CLAUDE1.md");
    assert_eq!((change.added, change.removed), (Some(0), Some(0)));
    assert_eq!(crate::watch::project(&repo, &snap).unwrap(), ["CLAUDE1.md"]);
    let patch = repo.worktree_patch(change, &snap.base).unwrap();
    assert!(patch.contains("rename from CLAUDE.md\nrename to CLAUDE1.md"));
    assert_eq!(fs::read(repo.git_dir.join("index")).unwrap(), index);
    assert_eq!(git(root, &["count-objects"]), objects);

    fs::write(root.join("keep"), "staged\n").unwrap();
    git(root, &["add", "keep"]);
    commit(&repo, &["CLAUDE1.md"]);
    assert_eq!(
        git(root, &["ls-tree", "-r", "--name-only", "HEAD"]),
        "CLAUDE1.md"
    );
    assert_eq!(git(root, &["show", "HEAD:CLAUDE1.md"]), "# Guide");
    assert_eq!(git(root, &["status", "--porcelain"]), "A  keep");
}

#[test]
fn project_tree_folder_rename_keeps_unrelated_deletions_and_additions_separate() {
    let (_temp, repo) = init();
    let root = &repo.root;
    fs::create_dir_all(root.join("docs/sub")).unwrap();
    for path in ["docs/a.txt", "docs/sub/b.txt", "obsolete"] {
        fs::write(root.join(path), path).unwrap();
    }
    fs::write(root.join("docs/large.bin"), vec![0; FILE_LIMIT + 1]).unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-m", "docs"]);
    repo.rename_project_entry("docs", "新 目录").unwrap();
    fs::remove_file(root.join("obsolete")).unwrap();
    fs::write(root.join("new"), "unrelated").unwrap();

    let snap = repo.snapshot().unwrap();
    assert_eq!(snap.changes.len(), 5);
    for (path, status, original) in [
        ("新 目录/a.txt", ".R", Some("docs/a.txt")),
        ("新 目录/large.bin", ".R", Some("docs/large.bin")),
        ("新 目录/sub/b.txt", ".R", Some("docs/sub/b.txt")),
        ("obsolete", ".D", None),
        ("new", "??", None),
    ] {
        let change = snap.changes.iter().find(|c| c.path == path).unwrap();
        assert_eq!(
            (change.status.as_str(), change.original.as_deref()),
            (status, original)
        );
        if path.ends_with("large.bin") {
            assert_eq!(change.reason.as_deref(), Some("tooLarge"));
            assert!(change.fingerprint.is_none());
        }
    }
}

#[cfg(target_os = "macos")]
#[test]
fn project_tree_supports_case_only_renames() {
    let (_temp, repo) = fixture();
    repo.rename_project_entry("a.txt", "A.txt").unwrap();
    let entries = repo.project_entries(None, false).unwrap();
    assert!(entries.iter().any(|e| e.path == "A.txt"));
    assert!(!entries.iter().any(|e| e.path == "a.txt"));
}

#[test]
fn project_tree_edits_reject_unsafe_missing_and_occupied_paths() {
    let (_temp, repo) = fixture();
    for path in [".", "..", ".git", ".GIT/objects", "/a.txt", "a.txt"] {
        assert_eq!(
            repo.create_project_entry(path, "new", false).unwrap_err(),
            INVALID
        );
    }
    assert_eq!(
        repo.create_project_entry("missing", "new", true)
            .unwrap_err(),
        "file_missing"
    );
    for path in ["", ".", "../a.txt", ".git", ".GIT/config", "/a.txt"] {
        assert_eq!(repo.rename_project_entry(path, "new").unwrap_err(), INVALID);
        assert_eq!(repo.trash_project_entry(path).unwrap_err(), INVALID);
    }
    for name in ["", " ", ".", "..", ".Git", "a/b", "..\\a", "a\nb"] {
        assert_eq!(
            repo.create_project_entry("", name, true).unwrap_err(),
            "invalid_project_name"
        );
        assert_eq!(
            repo.rename_project_entry("a.txt", name).unwrap_err(),
            "invalid_project_name"
        );
    }
    assert_eq!(
        repo.trash_project_entry("missing").unwrap_err(),
        "file_missing"
    );
    assert_eq!(
        repo.project_directory("missing").unwrap_err(),
        "file_missing"
    );
    fs::write(repo.root.join("b.txt"), "keep").unwrap();
    assert_eq!(
        repo.rename_project_entry("a.txt", "b.txt").unwrap_err(),
        "project_entry_exists"
    );
    assert_eq!(fs::read_to_string(repo.root.join("b.txt")).unwrap(), "keep");
    assert!(repo.root.join("a.txt").is_file());
}

#[test]
fn project_tree_edits_leave_nested_repositories_in_place() {
    let (_temp, repo) = init();
    let nested = repo.root.join("vendor/module");
    fs::create_dir_all(&nested).unwrap();
    fs::write(nested.join(".git"), "gitdir: ../../.git/modules/module").unwrap();
    fs::write(nested.join("file"), "keep").unwrap();
    assert_eq!(
        repo.create_project_entry("vendor/module", "new", false)
            .unwrap_err(),
        "submodule"
    );
    repo.create_project_entry("vendor", "sibling", true)
        .unwrap();
    for path in ["vendor", "vendor/module", "vendor/module/file"] {
        assert_eq!(
            repo.rename_project_entry(path, "moved").unwrap_err(),
            "submodule"
        );
        assert_eq!(repo.trash_project_entry(path).unwrap_err(), "submodule");
    }
    assert_eq!(
        repo.project_directory("vendor/module/file").unwrap(),
        nested
    );
}

#[test]
fn project_tree_keeps_a_recreated_copy_after_staging_a_deletion() {
    let (_temp, repo) = fixture();
    git(&repo.root, &["rm", "a.txt", "b.txt"]);
    fs::write(repo.root.join("a.txt"), "new copy").unwrap();
    let files = crate::watch::project(&repo, &repo.snapshot().unwrap()).unwrap();
    assert!(files.contains(&"a.txt".to_owned()));
    assert!(!files.contains(&"b.txt".to_owned()));
    assert_eq!(repo.source("a.txt").unwrap(), "new copy");
}

#[test]
fn head_commit_follows_the_checked_out_revision() {
    let (_temp, repo) = init();
    let root = &repo.root;
    assert_eq!(repo.head_commit().unwrap(), None);
    git(
        root,
        &["commit", "--allow-empty", "-m", "初始提交", "-m", "正文"],
    );
    let first = repo.head_commit().unwrap().unwrap();
    assert_eq!(first.oid, git(root, &["rev-parse", "HEAD"]));
    assert_eq!(first.author, "RustGit Test");
    assert_eq!(first.title, "初始提交");
    assert_eq!(
        first.timestamp.to_string(),
        git(root, &["show", "-s", "--format=%at"])
    );

    git(root, &["commit", "--allow-empty", "-m", "后续提交"]);
    assert_eq!(repo.head_commit().unwrap().unwrap().title, "后续提交");
    git(root, &["switch", "--detach", &first.oid]);
    assert_eq!(repo.head_commit().unwrap(), Some(first));
}

#[test]
fn file_annotations_follow_the_path_and_preserve_the_working_copy() {
    let (_temp, repo) = init();
    let root = &repo.root;
    let path = "-[配置] 文件.txt";
    git(root, &["config", "core.autocrlf", "true"]);
    fs::write(root.join(path), "one\r\ntwo\r\nthree\r\nfour\r\n").unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-m", "创建文件"]);
    let first = repo.file_commit(path).unwrap().unwrap();
    assert_eq!(first.oid, git(root, &["rev-parse", "HEAD"]));
    assert_eq!(first.author, "RustGit Test");
    assert_eq!(first.title, "创建文件");

    fs::write(root.join(path), "one\r\nTWO\r\nthree\r\nfour\r\n").unwrap();
    git(root, &["add", "."]);
    git(
        root,
        &[
            "commit",
            "--author=李明 <li@example.invalid>",
            "-m",
            "修改第二行",
            "-m",
            "提交正文",
        ],
    );
    let second = repo.file_commit(path).unwrap().unwrap();
    assert_eq!(second.author, "李明");
    assert_eq!(second.title, "修改第二行");
    assert_eq!(
        second.timestamp.to_string(),
        git(root, &["show", "-s", "--format=%at"])
    );
    fs::write(root.join("other"), "unrelated").unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-m", "其他文件"]);
    assert_eq!(repo.file_commit(path).unwrap(), Some(second.clone()));

    fs::write(root.join(path), "one\r\nTWO\r\nthree\r\nfour\r\nstaged\r\n").unwrap();
    git(root, &["add", "."]);
    let text = "one\r\nTWO\r\nthree\r\nfour\r\nstaged\r\nunstaged";
    fs::write(root.join(path), text).unwrap();
    let index = fs::read(repo.git_dir.join("index")).unwrap();
    let runs = repo.file_blame(path, text).unwrap();
    assert_eq!(
        runs,
        vec![
            BlameRange {
                count: 1,
                commit: Some(first.clone())
            },
            BlameRange {
                count: 1,
                commit: Some(second)
            },
            BlameRange {
                count: 2,
                commit: Some(first)
            },
            BlameRange {
                count: 2,
                commit: None
            },
        ]
    );
    assert_eq!(fs::read(repo.git_dir.join("index")).unwrap(), index);
    assert_eq!(fs::read_to_string(root.join(path)).unwrap(), text);
    assert_eq!(repo.file_blame(path, "stale").unwrap_err(), "file_missing");
}

#[test]
fn file_annotations_resolve_renames_and_skip_new_files_at_old_paths() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    let old = "汉 字.md";
    let new = "renamed.md";
    let initial = repo.file_commit(old).unwrap();
    git(root, &["mv", old, new]);
    assert_eq!(repo.file_commit(new).unwrap(), initial);
    let runs = repo.file_blame(new, "one\ntwo\n").unwrap();
    assert_eq!(
        runs,
        vec![BlameRange {
            count: 2,
            commit: initial
        }]
    );
    git(root, &["commit", "-m", "重命名"]);
    assert_eq!(repo.file_commit(new).unwrap().unwrap().title, "重命名");
    assert_eq!(repo.file_blame(new, "one\ntwo\n").unwrap(), runs);
    fs::write(root.join(old), "fresh\n").unwrap();
    assert_eq!(repo.file_commit(old).unwrap(), None);
    git(root, &["add", "."]);
    assert_eq!(repo.file_commit(old).unwrap(), None);
    assert_eq!(
        repo.file_blame(old, "fresh\n").unwrap(),
        vec![BlameRange {
            count: 1,
            commit: None
        }]
    );
}

#[test]
fn file_annotations_validate_preview_and_handle_unborn_branches() {
    let (_temp, repo) = init();
    let root = &repo.root;
    fs::write(root.join("fresh"), "a\n\n").unwrap();
    fs::write(root.join("empty"), "").unwrap();
    fs::write(root.join("bin"), [0, 1]).unwrap();
    fs::write(root.join("many"), "\n".repeat(100_001)).unwrap();
    fs::write(root.join(".gitignore"), "secret\n").unwrap();
    fs::write(root.join("secret"), "private").unwrap();
    for path in ["../fresh", ".git/config", "secret", "bin"] {
        assert!(repo.file_commit(path).is_err());
        assert!(repo.file_blame(path, "private").is_err());
    }
    assert_eq!(
        repo.file_blame("many", &"\n".repeat(100_001)).unwrap_err(),
        "blame_too_large"
    );
    assert_eq!(repo.file_commit("fresh").unwrap(), None);
    assert_eq!(
        repo.file_blame("fresh", "a\n\n").unwrap(),
        vec![BlameRange {
            count: 2,
            commit: None
        }]
    );
    git(root, &["add", "."]);
    assert_eq!(repo.file_commit("fresh").unwrap(), None);
    assert!(repo.file_blame("empty", "").unwrap().is_empty());
}

#[test]
fn selective_commit_preserves_unrelated_staging_and_partial_changes() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    fs::write(root.join("b.txt"), "staged\n").unwrap();
    git(root, &["add", "b.txt"]);
    fs::write(root.join("b.txt"), "unstaged\n").unwrap();
    fs::write(root.join("c.txt"), "leave this\n").unwrap();
    fs::write(root.join("a.txt"), "include this\n").unwrap();
    fs::write(root.join("新 文件"), "created\n").unwrap();
    fs::write(root.join("-.txt"), "dash\n").unwrap();
    fs::write(root.join("[glob].txt"), "glob\n").unwrap();
    fs::remove_file(root.join("汉 字.md")).unwrap();
    let partial = repo
        .snapshot()
        .unwrap()
        .changes
        .into_iter()
        .find(|f| f.path == "b.txt")
        .unwrap();
    assert!(partial.index_only());
    let index = git(root, &["ls-files", "--stage", "--", "b.txt"]);
    commit(
        &repo,
        &["a.txt", "-.txt", "[glob].txt", "新 文件", "汉 字.md"],
    );
    assert_eq!(git(root, &["show", "HEAD:a.txt"]), "include this");
    assert_eq!(git(root, &["show", "HEAD:b.txt"]), "one\ntwo");
    assert_eq!(git(root, &["show", "HEAD:新 文件"]), "created");
    assert_eq!(git(root, &["show", ":b.txt"]), "staged");
    assert_eq!(git(root, &["ls-files", "--stage", "--", "b.txt"]), index);
    assert_eq!(
        fs::read_to_string(root.join("b.txt")).unwrap(),
        "unstaged\n"
    );
    assert_eq!(git(root, &["diff", "--name-only"]), "b.txt\nc.txt");
    assert_eq!(git(root, &["diff", "--cached", "--name-only"]), "b.txt");
    assert!(!repo.git_dir.join("index.lock").exists());
}

#[test]
fn staged_executable_modes_are_copied_exactly_even_when_filemode_is_off() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    git(root, &["config", "core.filemode", "false"]);
    git(root, &["update-index", "--chmod=+x", "a.txt"]);
    fs::write(root.join("run.sh"), "echo test\n").unwrap();
    git(root, &["add", "--chmod=+x", "run.sh"]);
    let staged = git(root, &["rev-parse", ":run.sh"]);
    fs::write(root.join("c.txt"), "other change\n").unwrap();
    commit(&repo, &["a.txt", "run.sh", "c.txt"]);
    assert_eq!(git(root, &["rev-parse", "HEAD:run.sh"]), staged);
    for path in ["a.txt", "run.sh"] {
        assert!(git(root, &["ls-tree", "HEAD", "--", path]).starts_with("100755 blob "));
    }
    assert_eq!(git(root, &["status", "--porcelain"]), "");
}

#[test]
fn initial_and_staged_rename_commits_include_only_selected_paths() {
    let (_temp, repo) = init();
    assert!(repo.history(None, 0).unwrap().commits.is_empty());
    fs::write(repo.root.join("new"), "first\n").unwrap();
    fs::write(repo.root.join("keep"), "staged\n").unwrap();
    git(&repo.root, &["add", "keep"]);
    commit(&repo, &["new"]);
    assert_eq!(
        git(&repo.root, &["ls-tree", "-r", "--name-only", "HEAD"]),
        "new"
    );
    git(&repo.root, &["mv", "new", "renamed"]);
    let changes = repo.snapshot().unwrap().changes;
    assert_eq!(
        changes
            .iter()
            .find(|c| c.path == "renamed")
            .unwrap()
            .original
            .as_deref(),
        Some("new")
    );
    commit(&repo, &["renamed"]);
    assert_eq!(
        git(&repo.root, &["ls-tree", "-r", "--name-only", "HEAD"]),
        "renamed"
    );
    assert_eq!(
        git(&repo.root, &["diff", "--cached", "--name-only"]),
        "keep"
    );
}

#[test]
fn edits_same_size_branch_changes_locks_and_hooks_block_old_review() {
    let (_temp, repo) = fixture();
    fs::write(repo.root.join("a.txt"), "abc\n").unwrap();
    let prep = select(&repo, &["a.txt"]);
    let review = repo.review_commit(&prep).unwrap();
    let original = git(&repo.root, &["rev-parse", "HEAD"]);
    fs::write(repo.root.join("a.txt"), "xyz\n").unwrap();
    assert!(matches!(repo.prepare(&prep,&review.batches[0]), Err(e) if e=="selection_changed"));
    fs::write(repo.root.join("a.txt"), "abc\n").unwrap();
    git(&repo.root, &["switch", "-c", "other"]);
    assert_eq!(repo.review_commit(&prep).unwrap_err(), "selection_changed");
    git(&repo.root, &["switch", "main"]);
    fs::write(repo.git_dir.join("index.lock"), "busy").unwrap();
    assert!(matches!(repo.prepare(&prep,&review.batches[0]),Err(e) if e=="index_locked"));
    assert_eq!(
        fs::read_to_string(repo.git_dir.join("index.lock")).unwrap(),
        "busy"
    );
    fs::remove_file(repo.git_dir.join("index.lock")).unwrap();
    fs::create_dir_all(repo.git_dir.join("hooks")).unwrap();
    fs::write(repo.git_dir.join("hooks/pre-commit"), "unused").unwrap();
    assert_eq!(repo.review_commit(&prep).unwrap_err(), "hooks");
    assert_eq!(git(&repo.root, &["rev-parse", "HEAD"]), original);
}

#[test]
fn restore_reuses_the_same_root_but_never_falls_back_to_a_parent_repository() {
    let (temp, parent) = init();
    let db = temp.path().join("workspace.db");
    let child = parent.root.join("child");
    git(&parent.root, &["init", "-b", "first", "child"]);
    let desktop = crate::desktop::Desktop::new(&db).unwrap();
    let parent_id = desktop
        .open(Some(&parent.root), None, true)
        .unwrap()
        .workspace
        .id;
    let subdir = child.join("src");
    fs::create_dir(&subdir).unwrap();
    let original = desktop.open(Some(&subdir), None, true).unwrap();
    let id = original.workspace.id;
    let mut saved = original.saved;
    saved.commit.draft = "child draft".into();
    desktop.store().unwrap().save(&id, &saved).unwrap();
    drop(desktop);

    fs::rename(&child, temp.path().join("moved")).unwrap();
    git(&parent.root, &["init", "-b", "second", "child"]);
    let desktop = crate::desktop::Desktop::new(&db).unwrap();
    let restored = desktop.open(None, Some(&id), true).unwrap();
    assert_eq!(restored.workspace.id, id);
    assert_eq!(restored.catalog.workspaces.len(), 2);
    assert_eq!(restored.saved.commit.draft, "child draft");
    assert_eq!(restored.snapshot.base.branch.as_deref(), Some("second"));
    assert_eq!(
        restored.recovery.previous.unwrap().branch.as_deref(),
        Some("first")
    );

    fs::rename(child.join(".git"), temp.path().join("child-git")).unwrap();
    assert_eq!(desktop.repository(&id).unwrap_err(), "workspace_changed");
    assert_eq!(
        desktop.store().unwrap().load(&id).unwrap().commit.draft,
        "child draft"
    );
    assert!(desktop
        .open(None, Some(&parent_id), true)
        .unwrap()
        .saved
        .commit
        .draft
        .is_empty());
}

#[test]
fn worktree_paths_are_independent_while_common_lock_path_is_shared() {
    let (temp, repo) = fixture();
    let path = temp.path().join("second");
    git(
        &repo.root,
        &["worktree", "add", "-b", "second", path.to_str().unwrap()],
    );
    let second = Repository::discover(&path).unwrap();
    assert_eq!(repo.common, second.common);
    assert_ne!(repo.git_dir, second.git_dir);
    let mut store = Store::temporary().unwrap();
    assert_ne!(
        store.bind(&repo.root, None).unwrap().id,
        store.bind(&second.root, None).unwrap().id
    );
}

#[test]
fn batch_recovery_skips_finished_and_deferred_files() {
    let (temp, repo) = fixture();
    let path = temp.path().join("state.sqlite3");
    let mut db = Store::open(&path).unwrap();
    let id = db.bind(&repo.root, None).unwrap().id;
    for f in ["a.txt", "b.txt", "c.txt"] {
        fs::write(repo.root.join(f), "changed").unwrap();
    }
    let mut saved = db.load(&id).unwrap();
    let mut prep = select(&repo, &["a.txt", "b.txt", "c.txt"]);
    prep.last_mode = Mode::Batch;
    prep.plan = Some(Plan {
        base: prep.base.clone().unwrap(),
        selection: prep.selection.clone().unwrap(),
        batches: ["a.txt", "b.txt", "c.txt"]
            .iter()
            .map(|p| Batch {
                id: Uuid::new_v4().to_string(),
                paths: vec![p.to_string()],
                message: p.to_string(),
                enabled: *p != "b.txt",
                automatic: false,
            })
            .collect(),
    });
    saved.commit = prep.clone();
    let revision = db.save(&id, &saved).unwrap();
    let review = repo.review_commit(&prep).unwrap();
    assert_eq!(review.batches.len(), 2);
    let first = repo.prepare(&prep, &review.batches[0]).unwrap();
    let op = db.begin(&id, revision, first.basis.clone()).unwrap();
    repo.publish(first, &prep).unwrap();
    drop(db); // simulate exit before result was persisted
    let mut db = Store::open(&path).unwrap();
    assert_eq!(db.pending(&id).unwrap().unwrap().id, op.id);
    let crate::workspace::Basis::Commit { expected, .. } = &op.basis else {
        panic!()
    };
    assert_eq!(repo.head().unwrap().oid.as_deref(), Some(expected.as_str()));
    db.finish(&id, &op, true).unwrap();
    let remaining = db.load(&id).unwrap();
    let retry = repo.review_commit(&remaining.commit).unwrap();
    assert_eq!(retry.batches.len(), 1);
    assert_eq!(retry.batches[0].message, "c.txt");
    let next = repo.prepare(&remaining.commit, &retry.batches[0]).unwrap();
    let op = db
        .begin(&id, remaining.revision, next.basis.clone())
        .unwrap();
    repo.publish(next, &remaining.commit).unwrap();
    db.finish(&id, &op, true).unwrap();
    assert_eq!(
        git(&repo.root, &["log", "--format=%s"]),
        "c.txt\na.txt\n基础"
    );
    assert_eq!(git(&repo.root, &["diff", "--name-only"]), "b.txt");
    assert_eq!(db.load(&id).unwrap().commit.draft, prep.draft);
}

#[test]
fn push_is_an_explicit_separate_step_with_the_complete_range() {
    let (temp, repo) = fixture();
    let bare = temp.path().join("local.git");
    git(temp.path(), &["init", "--bare", "local.git"]);
    git(
        &repo.root,
        &["remote", "add", "origin", bare.to_str().unwrap()],
    );
    git(
        &repo.root,
        &["push", "-u", "origin", "main:refs/heads/review"],
    );
    let old = git(&bare, &["rev-parse", "refs/heads/review"]);
    for text in ["change one", "change two"] {
        fs::write(repo.root.join("a.txt"), text).unwrap();
        commit(&repo, &["a.txt"]);
    }
    let review = repo.review_push().unwrap();
    assert_eq!(review.target, "refs/heads/review");
    assert_eq!(review.commits.len(), 2);
    assert_eq!(git(&bare, &["rev-parse", "refs/heads/review"]), old);
    git(
        &repo.root,
        &[
            "remote",
            "set-url",
            "--push",
            "origin",
            "https://user:secret@example.invalid/test",
        ],
    );
    assert_eq!(repo.review_push().unwrap_err(), "invalid_remote");
    git(
        &repo.root,
        &[
            "remote",
            "set-url",
            "--push",
            "origin",
            bare.to_str().unwrap(),
        ],
    );
    repo.verify_push(&review).unwrap();
    repo.push(&review).unwrap();
    assert_eq!(
        git(&bare, &["rev-parse", "refs/heads/review"]),
        review.base.oid.unwrap()
    );
    assert_eq!(repo.review_push().unwrap_err(), "up_to_date");
}

#[test]
fn local_clone_fetch_and_fast_forward_require_a_clean_checkout() {
    let (temp, repo) = fixture();
    let bare = temp.path().join("server.git");
    let url = bare.to_str().unwrap();
    git(temp.path(), &["init", "--bare", "-b", "main", url]);
    git(&repo.root, &["remote", "add", "origin", url]);
    git(&repo.root, &["push", "-u", "origin", "main"]);
    let clone = Repository::clone_from(temp.path(), "克隆", url).unwrap();
    assert_eq!(clone.source("a.txt").unwrap(), "one\ntwo\n");
    assert_eq!(clone.head().unwrap(), repo.head().unwrap());
    assert!(clone.snapshot().unwrap().changes.is_empty());
    git(
        &clone.root,
        &["branch", "--track", "team/web", "origin/main"],
    );
    let refs = clone.references().unwrap();
    let team = refs
        .iter()
        .find(|r| r.name == "refs/heads/team/web")
        .unwrap();
    assert_eq!(team.upstream.as_deref(), Some("origin/main"));
    assert_eq!(
        Repository::clone_from(temp.path(), "克隆", url).unwrap_err(),
        "directory_exists"
    );
    let before = clone.head().unwrap();
    fs::write(repo.root.join("a.txt"), "new\n").unwrap();
    git(&repo.root, &["commit", "-am", "server update"]);
    git(&repo.root, &["push", "origin", "main"]);
    let fetch = clone.review_sync(false).unwrap();
    assert_eq!(fetch.previous, before.oid);
    clone.sync(&fetch, false, || Ok(())).unwrap();
    assert_eq!(clone.head().unwrap(), before);
    assert_eq!(clone.snapshot().unwrap().behind, Some(1));
    assert_eq!(
        clone.sync(&fetch, false, || Ok(())).unwrap_err(),
        "remote_changed"
    );
    let pull = clone.review_sync(true).unwrap();
    fs::write(clone.root.join("manual.txt"), "keep").unwrap();
    assert_eq!(
        clone.sync(&pull, true, || Ok(())).unwrap_err(),
        "dirty_pull"
    );
    assert_eq!(clone.head().unwrap(), before);
    fs::remove_file(clone.root.join("manual.txt")).unwrap();
    clone.sync(&pull, true, || Ok(())).unwrap();
    assert_eq!(clone.head().unwrap(), repo.head().unwrap());
    assert_eq!(clone.source("a.txt").unwrap(), "new\n");
    assert!(clone.snapshot().unwrap().changes.is_empty());
    git(&clone.root, &["config", "user.name", "RustGit Test"]);
    git(
        &clone.root,
        &["config", "user.email", "local@example.invalid"],
    );
    git(&clone.root, &["commit", "--allow-empty", "-m", "local"]);
    git(&repo.root, &["commit", "--allow-empty", "-m", "remote"]);
    git(&repo.root, &["push", "origin", "main"]);
    let local = clone.head().unwrap();
    let pull = clone.review_sync(true).unwrap();
    assert_eq!(
        clone.sync(&pull, true, || Ok(())).unwrap_err(),
        "pull_diverged"
    );
    assert_eq!(clone.head().unwrap(), local);
}

#[test]
fn an_interrupted_push_is_checked_without_replaying_any_write() {
    let (temp, repo) = fixture();
    let bare = temp.path().join("server.git");
    git(
        temp.path(),
        &["init", "--bare", "-b", "main", bare.to_str().unwrap()],
    );
    git(
        &repo.root,
        &["remote", "add", "origin", bare.to_str().unwrap()],
    );
    git(&repo.root, &["push", "-u", "origin", "main"]);
    let remote_before = repo.head().unwrap().oid.unwrap();
    git(&repo.root, &["commit", "--allow-empty", "-m", "local"]);
    let local = repo.head().unwrap().oid.unwrap();
    let path = temp.path().join("log.db");
    let desktop = crate::desktop::Desktop::new(&path).unwrap();
    let session = desktop.open(Some(&repo.root), None, true).unwrap();
    let id = session.workspace.id;
    let review = repo.review_push().unwrap();
    desktop
        .store()
        .unwrap()
        .begin(&id, session.saved.revision, review.basis())
        .unwrap();
    drop(desktop);
    let desktop = crate::desktop::Desktop::new(&path).unwrap();
    assert!(desktop
        .open(None, Some(&id), false)
        .unwrap()
        .pending
        .is_some());
    assert_eq!(desktop.idle(&id).unwrap_err(), "operation_pending");
    desktop.reconcile(&id).unwrap();
    assert_eq!(git(&bare, &["rev-parse", "main"]), remote_before);
    assert_eq!(git(&repo.root, &["rev-parse", "HEAD"]), local);
    desktop
        .store()
        .unwrap()
        .begin(&id, session.saved.revision, review.basis())
        .unwrap();
    repo.push(&review).unwrap();
    drop(desktop);
    let desktop = crate::desktop::Desktop::new(&path).unwrap();
    assert!(desktop
        .open(None, Some(&id), true)
        .unwrap()
        .pending
        .is_some());
    desktop.reconcile(&id).unwrap();
    assert!(desktop.store().unwrap().pending(&id).unwrap().is_none());
    assert_eq!(git(&bare, &["rev-parse", "main"]), local);
    assert_eq!(git(&repo.root, &["rev-list", "--count", "HEAD"]), "2");
    assert_eq!(desktop.reconcile(&id).unwrap_err(), "expired");
}

#[test]
fn switching_never_overwrites_ignored_files_and_filters_block_review() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    git(root, &["switch", "-c", "feature/collision"]);
    fs::write(root.join("private.txt"), "remote").unwrap();
    git(root, &["add", "private.txt"]);
    git(root, &["commit", "-m", "add tracked version"]);
    git(root, &["switch", "main"]);
    fs::write(root.join(".gitignore"), "private.txt\n").unwrap();
    fs::write(root.join("private.txt"), "ignore").unwrap();
    let base = repo.head().unwrap();
    assert_eq!(
        repo.switch(&base, "feature/collision", false, None, None)
            .unwrap_err(),
        "switch_failed"
    );
    assert_eq!(repo.head().unwrap(), base);
    assert_eq!(
        fs::read_to_string(root.join("private.txt")).unwrap(),
        "ignore"
    );
    fs::write(root.join("a.txt"), "modified").unwrap();
    fs::write(root.join(".gitattributes"), "a.txt filter=custom\n").unwrap();
    let prep = select(&repo, &["a.txt"]);
    assert_eq!(repo.review_commit(&prep).unwrap_err(), "filter");
    assert_eq!(
        repo.patches(
            &prep,
            prep.selection.as_ref().unwrap(),
            &repo.snapshot().unwrap()
        )
        .unwrap_err(),
        "filter"
    );
    assert_eq!(repo.head().unwrap(), base);
    assert!(serde_json::from_str::<Query>(r#"{"kind":"push"}"#).is_err());
}

#[test]
fn remote_addresses_show_fetch_targets_without_credentials() {
    let (_temp, repo) = init();
    assert!(repo.remote_addresses().unwrap().is_empty());
    git(
        &repo.root,
        &["config", "url.git@forge.invalid:team/.insteadOf", "team:"],
    );
    git(&repo.root, &["remote", "add", "origin", "team:app.git"]);
    git(
        &repo.root,
        &[
            "remote",
            "set-url",
            "--push",
            "origin",
            "ssh://git@push.invalid/app.git",
        ],
    );
    git(
        &repo.root,
        &[
            "remote",
            "add",
            "mirror",
            "https://private:secret@forge.invalid:8443/team/app.git?token=secret#other",
        ],
    );
    git(&repo.root, &["remote", "add", "hidden", "ext::unsupported"]);
    let data = serde_json::to_value(repo.snapshot().unwrap().remotes).unwrap();
    assert_eq!(
        data,
        serde_json::json!([
            {"name":"origin", "url":"git@forge.invalid:team/app.git", "webUrl":"https://forge.invalid/team/app"},
            {"name":"hidden", "url":null, "webUrl":null},
            {"name":"mirror", "url":"https://forge.invalid:8443/team/app.git", "webUrl":"https://forge.invalid:8443/team/app"},
        ])
    );
}

#[test]
fn status_prefers_the_exact_tracking_remote() {
    let (_temp, repo) = fixture();
    for name in ["team", "mobile", "origin"] {
        git(
            &repo.root,
            &["remote", "add", name, "https://forge.invalid/project.git"],
        );
    }
    git(
        &repo.root,
        &[
            "config",
            "remote.mobile.fetch",
            "+refs/heads/*:refs/remotes/team/mobile/*",
        ],
    );
    git(
        &repo.root,
        &["update-ref", "refs/remotes/team/mobile/main", "HEAD"],
    );
    git(&repo.root, &["config", "branch.main.remote", "mobile"]);
    git(
        &repo.root,
        &["config", "branch.main.merge", "refs/heads/main"],
    );
    let snapshot = repo.snapshot().unwrap();
    assert_eq!(snapshot.upstream.as_deref(), Some("team/mobile/main"));
    assert_eq!(snapshot.remotes[0].name, "mobile");
}

#[test]
fn remote_addresses_distinguish_repository_pages_from_directories() {
    let (_temp, repo) = init();
    let root = repo.root.to_str().unwrap();
    let file = url::Url::from_file_path(&repo.root).unwrap();
    for (name, raw) in [
        ("file", file.as_str()),
        ("absolute", root),
        ("relative", "../another repo.git"),
        ("ssh", "ssh://git@forge.invalid:2222/group/app.git"),
        ("git", "git://forge.invalid/group/app"),
        ("personal", "alice@forge.invalid:group/app.git"),
        ("bare-host", "forge.invalid:group/app.git"),
    ] {
        git(&repo.root, &["remote", "add", name, raw]);
    }
    let remotes = repo.remote_addresses().unwrap();
    assert_eq!(remotes.len(), 7);
    for remote in remotes {
        match remote.name.as_str() {
            "ssh" | "git" | "personal" | "bare-host" => assert_eq!(
                remote.web_url.as_deref(),
                Some("https://forge.invalid/group/app")
            ),
            _ => {
                assert!(remote.web_url.is_none());
                let path = if remote.name == "relative" {
                    "../another repo.git"
                } else {
                    root
                };
                assert_eq!(remote.url.as_deref(), Some(path));
            }
        }
    }
}

#[test]
fn repository_locations_must_match_the_worktree_or_current_remote() {
    use crate::location::{resolve, Location};

    let (_temp, repo) = init();
    let local = repo.root.to_str().unwrap();
    assert_eq!(
        resolve(&repo, None, local).unwrap(),
        Location::Folder(repo.root.clone())
    );
    assert_eq!(resolve(&repo, None, "..").unwrap_err(), "location_changed");

    let web = "git@forge.invalid:team/app.git";
    git(&repo.root, &["remote", "add", "origin", web]);
    let target = |url: &str| resolve(&repo, Some("origin"), url);
    assert_eq!(
        target(web).unwrap(),
        Location::Web("https://forge.invalid/team/app".into())
    );
    git(&repo.root, &["remote", "set-url", "origin", "../bare.git"]);
    assert_eq!(target(web).unwrap_err(), "location_changed");

    let directory = repo.root.parent().unwrap().join("bare.git");
    fs::create_dir(&directory).unwrap();
    assert_eq!(target("../bare.git").unwrap(), Location::Folder(directory));
    fs::write(repo.root.join("file"), "text").unwrap();
    git(&repo.root, &["remote", "set-url", "origin", "./file"]);
    assert_eq!(target("./file").unwrap_err(), "location_unavailable");
}

#[test]
fn remote_validation_rejects_credentials_and_ambiguous_transports() {
    for bad in [
        "https://",
        "git@host:",
        "https://example.invalid/repo?token=x",
        "https://a:x@host/repo",
        "ssh://user:p@host/repo",
        "ssh://a:b@other@host/repo",
        "git@host::bad",
        "git@x:repo\nmore",
        "ext::git",
        "--help",
        "relative",
        "http://user:password@host/repo",
        "git://@host/repo",
    ] {
        assert!(!write::endpoint_allowed(bad), "{bad}");
    }
    for url in [
        "https://example.invalid/repo.git",
        "http://example.invalid/repo",
        "git://example.invalid/repo.git",
        "ssh://git@example.invalid:2222/repo",
        "git@example.invalid:team/repo",
    ] {
        assert!(write::endpoint_allowed(url), "{url}");
    }
}

#[test]
fn app_approvals_are_single_use_and_bound_to_the_active_workspace() {
    let (temp, repo) = fixture();
    fs::write(repo.root.join("a.txt"), "modified").unwrap();
    let desktop = crate::desktop::Desktop::new(&temp.path().join("state.db")).unwrap();
    let s = desktop.open(Some(&repo.root), None, true).unwrap();
    let id = s.workspace.id;
    let mut saved = s.saved;
    saved.commit.draft = "Keep draft".into();
    saved.view.active_file = Some("a.txt".into());
    saved.view.tabs.push("a.txt".into());
    saved.view.terminal = "docked".into();
    saved.view.details = false;
    let rev = desktop.store().unwrap().save(&id, &saved).unwrap();
    let approval = desktop.review(id.clone(), rev, "commit").unwrap();
    desktop.discard(&approval.token).unwrap();
    assert_eq!(
        desktop.execute(&id, &approval.token).unwrap_err(),
        "expired"
    );
    let approval = desktop.review(id.clone(), rev, "commit").unwrap();
    let other = Repository::init(temp.path(), "second", "trunk").unwrap();
    desktop.open(Some(&other.root), None, true).unwrap();
    assert_eq!(
        desktop.execute(&id, &approval.token).unwrap_err(),
        "expired"
    );
    assert!(matches!(desktop.review(id.clone(),rev,"commit"),Err(e) if e=="expired"));
    assert_eq!(repo.head().unwrap(), s.snapshot.base);
    desktop.open(None, Some(&id), true).unwrap();
    let approval = desktop.review(id.clone(), rev, "commit").unwrap();
    desktop.execute(&id, &approval.token).unwrap();
    assert_eq!(
        desktop.execute(&id, &approval.token).unwrap_err(),
        "expired"
    );
    assert_eq!(git(&repo.root, &["rev-list", "--count", "HEAD"]), "2");
    let after = desktop.store().unwrap().load(&id).unwrap();
    assert!(after.commit.draft.is_empty());
    assert!(after.view.details);
    assert_eq!(after.view.terminal, "hidden");
    assert!(after.view.active_file.is_none());
    assert_eq!(after.view.tabs, ["a.txt"]);
}

#[test]
fn amend_preserves_author_all_parents_unselected_index_and_normal_draft() {
    let (_dir, repo) = fixture();
    let root = &repo.root;
    git(
        root,
        &[
            "commit",
            "--allow-empty",
            "--author=Other <other@local.invalid>",
            "-m",
            "second",
        ],
    );
    fs::write(root.join("b.txt"), "staged\n").unwrap();
    git(root, &["add", "b.txt"]);
    fs::write(root.join("a.txt"), "other\n").unwrap();
    let before = git(root, &["show", "-s", "--format=%P %an %ae %at %T"]);
    let mut prep = select(&repo, &[]);
    assert_eq!(
        repo.signoff().unwrap(),
        "Signed-off-by: RustGit Test <local@example.invalid>"
    );
    assert_eq!(
        repo.head_message(prep.base.as_ref().unwrap()).unwrap(),
        "second"
    );
    prep.amend_draft = Some("only change title".into());
    let batch = repo.review_mode(&prep, true).unwrap().batches.remove(0);
    let prepared = repo.prepare(&prep, &batch).unwrap();
    repo.publish(prepared, &prep).unwrap();
    assert_eq!(
        before,
        git(root, &["show", "-s", "--format=%P %an %ae %at %T"])
    );
    assert_eq!(
        git(root, &["log", "-1", "--format=%s"]),
        "only change title"
    );
    assert_eq!(git(root, &["diff", "--cached", "--name-only"]), "b.txt");
    let mut prep = select(&repo, &["a.txt"]);
    prep.amend_draft = Some("also change a".into());
    let batch = repo.review_mode(&prep, true).unwrap().batches.remove(0);
    let prepared = repo.prepare(&prep, &batch).unwrap();
    repo.publish(prepared, &prep).unwrap();
    assert_eq!(git(root, &["rev-list", "--count", "HEAD"]), "2");
    assert_eq!(git(root, &["show", "HEAD:a.txt"]), "other");
    assert_eq!(git(root, &["diff", "--cached", "--name-only"]), "b.txt");
    prep.last_mode = Mode::Batch;
    assert!(repo.review_mode(&prep, true).is_err());
}

#[test]
fn partial_hunks_review_exact_patch_and_leave_the_rest_unstaged() {
    let (_dir, repo) = fixture();
    let root = &repo.root;
    let lines = (0..38).map(|n| format!("line{n}\n")).collect::<String>();
    fs::write(root.join("汉 字.md"), &lines).unwrap();
    git(root, &["commit", "-am", "full"]);
    let changed = lines
        .replace("line2\n", "first\nextra\n")
        .replace("line33\n", "last\n");
    fs::write(root.join("汉 字.md"), &changed).unwrap();
    let mut prep = select(&repo, &["汉 字.md"]);
    prep.hunks.insert("汉 字.md".into(), vec![7]);
    assert!(repo.review_commit(&prep).is_err());
    prep.hunks.insert("汉 字.md".into(), vec![1]);
    let batch = repo.review_commit(&prep).unwrap().batches.remove(0);
    assert!(batch.files[0].patch.contains("+last"));
    assert_eq!(batch.files[0].line_stats(), (1, 1));
    let mut settings = crate::workspace::Settings::default();
    settings.ai_profiles.global.client_id = "ollama".into();
    let preview =
        crate::agent::preview(&repo, &prep, &settings, "test", None, false, None).unwrap();
    assert!(preview.text.contains("1 个文件，新增 1 行，删除 1 行"));
    assert!(!preview.text.contains("+first"));
    assert!(preview.text.contains("+last"));
    assert!(!batch.files[0].patch.contains("+first"));
    let prepared = repo.prepare(&prep, &batch).unwrap();
    repo.publish(prepared, &prep).unwrap();
    assert_eq!(
        git(root, &["show", "HEAD:汉 字.md"]),
        lines.replace("line33\n", "last\n").trim_end()
    );
    assert!(git(root, &["diff"]).contains("+first"));
    assert_eq!(git(root, &["diff", "--cached"]), "");
    assert_eq!(fs::read_to_string(root.join("汉 字.md")).unwrap(), changed);
}

#[test]
fn selective_rollback_and_undo_preserve_other_staging_and_later_edits() {
    let (_dir, repo) = fixture();
    let root = &repo.root;
    for f in ["a.txt", "b.txt", "c.txt", "untracked.txt"] {
        fs::write(root.join(f), format!("changed {f}\n")).unwrap();
    }
    fs::remove_file(root.join("[glob].txt")).unwrap();
    git(root, &["add", "b.txt", "c.txt"]);
    let before = git(root, &["ls-files", "--stage"]);
    let prep = select(&repo, &["a.txt", "b.txt", "[glob].txt", "untracked.txt"]);
    let review = repo.review_rollback(&prep).unwrap();
    assert_eq!(review.staged, ["b.txt"]);
    assert_eq!(review.untracked, ["untracked.txt"]);
    let undo = repo.rollback(&prep, &review).unwrap();
    assert_eq!(git(root, &["status", "--porcelain"]), "M  c.txt");
    assert!(!root.join("untracked.txt").exists());
    fs::write(root.join("a.txt"), "external").unwrap();
    assert!(repo.undo(&undo).is_err());
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "external");
    fs::write(root.join("a.txt"), "one\ntwo\n").unwrap();
    repo.undo(&undo).unwrap();
    assert_eq!(git(root, &["ls-files", "--stage"]), before);
    assert!(!root.join("[glob].txt").exists());
    assert_eq!(
        fs::read_to_string(root.join("untracked.txt")).unwrap(),
        "changed untracked.txt\n"
    );
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "changed a.txt\n"
    );
    assert!(repo.undo(&undo).is_err());
}

#[test]
fn history_filters_before_pagination_and_matches_only_directories() {
    let (_dir, repo) = fixture();
    let dir = repo.root.join("folder");
    fs::create_dir_all(dir.join("nested")).unwrap();
    for (file, title) in [("a", "Alpha"), ("nested/b", "Nested")] {
        fs::write(dir.join(file), "example").unwrap();
        git(&repo.root, &["add", "."]);
        git(&repo.root, &["commit", "-m", title, "-m", "Searchable"]);
    }
    git(&repo.root, &["commit", "--allow-empty", "-m", "Empty"]);
    let options = repo.facets(None).unwrap();
    assert_eq!(
        options.directories.into_iter().collect::<Vec<_>>(),
        ["/", "folder", "folder/nested"]
    );
    let mut query = HistoryFilter {
        directory: "folder".into(),
        text: "s.arch".into(),
        regex: true,
        ..Default::default()
    };
    let log = repo.search_history(None, 0, &query).unwrap();
    assert_eq!(log.commits.len(), 1);
    assert_eq!(log.commits[0].title, "Alpha");
    query.match_case = true;
    assert!(repo
        .search_history(None, 0, &query)
        .unwrap()
        .commits
        .is_empty());
    query.directory.clear();
    query.text.clear();
    query.ascending = true;
    assert_eq!(
        repo.search_history(None, 1, &query).unwrap().commits[0].title,
        "Alpha"
    );
    query.text = "[".into();
    assert_eq!(
        repo.search_history(None, 0, &query).unwrap_err(),
        "invalid_regex"
    );
}

#[test]
fn terminal_queries_are_typed_and_scoped_to_the_current_worktree() {
    use serde_json::json;
    let (_dir, repo) = fixture();
    let run = |value| repo.inspect(&serde_json::from_value(value).unwrap());
    let oid = repo.head().unwrap().oid.unwrap();
    for reference in [&oid[..8], "HEAD", "main", "refs/heads/main"] {
        assert_eq!(
            run(json!({"kind":"resolve","reference":reference,"short":false})).unwrap(),
            oid
        );
    }
    for reference in ["--all", "@{0}", "HEAD:path", "HEAD~1", "x\n", "--output=x"] {
        assert_eq!(
            run(json!({"kind":"show","reference":reference})).unwrap_err(),
            "unknown_revision"
        );
    }
    let log = run(json!({"kind":"log","all":false,"oneline":true,"limit":3})).unwrap();
    assert!(log.contains("基础"));
    let show = run(json!({"kind":"show","reference":"main"})).unwrap();
    assert!(show.contains("正文"));
    fs::write(repo.root.join("[glob].txt"), "changed").unwrap();
    fs::write(repo.root.join("new.txt"), "new").unwrap();
    let diff = |path| run(json!({"kind":"diff","format":"names","path":path,"cached":false}));
    assert_eq!(diff("[glob].txt").unwrap().trim(), "[glob].txt");
    assert_eq!(diff("new.txt").unwrap(), "");
    assert!(diff("../foo").is_err());
    assert!(diff(".git/config").is_err());
    assert!(diff("absent.txt").is_err());
    git(&repo.root, &["rm", "a.txt"]);
    git(&repo.root, &["mv", "b.txt", "new-name.txt"]);
    for path in ["a.txt", "b.txt"] {
        let tracked =
            run(json!({"kind":"diff","format":"names","path":path,"cached":true})).unwrap();
        assert_eq!(tracked.trim(), path);
    }
    assert!(run(json!({"kind":"status","short":true,"branch":true}))
        .unwrap()
        .contains("?? new.txt"));
    assert!(serde_json::from_value::<Query>(
        json!({"kind":"log","argv":["--all"],"limit":1,"all":false,"oneline":true})
    )
    .is_err());
}

#[test]
fn explicit_checkout_keeps_matching_selections_and_checks_the_remote_tip() {
    let (temp, repo) = fixture();
    let bare = temp.path().join("origin.git");
    git(temp.path(), &["init", "--bare", "-b", "main", "origin.git"]);
    git(
        &repo.root,
        &["remote", "add", "origin", bare.to_str().unwrap()],
    );
    git(
        &repo.root,
        &["push", "origin", "HEAD:refs/heads/feature/demo"],
    );
    let desktop = crate::desktop::Desktop::new(&temp.path().join("state")).unwrap();
    fs::write(repo.root.join("a.txt"), "work in progress").unwrap();
    let session = desktop.open(Some(&repo.root), None, true).unwrap();
    let id = &session.workspace.id;
    let mut request = SwitchRequest {
        revision: session.saved.revision,
        base: session.snapshot.base.clone(),
        branch: "feature/demo".into(),
        create: true,
        start: Some("0".repeat(40)),
        remote: Some("refs/remotes/origin/feature/demo".into()),
    };
    assert_eq!(
        desktop.switch_branch(id, &request).unwrap_err(),
        "selection_changed"
    );
    assert_eq!(repo.head().unwrap(), request.base);
    request.start = request.base.oid.clone();
    desktop.switch_branch(id, &request).unwrap();
    let next = desktop.open(None, Some(id), false).unwrap();
    assert_eq!(
        next.snapshot.upstream.as_deref(),
        Some("origin/feature/demo")
    );
    assert_eq!(next.saved.commit.selection.as_ref().unwrap().len(), 1);
    assert_eq!(next.saved.commit.selection, session.saved.commit.selection);
    git(&repo.root, &["switch", "main"]);
    let external = desktop.open(None, Some(id), false).unwrap();
    assert!(external.saved.commit.selection.unwrap().is_empty());
    assert!(external.recovery.previous.is_some());
}

#[test]
fn first_push_previews_the_new_branch_and_rechecks_it_before_publication() {
    let (temp, repo) = fixture();
    let bare = temp.path().join("first.git");
    git(temp.path(), &["init", "--bare", "-b", "main", "first.git"]);
    git(
        &repo.root,
        &["remote", "add", "origin", bare.to_str().unwrap()],
    );
    let preview = repo.review_push().unwrap();
    assert_eq!(preview.target, "refs/heads/main");
    assert!(preview.previous.is_empty() && preview.set_upstream);
    assert_eq!(preview.commits.len(), 1);
    assert_eq!(preview.commits[0].oid, repo.head().unwrap().oid.unwrap());
    repo.verify_push(&preview).unwrap();
    repo.push(&preview).unwrap();
    repo.finish_tracking(&preview).unwrap();
    assert_eq!(
        repo.snapshot().unwrap().upstream.as_deref(),
        Some("origin/main")
    );
    assert_eq!(repo.review_push().unwrap_err(), "up_to_date");
    assert!(repo.preview_push(true, false).unwrap().commits.is_empty());
    assert_eq!(
        repo.preview_push(true, true).unwrap_err(),
        "amend_published"
    );
    git(&repo.root, &["switch", "-c", "topic/one"]);
    let other = repo.review_push().unwrap();
    git(&bare, &["branch", "topic/one", "main"]);
    assert_eq!(repo.verify_push(&other).unwrap_err(), "remote_changed");
    assert!(repo.snapshot().unwrap().upstream.is_none());
    repo.sync(&repo.review_sync(false).unwrap(), false, || Ok(()))
        .unwrap();
    fs::write(repo.root.join("a.txt"), "pending").unwrap();
    commit(&repo, &["a.txt"]);
    let ordinary = repo.preview_push(true, false).unwrap();
    assert_eq!(ordinary.commits.len(), 1);
    assert_eq!(ordinary.target, "refs/heads/topic/one");
    assert!(repo.preview_push(true, true).unwrap().commits.is_empty());
}

#[test]
fn first_push_requires_an_unambiguous_remote_and_accepts_a_planned_initial_commit() {
    let (temp, repo) = init();
    assert_eq!(repo.preview_push(true, false).unwrap_err(), "no_upstream");
    for name in ["alpha", "beta"] {
        git(
            &repo.root,
            &["remote", "add", name, temp.path().to_str().unwrap()],
        );
        if name == "alpha" {
            let start = repo.preview_push(true, false).unwrap();
            assert!(start.commits.is_empty() && start.base.oid.is_none());
        }
    }
    assert_eq!(repo.preview_push(true, false).unwrap_err(), "no_upstream");
}

#[test]
fn a_known_push_failure_survives_restart_and_retry_uses_the_existing_head() {
    let (temp, repo) = fixture();
    let bare = temp.path().join("server.git");
    git(temp.path(), &["init", "--bare", "-b", "main", "server.git"]);
    git(
        &repo.root,
        &["remote", "add", "origin", bare.to_str().unwrap()],
    );
    git(&repo.root, &["push", "-u", "origin", "main"]);
    fs::write(repo.root.join("a.txt"), "one change").unwrap();
    commit(&repo, &["a.txt"]);
    let head = repo.head().unwrap();
    let path = temp.path().join("state.db");
    let d = crate::desktop::Desktop::new(&path).unwrap();
    let s = d.open(Some(&repo.root), None, true).unwrap();
    let id = s.workspace.id;
    let approved = d.review(id.clone(), s.saved.revision, "push").unwrap();
    let offline = temp.path().join("offline");
    fs::rename(&bare, &offline).unwrap();
    assert_eq!(d.execute(&id, &approved.token).unwrap_err(), "network");
    assert_eq!(repo.head().unwrap(), head);
    drop(d);
    fs::rename(&offline, &bare).unwrap();
    let d = crate::desktop::Desktop::new(&path).unwrap();
    let s = d.open(None, Some(&id), true).unwrap();
    assert!(s.pending.is_none() && s.retry_push);
    assert_eq!(d.execute(&id, &approved.token).unwrap_err(), "expired");
    let retry = d.review(id.clone(), s.saved.revision, "push").unwrap();
    d.execute(&id, &retry.token).unwrap();
    assert_eq!(repo.head().unwrap(), head);
    assert!(!d.open(None, Some(&id), false).unwrap().retry_push);
    assert_eq!(git(&bare, &["rev-parse", "main"]), head.oid.unwrap());
}

#[test]
fn ambiguous_recovery_accepts_only_the_exact_user_reviewed_observation() {
    let (temp, repo) = fixture();
    let d = crate::desktop::Desktop::new(&temp.path().join("state.db")).unwrap();
    let s = d.open(Some(&repo.root), None, true).unwrap();
    let id = s.workspace.id;
    d.store()
        .unwrap()
        .begin(
            &id,
            s.saved.revision,
            crate::workspace::Basis::Commit {
                base: s.snapshot.base,
                expected: "f".repeat(40),
                batch: None,
                amend: false,
                tray: false,
            },
        )
        .unwrap();
    git(&repo.root, &["commit", "--allow-empty", "-m", "unrelated"]);
    let check = d.reconcile(&id).unwrap();
    assert_eq!(check.applied, None);
    let decide = |r: crate::desktop::Reconciliation| {
        d.check_outcome(
            &id,
            Some(crate::desktop::Decision {
                operation: r.operation,
                observed: r.observed,
                applied: false,
            }),
        )
    };
    git(&repo.root, &["commit", "--allow-empty", "-m", "later"]);
    assert_eq!(decide(check).unwrap_err(), "expired");
    assert!(d.store().unwrap().pending(&id).unwrap().is_some());
    assert_eq!(
        decide(d.reconcile(&id).unwrap()).unwrap().applied,
        Some(false)
    );
    assert!(d.store().unwrap().pending(&id).unwrap().is_none());
    assert_eq!(git(&repo.root, &["rev-list", "--count", "HEAD"]), "3");
}

#[test]
fn index_only_commit_never_sends_or_replaces_unstaged_content() {
    let (_temp, repo) = fixture();
    let root = &repo.root;
    for name in ["a.txt", "added.txt", "b.txt"] {
        fs::write(root.join(name), format!("staged {name}\n")).unwrap();
        git(root, &["add", name]);
    }
    for name in ["a.txt", "added.txt"] {
        fs::write(root.join(name), "private local draft\nextra\nextra\n").unwrap();
    }
    let state = repo.snapshot().unwrap();
    let mut default = Preparation::default();
    default.reconcile(&state);
    assert_eq!(
        default
            .selection
            .unwrap()
            .iter()
            .map(|s| s.path.as_str())
            .collect::<Vec<_>>(),
        ["b.txt"]
    );
    for file in state.changes.iter().filter(|f| f.path != "b.txt") {
        assert!(file.index_only());
        assert_eq!(file.added, Some(1));
        assert!(repo
            .worktree_patch(file, &state.base)
            .unwrap()
            .contains("private"));
    }
    let prep = select(&repo, &["a.txt", "added.txt"]);
    assert_eq!(repo.review_rollback(&prep).unwrap_err(), "whole_only");
    let mut settings = crate::workspace::Settings::default();
    settings.ai_profiles.global.client_id = "ollama".into();
    let preview =
        crate::agent::preview(&repo, &prep, &settings, "test", None, false, None).unwrap();
    assert!(preview.text.contains("2 个文件，新增 2 行，删除 2 行"));
    assert!(preview.text.contains("+staged a.txt") && preview.text.contains("+staged added.txt"));
    assert!(!preview.text.contains("private"));
    let batch = repo.review_commit(&prep).unwrap().batches.remove(0);
    assert!(batch
        .files
        .iter()
        .all(|p| p.patch.contains("+staged ") && !p.patch.contains("private")));
    git(root, &["add", "a.txt"]);
    assert!(repo.prepare(&prep, &batch).is_err());
    fs::write(root.join("a.txt"), "staged a.txt\n").unwrap();
    git(root, &["add", "a.txt"]);
    fs::write(root.join("a.txt"), "private local draft\nextra\nextra\n").unwrap();
    commit(&repo, &["a.txt", "added.txt"]);
    assert_eq!(git(root, &["diff", "--cached", "--name-only"]), "b.txt");
    for name in ["a.txt", "added.txt"] {
        assert_eq!(
            git(root, &["show", &format!("HEAD:{name}")]),
            format!("staged {name}")
        );
        assert!(fs::read_to_string(root.join(name))
            .unwrap()
            .starts_with("private"));
    }
}

#[test]
fn index_only_is_available_for_the_first_commit() {
    let (_temp, repo) = init();
    fs::write(repo.root.join("file"), "first\n").unwrap();
    git(&repo.root, &["add", "file"]);
    fs::write(repo.root.join("file"), "next\nversion\n").unwrap();
    let state = repo.snapshot().unwrap();
    assert_eq!(state.changes[0].added, Some(1));
    let patch = repo.selected_patch(&state.changes[0], &state.base).unwrap();
    assert!(patch.contains("+first") && !patch.contains("next"));
    commit(&repo, &["file"]);
    assert_eq!(git(&repo.root, &["show", "HEAD:file"]), "first");
    assert!(git(&repo.root, &["diff"]).contains("+next"));
}

#[test]
fn linked_worktrees_serialize_writes_via_the_common_directory() {
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Barrier,
    };
    let (temp, repo) = fixture();
    let path = temp.path().join("sibling");
    git(
        &repo.root,
        &["worktree", "add", "-b", "sibling", path.to_str().unwrap()],
    );
    let desktop = crate::desktop::Desktop::new(&temp.path().join("state.sqlite")).unwrap();
    let first = desktop
        .open(Some(&repo.root), None, true)
        .unwrap()
        .workspace
        .id;
    let second = desktop.open(Some(&path), None, true).unwrap().workspace.id;
    let start = Barrier::new(2);
    let active = AtomicUsize::new(0);
    let count = AtomicUsize::new(0);
    let write = |id: &str| {
        start.wait();
        desktop
            .serial(id, |_| {
                assert_eq!(active.fetch_add(1, Ordering::SeqCst), 0);
                std::thread::sleep(std::time::Duration::from_millis(180));
                active.fetch_sub(1, Ordering::SeqCst);
                count.fetch_add(1, Ordering::SeqCst);
                Ok(())
            })
            .unwrap();
    };
    std::thread::scope(|s| {
        s.spawn(|| write(&first));
        s.spawn(|| write(&second));
    });
    assert_eq!(count.load(Ordering::SeqCst), 2);
}

#[test]
fn remote_policy_checks_transport_and_destination_before_connecting() {
    let (temp, repo) = fixture();
    let server = temp.path().join("server.git");
    git(temp.path(), &["init", "--bare", "-b", "main", "server.git"]);
    git(
        &repo.root,
        &["remote", "add", "origin", server.to_str().unwrap()],
    );
    let review = repo.review_push().unwrap();
    for key in [
        "credential.helper",
        "credential.https://example.invalid.helper",
        "core.askPass",
        "remote.origin.uploadPack",
        "remote.origin.receivePack",
    ] {
        git(&repo.root, &["config", key, "custom-program"]);
        assert_eq!(repo.review_push().unwrap_err(), "hooks", "{key}");
        assert_eq!(repo.remote_oid(&review.basis()).unwrap_err(), "hooks");
        git(&repo.root, &["config", "--unset", key]);
    }
    git(&repo.root, &["config", "push.gpgSign", "if-asked"]);
    assert_eq!(repo.review_push().unwrap_err(), "signed_push");
    git(&repo.root, &["config", "--unset", "push.gpgSign"]);
    // The first substitution is included in the preview. Applying insteadOf
    // to the already resolved URL a second time would probe a different server.
    git(&repo.root, &["remote", "set-url", "origin", "alias-repo"]);
    git(
        &repo.root,
        &[
            "config",
            &format!("url.{}.insteadOf", server.to_str().unwrap()),
            "alias-repo",
        ],
    );
    git(
        &repo.root,
        &[
            "config",
            "url.https://invalid.invalid/other.insteadOf",
            server.to_str().unwrap(),
        ],
    );
    let reviewed = repo.review_push().unwrap();
    assert_eq!(reviewed.endpoint, server.to_str().unwrap());
    assert_eq!(
        repo.remote_oid(&reviewed.basis()).unwrap_err(),
        "remote_changed"
    );
    assert_eq!(git(&server, &["for-each-ref"]), "");
}

#[test]
fn another_process_cannot_write_a_sibling_worktree_or_remove_an_active_record() {
    use crate::workspace::guards;
    const MARKER: &str = "RUSTGIT_LOCK_TEST_DIR";
    if let Some(root) = std::env::var_os(MARKER) {
        let tmp = PathBuf::from(root);
        assert!(tmp.starts_with(std::env::temp_dir()));
        let db = tmp.join("shared.db");
        let sibling = Repository::discover(&tmp.join("second")).unwrap();
        assert_eq!(
            guards::repository(&db, &sibling.common).unwrap_err(),
            "repository_busy"
        );
        assert_eq!(guards::catalog(&db).unwrap_err(), "repository_busy");
        // A different repository in the same profile remains available.
        let _other = guards::repository(&db, &tmp.join("unrelated")).unwrap();
        return;
    }
    let (temp, repo) = fixture();
    let path = temp.path().join("second");
    fs::create_dir(temp.path().join("unrelated")).unwrap();
    git(
        &repo.root,
        &["worktree", "add", "-b", "second", path.to_str().unwrap()],
    );
    let db = temp.path().join("shared.db");
    let desk = crate::desktop::Desktop::new(&db).unwrap();
    let id = desk
        .open(Some(&repo.root), None, true)
        .unwrap()
        .workspace
        .id;
    desk.serial(&id,|_|{
        let output=std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact","git::tests::another_process_cannot_write_a_sibling_worktree_or_remove_an_active_record"])
            .env(MARKER,temp.path()).output().unwrap();
        let log=String::from_utf8_lossy(&output.stdout);
        assert!(output.status.success() && log.contains("1 passed"),"{log}");
        Ok(())
    }).unwrap();
    drop(guards::repository(&db, &repo.common).unwrap());
    drop(guards::catalog(&db).unwrap());
}

#[test]
fn batch_inputs_use_actual_group_statistics_and_never_mix_patches() {
    let (_dir, repo) = fixture();
    for (p, bytes) in [
        ("a.txt", "alpha-content\n"),
        ("b.txt", "bravo-content\nextra-line\n"),
        ("c.txt", "not-selected\n"),
    ] {
        fs::write(repo.root.join(p), bytes).unwrap()
    }
    let mut prep = select(&repo, &["a.txt", "b.txt"]);
    prep.last_mode = Mode::Batch;
    let mut settings = crate::workspace::Settings::default();
    settings.ai_profiles.global.client_id = "ollama".into();
    let planning =
        crate::agent::preview(&repo, &prep, &settings, "test", None, false, None).unwrap();
    assert!(planning.text.contains("2 个文件，新增 3 行，删除 4 行"));
    assert!(planning.text.contains("按实际变更目的") && planning.text.contains("不生成提交消息"));
    assert!(planning.text.contains("alpha-content") && planning.text.contains("bravo-content"));
    let format = "<emoji> <type>(<scope>): <subject>";
    assert!(!planning.text.contains(format) && !planning.text.contains("not-selected"));
    assert!(planning.requests.is_empty());
    let mut proposal = Plan {
        base: prep.base.clone().unwrap(),
        selection: prep.selection.clone().unwrap(),
        batches: ["b.txt", "a.txt"]
            .iter()
            .map(|p| Batch {
                id: Uuid::new_v4().to_string(),
                paths: vec![p.to_string()],
                message: String::new(),
                enabled: true,
                automatic: false,
            })
            .collect(),
    };
    prep.plan = Some(proposal.clone());
    let preview =
        |p: &Plan| crate::agent::preview(&repo, &prep, &settings, "test", None, false, Some(p));
    let content = preview(&proposal).unwrap();
    assert!(content.text.is_empty());
    let [first, second] = content.requests.as_slice() else {
        panic!()
    };
    assert!(first.contains("1 个文件，新增 2 行，删除 2 行") && first.contains("bravo-content"));
    assert!(!first.contains("a.txt") && !first.contains("alpha-content"));
    assert!(second.contains("1 个文件，新增 1 行，删除 2 行") && second.contains("alpha-content"));
    assert!(!second.contains("b.txt") && !second.contains("bravo-content"));
    assert!(content
        .requests
        .iter()
        .all(|r| r.contains(format) && !r.contains("{{") && !r.contains("not-selected")));
    // A batch must receive exactly the normal-mode request for its own selection.
    for (batch, request) in proposal.batches.iter().zip(&content.requests) {
        let paths: Vec<_> = batch.paths.iter().map(String::as_str).collect();
        let normal = select(&repo, &paths);
        let expected =
            crate::agent::preview(&repo, &normal, &settings, "test", None, false, None).unwrap();
        assert_eq!(request, &expected.text);
        let retry = crate::agent::preview(
            &repo,
            &prep,
            &settings,
            "test",
            Some(&batch.id),
            false,
            None,
        )
        .unwrap();
        assert_eq!(retry.text, expected.text);
    }
    proposal.batches[0].paths[0] = "c.txt".into();
    assert_eq!(preview(&proposal).unwrap_err(), "agent_plan");
    proposal.batches[0].paths[0] = "b.txt".into();
    proposal.batches[0].message = "do not transmit this".into();
    assert_eq!(preview(&proposal).unwrap_err(), "agent_plan");
    proposal.batches[0].message.clear();
    proposal.batches.swap(0, 1);
    assert_eq!(preview(&proposal).unwrap_err(), "agent_plan");
    proposal.batches.swap(0, 1);
    fs::write(repo.root.join("b.txt"), "new content\nsame size\n").unwrap();
    assert_eq!(preview(&proposal).unwrap_err(), "selection_changed");
}

#[test]
fn batch_message_requests_skip_written_and_deferred_groups() {
    let (_dir, repo) = fixture();
    let paths = ["a.txt", "b.txt", "c.txt"];
    for p in paths {
        fs::write(repo.root.join(p), format!("changes in {p}\n")).unwrap();
    }
    let mut prep = select(&repo, &paths);
    prep.last_mode = Mode::Batch;
    let mut settings = crate::workspace::Settings::default();
    settings.ai_profiles.global.client_id = "ollama".into();
    let mut plan = Plan {
        base: prep.base.clone().unwrap(),
        selection: prep.selection.clone().unwrap(),
        batches: paths
            .into_iter()
            .map(|p| Batch {
                id: Uuid::new_v4().to_string(),
                paths: vec![p.into()],
                message: String::new(),
                enabled: true,
                automatic: false,
            })
            .collect(),
    };
    plan.batches[0].message = "private title".into();
    plan.batches[1].enabled = false;
    plan.batches[2].message = "  \n\nprivate body".into();
    let preview = |prep: &Preparation, plan: &Plan| {
        crate::agent::preview(&repo, prep, &settings, "test", None, false, Some(plan))
    };
    assert_eq!(preview(&prep, &plan).unwrap_err(), "agent_plan");
    prep.plan = Some(plan.clone());
    let input = preview(&prep, &plan).unwrap();
    assert_eq!(input.grouping.as_ref(), Some(&plan));
    let [only] = input.requests.as_slice() else {
        panic!()
    };
    assert!(only.contains("changes in c.txt"));
    assert!(!only.contains("a.txt") && !only.contains("b.txt") && !only.contains("private"));
    plan.batches[2].message = "done".into();
    prep.plan = Some(plan.clone());
    assert_eq!(preview(&prep, &plan).unwrap_err(), "agent_plan");
    let single = crate::agent::preview(
        &repo,
        &prep,
        &settings,
        "test",
        Some(&plan.batches[0].id),
        false,
        None,
    )
    .unwrap();
    assert!(single.text.contains("changes in a.txt"));
    assert!(
        !single.text.contains("private")
            && !single.text.contains("b.txt")
            && !single.text.contains("c.txt")
    );
}
