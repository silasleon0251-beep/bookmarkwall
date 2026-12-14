import crypto from 'node:crypto'
import { pinyin } from 'pinyin-pro'
import type {
  AppSettings,
  BookmarkItem,
  Snapshot,
  WidgetIndex,
  WidgetIndexItem,
  WidgetSourcesManifest
} from '@shared/types'
import { writeJsonAtomic } from './store/atomic'
import { logWarn } from './logger'

function sha1(value: string): string {
  return crypto.createHash('sha1').update(value).digest('hex')
}

function pinyinTexts(text: string): { full: string; initials: string } {
  if (!text) return { full: '', initials: '' }
  try {
    return {
      full: pinyin(text, { toneType: 'none', type: 'array' }).join('').toLowerCase(),
      initials: pinyin(text, { pattern: 'first', toneType: 'none', type: 'array' }).join('').toLowerCase()
    }
  } catch {
    return { full: '', initials: '' }
  }
}

function sourceLabels(item: BookmarkItem): string[] {
  const result: string[] = []
  for (const entry of item.entries) {
    if (entry.sourceLabel && !result.includes(entry.sourceLabel)) result.push(entry.sourceLabel)
  }
  return result
}

function primaryFolder(item: BookmarkItem): string[] {
  return item.entries[0]?.folderPath ?? []
}

function collectionIds(item: BookmarkItem, snapshot: Snapshot): string[] {
  return snapshot.collections.filter((collection) => collection.itemKeys.includes(item.key)).map((collection) => collection.id)
}

export function buildWidgetIndex(snapshot: Snapshot, appVersion: string): WidgetIndex {
  const items: WidgetIndexItem[] = snapshot.items.map((item) => {
    const folder = primaryFolder(item)
    const tags = item.local.tags
    const py = pinyinTexts(item.title)
    const collections = collectionIds(item, snapshot)
    const folderId = snapshot.folderAssignments[item.key] ?? null
    const pageIds = snapshot.pages.filter((page) => page.itemKeys.includes(item.key)).map((page) => page.id)
    const searchText = [
      item.title,
      item.domain,
      item.url,
      ...tags,
      ...folder,
      ...sourceLabels(item),
      py.full,
      py.initials
    ]
      .join(' ')
      .toLowerCase()
      .slice(0, 4000)
    return {
      key: item.key,
      title: item.title,
      url: item.url,
      domain: item.domain,
      scheme: item.scheme,
      sourceIds: item.sourceIds,
      sourceLabels: sourceLabels(item),
      folderPath: folder,
      tags,
      collectionIds: collections,
      pinned: item.local.pinned,
      hidden: item.local.hidden,
      openCount: item.local.openCount,
      lastOpenedAt: item.local.lastOpenedAt,
      addedAt: item.addedAt,
      faviconKey: sha1(item.domain),
      iconFile: item.local.icon,
      folderId,
      pageIds,
      searchText
    }
  })

  const folders: WidgetIndex['folders'] = []
  const walk = (nodes: Snapshot['folders']): void => {
    for (const node of nodes) {
      folders.push({
        key: node.key,
        name: node.name,
        path: node.path,
        count: node.count,
        sourceId: node.sourceId
      })
      walk(node.children)
    }
  }
  walk(snapshot.folders)

  const localFolders = snapshot.localFolders.map((folder) => {
    const path: string[] = []
    const seen = new Set<string>()
    let cursor: string | null = folder.id
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor)
      const current = snapshot.localFolders.find((candidate) => candidate.id === cursor)
      if (!current) break
      path.unshift(current.name)
      cursor = current.parentId
    }
    return { id: folder.id, name: folder.name, parentId: folder.parentId, path }
  })

  return {
    schemaVersion: 2,
    generatedAt: snapshot.generatedAt,
    appVersion,
    items,
    collections: snapshot.collections.map((collection) => ({
      id: collection.id,
      name: collection.name,
      itemKeys: collection.itemKeys
    })),
    folders,
    localFolders,
    sources: snapshot.sources.map((source) => ({
      id: source.id,
      label: source.label,
      browser: source.browser,
      enabled: source.enabled,
      count: source.count
    }))
  }
}

export function buildWidgetSources(snapshot: Snapshot): WidgetSourcesManifest {
  return {
    schemaVersion: 1,
    generatedAt: snapshot.generatedAt,
    sources: snapshot.sources.map((source) => ({
      id: source.id,
      label: source.label,
      browser: source.browser,
      profile: source.profile,
      filePath: source.filePath,
      enabled: source.enabled,
      kind: source.kind,
      fromBackup: source.fromBackup
    }))
  }
}

export function writeWidgetData(
  files: { widgetIndexFile: string; widgetSourcesFile: string },
  snapshot: Snapshot,
  appVersion: string,
  settings: AppSettings
): void {
  void settings
  try {
    writeJsonAtomic(files.widgetIndexFile, buildWidgetIndex(snapshot, appVersion))
    writeJsonAtomic(files.widgetSourcesFile, buildWidgetSources(snapshot))
  } catch (error) {
    logWarn('widget index write failed', { error: error instanceof Error ? error.message : String(error) })
  }
}
