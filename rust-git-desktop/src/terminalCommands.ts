import type { Text } from './locale.ts'
import type { Session } from './workspace.ts'

export type GitQuery =
  | { kind: 'status'; short: boolean; branch: boolean }
  | { kind: 'diff'; format: 'patch' | 'stat' | 'names'; cached: boolean; path?: string }
  | { kind: 'branch'; scope: 'local' | 'remote' | 'all' }
  | { kind: 'log'; oneline: boolean; all: boolean; limit: number; reference?: string }
  | { kind: 'show'; reference: string }
  | { kind: 'tags' | 'remotes' }
  | { kind: 'resolve'; reference: string; short: boolean }

type Context = Pick<Session, 'workspace' | 'project' | 'snapshot'>
export type Action =
  | { kind: 'cd' | 'open' | 'read'; path: string }
  | { kind: 'text'; output: string; error?: boolean }
  | { kind: 'git'; query: GitQuery }
  | { kind: 'clear' | 'exit' }
  | { kind: 'switch'; name: string; create: boolean }

const commands = 'help echo pwd ls dir cd cat type open git clear cls exit'.split(' ')
const gitCommands = 'help status diff log show branch switch checkout tag remote rev-parse'.split(' ')
function words(text: string, partial = false) {
  const parts: string[] = []
  let word = '',
    quote = '',
    reading = false,
    offset = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (!quote && /\s/.test(c)) {
      if (reading) parts.push(word)
      reading = false
      word = ''
      offset = i + 1
      continue
    }
    reading = true
    if (!quote && (c === '"' || c === "'")) quote = c
    else if (c === quote) quote = ''
    else if (c === '\\' && (text[i + 1] === '"' || (!quote && text[i + 1] === ' '))) word += text[++i]
    else word += c
  }
  if (reading || partial) parts.push(word)
  return { parts, offset, quote }
}
export function resolvePath(cwd: string, raw: string): string | null {
  if (/^[a-z]:|^[/\\]{2}|[\0\r\n]/i.test(raw)) return null
  const parts = cwd && !/^[/\\]/.test(raw) ? cwd.split('/') : []
  for (const item of raw.replaceAll('\\', '/').split('/')) {
    if (!item || item === '.') continue
    if (item === '..') {
      if (!parts.length) return null
      parts.pop()
    } else if (item.toLowerCase() === '.git') return null
    else parts.push(item)
  }
  return parts.join('/')
}
function list(paths: string[], folder: string) {
  const prefix = folder ? folder + '/' : ''
  const entries = new Set<string>()
  for (const p of paths) {
    if (!p.startsWith(prefix)) continue
    const name = p.slice(prefix.length)
    const slash = name.indexOf('/')
    if (name) entries.add(slash < 0 ? name : name.slice(0, slash + 1))
  }
  return [...entries].sort(
    (a, b) => Number(b.endsWith('/')) - Number(a.endsWith('/')) || a.localeCompare(b),
  )
}

const gitHelp = [
  'git status [-sb]        git branch [-a|-r]        git tag        git remote',
  'git log [--oneline] [-n N|-3] [--all|<ref>]       git show [<ref>]',
  'git diff [--stat|--name-only] [--cached] [--] [<path>]',
  'git rev-parse [--short] <ref>    git rev-parse --abbrev-ref HEAD',
  'git switch [-c] <branch>         git checkout [-b] <branch>',
].join('\n')
function text(output: string, error = false): Action {
  return { kind: 'text', output, error }
}
function git(query: GitQuery): Action {
  return { kind: 'git', query }
}
function isRef(name: string) {
  return !!name && !name.startsWith('-') && !/[\s\0]/.test(name)
}

// A removed file and the source of a rename disappear from the browser,
// but both are still valid pathspecs for a read-only Git diff.
function diffPaths(s: Context) {
  const files = s.snapshot.changes.flatMap((c) => (c.original ? [c.original, c.path] : [c.path]))
  return [...s.project, ...files]
}

