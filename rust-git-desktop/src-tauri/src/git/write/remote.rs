use super::*;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Remote {
    pub base: Base,
    pub remote: String,
    pub target: String,
    pub tracking: String,
    #[serde(rename = "setUpstream")]
    pub set_upstream: bool,
    pub endpoint: String,
    pub previous: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PushReview {
    pub base: Base,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub through: Option<String>,
    pub remote: String,
    pub target: String,
    pub endpoint: String,
    pub previous: String,
    pub set_upstream: bool,
    pub tracking: String,
    pub commits: Vec<Commit>,
}

impl PushReview {
    pub fn basis(&self) -> Basis {
        Basis::Push {
            // Reconciliation checks the selected tip, not the later local HEAD.
            base: Base {
                branch: self.base.branch.clone(),
                oid: self.through.clone().or_else(|| self.base.oid.clone()),
            },
            remote: self.remote.clone(),
            target: self.target.clone(),
            previous: self.previous.clone(),
            // Keep URLs and credentials out of SQLite.
            endpoint: blake3::hash(self.endpoint.as_bytes()).to_hex().to_string(),
        }
    }
}

pub(in crate::git) fn endpoint_allowed(url: &str) -> bool {
    if url.is_empty()
        || url.len() > 4096
        || url.trim() != url
        || url.chars().any(char::is_control)
        || url.contains(['?', '#'])
        || url.starts_with('-')
    {
        return false;
    }
    if Path::new(url).is_absolute() {
        return true;
    }
    if url.contains(['\\', ' ']) {
        return false;
    }
    if let Some(rest) = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
        .or_else(|| url.strip_prefix("git://"))
        .or_else(|| url.strip_prefix("ssh://"))
    {
        let Some((authority, path)) = rest.split_once('/') else {
            return false;
        };
        let host = match authority.split_once('@') {
            Some((user, host))
                if url.starts_with("ssh://") && !user.is_empty() && !user.contains([':', '%']) =>
            {
                host
            }
            Some(_) => return false,
            None => authority,
        };
        return url::Url::parse(url).is_ok_and(|u| u.has_host())
            && !path.is_empty()
            && !host.is_empty()
            && !host.starts_with(['-', ':'])
            && !host.contains(['@', '%']);
    }
    url.strip_prefix("git@")
        .and_then(|s| s.split_once(':'))
        .is_some_and(|(host, path)| {
            !host.is_empty()
                && !host.starts_with('-')
                && !host.contains(['@', '/', '%'])
                && !path.is_empty()
                && !path.starts_with(':')
        })
}

pub(in crate::git) fn network(
    proxy: &crate::workspace::Proxy,
    url: &str,
    remote: Option<&str>,
    cmd: &mut Command,
) -> GitResult<String> {
    if url.starts_with("http://") || url.starts_with("https://") {
        // Apply to this Git process only. Never write a proxy to user or repository config.
        let route = if let Some(route) = proxy.route(url)? {
            route
        } else {
            let uri = url::Url::parse(url)
                .map_err(|_| "invalid_remote")?
                .to_string()
                .parse()
                .map_err(|_| "invalid_remote")?;
            hyper_util::client::proxy::matcher::Matcher::from_system()
                .intercept(&uri)
                .map(|p| p.uri().to_string())
                .unwrap_or_default()
        };
        let mut keys = vec!["http.proxy".to_owned(), format!("http.{url}.proxy")];
        if let Some(remote) = remote {
            keys.push(format!("remote.{remote}.proxy"));
        }
        cmd.env("GIT_CONFIG_COUNT", keys.len().to_string())
            .env("no_proxy", "")
            .env("NO_PROXY", "");
        for (i, key) in keys.iter().enumerate() {
            cmd.env(format!("GIT_CONFIG_KEY_{i}"), key)
                .env(format!("GIT_CONFIG_VALUE_{i}"), &route);
        }
    }
    let _slot = command::process_slot()?;
    #[cfg(windows)]
    {
        // Transport helpers (including SSH) inherit one invisible console.
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    // No interactive password prompt. Keep process output and wait time bounded.
    cmd.env("GIT_ALLOW_PROTOCOL", "file:http:https:ssh:git")
        .env("GCM_INTERACTIVE", "never")
        .env(
            "GIT_SSH_COMMAND",
            "ssh -o BatchMode=yes -o ConnectTimeout=15",
        );
    let mut child = command::launch(cmd)?;
    let mut stdout = child.stdout.take().ok_or("network")?;
    let reader = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let size = stdout.by_ref().take(65537).read_to_end(&mut bytes);
        (size, bytes)
    });
    let deadline = Instant::now() + Duration::from_secs(90);
    loop {
        if let Some(status) = child.try_wait().map_err(|_| "network")? {
            if !status.success() {
                return Err("network".into());
            }
            break;
        }
        if Instant::now() > deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err("network".into());
        }
        std::thread::sleep(Duration::from_millis(30));
    }
    let (size, bytes) = reader.join().map_err(|_| "network")?;
    if size.map_err(|_| "network")? > 65536 {
        return Err("network".into());
    }
    String::from_utf8(bytes).map_err(|_| "network".into())
}

