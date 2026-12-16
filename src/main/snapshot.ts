import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AppPaths } from './paths'
import type { AppSettings, Snapshot, SourceInfo } from '@shared/types'
import type { HealthStore } from './store/health'
import type { ImportedStore } from './store/imported'
import type { LibraryStore } from './store/library'
import type { LocalStore } from './store/local'
import type { SettingsStore } from './store/settings'
import { detectSources } from './sources/detect'
import { scanSources } from './sources/read'
import { buildFolderTree, computeStats, mergeEntries } from './merge'
import { logWarn } from './logger'

export interface SnapshotDeps {
  paths: AppPaths
  settings: SettingsStore
  library: LibraryStore
  health: HealthStore
  imported: ImportedStore
  local: LocalStore
}

function localAppData(): string {
  return process.env.BOOKMARKWALL_LOCAL_APP_DATA || process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
}

function collectShots(items: Snapshot['items'], shotDir: string): Record<string, string> {
  const shots: Record<string, string> = {}
  for (const item of items) {
    const file = path.join(shotDir, `${item.key}.png`)
    try {
      const stat = fs.statSync(file)
      if (stat.size > 0) shots[item.key] = `media://shot/${item.key}.png?t=${Math.round(stat.mtimeMs)}`
    } catch {
      /* no screenshot */
    }
  }
  return shots
}

export class SnapshotBuilder {
  private detectedPaths: string[] = []
  private snapshot: Snapshot | null = null

  constructor(private deps: SnapshotDeps) {}

  get(): Snapshot | null {
    return this.snapshot
  }

  getWatchPaths(): string[] {
    return this.detectedPaths
  }

  build(): Snapshot {
    const settings: AppSettings = this.deps.settings.get()
    const detected = detectSources(localAppData(), settings)
    this.detectedPaths = detected.map((source) => source.filePath)

    const scan = scanSources(detected, settings, this.deps.paths.sourceCacheDir)
    const entries = [...scan.entries]
    const sources: SourceInfo[] = [...scan.sources]

    const importedEntries = this.deps.imported.toRawEntries()
    if (importedEntries.length > 0) {
      const enabled = settings.sources.overrides['imported'] ?? true
      sources.push({
        id: 'imported',
        label: '本地导入',
        browser: 'imported',
        profile: '',
        filePath: this.deps.paths.importedFile,
        enabled,
        available: true,
        fromBackup: false,
        kind: 'imported',
        count: importedEntries.length,
        mtime: new Date().toISOString()
      })
      entries.push(...importedEntries)
    }

    const localEntries = this.deps.local.toRawEntries()
    if (localEntries.length > 0) {
      const enabled = settings.sources.overrides['local'] ?? true
      sources.push({
        id: 'local',
        label: '本地书签',
        browser: 'local',
        profile: '',
        filePath: this.deps.paths.localFile,
        enabled,
        available: true,
        fromBackup: false,
        kind: 'local',
        count: localEntries.length,
        mtime: new Date().toISOString()
      })
      entries.push(...localEntries)
    }

    const enabledIds = new Set(sources.filter((source) => source.enabled).map((source) => source.id))
    const enabledEntries = entries.filter((entry) => enabledIds.has(entry.sourceId))
    const enabledSources = sources.filter((source) => source.enabled)
    const items = mergeEntries(enabledEntries, this.deps.library.getAll())
    const folders = buildFolderTree(enabledEntries, enabledSources)
    const stats = computeStats(enabledEntries, items, sources, enabledIds)

    const warnings = [this.deps.local.warning, this.deps.library.warning, this.deps.imported.warning].filter(Boolean)
    for (const source of sources) {
      if (source.error) warnings.push(`${source.label}：${source.error}`)
      else if (source.enabled && source.warning) warnings.push(`${source.label}：${source.warning}`)
    }
    if (enabledSources.length === 0) {
      warnings.push('没有启用的书签来源，请在设置中检查数据源路径')
    }

    const snapshot: Snapshot = {
      generatedAt: new Date().toISOString(),
      items,
      folders,
      sources,
      stats,
      warnings,
      health: this.deps.health.getMap(),
      shots: collectShots(items, this.deps.paths.shotDir),
      orders: this.deps.library.data.orders,
      collections: this.deps.library.data.collections,
      savedViews: this.deps.library.data.savedViews,
      hiddenCount: items.filter((item) => item.local.hidden).length,
      localFolders: this.deps.library.data.localFolders,
      folderAssignments: this.deps.library.data.folderAssignments,
      pages: this.deps.library.data.pages,
      pageOrder: this.deps.library.data.pageOrder
    }
    this.snapshot = snapshot
    logWarn('snapshot built', {
      raw: stats.raw,
      unique: stats.unique,
      sources: sources.length,
      warnings: warnings.length
    })
    return snapshot
  }
}
