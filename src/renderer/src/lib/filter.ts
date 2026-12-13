import type { BookmarkItem, FolderNode, SmartView, SourceInfo, ViewState } from '@shared/types'

export const EMPTY_VIEW: ViewState = {
  smart: 'all',
  sourceIds: [],
  folderKey: null,
  tag: null,
  query: '',
  sort: 'default',
  groupByFolder: false,
  pinnedOnly: false,
  collectionId: null
}

export function flattenFolders(nodes: FolderNode[]): FolderNode[] {
  const result: FolderNode[] = []
  const walk = (list: FolderNode[]): void => {
    for (const node of list) {
      result.push(node)
      walk(node.children)
    }
  }
  walk(nodes)
  return result
}

export function findFolder(nodes: FolderNode[], key: string | null): FolderNode | null {
  if (!key) return null
  return flattenFolders(nodes).find((node) => node.key === key) ?? null
}

export function viewKey(view: ViewState): string {
  if (view.query) return `query:${view.smart}`
  const parts = [`smart:${view.smart}`]
  if (view.folderKey) parts.push(`folder:${view.folderKey}`)
  if (view.tag) parts.push(`tag:${view.tag}`)
  if (view.collectionId) parts.push(`collection:${view.collectionId}`)
  if (view.sourceIds.length > 0) parts.push(`src:${[...view.sourceIds].sort().join(',')}`)
  return parts.join('|')
}

function timeValue(iso: string | null): number {
  if (!iso) return 0
  const parsed = Date.parse(iso)
  return Number.isFinite(parsed) ? parsed : 0
}

export function isRecent(iso: string | null, days = 30): boolean {
  const time = timeValue(iso)
  if (!time) return false
  return Date.now() - time <= days * 24 * 60 * 60 * 1000
}

function entryMatchesFolder(item: BookmarkItem, folder: FolderNode): boolean {
  const target = folder.path.join('\u0001')
  return item.entries.some((entry) => {
    if (entry.sourceId !== folder.sourceId) return false
    const path = entry.folderPath.join('\u0001')
    return path === target || path.startsWith(`${target}\u0001`)
  })
}

function searchBlob(item: BookmarkItem): string {
  const folders = item.entries.map((entry) => `${entry.sourceLabel} ${entry.folderPath.join(' ')}`).join(' ')
  return [
    item.title,
    item.url,
    item.domain,
    folders,
    item.local.tags.join(' '),
    item.local.note,
    item.local.ai?.category ?? '',
    item.local.ai?.summary ?? ''
  ]
    .join(' ')
    .toLowerCase()
}

export function queryTokens(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
}

export function baseFilter(
  items: BookmarkItem[],
  view: ViewState,
  folder: FolderNode | null,
  collectionKeys?: Set<string> | null
): BookmarkItem[] {
  const tokens = queryTokens(view.query)
  return items.filter((item) => {
    if (view.sourceIds.length > 0 && !item.sourceIds.some((id) => view.sourceIds.includes(id))) return false
    if (folder && !entryMatchesFolder(item, folder)) return false
    if (view.tag && !item.local.tags.includes(view.tag)) return false
    if (view.pinnedOnly && !item.local.pinned) return false
    if (view.collectionId && collectionKeys && !collectionKeys.has(item.key)) return false
    if (tokens.length > 0) {
      const blob = searchBlob(item)
      if (!tokens.every((token) => blob.includes(token))) return false
    }
    return true
  })
}

export function smartFilter(
  items: BookmarkItem[],
  smart: SmartView,
  duplicateKeys: Set<string>,
  health: Record<string, { status: string }>
): BookmarkItem[] {
  if (smart === 'hidden') return items.filter((item) => item.local.hidden)
  const visible = items.filter((item) => !item.local.hidden)
  switch (smart) {
    case 'all':
      return visible
    case 'recent-added':
      return visible.filter((item) => isRecent(item.addedAt))
    case 'recent-opened':
      return visible.filter((item) => isRecent(item.local.lastOpenedAt))
    case 'frequent':
      return visible.filter((item) => item.local.openCount > 0)
    case 'untagged':
      return visible.filter((item) => item.local.tags.length === 0 && !item.local.ai?.applied)
    case 'pinned':
      return visible.filter((item) => item.local.pinned)
    case 'ai-suggested':
      return visible.filter((item) => item.local.ai && !item.local.ai.applied)
    case 'duplicates':
      return visible.filter((item) => duplicateKeys.has(item.key))
    case 'broken':
      return visible.filter((item) => {
        const status = health[item.key]?.status
        return status === 'dead' || status === 'unreachable'
      })
    default:
      return visible
  }
}