impl Repository {
    fn endpoint(&self, remote: &str, push: bool) -> GitResult<String> {
        if remote.is_empty()
            || remote.starts_with('-')
            || remote == "."
            || remote.chars().any(char::is_control)
        {
            return Err("invalid_remote".into());
        }
        if push {
            let signed = output(
                self.git().args(["config", "--get", "push.gpgSign"]),
                64,
                true,
            )?;
            if !matches!(
                signed.trim().to_ascii_lowercase().as_str(),
                "" | "false" | "no" | "off" | "0"
            ) {
                return Err("signed_push".into());
            }
        }
        let result = if push {
            self.run(&["remote", "get-url", "--push", "--all", remote])?
        } else {
            self.run(&["remote", "get-url", "--all", remote])?
        };
        let url = result.trim_end_matches(['\r', '\n']);
        if !endpoint_allowed(url) {
            return Err("invalid_remote".into());
        }
        let mirror = output(
            self.git().args([
                "config",
                "--type=bool",
                "--get",
                &format!("remote.{remote}.mirror"),
            ]),
            16,
            true,
        )?;
        if mirror.trim() == "true" {
            return Err("invalid_remote".into());
        }
        Ok(url.to_string())
    }

    fn upstream(&self, push: bool) -> GitResult<Remote> {
        check_policy(&self.root, &self.common, true)?;
        let base = self.head()?;
        if !push && base.oid.is_none() {
            return Err("no_commits".into());
        }
        let branch = base.branch.as_deref().ok_or("detached")?;
        let name = format!("refs/heads/{branch}");
        let refs = self.run(&[
            "for-each-ref",
            "--format=%(refname)%00%(upstream)%00%(upstream:remotename)%00%(upstream:remoteref)",
            &name,
        ])?;
        let fields: Vec<_> = refs
            .lines()
            .find(|line| line.split('\0').next() == Some(name.as_str()))
            .unwrap_or("")
            .split('\0')
            .collect();
        let remotes = self.run(&["remote"])?;
        let fallback;
        let (upstream, remote, target, set_upstream) = match fields.as_slice() {
            [_, upstream, remote, target] if !upstream.is_empty() => {
                (*upstream, *remote, *target, false)
            }
            [_, "", "", ""] | [""] => {
                // Refuse to guess when tracking settings exist but cannot
                // be resolved, e.g. after the configured remote was removed.
                for key in ["remote", "merge"] {
                    if !output(
                        self.git()
                            .args(["config", "--get", &format!("branch.{branch}.{key}")]),
                        4096,
                        true,
                    )?
                    .is_empty()
                    {
                        return Err("no_upstream".into());
                    }
                }
                let names: Vec<_> = remotes.lines().collect();
                let remote = if names.contains(&"origin") {
                    "origin"
                } else if names.len() == 1 {
                    names[0]
                } else {
                    return Err("no_upstream".into());
                };
                fallback = format!("refs/remotes/{remote}/{branch}");
                (fallback.as_str(), remote, name.as_str(), true)
            }
            _ => return Err("no_upstream".into()),
        };
        if !upstream.starts_with(&format!("refs/remotes/{remote}/"))
            || !target.starts_with("refs/heads/")
        {
            return Err("no_upstream".into());
        }
        self.run(&["check-ref-format", target])?;
        self.run(&["check-ref-format", upstream])?;
        let endpoint = self.endpoint(remote, push)?;
        if !output(
            self.git().args(["symbolic-ref", "-q", upstream]),
            4096,
            true,
        )?
        .is_empty()
        {
            return Err("no_upstream".into());
        }
        let previous = output(
            self.git()
                .args(["rev-parse", "--verify", "--quiet", upstream]),
            128,
            true,
        )?;
        let previous = (!previous.is_empty()).then(|| previous.trim().to_owned());
        if previous.as_deref().is_some_and(|oid| !valid_oid(oid)) {
            return Err("invalid_ref".into());
        }
        Ok(Remote {
            base,
            remote: remote.to_owned(),
            target: target.to_owned(),
            tracking: upstream.to_owned(),
            set_upstream,
            endpoint,
            previous,
        })
    }

