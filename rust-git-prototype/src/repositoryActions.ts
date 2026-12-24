import { getText, type Locale } from './locale.ts'
import { makeRepo, type Repo } from './model.ts'

type RepositoryRequest =
  | { action: 'open-repo'; directory: string; path: string }
  | { action: 'new-repo'; directory: string; name: string; branch: string }
  | { action: 'clone'; directory: string; name: string; address: string }

export type RepositoryAction = RepositoryRequest['action']

export function isValidBranchName(name: string) {
  return (
    !!name &&
    name !== 'HEAD' &&
    name !== '@' &&
    !name.startsWith('origin/') &&
    !(name in Object.prototype) &&
    !/[\s~^:?*\[\\\x00-\x1f\x7f]|\.\.|\/\/|^[-/.]|\/\.|[./]$|\.lock(?:\/|$)|@\{/.test(name)
  )
}

function validSegment(name: string) {
  return !!name && !/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name)
}

function normalize(path: string) {
  const slashes = path.trim().replaceAll('\\', '/')
  const prefix = slashes.startsWith('//') ? '/' : ''
  return prefix + slashes.replace(/\/+/g, '/')
}

export function isValidDirectory(directory: string) {
  const path = normalize(directory)
  const root = path.match(/^(?:[a-z]:\/|\/\/|\/)/i)?.[0]
  if (!root) return false
  const rest = path.slice(root.length).replace(/\/$/, '')
  if (root === '//' && !rest.includes('/')) return false
  return !rest || rest.split('/').every(validSegment)
}

export function repositoryPath(directory: string, name: string) {
  const path = normalize(directory).replace(/\/$/, '') + '/' + name.trim()
  return path.startsWith('/') && !path.startsWith('//') ? path : path.replaceAll('/', '\\')
}

// Only parse the address for the local preview. Never contact or store the remote.
export function cloneSource(address: string) {
  const value = address.trim()
  if (/[\s\\?#]/.test(value)) return
  const source = value.replace(/^git@([^/:]+):(.+)$/, 'ssh://git@$1/$2')
  if (!/^(https?|ssh|git):\/\/[^/]/i.test(source)) return
  try {
    const url = new URL(source)
    if (url.password || (url.username && url.protocol !== 'ssh:')) return
    const leaf = url.pathname.replace(/\/$/, '').split('/').at(-1)!
    const name = decodeURIComponent(leaf).replace(/\.git$/i, '')
    if (validSegment(name)) return { name, host: url.hostname }
  } catch {
    return
  }
}

export function cloneName(address: string) {
  return cloneSource(address)?.name ?? ''
}

export function resolveRepository(
  repos: Repo[],
  request: RepositoryRequest,
  locale: Locale = 'zh',
): { repo: Repo } | { error: string } {
  const t = getText(locale)
  const opening = request.action === 'open-repo'
  const input = opening ? normalize(request.path).replace(/\/$/, '') : request.name.trim()
  const absolute = opening && input.includes('/')
  const name = absolute ? input.split('/').at(-1)! : input
  const directory = absolute ? input.slice(0, -name.length) : request.directory
  if (request.action === 'clone' && !cloneName(request.address)) {
    return {
      error: t(
        '请填写有效的 Git 地址，不要包含密码或令牌。',
        'Enter a valid Git URL without a password or token.',
      ),
    }
  }
  if (!validSegment(name)) {
    return {
      error: opening
        ? t('请输入完整的仓库路径或仓库名称。', 'Enter a full repository path or a repository name.')
        : t(
            '请填写有效的仓库名称，不要包含路径分隔符。',
            'Enter a valid repository name without path separators.',
          ),
    }
  }
  if (!isValidDirectory(directory))
    return {
      error: t(
        '请使用绝对路径，例如 D:\\Projects 或 /Users/me/Projects。',
        'Use an absolute path such as D:\\Projects or /Users/me/Projects.',
      ),
    }
  const path = repositoryPath(directory, name)
  const existing = repos.find(
    (repo) => normalize(repo.path).toLowerCase() === normalize(path).toLowerCase(),
  )
  if (existing) {
    return opening
      ? { repo: existing }
      : {
          error: t(
            '目标位置已有仓库，请更改名称或父目录。',
            'A repository already exists here. Change the name or parent directory.',
          ),
        }
  }

  if (opening && /[\\/]$/.test(request.path.trim())) {
    return {
      error: t('请输入完整的仓库路径或仓库名称。', 'Enter a full repository path or a repository name.'),
    }
  }
  if (request.action === 'new-repo') {
    const branch = request.branch.trim()
    if (!isValidBranchName(branch))
      return { error: t('请输入有效的初始分支名。', 'Enter a valid initial branch name.') }
    return { repo: makeRepo(path, '#387cb4', undefined, branch) }
  }
  const repo = makeRepo(path, '#387cb4')
  if (request.action === 'clone') {
    repo.changes = []
    repo.checked = []
  }
  return { repo }
}
