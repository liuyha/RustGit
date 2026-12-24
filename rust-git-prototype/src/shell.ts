import { headOf, historyFrom, refsOf, type Change, type Commit, type Repo } from './model.ts'
import { fileText, projectPaths, readDiff } from './projectFiles.ts'
import { getText, type Locale, type Text } from './locale.ts'

export type ShellResult = {
  output: string
  error?: boolean
  cwd?: string
  clear?: boolean
  close?: boolean
  open?: string
  checkout?: string
  createBranch?: string
}

const gitHelp = (t: Text) =>
  [
    'git status [-sb]           git branch [-a]         git tag',
    t(
      'git log [--oneline] [-n N] [引用]                  git show [引用]',
      'git log [--oneline] [-n N] [ref]                   git show [ref]',
    ),
    t(
      'git diff [--stat] [路径]   git rev-parse [--short] HEAD',
      'git diff [--stat] [path]   git rev-parse [--short] HEAD',
    ),
    t(
      'git switch [-c] <分支>     git checkout [-b] <分支>',
      'git switch [-c] <branch>   git checkout [-b] <branch>',
    ),
  ].join('\n')
const help = (t: Text) =>
  [
    t('RustGit 演示终端 · 仅操作当前仓库', 'RustGit demo terminal · Current repository only'),
    t(
      'pwd    ls [路径]    cd <目录>   cat <文件>    open <文件>',
      'pwd    ls [path]    cd <dir>    cat <file>    open <file>',
    ),
    t(
      'echo   clear        exit        按 Tab 补全，按 ↑ ↓ 浏览历史命令',
      'echo   clear        exit         Tab to complete, ↑ ↓ for history',
    ),
    gitHelp(t),
  ].join('\n')
const commands = 'help pwd ls dir cd cat type open echo clear cls exit git'.split(' ')
const gitCommands = 'status branch log show diff switch checkout rev-parse tag remote help'.split(' ')
const text = (output: string): ShellResult => ({ output })
const fail = (output: string): ShellResult => ({ output, error: true })
const usage = (t: Text, syntax: string) => fail(t('用法：', 'Usage: ') + syntax)
const slash = (s: string) => s.replaceAll('\\', '/')

// Work exclusively with the prototype's paths, including Windows-style inputs.
function resolve(repo: Repo, cwd: string, target: string) {
  let path = slash(target)
  const root = slash(repo.path)
  if (path.toLowerCase() === root.toLowerCase()) path = '/'
  if (path.toLowerCase().startsWith(root.toLowerCase() + '/')) path = path.slice(root.length)
  if (/^[a-z]:/i.test(path)) return null
  const parts = path.startsWith('/') || /^~(?:\/|$)/.test(path) ? [] : cwd.split('/').filter(Boolean)
  for (const part of path.split('/')) {
    if (!part || part === '.' || part === '~') continue
    if (part === '..') {
      if (!parts.pop()) return null
    } else parts.push(part)
  }
  const key = parts.join('/').toLowerCase()
  if (!key) return ''
  const match = projectPaths(repo).find(
    (f) => f.toLowerCase() === key || f.toLowerCase().startsWith(key + '/'),
  )
  return match?.slice(0, key.length) ?? null
}

function entries(repo: Repo, dir: string) {
  const prefix = dir ? dir + '/' : ''
  const names = new Set<string>()
  for (const path of projectPaths(repo)) {
    if (!path.startsWith(prefix)) continue
    const [name, child] = path.slice(prefix.length).split('/')
    names.add(name + (child ? '/' : ''))
  }
  return [...names].sort()
}

function files(repo: Repo, cwd: string, cmd: string, args: string[], t: Text): ShellResult {
  const list = cmd === 'ls' || cmd === 'dir'
  if (list && /^-(a|l|la|al)$/.test(args[0])) args.shift()
  if (args.length > 1 || (!args.length && !list && cmd !== 'cd'))
    return usage(t, cmd + t(' <路径>', ' <path>'))
  const path = resolve(repo, cwd, args[0] ?? (list ? '.' : '/'))
  if (path === null)
    return fail(t('在当前仓库中找不到路径：', 'Path not found in this repository: ') + args[0])
  const isFile = projectPaths(repo).includes(path)
  if (list) return text(isFile ? path : entries(repo, path).join('  '))
  if (cmd === 'cd')
    return isFile ? fail(t('该路径不是目录：', 'Not a directory: ') + path) : { output: '', cwd: path }
  if (!isFile) return fail(t('请指定文件：', 'Expected a file: ') + args[0])
  return cmd === 'open' ? { output: '', open: path } : text(fileText(repo, path))
}

