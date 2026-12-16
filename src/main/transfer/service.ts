import fs from 'node:fs'
import path from 'node:path'
import { dialog, type BrowserWindow, type FileFilter, type OpenDialogOptions, type SaveDialogOptions } from 'electron'
import type {
  BackupInfo,
  ExportResult,
  ImportResult,
  Snapshot,
  TransferBundle
} from '@shared/types'
import { z } from 'zod'
import { healthStoreSchema, healthEntrySchema, importedStoreSchema, localStoreSchema, librarySchema } from '@shared/schema'
import type { AppPaths } from '../paths'
import type { HealthStore } from '../store/health'
import type { ImportedStore } from '../store/imported'
import type { LocalStore } from '../store/local'
import type { LibraryStore } from '../store/library'
import { normalizeLibrary } from '../store/library'
import type { SettingsStore } from '../store/settings'
import { createBackup, listBackups, readBackup } from '../store/backups'
import { ensureDir, readJsonUnknown, writeJsonAtomic, writeTextAtomic } from '../store/atomic'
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
      throw new Error('无法读取自定义图标，请检查数据目录权限。')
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

  backupNow(): BackupInfo {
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
    return { path: file, count: this.deps.local.data.items.length + this.deps.imported.data.items.length }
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

  async restore(parent: BrowserWindow | null, id: string | null): Promise<Snapshot | null> {
    let raw: unknown
    if (id === null) {
      const options: OpenDialogOptions = { properties: ['openFile'], filters: [{ name: '书签墙备份', extensions: ['json'] }] }
      const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
      if (result.canceled || !result.filePaths[0]) return null
      raw = readJsonUnknown(result.filePaths[0])
    } else {
      raw = readBackup(this.deps.paths.backupDir, id)
    }
    const parsed = restoreSchema.safeParse(raw)
    if (!parsed.success) throw new Error('备份格式不完整或版本不支持，未覆盖任何数据。')
    const bundle = parsed.data
    const { library, local, imported, health, paths } = this.deps
    const next = normalizeLibrary(bundle.library)
    for (const meta of Object.values(next.items)) {
      if (meta.icon && !iconName.test(meta.icon)) throw new Error('备份中的图标文件名无效')
    }
    const localLine = bundle.local
      ? '本地书签 ' + local.data.items.length + ' → ' + bundle.local.items.length + ' 条'
      : '旧版备份未包含本地书签，现有本地书签将保留'
    const options: Electron.MessageBoxOptions = {
      type: 'warning', buttons: ['取消', '备份当前数据并恢复'], defaultId: 0, cancelId: 0,
      message: '确认用备份替换当前数据？',
      detail: [localLine, '导入书签 ' + imported.data.items.length + ' → ' + bundle.imported.items.length + ' 条',
        '整理记录 ' + Object.keys(library.data.items).length + ' → ' + Object.keys(next.items).length + ' 条',
        '将替换标签、备注、置顶、排序、页面、文件夹、集合、保存视图、检查结果，并还原备份中的图标。',
        '浏览器原始书签和应用设置保持不变。'].join('\n')
    }
    const answer = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options)
    if (answer.response !== 1) return null
    this.backupNow()
    // Receipts identify deliveries on this machine, independent of the restored content.
    next.widgetReceipts = library.data.widgetReceipts
    const files = new Map<string, string | Buffer>()
    for (const [name, data] of Object.entries(bundle.icons ?? {})) {
      files.set(path.join(paths.iconDir, name), Buffer.from(data, 'base64'))
    }
    files.set(paths.libraryFile, JSON.stringify(next, null, 2))
    files.set(paths.importedFile, JSON.stringify(bundle.imported, null, 2))
    files.set(paths.healthFile, JSON.stringify(bundle.health, null, 2))
    if (bundle.local) files.set(paths.localFile, JSON.stringify(bundle.local, null, 2))
    replaceFiles(files)
    library.load()
    imported.load()
    health.load()
    if (bundle.local) local.load()
    library.warning = imported.warning = ''
    if (bundle.local) local.warning = ''
    logWarn('backup restored', { external: id === null })
    return this.deps.refresh()
  }
}

const iconName = /^[a-z0-9-]+\.(png|ico|webp)$/i
const restoreSchema = z.object({
  format: z.literal('bookmarkwall-backup'),
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  library: librarySchema,
  imported: importedStoreSchema,
  local: localStoreSchema.optional(),
  health: healthStoreSchema.extend({ items: z.record(z.string(), healthEntrySchema) }),
  icons: z.record(z.string().regex(iconName), z.base64().min(1)).optional()
}).refine(data => data.version === 1 || !!data.local)

function replaceFiles(files: Map<string, string | Buffer>): void {
  const previous = new Map<string, Buffer | null>()
  try {
    for (const [file, data] of files) {
      const before = fs.existsSync(file) ? fs.readFileSync(file) : null
      writeTextAtomic(file, data)
      previous.set(file, before)
    }
  } catch {
    let failed = false
    for (const [file, data] of previous) {
      try {
        if (data === null) fs.unlinkSync(file)
        else writeTextAtomic(file, data)
      } catch {
        failed = true
      }
    }
    throw new Error(failed ? '恢复中断且回滚不完整，请检查恢复前的备份。' : '恢复失败，已保留原数据。')
  }
}