export function parseCommand(input: string, cwd: string, s: Context, t: Text): Action {
  const {
    parts: [cmd, ...args],
    quote,
  } = words(input)
  const badPath = () =>
    text(t('路径不存在或超出当前仓库。', 'Path not found or outside this repository.'), true)
  const usage = (str: string) => text(t('用法 ', 'Usage ') + str, true)
  if (quote) return text(t('引号未闭合。', 'Unclosed quote.'), true)
  if (!cmd) return text('')
  if (cmd === 'help' || cmd === '?')
    return text(
      [
        t(
          '只支持以下命令。分支操作需在窗口内确认。',
          'Supported commands. Confirm branch actions in the dialog.',
        ),
        'pwd    ls|dir [<path>]    cd [<dir>]    cat|type <file>    open <file>',
        'echo    clear|cls    exit    help|?    git help',
        gitHelp,
        t('使用提交面板提交和推送。', 'Use the Commit panel for commits and pushes.'),
      ].join('\n'),
    )
  if (cmd === 'echo') return text(args.join(' '))
  if ((cmd === 'cls' || cmd === 'clear') && !args.length) return { kind: 'clear' }
  if (cmd === 'exit' && !args.length) return { kind: 'exit' }
  if (cmd === 'pwd' && !args.length) {
    const root = s.workspace.root
    const slash = root.includes('\\') ? '\\' : '/'
    return text(cwd ? root.replace(/[\\/]$/, '') + slash + cwd.replaceAll('/', slash) : root)
  }
  if (['ls', 'dir', 'cd', 'cat', 'type', 'open'].includes(cmd)) {
    const read = ['cat', 'type', 'open'].includes(cmd)
    if (args.length > 1 || (read && !args[0])) return usage(cmd + ' <path>')
    const path = resolvePath(cwd, args[0] ?? (cmd === 'cd' ? '/' : '.'))
    if (path === null) return badPath()
    const file = s.project.includes(path)
    const entries = file ? [] : list(s.project, path)
    // The tree can start a terminal in an empty or ignored directory.
    const knownDirectory = !path || path === cwd || cwd.startsWith(path + '/')
    if (!file && !entries.length && !knownDirectory) return badPath()
    if (cmd === 'cd')
      return file ? text(t('该路径不是目录。', 'Expected a directory.'), true) : { kind: 'cd', path }
    if (!read) return text(file ? path : entries.join('  '))
    return file
      ? { kind: cmd === 'open' ? 'open' : 'read', path }
      : text(t('请选择文件。', 'Expected a file.'), true)
  }
  if (cmd !== 'git')
    return text(
      t('不支持此命令。输入 help 查看可用命令。', 'Unsupported command. Type help for commands.'),
      true,
    )
  const [action, ...params] = args
  if (!action || action === 'help' || action === '--help') return text(gitHelp)
  switch (action) {
    case 'status':
      if (
        params.some((a) => !['--short', '--porcelain', '--branch', '-sb', '-bs', '-s', '-b'].includes(a))
      )
        return usage('git status [-sb]')
      return git({
        kind: 'status',
        short: params.some((a) => ['--short', '--porcelain', '-s', '-sb', '-bs'].includes(a)),
        branch: params.some((a) => ['--branch', '-b', '-sb', '-bs'].includes(a)),
      })
    case 'tag':
      if (!params.length || (params.length === 1 && ['--list', '-l'].includes(params[0])))
        return git({ kind: 'tags' })
      return usage('git tag [-l]')
    case 'remote':
      return params.length ? usage('git remote') : git({ kind: 'remotes' })
    case 'branch': {
      const scope = params.filter((p) => p !== '--list' && p !== '-l')
      if (!scope.length) return git({ kind: 'branch', scope: 'local' })
      if (scope.length === 1 && ['-a', '--all', '-r', '--remotes'].includes(scope[0]))
        return git({ kind: 'branch', scope: ['-a', '--all'].includes(scope[0]) ? 'all' : 'remote' })
      return usage('git branch [-a|-r]')
    }
    case 'switch':
    case 'checkout': {
      const flag = action === 'switch' ? '-c' : '-b'
      const create = params[0] === flag
      const name = params[+create]
      if (params.length !== 1 + Number(create) || !isRef(name))
        return usage('git ' + action + ' [' + flag + '] <branch>')
      if (
        !create &&
        !s.snapshot.references.some(
          (r) => r.name === 'refs/heads/' + name || r.name === 'refs/remotes/' + name,
        )
      )
        return text(t('未找到分支。', 'Branch not found.'), true)
      return { kind: 'switch', create, name }
    }
    case 'diff': {
      let format: 'patch' | 'stat' | 'names' = 'patch',
        cached = false,
        flags = true,
        raw: string | undefined
      const help = () => usage('git diff [--name-only|--stat] [--cached] [--] [<path>]')
      for (const p of params) {
        if (flags && p === '--') {
          flags = false
          continue
        }
        if (flags && p.startsWith('-')) {
          if (p === '--cached' || p === '--staged') {
            cached = true
            continue
          }
          if (format !== 'patch') return help()
          if (p === '--stat') format = 'stat'
          else if (p === '--name-only') format = 'names'
          else return help()
        } else if (raw === undefined) raw = p
        else return help()
      }
      const path = raw === undefined ? '' : resolvePath(cwd, raw)
      if (path === null || (path && !diffPaths(s).some((f) => f === path || f.startsWith(path + '/'))))
        return badPath()
      return git({ kind: 'diff', format, cached, ...(path ? { path } : {}) })
    }
    case 'show': {
      const refs = params.filter((item) => item !== '--stat')
      if (refs.length > 1 || (refs.length && !isRef(refs[0]))) return usage('git show [<ref>]')
      return git({ kind: 'show', reference: refs[0] ?? 'HEAD' })
    }
    case 'rev-parse': {
      if (params.length === 1 && params[0] === '--show-toplevel') return text(s.workspace.root)
      if (params.length === 2 && params[0] === '--abbrev-ref' && params[1] === 'HEAD')
        return text(s.snapshot.base.branch ?? 'HEAD')
      const short = params[0] === '--short'
      const reference = params[+short]
      if (params.length !== 1 + Number(short) || !isRef(reference))
        return usage('git rev-parse [--short] <ref>')
      return git({ kind: 'resolve', reference, short })
    }
    case 'log': {
      let oneline = false,
        all = false,
        limit = 20,
        reference: string | undefined
      const help = () => usage('git log [--oneline] [-n N|-3] [--all|<ref>]  (1–500)')
      for (let i = 0; i < params.length; i++) {
        const a = params[i]
        if (a === '--oneline') oneline = true
        else if (a === '--all') all = true
        else if (a === '-n' || /^-(?:n)?\d+$/.test(a) || /^--max-count=\d+$/.test(a)) {
          const num = a === '-n' ? params[++i] : a.replace(/^(?:--max-count=|-n?)/, '')
          if (!/^\d+$/.test(num) || +num < 1 || +num > 500) return help()
          limit = +num
        } else if (!reference && isRef(a)) reference = a
        else return help()
      }
      if (all && reference) return help()
      return git({ kind: 'log', all, oneline, limit, reference })
    }
    default:
      return text(
        t(
          '不支持此 Git 命令。输入 git help 查看可用命令。',
          'Unsupported Git command. Type git help for commands.',
        ),
        true,
      )
  }
}

