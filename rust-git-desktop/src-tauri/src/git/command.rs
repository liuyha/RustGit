use super::GitResult;
use std::{
    env,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Condvar, Mutex},
};

const METADATA_LIMIT: usize = 16 * 1024 * 1024;

// Multiple views may refresh at once. Bound the number of live children,
// independently of per-repository write locks. A burst of hidden consoles
// on Windows can cause failures before Git reaches its entry point.
static RUNNING: Mutex<usize> = Mutex::new(0);
static AVAILABLE: Condvar = Condvar::new();
const PROCESS_LIMIT: usize = if cfg!(windows) { 2 } else { 4 };

pub(super) struct ProcessSlot;

pub(super) fn process_slot() -> GitResult<ProcessSlot> {
    let count = RUNNING.lock().map_err(|_| "state_busy")?;
    let mut count = AVAILABLE
        .wait_while(count, |n| *n >= PROCESS_LIMIT)
        .map_err(|_| "state_busy")?;
    *count += 1;
    Ok(ProcessSlot)
}

impl Drop for ProcessSlot {
    fn drop(&mut self) {
        if let Ok(mut count) = RUNNING.lock() {
            *count -= 1;
            AVAILABLE.notify_one();
        }
    }
}

// Git for Windows puts a launcher in cmd/. Its own CreateProcess failure
// returns 1, the same value as Git's "no matching config/ref". Invoke the
// native Git in that installation, with its helper directories on child PATH.
fn resolve_git() -> (PathBuf, Option<std::ffi::OsString>) {
    let git = crate::executable("git").unwrap_or_default();
    #[cfg(windows)]
    if let Some(root) = git.parent().and_then(Path::parent) {
        let tools = root.join("usr/bin");
        if tools.join("sh.exe").is_file() {
            for arch in ["ucrt64", "mingw64", "mingw32", "clangarm64"] {
                let bin = root.join(arch).join("bin");
                let native = bin.join("git.exe");
                if native.is_file() && root.join(arch).join("libexec/git-core").is_dir() {
                    let path = env::var_os("PATH").unwrap_or_default();
                    let dirs = [bin, tools.clone()]
                        .into_iter()
                        .chain(env::split_paths(&path));
                    if let Ok(path) = env::join_paths(dirs) {
                        return (native, Some(path));
                    }
                }
            }
        }
    }
    (git, None)
}

pub(super) fn system_git() -> Command {
    static SYSTEM_GIT: std::sync::OnceLock<(PathBuf, Option<std::ffi::OsString>)> =
        std::sync::OnceLock::new();
    let (git, path) = SYSTEM_GIT.get_or_init(resolve_git);
    let mut cmd = Command::new(git);
    if let Some(path) = path {
        cmd.env("PATH", path);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Built-in Git commands use only our redirected streams. Do not
        // allocate a hidden console host for every short-lived query.
        cmd.creation_flags(0x00000008); // DETACHED_PROCESS
    }
    // e.g. an inherited GIT_DIR or GIT_INDEX_FILE could silently select a
    // different worktree from the one displayed in the desktop window.
    for (key, _) in env::vars_os() {
        if key
            .to_string_lossy()
            .to_ascii_uppercase()
            .starts_with("GIT_")
        {
            cmd.env_remove(key);
        }
    }
    cmd
}

fn base(root: &Path) -> Command {
    let mut cmd = system_git();
    #[cfg(any(test, all(debug_assertions, feature = "e2e")))]
    if cfg!(test) || env::var_os("RUSTGIT_TEST_HOME").is_some() {
        cmd.env("GIT_CONFIG_NOSYSTEM", "1").env(
            "GIT_CONFIG_GLOBAL",
            if cfg!(windows) { "NUL" } else { "/dev/null" },
        );
    }
    cmd.env("GIT_ALLOW_PROTOCOL", "")
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_NO_REPLACE_OBJECTS", "1")
        .env("GIT_TERMINAL_PROMPT", "0")
        .arg("-C")
        .arg(root)
        .args([
            "--no-pager",
            "--no-optional-locks",
            "--literal-pathspecs",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "core.untrackedCache=false",
            "-c",
            "core.quotePath=false",
            "-c",
            "color.ui=false",
            "-c",
            "submodule.recurse=false",
        ])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(Stdio::piped());
    cmd
}

pub(super) fn command(root: &Path) -> Command {
    let mut cmd = base(root);
    cmd.args(["-c", "core.hooksPath=/dev/null"]);
    cmd
}

