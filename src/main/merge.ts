import type { BookmarkEntryRef, BookmarkItem, FolderNode, LocalItemMeta, SnapshotStats, SourceInfo } from '@shared/types'
import type { RawEntry } from './sources/types'
import { canonicalizeUrl, duplicateNormalizedUrl, itemKey } from './sources/canonical'
import { normalizeLocalMeta } from '@shared/schema'

function defaultLocal(): LocalItemMeta {
  return normalizeLocalMeta(undefined)
}

function timeValue(value: string | null | undefined): number {
  if (!value) return 0
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function mergeEntries(entries: RawEntry[], localItems: Record<string, LocalItemMeta>): BookmarkItem[] {
  interface Group {
    canonicalUrl: string
    url: string
    domain: string
    scheme: BookmarkItem['scheme']
    refs: BookmarkEntryRef[]
    addedAt: string | null
    lastUsedAt: string | null
    bestTitle: string
    bestTitleTime: number
    bestTitleLocal: boolean
  }

  const groups = new Map<string, Group>()
  for (const entry of entries) {
    const canonical = canonicalizeUrl(entry.url)
    if (!canonical.canonicalUrl) continue
    const key = itemKey(canonical.canonicalUrl)
    const ref: BookmarkEntryRef = {
      sourceId: entry.sourceId,
      sourceLabel: entry.sourceLabel,
      browser: entry.browser,
      id: entry.id,
      guid: entry.guid,
      folderPath: entry.folderPath,
      dateAdded: entry.dateAdded
    }
    const existing = groups.get(key)
    const isLocal = entry.browser === 'local' || entry.sourceId === 'local'
    if (existing) {
      existing.refs.push(ref)
      if (timeValue(entry.dateAdded) > timeValue(existing.addedAt)) existing.addedAt = entry.dateAdded
      if (timeValue(entry.dateLastUsed) > timeValue(existing.lastUsedAt)) existing.lastUsedAt = entry.dateLastUsed
      const title = entry.title.trim()
      if (title && (isLocal || (!existing.bestTitleLocal && timeValue(entry.dateAdded) >= existing.bestTitleTime))) {
        existing.bestTitle = title
        existing.bestTitleTime = timeValue(entry.dateAdded)
        existing.bestTitleLocal = isLocal
      }
    } else {
      groups.set(key, {
        canonicalUrl: canonical.canonicalUrl,
        url: canonical.url,
        domain: canonical.domain,
        scheme: canonical.scheme,
        refs: [ref],
        addedAt: entry.dateAdded,
        lastUsedAt: entry.dateLastUsed,
        bestTitle: entry.title.trim(),
        bestTitleTime: timeValue(entry.dateAdded),
        bestTitleLocal: isLocal
      })
    }
  }

  const items: BookmarkItem[] = []
  for (const [key, group] of groups) {
    const refs = [...group.refs].sort((a, b) => {
      const localA = a.browser === 'local' || a.sourceId === 'local' ? 0 : 1
      const localB = b.browser === 'local' || b.sourceId === 'local' ? 0 : 1
      return localA - localB
    })
    const sourceIds: string[] = []
    for (const ref of refs) {
      if (!sourceIds.includes(ref.sourceId)) sourceIds.push(ref.sourceId)
    }
    items.push({
      key,
      title: group.bestTitle || group.domain || group.url,
      url: group.url,
      canonicalUrl: group.canonicalUrl,
      domain: group.domain,
      scheme: group.scheme,
      entries: refs,
      sourceIds,
      addedAt: group.addedAt,
      lastUsedAt: group.lastUsedAt,
      local: localItems[key] ?? defaultLocal()
    })
  }
  return items
}

export function buildFolderTree(entries: RawEntry[], sources: SourceInfo[]): FolderNode[] {
  interface MutableNode {
    name: string
    count: number
    children: Map<string, MutableNode>
  }

  const perSource = new Map<string, MutableNode>()
  for (const entry of entries) {
    let root = perSource.get(entry.sourceId)
    if (!root) {
      root = { name: '', count: 0, children: new Map() }
      perSource.set(entry.sourceId, root)
    }
    let current = root
    root.count += 1
    for (const part of entry.folderPath) {
      let child = current.children.get(part)
      if (!child) {
        child = { name: part, count: 0, children: new Map() }
        current.children.set(part, child)
      }
      child.count += 1
      current = child
    }
  }

  const sourceOrder = new Map(sources.map((source, index) => [source.id, index]))
  const sourceById = new Map(sources.map((source) => [source.id, source]))
  const orderOf = (id: string): number => sourceOrder.get(id) ?? Number.MAX_SAFE_INTEGER

  const convert = (node: MutableNode, parentPath: string[], source: SourceInfo): FolderNode[] => {
    const nodes: FolderNode[] = []
    for (const child of node.children.values()) {
      const path = [...parentPath, child.name]
      nodes.push({
        key: `${source.id}|${path.join('\u0001')}`,
        sourceId: source.id,
        sourceLabel: source.label,
        name: child.name,
        path,
        count: child.count,
        children: convert(child, path, source)
      })
    }
    return nodes
  }

  const roots: FolderNode[] = []
  for (const [sourceId, root] of perSource) {
    const source = sourceById.get(sourceId)
    if (!source) continue
    roots.push(...convert(root, [], source))
  }
  roots.sort((a, b) => orderOf(a.sourceId) - orderOf(b.sourceId))
  return roots
}

export function computeStats(entries: RawEntry[], items: BookmarkItem[], sources: SourceInfo[], enabledIds: Set<string>): SnapshotStats {
  const bySource: Record<string, number> = {}
  for (const source of sources) {
    if (enabledIds.has(source.id)) bySource[source.id] = source.count
  }
  return {
    raw: entries.length,
    unique: items.length,
    duplicates: Math.max(0, entries.length - items.length),
    bySource
  }
}

export interface PossibleDuplicateGroup {
  id: string
  normalizedUrl: string
  keys: string[]
}

export function findPossibleDuplicates(items: BookmarkItem[]): PossibleDuplicateGroup[] {
  const groups = new Map<string, BookmarkItem[]>()
  for (const item of items) {
    const normalized = duplicateNormalizedUrl(item.url)
    if (!normalized) continue
    const list = groups.get(normalized) ?? []
    list.push(item)
    groups.set(normalized, list)
  }
  const result: PossibleDuplicateGroup[] = []
  for (const [normalized, list] of groups) {
    if (list.length < 2) continue
    result.push({ id: normalized, normalizedUrl: normalized, keys: list.map((item) => item.key) })
  }
  return result.sort((a, b) => b.keys.length - a.keys.length)
}