    pub fn review_push(&self) -> GitResult<PushReview> {
        self.preview_push(false, false)
    }
    pub fn preview_push(&self, planning: bool, amend: bool) -> GitResult<PushReview> {
        self.push_range(planning, amend, None)
    }
    pub fn push_range(
        &self,
        planning: bool,
        amend: bool,
        through: Option<&str>,
    ) -> GitResult<PushReview> {
        let Remote {
            base,
            remote,
            target,
            previous,
            tracking,
            set_upstream,
            endpoint,
        } = self.upstream(true)?;
        let previous = previous.unwrap_or_default();
        let mut commits = vec![];
        if let Some(tip) = base.oid.as_deref() {
            let oid = through.unwrap_or(tip);
            if oid != tip && !self.includes(tip, oid) {
                return Err("not_on_branch".into());
            }
            if !previous.is_empty() {
                if amend && previous == oid {
                    return Err("amend_published".into());
                }
                self.run(&["merge-base", "--is-ancestor", &previous, oid])
                    .map_err(|_| "diverged")?;
            }
            commits = self.outgoing(&previous, oid)?;
            if amend {
                commits.retain(|c| c.oid != oid)
            }
        } else if !planning || !previous.is_empty() {
            return Err("no_commits".into());
        }
        if !planning && commits.is_empty() {
            return Err("up_to_date".into());
        }
        Ok(PushReview {
            base,
            through: through.map(str::to_owned),
            remote,
            target,
            previous,
            commits,
            endpoint,
            tracking,
            set_upstream,
        })
    }

    // Called only after confirmation, including a separate confirmation for reconciliation.
    pub fn remote_oid(&self, basis: &Basis) -> GitResult<String> {
        let Basis::Push {
            remote,
            endpoint,
            target,
            ..
        } = basis
        else {
            return Err(FAILED.into());
        };
        check_policy(&self.root, &self.common, true)?;
        let url = self.endpoint(remote, true)?;
        if blake3::hash(url.as_bytes()).to_hex().as_str() != endpoint
            || !target.starts_with("refs/heads/")
        {
            return Err("remote_changed".into());
        }
        // An effective push URL may itself match a different insteadOf
        // rule when passed as a literal URL to ls-remote. Never probe that
        // second destination without the user's knowledge.
        let probe = self.run(&["ls-remote", "--get-url", "--", &url])?;
        if probe.trim_end_matches(['\r', '\n']) != url {
            return Err("remote_changed".into());
        }
        let text = network(
            &self.proxy,
            &url,
            None,
            self.git().args(["ls-remote", "--refs", "--", &url, target]),
        )?;
        if text.is_empty() {
            return Ok(String::new());
        }
        let (hash, reference) = text.trim_end().split_once('\t').ok_or("network")?;
        if reference != *target || !valid_oid(hash) {
            return Err("network".into());
        }
        Ok(hash.to_string())
    }

    pub fn verify_push(&self, review: &PushReview) -> GitResult<()> {
        let current = || self.push_range(false, false, review.through.as_deref());
        if &current()? != review
            || self.remote_oid(&review.basis())? != review.previous
            || &current()? != review
        {
            return Err("remote_changed".into());
        }
        Ok(())
    }

