use super::*;
use regex::{Regex, RegexBuilder};
use std::{
    collections::BTreeSet,
    io::{BufRead, BufReader},
};

#[derive(Default, serde::Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct HistoryFilter {
    pub text: String,
    pub match_case: bool,
    pub regex: bool,
    pub author: String,
    pub directory: String,
    pub since: Option<i64>,
    pub until: Option<i64>,
    pub ascending: bool,
    pub anchor: Option<String>,
}

#[derive(Serialize, Default)]
pub struct Facets {
    pub authors: BTreeSet<String>,
    pub directories: BTreeSet<String>,
}

impl HistoryFilter {
    fn pattern(&self) -> GitResult<Option<Regex>> {
        if self.text.is_empty() {
            return Ok(None);
        }
        if self.text.len() > 4096 {
            return Err("tooLarge".into());
        }
        let pat = if self.regex {
            self.text.clone()
        } else {
            regex::escape(&self.text)
        };
        RegexBuilder::new(&pat)
            .case_insensitive(!self.match_case)
            .size_limit(2 * 1024 * 1024)
            .build()
            .map(Some)
            .map_err(|_| "invalid_regex".into())
    }
    fn matches(
        &self,
        c: &Commit,
        pattern: Option<&Regex>,
        dirs: &BTreeSet<String>,
        search_author: bool,
    ) -> bool {
        (self.author.is_empty() || self.author == c.author)
            && self.since.is_none_or(|time| c.timestamp >= time)
            && self.until.is_none_or(|time| c.timestamp < time)
            && (self.directory.is_empty() || dirs.contains(&self.directory))
            && pattern.is_none_or(|p| {
                p.is_match(&c.title)
                    || p.is_match(&c.body)
                    || p.is_match(&c.oid)
                    || search_author && p.is_match(&c.author)
            })
    }
}

// A NUL before each header separates it from zero or more --name-only
// fields. Never split on newlines: Git file names and commit bodies may
// contain them. Bound each field as well as the returned page.
fn field(reader: &mut impl BufRead) -> GitResult<Option<String>> {
    let mut bytes = vec![];
    let count = reader
        .take(FILE_LIMIT as u64 + 1)
        .read_until(0, &mut bytes)
        .map_err(|_| FAILED)?;
    if count == 0 {
        return Ok(None);
    }
    if count > FILE_LIMIT {
        return Err("tooLarge".into());
    }
    if bytes.pop() != Some(0) {
        return Err(FAILED.into());
    }
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|_| "invalidEncoding".into())
}
fn record(reader: &mut impl BufRead) -> GitResult<Commit> {
    let mut next = || field(reader)?.ok_or_else(|| FAILED.to_string());
    let oid = next()?;
    let parents: Vec<_> = next()?
        .split_ascii_whitespace()
        .map(str::to_owned)
        .collect();
    if !valid_oid(&oid) || parents.iter().any(|p| !valid_oid(p)) {
        return Err(FAILED.into());
    }
    Ok(Commit {
        oid,
        parents,
        author: next()?,
        timestamp: next()?.parse().map_err(|_| FAILED)?,
        title: next()?,
        body: next()?.trim_end().to_string(),
    })
}