function status(repo: Repo, args: string[], t: Text) {
  if (args.some((a) => !['--short', '--branch', '--porcelain', '-s', '-b', '-sb', '-bs'].includes(a)))
    return usage(t, 'git status [-sb]')
  const { branch, changes } = repo
  const ahead = repo.outgoing[branch] || 0
  const upstream = Object.hasOwn(repo.remotes, branch) ? 'origin/' + branch : ''
  const short = args.some((a) => a === '--porcelain' || a === '--short' || /^-[bs]*s/.test(a))
  if (short) {
    const lines = changes.map((f) => (f.status === '?' ? '??' : ' ' + f.status) + ' ' + f.path)
    if (args.some((a) => a === '--branch' || /^-[bs]*b/.test(a))) {
      lines.unshift(
        '## ' + branch + (upstream ? '...' + upstream : '') + (ahead ? ' [ahead ' + ahead + ']' : ''),
      )
    }
    return text(lines.join('\n'))
  }
  const output = [t('当前分支：', 'On branch ') + branch]
  if (upstream)
    output.push(
      ahead
        ? t(
            `当前分支比 ${upstream} 领先 ${ahead} 条提交。`,
            `Your branch is ahead of '${upstream}' by ${ahead} commit${ahead === 1 ? '' : 's'}.`,
          )
        : t(`当前分支已与 ${upstream} 同步。`, `Your branch is up to date with '${upstream}'.`),
    )
  const labels = {
    M: t('已修改：', 'modified:   '),
    A: t('新文件：', 'new file:   '),
    D: t('已删除：', 'deleted:    '),
    '?': '',
  }
  for (const untracked of [false, true]) {
    const group = changes.filter((f) => (f.status === '?') === untracked)
    if (group.length)
      output.push(
        '',
        untracked
          ? t('未跟踪文件：', 'Untracked files:')
          : t('尚未暂存的变更：', 'Changes not staged for commit:'),
        ...group.map((f) => '  ' + labels[f.status] + f.path),
      )
  }
  if (!changes.length)
    output.push(t('没有要提交的内容，工作区干净。', 'nothing to commit, working tree clean'))
  return text(output.join('\n'))
}

