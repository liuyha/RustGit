use super::*;
use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum SearchMode {
    All,
    Classes,
    Symbols,
    Text,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProjectSearch {
    pub query: String,
    pub mode: SearchMode,
    pub match_case: bool,
    pub whole_word: bool,
    pub regex: bool,
}

#[derive(Debug, Serialize, Default)]
pub struct ProjectResults {
    pub hits: Vec<ProjectHit>,
    pub more: bool,
}

#[derive(Debug, Serialize)]
pub struct ProjectHit {
    pub kind: &'static str,
    pub name: String,
    pub path: String,
    pub line: usize,
    pub column: usize,
    pub length: usize,
}

// Single-line declarations only. Capture 1 is a type, the others a value or callable.
fn declarations(path: &str) -> Option<&'static Regex> {
    static RUST: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?x) ^\s* (?:pub(?:\([^)]+\))?\s+)? (?:(?:async|unsafe|const)\s+)*
            (?:(?:struct|enum|trait|union|type)\s+(\w+) | (?:fn|const|static|mod)\s+(\w+))",
        )
        .unwrap()
    });
    static JS: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?x) ^\s* (?:(?:export|default|declare|public|private|protected|abstract|async|static|override)\s+)*
            (?: (?:class|interface|enum|type)\s+([\w$]+)
              | (?:function\s*\*?\s+|(?:const|let|var)\s+)([\w$]+)
              | (?:if|for|while|switch|catch)\b
              | ([\w$]+)\s*\([^;{}]*\)\s*(?::[^;{}]+)?\s*\{ )",
        )
        .unwrap()
    });
    static PYTHON: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\s*(?:class\s+(\w+)|(?:async\s+)?def\s+(\w+))").unwrap());
    static JAVA: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?x) ^\s* (?:(?:public|private|protected|final|static|abstract|sealed|synchronized|default)\s+)*
            (?: (?:class|record|interface|enum)\s+([\w$]+)
              | (?:return|throw|new|import|package|yield)\b
              | [\w.$]+(?:<[^;{}]+>)?(?:\[\])*\s+([\w$]+)\s*(?:\(|;|=) )",
        )
        .unwrap()
    });
    match path.rsplit_once('.')?.1 {
        "rs" => Some(&RUST),
        "ts" | "tsx" | "js" | "jsx" | "mjs" | "cjs" | "mts" | "cts" | "vue" => Some(&JS),
        "py" | "pyi" => Some(&PYTHON),
        "java" => Some(&JAVA),
        _ => None,
    }
}

impl Repository {
    pub fn search_project(
        &self,
        request: ProjectSearch,
        cancelled: impl Fn() -> bool,
    ) -> GitResult<ProjectResults> {
        let ProjectSearch {
            query,
            mode,
            match_case,
            whole_word,
            regex,
        } = request;
        if query.is_empty() {
            return Ok(ProjectResults::default());
        }
        if query.len() > 4096 {
            return Err("tooLarge".into());
        }
        let mut pattern = if regex {
            query.clone()
        } else {
            regex::escape(&query)
        };
        if whole_word {
            pattern = format!(r"\b(?:{pattern})\b");
        }
        let pattern = RegexBuilder::new(&pattern)
            .case_insensitive(!match_case)
            .size_limit(2 * 1024 * 1024)
            .build()
            .map_err(|_| "invalid_regex")?;
        let initials = !regex
            && !whole_word
            && !match_case
            && query.len() > 1
            && query.bytes().all(|b| b.is_ascii_alphabetic());
        let matches_name = |name: &str| {
            pattern.is_match(name)
                || initials && {
                    let mut boundary = true;
                    let mut letters = name.chars().filter(|c| {
                        let first = boundary || c.is_uppercase();
                        boundary = *c == '_';
                        first && !boundary
                    });
                    query
                        .chars()
                        .all(|q| letters.next().is_some_and(|c| c.eq_ignore_ascii_case(&q)))
                }
        };

        // Keep room for declarations even if a common word occurs in many files.
        let limit = if mode == SearchMode::All { 50 } else { 100 };
        let mut hits = Vec::new();
        let mut text = Vec::new();
        let mut symbols = mode != SearchMode::Text;
        let mut lines = matches!(mode, SearchMode::All | SearchMode::Text);
        let mut more = false;
        for path in self.project()? {
            if cancelled() {
                return Ok(ProjectResults::default());
            }
            if !symbols && !lines {
                break;
            }
            let mut syntax = if symbols { declarations(&path) } else { None };
            if !lines && syntax.is_none() {
                continue;
            }
            // project() checks Git membership once for the scan. bytes() enforces
            // the same file size and symlink boundaries as the source viewer.
            let Ok(Some(bytes)) = self.bytes(&path) else {
                continue;
            };
            if bytes.contains(&0) {
                continue;
            }
            let Ok(source) = std::str::from_utf8(&bytes) else {
                continue;
            };
            if !regex && (!initials || syntax.is_none()) && !pattern.is_match(source) {
                continue;
            }
            for (index, line) in source.lines().enumerate() {
                // A generated source file can span tens of thousands of lines.
                // Don't make a newer query wait for the next file boundary.
                if index > 0 && index % 512 == 0 && cancelled() {
                    return Ok(ProjectResults::default());
                }
                let declaration = syntax.and_then(|re| re.captures(line)).and_then(|c| {
                    if let Some(name) = c.get(1) {
                        Some(("class", name))
                    } else if mode != SearchMode::Classes {
                        c.get(2).or_else(|| c.get(3)).map(|name| ("symbol", name))
                    } else {
                        None
                    }
                });
                let mut symbol = declaration.filter(|(_, name)| matches_name(name.as_str()));
                if symbol.is_some() && hits.len() == limit {
                    more = true;
                    symbols = false;
                    syntax = None;
                    if !lines {
                        break;
                    }
                    // Continue literal text search in this file, just as for later files.
                    symbol = None;
                }
                let (kind, found, list) = if let Some((kind, name)) = symbol {
                    (kind, name, &mut hits)
                } else if lines {
                    let Some(found) = pattern.find(line) else {
                        continue;
                    };
                    if text.len() == limit {
                        more = true;
                        lines = false;
                        if syntax.is_none() {
                            break;
                        }
                        continue;
                    }
                    ("text", found, &mut text)
                } else {
                    continue;
                };
                let before = &line[..found.start()];
                let label = if kind == "text" {
                    let start = before.char_indices().rev().nth(59).map_or(0, |(i, _)| i);
                    line[start..].trim()
                } else {
                    found.as_str()
                };
                list.push(ProjectHit {
                    kind,
                    name: label.chars().take(180).collect(),
                    path: path.clone(),
                    line: index + 1,
                    column: before.encode_utf16().count() + 1,
                    length: found.as_str().encode_utf16().count(),
                });
            }
        }
        hits.extend(text);
        Ok(ProjectResults { hits, more })
    }
}
