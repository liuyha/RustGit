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