function branch(repo: Repo, cmd: string, args: string[], t: Text) {
  const [option, name] = args
  if (cmd === 'branch') {
    if (args.length > 1) return usage(t, 'git branch [-a|-r|--show-current]')
    if (option === '--show-current') return text(repo.branch)
    if (args.length && !['-a', '--all', '-r', '--remotes'].includes(option))
      return usage(t, 'git branch [-a|-r|--show-current]')
    const remoteOnly = option === '-r' || option === '--remotes'
    const local = Object.keys(repo.heads).map((b) => (b === repo.branch ? '* ' : '  ') + b)
    const remotes = Object.keys(repo.remotes).map(
      (b) => (remoteOnly ? '  ' : '  remotes/') + 'origin/' + b,
    )
    return text((remoteOnly ? remotes : option ? local.concat(remotes) : local).join('\n'))
  }
  const createFlag = cmd === 'checkout' ? '-b' : '-c'
  if (option === createFlag && args.length === 2) {
    if (
      !name ||
      name === 'HEAD' ||
      name.startsWith('origin/') ||
      /[\s~^:?*\[\\]|\.\.|\/\/|^[-/.]|\/\.|[./]$|\.lock(?:\/|$)|@\{/.test(name)
    )
      return fail(t('分支名称无效：', 'Invalid branch name: ') + name)
    if (name in repo.heads || name in repo.tags)
      return fail(t('分支或标签已存在：', 'Branch or tag already exists: ') + name)
    return {
      createBranch: name,
      output: t(`已切换到新分支 ${name}`, `Switched to a new branch '${name}'`),
    }
  }
  if (args.length !== 1 || option.startsWith('-'))
    return usage(t, `git ${cmd} [${createFlag}] ` + t('<分支>', '<branch>'))
  const local = option.replace(/^origin\//, '')
  const output = t(`已切换到分支 ${local}`, `Switched to branch '${local}'`)
  if (!option.startsWith('origin/') && Object.hasOwn(repo.heads, option)) {
    if (option === repo.branch) return text(t(`已在分支 ${local} 上`, `Already on '${local}'`))
    return { checkout: option, output }
  }
  if (Object.hasOwn(repo.remotes, local)) return { checkout: 'origin/' + local, output }
  return fail(t('未知分支：', 'Unknown branch: ') + option)
}

function revision(repo: Repo, ref = 'HEAD') {
  const refs = refsOf(repo)
  const tip = ref === 'HEAD' ? headOf(repo).hash : Object.hasOwn(refs, ref) ? refs[ref] : ref
  const hits = repo.history.filter((c) => c.hash.startsWith(tip))
  return hits.length === 1 ? hits[0] : undefined
}
function heading(c: Commit, t: Text) {
  return [
    t('提交 ', 'commit ') + c.hash,
    t('作者：', 'Author: ') + c.author,
    t('日期：', 'Date:   ') + c.date.replace('T', ' '),
    '',
    '    ' + c.message + (c.body ? '\n    ' + c.body : ''),
  ].join('\n')
}

function log(repo: Repo, args: string[], t: Text) {
  let limit = repo.history.length
  let ref: string | undefined
  const oneline = args.includes('--oneline')
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (['--oneline', '--all', '--decorate'].includes(arg)) continue
    const count = arg.match(/^-(?:n?|-max-count=)(\d+)$/)
    if (arg === '-n' || count) {
      const n = count ? count[1] : args[++i]
      if (!/^\d+$/.test(n)) return usage(t, t('git log [-n <数量>]', 'git log [-n <count>]'))
      limit = Number(n)
    } else if (arg.startsWith('-') || ref !== undefined)
      return usage(t, 'git log [--oneline] [-n N] ' + t('[引用]', '[ref]'))
    else ref = arg
  }
  const tip = revision(repo, ref)
  if (!tip) return fail(t('未知版本：', 'Unknown revision: ') + ref)
  const history = args.includes('--all') ? repo.history : historyFrom(repo.history, tip.hash)
  const refs = Object.entries(refsOf(repo))
  const lines = history.slice(0, limit).map((c) => {
    if (!oneline) return heading(c, t)
    const labels = refs
      .filter(([, hash]) => hash === c.hash)
      .map(([key]) => (key === repo.branch ? 'HEAD -> ' + key : key))
    return c.hash + (labels.length ? ' (' + labels.join(', ') + ')' : '') + ' ' + c.message
  })
  return text(lines.join(oneline ? '\n' : '\n\n'))
}

function stats(changes: Change[], t: Text) {
  if (!changes.length) return ''
  const width = Math.max(...changes.map((f) => f.path.length))
  let added = 0,
    removed = 0
  const rows = changes.map((f) => {
    added += f.added
    removed += f.removed
    return ` ${f.path.padEnd(width)} | +${f.added} -${f.removed}`
  })
  rows.push(
    t(
      ` ${changes.length} 个文件有变更，新增 ${added} 行(+)，删除 ${removed} 行(-)`,
      ` ${changes.length} file${changes.length === 1 ? '' : 's'} changed, ${added} insertions(+), ${removed} deletions(-)`,
    ),
  )
  return rows.join('\n')
}

function diff(repo: Repo, cwd: string, args: string[], t: Text) {
  const paths = args.filter((a) => !['--stat', '--name-only', '--', 'HEAD'].includes(a))
  if (paths.length > 1 || paths[0]?.startsWith('-'))
    return usage(t, 'git diff [--stat|--name-only] ' + t('[路径]', '[path]'))
  const path = paths.length ? resolve(repo, cwd, paths[0]) : ''
  if (path === null) return fail(t('未知路径：', 'Unknown path: ') + paths[0])
  const tracked = repo.changes.filter(
    (f) => f.status !== '?' && (!path || f.path === path || f.path.startsWith(path + '/')),
  )
  if (args.includes('--stat')) return text(stats(tracked, t))
  if (args.includes('--name-only')) return text(tracked.map((f) => f.path).join('\n'))
  return text(
    tracked
      .map((f) => {
        const { lines, before, after } = readDiff(f.path, f.status)
        return [
          `diff --git a/${f.path} b/${f.path}`,
          `--- a/${f.path}`,
          `+++ b/${f.path}`,
          `@@ -1,${before} +1,${after} @@`,
          ...lines.map((line) => (line.mark || ' ') + line.text),
        ].join('\n')
      })
      .join('\n'),
  )
}

function git(repo: Repo, cwd: string, [cmd, ...args]: string[], t: Text): ShellResult {
  switch (cmd) {
    case undefined:
    case 'help':
    case '--help':
      return text(gitHelp(t))
    case 'status':
      return status(repo, args, t)
    case 'branch':
    case 'switch':
    case 'checkout':
      return branch(repo, cmd, args, t)
    case 'log':
      return log(repo, args, t)
    case 'diff':
      return diff(repo, cwd, args, t)
    case 'tag':
      if (!args.length || args[0] === '-l') return text(Object.keys(repo.tags).join('\n'))
      break
    case 'remote':
      if (!args.length) return text(Object.keys(repo.remotes).length ? 'origin' : '')
      break
    case 'show': {
      const refs = args.filter((a) => a !== '--stat')
      if (refs.length > 1) return usage(t, 'git show [--stat] ' + t('[引用]', '[ref]'))
      const c = revision(repo, refs[0])
      if (!c) return fail(t('未知版本：', 'Unknown revision: ') + args.join(' '))
      return text(heading(c, t) + '\n\n' + stats(c.files, t))
    }
    case 'rev-parse': {
      if (args[0] === '--show-toplevel') return text(repo.path)
      if (args[0] === '--abbrev-ref' && args[1] === 'HEAD') return text(repo.branch)
      const ref = args[0] === '--short' ? args[1] : args[0]
      const c = revision(repo, ref)
      return c ? text(c.hash) : fail(t('未知版本：', 'Unknown revision: ') + ref)
    }
  }
  return fail(
    t(
      `演示终端不支持 git ${cmd}。输入 git help 查看可用命令。`,
      `Unsupported demo command: git ${cmd}. Type git help for commands.`,
    ),
  )
}

export function runCommand(repo: Repo, cwd: string, command: string, locale: Locale = 'zh'): ShellResult {
  const t = getText(locale)
  const parts: string[] = command.match(/"[^"]*"|'[^']*'|[^\s'"]+|['"]/g) ?? []
  if (parts.includes('"') || parts.includes("'")) return fail(t('引号未闭合。', 'Unclosed quote.'))
  if (!parts[0]) return text('')
  const cmd = parts[0].toLowerCase()
  const args = parts.slice(1).map((s) => (/^['"]/.test(s) ? s.slice(1, -1) : s))
  switch (cmd) {
    case 'help':
    case '?':
      return text(help(t))
    case 'cls':
    case 'clear':
      return { output: '', clear: true }
    case 'exit':
      return { output: '', close: true }
    case 'echo':
      return text(args.join(' '))
    case 'pwd':
      return text(
        repo.path +
          (cwd ? (repo.path.includes('\\') ? '\\' + cwd.replaceAll('/', '\\') : '/' + cwd) : ''),
      )
    case 'git':
      return git(repo, cwd, args, t)
    case 'ls':
    case 'dir':
    case 'cd':
    case 'open':
    case 'type':
    case 'cat':
      return files(repo, cwd, cmd, args, t)
    default:
      return fail(
        t(
          `找不到命令 ${parts[0]}。输入 help 查看可用命令。`,
          `Command not found: ${parts[0]}. Type help for available commands.`,
        ),
      )
  }
}

export function completeCommand(repo: Repo, cwd: string, command: string): string[] {
  const words = command.trimStart().split(/\s+/)
  const partial = words.pop() ?? ''
  const stem = command.slice(0, command.length - partial.length)
  const key = words.join(' ').toLowerCase()
  let options: string[]
  switch (key) {
    case '':
      options = commands
      break
    case 'git':
      options = gitCommands
      break
    case 'git branch':
      options = ['-a', '-r', '--show-current']
      break
    case 'git status':
      options = ['--short', '--branch', '-sb']
      break
    case 'git switch':
    case 'git checkout':
      options = Object.keys(repo.heads).concat(Object.keys(repo.remotes).map((b) => 'origin/' + b))
      break
    case 'git show':
    case 'git log':
    case 'git rev-parse':
      options = ['HEAD', ...Object.keys(refsOf(repo))]
      if (key === 'git log') options.push('--oneline', '--all', '-n ')
      if (key === 'git rev-parse') options.push('--short', '--show-toplevel', '--abbrev-ref HEAD')
      break
    case 'ls':
    case 'cd':
    case 'open':
    case 'type':
    case 'dir':
    case 'cat':
    case 'git diff': {
      const dir = partial.slice(0, Math.max(partial.lastIndexOf('/'), partial.lastIndexOf('\\')) + 1)
      const path = resolve(repo, cwd, dir)
      if (path === null) return []
      options = entries(repo, path)
        .filter((p) => key !== 'cd' || p.endsWith('/'))
        .map((p) => dir + p)
      if (key === 'git diff') options.push('--stat', '--name-only')
      break
    }
    default:
      return []
  }
  return options.filter((v) => v.toLowerCase().startsWith(partial.toLowerCase())).map((v) => stem + v)
}