    pub fn push(&self, review: &PushReview) -> GitResult<()> {
        let oid = review
            .through
            .as_ref()
            .or(review.base.oid.as_ref())
            .ok_or("no_commits")?;
        let refspec = format!("{oid}:{}", review.target);
        network(
            &self.proxy,
            &review.endpoint,
            Some(&review.remote),
            self.git().args([
                "-c",
                "push.followTags=false",
                "-c",
                "push.autoSetupRemote=false",
                "-c",
                "push.pushOption=",
                "push",
                "--porcelain",
                "--no-follow-tags",
                "--recurse-submodules=no",
                "--",
                &review.remote,
                &refspec,
            ]),
        )?;
        Ok(())
    }

    // Run only after Git has reported successful publication. A tracking
    // error cannot turn an already-completed push back into a pending one.
    pub fn finish_tracking(&self, review: &PushReview) -> GitResult<()> {
        if !review.set_upstream {
            return Ok(());
        }
        let branch = review.base.branch.as_deref().ok_or("detached")?;
        let current = self.upstream(true)?;
        if !current.set_upstream
            || current.base != review.base
            || current.target != review.target
            || current.endpoint != review.endpoint
            || current.tracking != review.tracking
            || current.previous.as_ref() != review.through.as_ref().or(review.base.oid.as_ref())
        {
            return Err("upstream_not_set".into());
        }
        self.run(&[
            "branch",
            &format!("--set-upstream-to={}", review.tracking),
            "--",
            branch,
        ])
        .map_err(|_| "upstream_not_set")?;
        Ok(())
    }

    pub fn review_sync(&self, pull: bool) -> GitResult<Remote> {
        let remote = self.upstream(false)?;
        if pull {
            let snapshot = self.snapshot()?;
            if snapshot.base != remote.base {
                return Err("selection_changed".into());
            }
            if let Some(reason) = snapshot.blocked {
                return Err(reason);
            }
            if !snapshot.changes.is_empty() {
                return Err("dirty_pull".into());
            }
            if ["post-merge", "post-index-change"]
                .iter()
                .any(|name| self.common.join("hooks").join(name).exists())
            {
                return Err("hooks".into());
            }
        }
        Ok(remote)
    }

    pub fn sync(
        &self,
        reviewed: &Remote,
        pull: bool,
        on_fetch: impl FnOnce() -> GitResult<()>,
    ) -> GitResult<()> {
        if &self.review_sync(pull)? != reviewed {
            return Err("remote_changed".into());
        }
        // Only the reviewed upstream tracking ref may change. Ignore default
        // ref mappings, implicit tags, pruning and submodule recursion.
        let refspec = format!("{}:{}", reviewed.target, reviewed.tracking);
        network(
            &self.proxy,
            &reviewed.endpoint,
            Some(&reviewed.remote),
            self.git().args([
                "fetch",
                "--no-progress",
                "--no-tags",
                "--no-prune",
                "--no-prune-tags",
                "--no-write-fetch-head",
                "--no-auto-maintenance",
                "--no-recurse-submodules",
                "--refmap=",
                "--",
                &reviewed.remote,
                &refspec,
            ]),
        )?;
        on_fetch()?;
        if !pull {
            return Ok(());
        }
        let current = self.review_sync(true)?;
        let after_fetch = Remote {
            previous: current.previous.clone(),
            ..reviewed.clone()
        };
        if after_fetch != current {
            return Err("remote_changed".into());
        }
        let old = current.base.oid.as_deref().ok_or("no_commits")?;
        let new = current.previous.as_deref().ok_or("no_upstream")?;
        if self.run(&["merge-base", "--is-ancestor", new, old]).is_ok() {
            return Ok(());
        }
        self.run(&["merge-base", "--is-ancestor", old, new])
            .map_err(|_| "pull_diverged")?;
        self.check_checkout(Some(old), new)?;
        if self.head()? != current.base {
            return Err("selection_changed".into());
        }
        let branch = current.base.branch.as_deref().ok_or("detached")?;
        read(worktree_command(&self.root)?.args([
            "-c",
            &format!("branch.{branch}.mergeOptions="),
            "merge",
            "--ff-only",
            "--no-edit",
            "--no-autostash",
            "--no-overwrite-ignore",
            "--no-stat",
            "--quiet",
            "--",
            new,
        ]))
        .map_err(|_| "pull_failed")?;
        Ok(())
    }
}