impl Repository {
    fn scan_history(
        &self,
        reference: Option<&str>,
        paths: bool,
        ascending: bool,
        mut visit: impl FnMut(Commit, &BTreeSet<String>) -> GitResult<bool>,
    ) -> GitResult<()> {
        let mut cmd = self.log();
        cmd.arg("--format=%x00%H%x00%P%x00%an%x00%at%x00%s%x00%b");
        if ascending {
            cmd.arg("--reverse");
        }
        if paths {
            cmd.args(["--name-only", "--diff-merges=first-parent", "--no-renames"]);
        }
        if !self.scope(&mut cmd, reference)? {
            return Ok(());
        }
        let _slot = command::process_slot()?;
        let mut child = command::launch(cmd.arg("--"))?;
        let mut reader = BufReader::new(child.stdout.take().expect("piped stdout"));
        let scan = (|| -> GitResult<bool> {
            let mut marker = field(&mut reader)?;
            while let Some(start) = marker {
                if !start.is_empty() {
                    return Err(FAILED.into());
                }
                let commit = record(&mut reader)?;
                let mut dirs = BTreeSet::new();
                let mut first = true;
                loop {
                    marker = field(&mut reader)?;
                    let Some(file) = marker.as_deref().filter(|f| !f.is_empty()) else {
                        break;
                    };
                    let path = if first {
                        file.strip_prefix('\n').unwrap_or(file)
                    } else {
                        file
                    };
                    first = false;
                    dirs.insert(path.rsplit_once('/').map_or("/", |(dir, _)| dir).to_owned());
                    if dirs.len() > 100_000 {
                        return Err("tooLarge".into());
                    }
                }
                if !visit(commit, &dirs)? {
                    return Ok(false);
                }
            }
            Ok(true)
        })();
        drop(reader);
        if !matches!(scan, Ok(true)) {
            let _ = child.kill();
        }
        let status = child.wait().map_err(|_| FAILED)?;
        if scan? && !status.success() {
            return Err(FAILED.into());
        }
        Ok(())
    }
    // A branch may be hundreds of commits behind other visible refs. Walk only
    // object IDs until the requested row, then read just the page containing it.
    fn anchor_page(&self, oid: &str) -> GitResult<Option<usize>> {
        if !valid_oid(oid) {
            return Err("invalid_ref".into());
        }
        let mut cmd = self.log();
        cmd.arg("--format=%H").arg(format!("--skip={PAGE}"));
        self.scope(&mut cmd, None)?;
        let _slot = command::process_slot()?;
        let mut child = command::launch(cmd.arg("--"))?;
        let mut reader = BufReader::new(child.stdout.take().expect("piped stdout"));
        let found = (|| -> GitResult<Option<usize>> {
            let mut row = PAGE;
            while let Some(value) = field(&mut reader)? {
                if value == oid {
                    return Ok(Some(row / PAGE * PAGE));
                }
                row += 1;
            }
            Ok(None)
        })();
        drop(reader);
        if !matches!(found, Ok(None)) {
            let _ = child.kill();
        }
        let status = child.wait().map_err(|_| FAILED)?;
        if matches!(found, Ok(None)) && !status.success() {
            return Err(FAILED.into());
        }
        found
    }
    pub fn search_history(
        &self,
        reference: Option<&str>,
        offset: usize,
        filter: &HistoryFilter,
    ) -> GitResult<History> {
        self.filtered_history(reference, offset, filter, false, || false)
    }

    pub fn search_commits(
        &self,
        query: String,
        cancelled: impl FnMut() -> bool,
    ) -> GitResult<History> {
        let filter = HistoryFilter {
            text: query,
            ..Default::default()
        };
        self.filtered_history(None, 0, &filter, true, cancelled)
    }

    fn filtered_history(
        &self,
        reference: Option<&str>,
        mut offset: usize,
        filter: &HistoryFilter,
        search_author: bool,
        mut cancelled: impl FnMut() -> bool,
    ) -> GitResult<History> {
        let pattern = filter.pattern()?;
        if !filter.ascending
            && pattern.is_none()
            && filter.since.is_none()
            && filter.until.is_none()
            && filter.author.is_empty()
            && filter.directory.is_empty()
        {
            let page = self.history(reference, offset)?;
            if offset == 0 && reference.is_none() && page.more {
                if let Some(oid) = &filter.anchor {
                    if !page.commits.iter().any(|c| c.oid == *oid) {
                        if let Some(position) = self.anchor_page(oid)? {
                            return self.history(None, position);
                        }
                    }
                }
            }
            return Ok(page);
        }
        let mut result = History {
            commits: vec![],
            more: false,
            offset,
            previous: None,
        };
        let mut bytes = 0;
        self.scan_history(
            reference,
            !filter.directory.is_empty(),
            filter.ascending,
            |c, dirs| {
                if cancelled() {
                    // Stop the Git child through scan_history's normal early exit.
                    result.commits.clear();
                    return Ok(false);
                }
                if !filter.matches(&c, pattern.as_ref(), dirs, search_author) {
                    return Ok(true);
                }
                if offset > 0 {
                    offset -= 1;
                    return Ok(true);
                }
                if result.commits.len() == PAGE {
                    result.more = true;
                    return Ok(false);
                }
                bytes += c.title.len() + c.body.len() + c.author.len();
                if bytes > 16 * 1024 * 1024 {
                    return Err("tooLarge".into());
                }
                result.commits.push(c);
                Ok(true)
            },
        )?;
        Ok(result)
    }
    pub fn facets(&self, reference: Option<&str>) -> GitResult<Facets> {
        let mut all = Facets::default();
        self.scan_history(reference, true, false, |c, dirs| {
            all.authors.insert(c.author);
            all.directories.extend(dirs.iter().cloned());
            if all.authors.len() + all.directories.len() > 100_000 {
                return Err("tooLarge".into());
            }
            Ok(true)
        })?;
        Ok(all)
    }
}
