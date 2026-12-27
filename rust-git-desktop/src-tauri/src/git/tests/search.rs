use super::*;
use crate::git::search::SearchMode::{self, *};

fn request(query: &str, mode: SearchMode) -> ProjectSearch {
    ProjectSearch {
        query: query.into(),
        mode,
        match_case: false,
        whole_word: false,
        regex: false,
    }
}

#[test]
fn search_project_text_obeys_source_boundaries_and_utf16_offsets() {
    let (_temp, repo) = init();
    let root = &repo.root;
    fs::write(root.join("tracked.txt"), "staged").unwrap();
    git(root, &["add", "tracked.txt"]);
    let index = fs::read(repo.git_dir.join("index")).unwrap();
    fs::write(root.join("tracked.txt"), "first\r\n中文🎲 Next😀\n").unwrap();
    fs::write(root.join(".gitignore"), "*.txt\n").unwrap();
    fs::write(root.join("ignored.txt"), "Next😀").unwrap();
    fs::write(root.join("binary"), "Next😀\0").unwrap();
    fs::write(
        root.join("large"),
        format!("Next😀{}", "x".repeat(FILE_LIMIT)),
    )
    .unwrap();
    #[cfg(unix)]
    {
        fs::write(_temp.path().join("private"), "Next😀").unwrap();
        std::os::unix::fs::symlink(_temp.path().join("private"), root.join("link")).unwrap();
    }
    let result = repo
        .search_project(request("next😀", Text), || false)
        .unwrap();
    assert!(!result.more);
    assert_eq!(result.hits.len(), 1);
    let hit = &result.hits[0];
    assert_eq!(hit.kind, "text");
    assert_eq!(hit.path, "tracked.txt");
    assert_eq!(hit.name, "中文🎲 Next😀");
    assert_eq!((hit.line, hit.column, hit.length), (2, 6, 6));
    assert_eq!(fs::read(repo.git_dir.join("index")).unwrap(), index);
}

#[test]
fn search_project_classes_and_symbols_include_initials_but_exclude_uses() {
    let (_temp, repo) = init();
    for (path, source) in [
        ("a.rs", "pub(crate) struct RustGit;\npub async fn read_git() {}\n"),
        ("b.tsx", "export type RepoGroup = {}\nexport const renderGraph = () => {}\n"),
        ("c.java", "public final class RemoteGroup {\n  private void readGlobal() {}\n  void f() {\n    return readGlobal();\n  }\n}\n"),
        ("d.py", "class RepoGraph:\n  async def run_git(): pass\n"),
        ("e.txt", "class RepoGraph"),
        ("f.ts", "  async renderGit(): Promise<void> {}\n  if (renderGit()) {}"),
    ] {
        fs::write(repo.root.join(path), source).unwrap();
    }
    let types = repo
        .search_project(request("RG", Classes), || false)
        .unwrap();
    assert_eq!(types.hits.len(), 4);
    assert!(types.hits.iter().all(|h| h.kind == "class"));
    let symbols = repo
        .search_project(request("rg", Symbols), || false)
        .unwrap();
    assert_eq!(
        symbols
            .hits
            .iter()
            .map(|h| h.name.as_str())
            .collect::<Vec<_>>(),
        [
            "RustGit",
            "read_git",
            "RepoGroup",
            "renderGraph",
            "RemoteGroup",
            "readGlobal",
            "RepoGraph",
            "run_git",
            "renderGit"
        ]
    );
    let method = &symbols.hits[5];
    assert_eq!((method.line, method.column, method.length), (2, 16, 10));
}

#[test]
fn search_project_text_options_caps_and_cancellation() {
    let (_temp, repo) = init();
    fs::write(repo.root.join("a.txt"), "V1 v15\nv12 v42\nv9\n").unwrap();
    let mut search = request(r"v\d", Text);
    search.match_case = true;
    search.whole_word = true;
    search.regex = true;
    let result = repo.search_project(search, || false).unwrap();
    assert_eq!(result.hits.len(), 1);
    assert_eq!(result.hits[0].line, 3);
    let invalid = ProjectSearch {
        regex: true,
        ..request("(", Text)
    };
    assert_eq!(
        repo.search_project(invalid, || false).unwrap_err(),
        "invalid_regex"
    );

    fs::write(repo.root.join("a.txt"), "example\n".repeat(300)).unwrap();
    fs::write(repo.root.join("b.js"), "export class Example {}\n").unwrap();
    let result = repo
        .search_project(request("example", All), || false)
        .unwrap();
    assert!(result.more);
    assert!(result.hits.len() <= 100);
    assert_eq!(result.hits[0].kind, "class");
    assert_eq!(result.hits[1].kind, "text");
    assert!(repo
        .search_project(request("example", All), || true)
        .unwrap()
        .hits
        .is_empty());
}

#[test]
fn project_search_observes_cancellation_inside_the_last_file() {
    let (_temp, repo) = init();
    let source = "class Widget {}\n".to_string() + &"// generated\n".repeat(4000);
    fs::write(repo.root.join("data.ts"), source).unwrap();
    let started = std::cell::Cell::new(false);
    let obsolete = repo
        .search_project(request("Widget", All), || started.replace(true))
        .unwrap();
    assert!(obsolete.hits.is_empty());
    assert!(!obsolete.more);
    let current = repo
        .search_project(request("Widget", All), || false)
        .unwrap();
    assert_eq!(current.hits.len(), 1);
    assert_eq!(current.hits[0].kind, "class");
}

#[test]
fn all_search_fills_both_categories_without_losing_the_first_overflow_line() {
    let (_temp, repo) = init();
    let source = (0..150)
        .map(|n| format!("export class Order{n} {{}}\n"))
        .collect::<String>();
    fs::write(repo.root.join("data.ts"), source).unwrap();
    let results = repo
        .search_project(request("Order", All), || false)
        .unwrap();
    assert!(results.more);
    assert_eq!(results.hits.len(), 100);
    for (index, hit) in results.hits.iter().enumerate() {
        assert_eq!(hit.line, index + 1);
        assert_eq!(hit.kind, if index < 50 { "class" } else { "text" });
    }
    let symbols = repo
        .search_project(request("Order", Symbols), || false)
        .unwrap();
    assert_eq!(symbols.hits.len(), 100);
    assert!(symbols.more && symbols.hits.iter().all(|h| h.kind == "class"));
}

#[test]
fn search_commits_includes_partial_authors_and_stops_an_obsolete_scan() {
    let (_temp, repo) = fixture();
    for title in ["Second", "Third"] {
        git(&repo.root, &["commit", "--allow-empty", "-m", title]);
    }
    let query = "gIT tE";
    let all = repo.search_commits(query.into(), || false).unwrap();
    assert_eq!(all.commits.len(), 3);
    let log = HistoryFilter {
        text: query.into(),
        ..Default::default()
    };
    assert!(repo
        .search_history(None, 0, &log)
        .unwrap()
        .commits
        .is_empty());

    let mut visited = 0;
    let stopped = repo
        .search_commits("Third".into(), || {
            visited += 1;
            visited == 2
        })
        .unwrap();
    assert_eq!(visited, 2);
    assert!(stopped.commits.is_empty());
    let found = repo.search_commits("正文".into(), || false).unwrap();
    assert_eq!(found.commits[0].title, "基础");
    assert_eq!(
        repo.search_commits(String::new(), || false)
            .unwrap()
            .commits,
        all.commits
    );
}