export function filterItems(
  items: BookmarkItem[],
  view: ViewState,
  folder: FolderNode | null,
  duplicateKeys: Set<string>,
  health: Record<string, { status: string }>,
  collectionKeys?: Set<string> | null
): BookmarkItem[] {
  return smartFilter(baseFilter(items, view, folder, collectionKeys), view.smart, duplicateKeys, health)
}

const collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' })

export function sortItems(items: BookmarkItem[], view: ViewState, orders: Record<string, string[]>): BookmarkItem[] {
  const order = view.sort === 'custom' ? orders[viewKey(view)] ?? orders['smart:all'] ?? [] : []
  const orderIndex = new Map(order.map((key, index) => [key, index]))
  const baseIndex = new Map(items.map((item, index) => [item.key, index]))
  const indexed = [...items]
  indexed.sort((a, b) => {
    if (a.local.pinned !== b.local.pinned) return a.local.pinned ? -1 : 1
    switch (view.sort) {
      case 'recent-added':
        return timeValue(b.addedAt) - timeValue(a.addedAt)
      case 'recent-opened':
        return timeValue(b.local.lastOpenedAt) - timeValue(a.local.lastOpenedAt)
      case 'frequent':
        return b.local.openCount - a.local.openCount
      case 'title':
        return collator.compare(a.title, b.title)
      case 'custom': {
        const ai = orderIndex.get(a.key)
        const bi = orderIndex.get(b.key)
        if (ai !== undefined && bi !== undefined) return ai - bi
        if (ai !== undefined) return -1
        if (bi !== undefined) return 1
        return (baseIndex.get(a.key) ?? 0) - (baseIndex.get(b.key) ?? 0)
      }
      case 'default':
      default:
        return (baseIndex.get(a.key) ?? 0) - (baseIndex.get(b.key) ?? 0)
    }
  })
  return indexed
}

export interface ItemGroup {
  key: string
  label: string
  items: BookmarkItem[]
}

export function groupItems(items: BookmarkItem[], groupByFolder: boolean): ItemGroup[] {
  if (!groupByFolder) return [{ key: 'all', label: '', items }]
  const groups = new Map<string, ItemGroup>()
  for (const item of items) {
    const primary = item.entries[0]
    const label = primary ? `${primary.sourceLabel} · ${primary.folderPath.join(' / ')}` : '未分类'
    const key = primary ? `${primary.sourceId}|${primary.folderPath.join('\u0001')}` : 'unknown'
    const group = groups.get(key) ?? { key, label, items: [] }
    group.items.push(item)
    groups.set(key, group)
  }
  return [...groups.values()]
}

export function computeSmartCounts(
  items: BookmarkItem[],
  duplicateKeys: Set<string>,
  health: Record<string, { status: string }>
): Record<SmartView, number> {
  const views: SmartView[] = [
    'all',
    'recent-added',
    'recent-opened',
    'frequent',
    'untagged',
    'pinned',
    'ai-suggested',
    'duplicates',
    'broken',
    'hidden'
  ]
  const counts = {} as Record<SmartView, number>
  for (const view of views) {
    counts[view] = smartFilter(items, view, duplicateKeys, health).length
  }
  return counts
}

export function computeTagCounts(items: BookmarkItem[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>()
  for (const item of items) {
    if (item.local.hidden) continue
    for (const tag of item.local.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || collator.compare(a.tag, b.tag))
}

export function sourceMapOf(sources: SourceInfo[]): Map<string, SourceInfo> {
  return new Map(sources.map((source) => [source.id, source]))
}

export function allTagsOf(items: BookmarkItem[]): string[] {
  return computeTagCounts(items).map((entry) => entry.tag)
}
