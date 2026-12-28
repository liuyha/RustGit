import { filename, type Reference, type RepositoryGroup } from './workspace.ts'

export const branchGroups = ['refs/heads/', 'refs/remotes/', 'refs/tags/'] as const

export type BranchNode = {
  name: string
  ref: string
  upstream?: string
  count: number
  children: Map<string, BranchNode>
}

export function branchTree(
  references: Reference[],
  query = '',
  includeTags = false,
  showEmpty = false,
): BranchNode[] {
  const term = query.trim().toLowerCase()
  const roots: BranchNode[] = []
  for (const prefix of branchGroups) {
    const tags = prefix === 'refs/tags/'
    if (tags && !includeTags) continue
    const root: BranchNode = { name: prefix.split('/')[1], ref: prefix, count: 0, children: new Map() }
    for (const { name: ref, upstream } of references) {
      if (!ref.startsWith(prefix)) continue
      const path = ref.slice(prefix.length)
      if (term && !path.toLowerCase().includes(term)) continue
      const parts = tags ? [path] : path.split('/')
      let parent = root
      root.count++
      for (const [i, name] of parts.entries()) {
        let node = parent.children.get(name)
        if (!node) {
          const key = i === parts.length - 1 ? ref : parent.ref + name + '/'
          node = { name, ref: key, count: 0, children: new Map() }
          if (key === ref && upstream) node.upstream = upstream
          parent.children.set(name, node)
        }
        node.count++
        parent = node
      }
    }
    if (root.count || (showEmpty && !term)) roots.push(root)
  }
  return roots
}

type BranchRow = {
  key: string
  depth: number
  parent: number
  open?: boolean
  repository?: RepositoryGroup
  node?: BranchNode
}

export function branchRows(
  references: Reference[],
  query: string,
  includeTags: boolean,
  closed: Set<string>,
  repositories?: RepositoryGroup[],
) {
  const rows: BranchRow[] = []
  function visit(node: BranchNode, depth: number, parent: number, repository?: RepositoryGroup) {
    const key = repository ? repository.root + '\0' + node.ref : node.ref
    const open = node.children.size ? !closed.has(key) : undefined
    const index = rows.length
    rows.push({ node, key, depth, parent, open, repository })
    if (open) node.children.forEach((child) => visit(child, depth + 1, index, repository))
  }
  if (!repositories) {
    branchTree(references, query, includeTags).forEach((group) => visit(group, 0, -1))
    return rows
  }
  const term = query.trim().toLowerCase()
  for (const repository of repositories) {
    const { root, path, snapshot } = repository
    const match = (path || filename(root)).toLowerCase().includes(term)
    const open = !closed.has(root)
    const groups = open || !match ? branchTree(snapshot.references, match ? '' : query, false, true) : []
    if (!match && !groups.length) continue
    const index = rows.length
    rows.push({ key: root, depth: 0, parent: -1, open, repository })
    if (open) groups.forEach((group) => visit(group, 1, index, repository))
  }
  return rows
}
