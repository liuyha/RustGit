import type { Reference } from './workspace.ts'

export const branchGroups = ['refs/heads/', 'refs/remotes/', 'refs/tags/'] as const

export type BranchNode = {
  name: string
  ref: string
  upstream?: string
  count: number
  children: Map<string, BranchNode>
}

export function branchTree(references: Reference[], query = '', includeTags = false): BranchNode[] {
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
    if (root.count) roots.push(root)
  }
  return roots
}