export function completion(input: string, cwd: string, s: Context) {
  const { parts, offset } = words(input, true)
  const needle = parts.pop() ?? ''
  const [cmd, action] = parts
  let options: string[] = []
  const refs = s.snapshot.references
  if (!parts.length) options = commands
  else if (cmd === 'git' && !action) options = gitCommands
  else if (cmd === 'git' && ['switch', 'checkout', 'log', 'rev-parse', 'show'].includes(action)) {
    const branches = action === 'switch' || action === 'checkout'
    options = refs
      .filter((r) => !branches || !r.name.startsWith('refs/tags/'))
      .map((r) => r.name.replace(/^refs\/(?:remotes|heads|tags)\//, ''))
    if (!branches) options.push('HEAD')
    if (action === 'log') options.push('--oneline', '--all', '-n')
    if (action === 'rev-parse') options.push('--short', '--show-toplevel', '--abbrev-ref')
    if (branches) options.push(action === 'switch' ? '-c' : '-b')
  } else if (cmd === 'git' && action === 'branch') options = ['-a', '-r', '--list']
  else if (cmd === 'git' && action === 'status') options = ['-sb', '--short', '--branch']
  else if (
    ['cd', 'cat', 'type', 'dir', 'ls', 'open'].includes(cmd) ||
    (cmd === 'git' && action === 'diff')
  ) {
    const prefix = needle.slice(0, Math.max(needle.lastIndexOf('/'), needle.lastIndexOf('\\')) + 1)
    const path = resolvePath(cwd, prefix)
    if (path !== null)
      options = list(cmd === 'git' ? diffPaths(s) : s.project, path)
        .filter((n) => cmd !== 'cd' || n.endsWith('/'))
        .map((n) => prefix + n)
    if (cmd === 'git' && !prefix) options.push('--stat', '--name-only', '--cached')
  }
  const matches = [
    ...new Set(options.filter((o) => o.toLowerCase().startsWith(needle.toLowerCase()))),
  ].slice(0, 100)
  return matches.map((value) => ({
    label: value,
    input:
      input.slice(0, offset) + (/[\s"']/.test(value) ? '"' + value.replaceAll('"', '\\"') + '"' : value),
  }))
}

type Entry = { prompt: string; input: string; output: string; error?: boolean }
export type TerminalTab = {
  id: string
  number: number
  cwd: string
  input: string
  history: string[]
  entries: Entry[]
  cursor: number
  scratch: string
  busy: boolean
  matches: ReturnType<typeof completion>
}
export type TerminalState = { active: string; tabs: TerminalTab[]; next: number }
export function newTerminal(state?: TerminalState, cwd = ''): TerminalState {
  const id = crypto.randomUUID()
  const number = state?.next ?? 1
  const tab: TerminalTab = {
    id,
    number,
    cwd,
    entries: [],
    input: '',
    history: [],
    cursor: 0,
    scratch: '',
    busy: false,
    matches: [],
  }
  return { active: id, tabs: [...(state?.tabs ?? []), tab], next: number + 1 }
}

export function historyInput(tab: TerminalTab, delta: 1 | -1) {
  const cursor = Math.max(0, Math.min(tab.history.length, tab.cursor + delta))
  const scratch = tab.cursor ? tab.scratch : tab.input
  return { cursor, scratch, input: tab.history[tab.history.length - cursor] ?? scratch, matches: [] }
}
export function record(tab: TerminalTab, entry: Entry, remember = true): Partial<TerminalTab> {
  const history =
    !remember || !entry.input || tab.history.at(-1) === entry.input
      ? tab.history
      : [...tab.history, entry.input].slice(-200)
  return {
    history,
    entries: [...tab.entries, entry].slice(-100),
    input: '',
    cursor: 0,
    scratch: '',
    matches: [],
    busy: false,
  }
}
