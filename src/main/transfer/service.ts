import fs from 'node:fs'
import path from 'node:path'
import { dialog, type BrowserWindow, type FileFilter, type OpenDialogOptions, type SaveDialogOptions } from 'electron'
import type {
  BackupInfo,
  ExportResult,
  HealthInfo,
  ImportResult,
  Snapshot,
  TransferBundle
} from '@shared/types'
import { importedStoreSchema, localStoreSchema, normalizeHealth } from '@shared/schema'
import type { AppPaths } from '../paths'
import type { HealthStore } from '../store/health'
import type { ImportedStore } from '../store/imported'
import type { LocalStore } from '../store/local'
import type { LibraryData, LibraryStore } from '../store/library'
import { normalizeLibrary } from '../store/library'
import type { SettingsStore } from '../store/settings'
import { createBackup, listBackups, readBackup } from '../store/backups'
import { ensureDir, writeJsonAtomic, writeTextAtomic } from '../store/atomic'
import { buildNetscapeHtml, parseNetscapeHtml } from './html'
import { logWarn } from '../logger'

export interface TransferDeps {
  paths: AppPaths
  library: LibraryStore
  imported: ImportedStore
  local: LocalStore
  health: HealthStore
  settings: SettingsStore
  getSnapshot: () => Snapshot
  refresh: () => Snapshot
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19)
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10)
}

function backupPayload(deps: TransferDeps): {
  library: unknown
  imported: unknown
  local: unknown
  health: unknown
  settings: unknown
  icons: Record<string, string>
} {
  return {
    library: deps.library.data,
    imported: deps.imported.data,
    local: deps.local.data,
    health: deps.health.data,
    settings: deps.settings.view(),
    icons: collectIconFiles(deps)
  }
}

function collectIconFiles(deps: TransferDeps): Record<string, string> {
  const icons: Record<string, string> = {}
  const names = new Set<string>()
  for (const meta of Object.values(deps.library.data.items)) {
    if (meta?.icon) names.add(path.basename(meta.icon))
  }
  for (const name of names) {
    try {
      const file = path.join(deps.paths.iconDir, name)
      if (fs.existsSync(file)) icons[name] = fs.readFileSync(file).toString('base64')
    } catch {
      /* best effort */
    }
  }
  return icons
}

export function ensureDailyBackup(deps: TransferDeps): void {
  const existing = listBackups(deps.paths.backupDir)
  const today = todayStamp()
  if (existing.some((backup) => backup.createdAt.slice(0, 10) === today)) return
  createBackup(deps.paths.backupDir, backupPayload(deps))
}

export class TransferService {
  constructor(private deps: TransferDeps) {}

  backupNow(): BackupInfo | null {
    return createBackup(this.deps.paths.backupDir, backupPayload(this.deps))
  }

  list(): BackupInfo[] {
    return listBackups(this.deps.paths.backupDir)
  }

  private async savePath(parent: BrowserWindow | null, defaultName: string, filters: FileFilter[]): Promise<string | null> {
    const testDir = process.env.BOOKMARKWALL_TEST_EXPORT_DIR
    if (testDir) {
      ensureDir(testDir)
      return path.join(testDir, defaultName)
    }
    const options: SaveDialogOptions = { defaultPath: defaultName, filters }
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    return result.canceled || !result.filePath ? null : result.filePath
  }

  private async openPath(parent: BrowserWindow | null): Promise<string | null> {
    const testFile = process.env.BOOKMARKWALL_TEST_IMPORT_FILE
    if (testFile) return testFile
    const options: OpenDialogOptions = {
      properties: ['openFile'],
      filters: [{ name: '书签 HTML', extensions: ['html', 'htm'] }]
    }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
  }

  async exportJson(parent: BrowserWindow | null): Promise<ExportResult> {
    const snapshot = this.deps.getSnapshot()
    const file = await this.savePath(parent, `书签墙备份-${stamp()}.json`, [{ name: 'JSON 备份', extensions: ['json'] }])
    if (!file) return { path: '', count: 0 }
    const bundle: TransferBundle = {
      format: 'bookmarkwall-backup',
      version: 3,
      exportedAt: new Date().toISOString(),
      settings: this.deps.settings.view() as unknown as TransferBundle['settings'],
      library: this.deps.library.data,
      imported: this.deps.imported.data,
      local: this.deps.local.data,
      health: this.deps.health.data,
      icons: collectIconFiles(this.deps)
    }
    writeJsonAtomic(file, bundle)
    return { path: file, count: snapshot.items.length }
  }

  async exportHtml(parent: BrowserWindow | null): Promise<ExportResult> {
    const snapshot = this.deps.getSnapshot()
    const file = await this.savePath(parent, `书签墙-${stamp()}.html`, [{ name: '书签 HTML', extensions: ['html'] }])
    if (!file) return { path: '', count: 0 }
    const sourceLabel = new Map(snapshot.sources.map((source) => [source.id, source.label]))
    const items = snapshot.items.map((item) => {
      const primary = item.entries[0]
      const folder = primary
        ? [sourceLabel.get(primary.sourceId) ?? primary.sourceLabel, ...primary.folderPath]
        : ['未分类']
      return { title: item.title, url: item.url, addedAt: item.addedAt, folderPath: folder }
    })
    const html = buildNetscapeHtml(items)
    writeTextAtomic(file, html)
    return { path: file, count: items.length }
  }

  async importHtml(parent: BrowserWindow | null): Promise<ImportResult> {
    const file = await this.openPath(parent)
    if (!file) return { imported: 0, skipped: 0, total: 0 }
    const stat = fs.statSync(file)
    if (stat.size > 20 * 1024 * 1024) throw new Error('HTML 文件过大（超过 20MB）')
    const html = fs.readFileSync(file, 'utf8')
    const parsed = parseNetscapeHtml(html)
    this.backupNow()
    const added = this.deps.imported.addMany(parsed)
    this.deps.refresh()
    return { imported: added, skipped: parsed.length - added, total: parsed.length }
  }

  restore(id: string): Snapshot {
    const bundle = readBackup(this.deps.paths.backupDir, id)
    if (!bundle) throw new Error('备份文件不存在或格式不正确')
    this.backupNow()
    const libraryData: LibraryData = normalizeLibrary(bundle.library)
    this.deps.library.replaceAll(libraryData)

    const importedParsed = importedStoreSchema.safeParse(bundle.imported)
    if (importedParsed.success) {
      this.deps.imported.replaceAll(importedParsed.data.items)
    }

    const localParsed = localStoreSchema.safeParse(bundle.local)
    if (localParsed.success) {
      this.deps.local.replaceAll(localParsed.data.items)
    }

    const cleaned: Record<string, HealthInfo> = {}
    const healthRaw = bundle.health as { items?: Record<string, unknown> } | undefined
    if (healthRaw?.items) {
      for (const [key, value] of Object.entries(healthRaw.items)) {
        const normalized = normalizeHealth(value)
        if (normalized) cleaned[key] = normalized
      }
    }
    this.deps.health.replaceAll(cleaned)
    if (bundle.icons && typeof bundle.icons === 'object') {
      ensureDir(this.deps.paths.iconDir)
      for (const [name, data] of Object.entries(bundle.icons)) {
        if (!/^[a-z0-9-]+\.(png|ico|webp)$/i.test(name) || typeof data !== 'string') continue
        try {
          fs.writeFileSync(path.join(this.deps.paths.iconDir, name), Buffer.from(data, 'base64'))
        } catch {
          /* ignore corrupt icon payload */
        }
      }
    }
    logWarn('backup restored', { id })
    return this.deps.refresh()
  }
}