// Do not execute repository-defined programs or silently skip mandatory hooks.
// Repositories using those policies remain available for inspection.
pub(super) fn check_policy(root: &Path, common: &Path, push: bool) -> GitResult<()> {
    let config = output(
        base(root).args([
            "config",
            "--null",
            "--name-only",
            "--show-scope",
            "--includes",
            "--get-regexp",
            r"^(core\.(hookspath|sshcommand|gitproxy|askpass)|hook\..*|credential(\..*)?\.helper|remote\..*\.(receivepack|uploadpack|vcs))$",
        ]),
        METADATA_LIMIT,
        true,
    )?;
    let hooks = common.join("hooks");
    let names: &[&str] = if push {
        &["pre-push", "reference-transaction"]
    } else {
        &[
            "pre-commit",
            "prepare-commit-msg",
            "commit-msg",
            "post-commit",
            "reference-transaction",
            "post-index-change",
        ]
    };
    // Only read names and scopes. A user's global credential manager is
    // supported, but a repository cannot choose an executable for the app.
    let mut keys = config.split_terminator('\0');
    while let Some(scope) = keys.next() {
        let key = keys.next().ok_or("gitFailed")?;
        let hook = key == "core.hookspath" || key.starts_with("hook.");
        let program = key == "core.sshcommand"
            || key.starts_with("remote.")
            || matches!(scope, "local" | "worktree");
        if hook || push && program {
            return Err("hooks".into());
        }
    }
    if names.iter().any(|name| hooks.join(name).exists()) {
        return Err("hooks".into());
    }
    if !push
        && output(
            base(root).args(["config", "--type=bool", "--get", "commit.gpgsign"]),
            16,
            true,
        )?
        .trim()
            == "true"
    {
        return Err("signing".into());
    }
    Ok(())
}
// Status and worktree diffs may otherwise run arbitrary clean filters, even
// with --no-ext-diff and --no-textconv. Override only the driver commands
// and their "required" flags for this invocation, never the user's config.
pub(super) fn worktree_command(root: &Path) -> GitResult<Command> {
    let keys = output(
        command(root).args([
            "config",
            "--null",
            "--name-only",
            "--get-regexp",
            r"^filter\..*\.(clean|smudge|process|required)$",
        ]),
        METADATA_LIMIT,
        true, // git config --get-regexp exits with 1 if no keys match.
    )?;
    let mut cmd = command(root);
    for key in keys.split_terminator('\0') {
        if key.contains(['=', '\n', '\r']) {
            return Err("gitFailed".into());
        }
        let value = if key.ends_with(".required") {
            "false"
        } else {
            ""
        };
        cmd.arg("-c").arg(format!("{key}={value}"));
    }
    Ok(cmd)
}

pub(super) fn read(cmd: &mut Command) -> GitResult<String> {
    output(cmd, METADATA_LIMIT, false)
}

pub(super) fn launch(cmd: &mut Command) -> GitResult<std::process::Child> {
    if cmd.get_program().is_empty() {
        return Err("gitUnavailable".into());
    }
    // On Windows, a short-lived access/sharing violation can prevent
    // CreateProcess from starting a child. Never retry an operation once
    // a child exists: its effects might already have reached the repository.
    for attempt in 0..=2 {
        match cmd.spawn() {
            Ok(child) => return Ok(child),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Err("gitUnavailable".into())
            }
            Err(e)
                if cfg!(windows)
                    && attempt < 2
                    && matches!(e.raw_os_error(), Some(5 | 8 | 32 | 1450)) =>
            {
                std::thread::sleep(std::time::Duration::from_millis(40 << attempt));
            }
            Err(_) => return Err("git_startup".into()),
        }
    }
    Err("git_startup".into())
}

// Bound stdout while the process is running, including for unexpectedly
// large patches. Always reap the child, including on read/limit failures.
pub(super) fn output(cmd: &mut Command, limit: usize, allow_one: bool) -> GitResult<String> {
    let _slot = process_slot()?;
    let mut child = launch(cmd)?;
    let mut bytes = Vec::new();
    let result = child
        .stdout
        .take()
        .expect("piped stdout")
        .take(limit as u64 + 1)
        .read_to_end(&mut bytes);
    if result.is_err() || bytes.len() > limit {
        let _ = child.kill();
    }
    let status = child.wait().map_err(|_| "gitFailed")?;
    result.map_err(|_| "gitFailed")?;
    if bytes.len() > limit {
        return Err("tooLarge".into());
    }
    if !status.success() && !(allow_one && status.code() == Some(1)) {
        if cfg!(windows) && status.code() == Some(0xC0000142u32 as i32) {
            return Err("git_startup".into());
        }
        return Err("gitFailed".into());
    }
    String::from_utf8(bytes).map_err(|_| "invalidEncoding".into())
}
