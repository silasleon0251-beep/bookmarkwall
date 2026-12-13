import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app, dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import type {
  AiSuggestion,
  AppInfo,
  Collection,
  DuplicateGroup,
  HotkeyId,
  HotkeyState,
  IpcResult,
  LocalBookmark,
  LocalBookmarkInput,
  LocalItemMeta,
  SavedView,
  Snapshot,
  ViewState
} from '@shared/types'
import type { WidgetToggleResult } from '@shared/api'
import { findPossibleDuplicates } from './merge'
import { canonicalizeUrl, itemKey } from './sources/canonical'
import { savedViewStateSchema } from '@shared/schema'
import type { AiService } from './ai/service'
import type { FaviconService } from './media/favicon'
import type { ScreenshotService } from './media/screenshot'
import type { LinkChecker } from './health/checker'
import type { AppPaths } from './paths'
import type { SettingsStore } from './store/settings'
import type { LibraryStore, LibraryUndoSnapshot } from './store/library'
import type { HealthStore } from './store/health'
import type { ImportedStore } from './store/imported'
import type { LocalStore } from './store/local'
import type { TransferService } from './transfer/service'
import type { UndoStack } from './undo'
import { fileURLToPath } from 'node:url'
import { logWarn } from './logger'

export interface IpcContext {
  getWindow: () => BrowserWindow | null
  isTrusted: (sender: Electron.WebContents) => boolean
  paths: AppPaths
  settings: SettingsStore
  library: LibraryStore
  local: LocalStore
  health: HealthStore
  imported: ImportedStore
  favicons: FaviconService
  screenshots: ScreenshotService
  checker: LinkChecker
  ai: AiService
  transfer: TransferService
  undo: UndoStack
  snapshot: () => Snapshot
  refresh: () => Snapshot
  broadcast: (channel: string, payload: unknown) => void
  broadcastSettings: () => void
  applyHotkeys: () => Record<HotkeyId, HotkeyState>
  syncWidgetFromSettings: () => void
  applyLoginItem: () => void
  openQuick: () => void
  hideQuick: () => void
  toggleWidget: () => WidgetToggleResult
  hideWidget: () => WidgetToggleResult
  setWidgetAlwaysOnTop: (value: boolean) => WidgetToggleResult
  quit: () => void
}

function ok<T>(data: T): IpcResult<T> {
  return { ok: true, data }
}

function fail(error: unknown): IpcResult<never> {
  const message = error instanceof Error ? error.message : String(error)
  logWarn('ipc error', { message: message.slice(0, 300) })
  return { ok: false, error: message }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${name} 参数无效`)
  return value
}

function asStringArray(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) throw new Error(`${name} 参数无效`)
  return value as string[]
}

interface StoreSnapshot {
  library: LibraryUndoSnapshot
  local: LocalBookmark[]
}

function captureStores(ctx: IpcContext): StoreSnapshot {
  return { library: ctx.library.captureUndo(), local: ctx.local.captureUndo() }
}

function pushUndo(ctx: IpcContext, label: string, before: StoreSnapshot): void {
  ctx.undo.push({
    label,
    undo: () => {
      ctx.library.restoreUndo(before.library)
      ctx.local.restoreUndo(before.local)
    }
  })
}

function broadcastSnapshot(ctx: IpcContext): Snapshot {
  const snapshot = ctx.refresh()
  ctx.broadcast('bookmarks:changed', snapshot)
  return snapshot
}

function sanitizeMetaPatch(patch: unknown): Partial<LocalItemMeta> {
  if (!isRecord(patch)) throw new Error('更新参数无效')
  const result: Partial<LocalItemMeta> = {}
  if ('tags' in patch) {
    if (!Array.isArray(patch.tags) || patch.tags.some((tag) => typeof tag !== 'string')) throw new Error('标签格式无效')
    result.tags = [...new Set((patch.tags as string[]).map((tag) => tag.trim()).filter(Boolean))].slice(0, 50)
  }
  if ('note' in patch) {
    if (typeof patch.note !== 'string') throw new Error('备注格式无效')
    result.note = patch.note.slice(0, 20000)
  }
  if ('pinned' in patch) {
    if (typeof patch.pinned !== 'boolean') throw new Error('置顶参数无效')
    result.pinned = patch.pinned
  }
  if ('hidden' in patch) {
    if (typeof patch.hidden !== 'boolean') throw new Error('隐藏参数无效')
    result.hidden = patch.hidden
  }
  if ('cover' in patch) {
    if (patch.cover !== null && typeof patch.cover !== 'string') throw new Error('封面参数无效')
    result.cover = (patch.cover as string | null) ?? null
  }
  return result
}

function sanitizeLocalInput(raw: unknown): LocalBookmarkInput {
  if (!isRecord(raw)) throw new Error('书签参数无效')
  const url = asString(raw.url, '链接')
  const title = typeof raw.title === 'string' ? raw.title.slice(0, 300) : undefined
  const folderPath = Array.isArray(raw.folderPath)
    ? (raw.folderPath as unknown[]).filter((item): item is string => typeof item === 'string').slice(0, 20)
    : undefined
  const tags = Array.isArray(raw.tags)
    ? [...new Set((raw.tags as unknown[]).filter((item): item is string => typeof item === 'string').map((tag) => tag.trim()).filter(Boolean))].slice(0, 50)
    : undefined
  const note = typeof raw.note === 'string' ? raw.note.slice(0, 20000) : undefined
  return { url, title, folderPath, tags, note }
}

function sanitizeView(raw: unknown): ViewState {
  const parsed = savedViewStateSchema.safeParse(raw)
  if (!parsed.success) throw new Error('视图参数无效')
  return parsed.data as ViewState
}

function register(
  ctx: IpcContext,
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown
): void {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!ctx.isTrusted(event.sender)) {
      return fail(new Error('未授权的请求来源'))
    }
    try {
      return ok(await handler(event, ...args))
    } catch (error) {
      return fail(error)
    }
  })
}

function openDialogOptions(): Electron.OpenDialogOptions {
  return {
    title: '选择 Chromium 格式的书签文件',
    properties: ['openFile'],
    filters: [
      { name: '书签文件', extensions: ['json', 'bak', 'Bookmarks', '*'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  }
}

export function registerIpc(ctx: IpcContext): void {
  register(ctx, 'settings:get', () => ctx.settings.view())

  register(ctx, 'settings:set', (event, patch) => {
    if (!isRecord(patch)) throw new Error('设置参数无效')
    ctx.settings.set(patch)
    const settings = ctx.settings.get()
    ctx.applyLoginItem()
    ctx.screenshots.setTtlDays(settings.preview.ttlDays)
    ctx.favicons.setTtlDays(settings.preview.ttlDays)
    const hotkeys = ctx.applyHotkeys()
    ctx.syncWidgetFromSettings()
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    ctx.broadcastSettings()
    void event
    return { settings: ctx.settings.view(), hotkeys }
  })

  register(ctx, 'windows:open-main', () => {
    const window = ctx.getWindow()
    if (window && !window.isDestroyed()) {
      if (window.isMinimized()) window.restore()
      window.show()
      window.focus()
    }
    return { shown: true }
  })

  register(ctx, 'windows:open-quick', () => {
    ctx.openQuick()
    return { shown: true }
  })

  register(ctx, 'windows:hide-quick', () => {
    ctx.hideQuick()
    return { hidden: true }
  })

  register(ctx, 'windows:toggle-widget', () => ctx.toggleWidget())

  register(ctx, 'windows:hide-widget', () => ctx.hideWidget())

  register(ctx, 'windows:widget-always-on-top', (event, value) => {
    if (typeof value !== 'boolean') throw new Error('置顶参数无效')
    void event
    return ctx.setWidgetAlwaysOnTop(value)
  })

  register(ctx, 'sources:list', () => ctx.snapshot().sources)

  register(ctx, 'sources:rescan', () => {
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    return snapshot
  })

  register(ctx, 'sources:set-enabled', (event, id, enabled) => {
    const sourceId = asString(id, '来源')
    if (typeof enabled !== 'boolean') throw new Error('启用参数无效')
    const overrides = { ...ctx.settings.get().sources.overrides, [sourceId]: enabled }
    ctx.settings.set({ sources: { overrides } })
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return snapshot
  })

  register(ctx, 'sources:pick-file', async (event) => {
    const window = ctx.getWindow()
    const result = window
      ? await dialog.showOpenDialog(window, openDialogOptions())
      : await dialog.showOpenDialog(openDialogOptions())
    if (result.canceled || result.filePaths.length === 0) return ctx.snapshot()
    const file = result.filePaths[0]
    const id = crypto.randomUUID()
    const custom = [
      ...ctx.settings.get().sources.custom,
      {
        id,
        label: `自定义 · ${path.basename(path.dirname(file))}`,
        path: file,
        enabled: true
      }
    ]
    ctx.settings.set({ sources: { custom } })
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return snapshot
  })

  register(ctx, 'bookmarks:get', () => ctx.snapshot())

  register(ctx, 'bookmarks:refresh', () => {
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    return snapshot
  })

  register(ctx, 'library:update', (event, key, patch) => {
    const keyValue = asString(key, '书签')
    const safePatch = sanitizeMetaPatch(patch)
    const shouldUndo = 'tags' in safePatch || 'pinned' in safePatch || 'hidden' in safePatch
    const before = shouldUndo ? captureStores(ctx) : null
    const meta = ctx.library.update(keyValue, safePatch)
    if (before) pushUndo(ctx, safePatch.hidden ? '隐藏/恢复书签' : '更新书签', before)
    if (shouldUndo) {
      const snapshot = ctx.refresh()
      ctx.broadcast('bookmarks:changed', snapshot)
    }
    void event
    return { meta }
  })

  register(ctx, 'library:bulk-update', (event, keys, patch) => {
    const itemKeys = asStringArray(keys, '书签列表')
    const safePatch = sanitizeMetaPatch(patch)
    const before = captureStores(ctx)
    ctx.library.bulkUpdate(itemKeys, safePatch)
    pushUndo(ctx, '批量更新书签', before)
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return snapshot
  })

  register(ctx, 'library:bulk-tags', (event, keys, add, remove) => {
    const itemKeys = asStringArray(keys, '书签列表')
    const addTags = asStringArray(add, '添加标签')
    const removeTags = asStringArray(remove, '移除标签')
    const before = captureStores(ctx)
    ctx.library.bulkTags(itemKeys, addTags, removeTags)
    pushUndo(ctx, '批量修改标签', before)
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return snapshot
  })

  register(ctx, 'library:rename-tag', (event, from, to) => {
    const before = captureStores(ctx)
    const changed = ctx.library.renameTag(asString(from, '原标签'), asString(to, '新标签'))
    if (changed > 0) pushUndo(ctx, '重命名标签', before)
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return snapshot
  })

  register(ctx, 'library:merge-tags', (event, sources, target) => {
    const before = captureStores(ctx)
    const changed = ctx.library.mergeTags(asStringArray(sources, '标签列表'), asString(target, '目标标签'))
    if (changed > 0) pushUndo(ctx, '合并标签', before)
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return snapshot
  })

  register(ctx, 'library:delete-tag', (event, tag) => {
    const before = captureStores(ctx)
    const changed = ctx.library.deleteTag(asString(tag, '标签'))
    if (changed > 0) pushUndo(ctx, '删除标签', before)
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return snapshot
  })

  register(ctx, 'local:create', (event, rawInput) => {
    const input = sanitizeLocalInput(rawInput)
    const before = captureStores(ctx)
    const bookmark = ctx.local.create(input)
    const key = itemKey(canonicalizeUrl(bookmark.url).canonicalUrl)
    const metaPatch: Partial<LocalItemMeta> = {}
    if (input.tags) metaPatch.tags = input.tags
    if (input.note) metaPatch.note = input.note
    if (Object.keys(metaPatch).length > 0) ctx.library.update(key, metaPatch)
    pushUndo(ctx, '新建本地书签', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'local:update', (event, id, rawPatch) => {
    const bookmarkId = asString(id, '书签 ID')
    if (!isRecord(rawPatch)) throw new Error('更新参数无效')
    const patch: { title?: string; url?: string; folderPath?: string[] } = {}
    if (typeof rawPatch.title === 'string') patch.title = rawPatch.title
    if (typeof rawPatch.url === 'string') patch.url = rawPatch.url
    if (Array.isArray(rawPatch.folderPath)) {
      patch.folderPath = (rawPatch.folderPath as unknown[])
        .filter((item): item is string => typeof item === 'string')
        .slice(0, 20)
    }
    const before = captureStores(ctx)
    const previous = ctx.local.get(bookmarkId)
    const result = ctx.local.update(bookmarkId, patch)
    const newKey = itemKey(canonicalizeUrl(result.bookmark.url).canonicalUrl)
    if (previous) {
      const oldKey = itemKey(canonicalizeUrl(previous.url).canonicalUrl)
      if (oldKey !== newKey && !ctx.library.data.items[newKey]) {
        ctx.library.copyMeta(oldKey, newKey)
      }
    }
    const metaPatch: Partial<LocalItemMeta> = {}
    if (Array.isArray(rawPatch.tags)) {
      metaPatch.tags = [
        ...new Set(
          (rawPatch.tags as unknown[])
            .filter((item): item is string => typeof item === 'string')
            .map((tag) => tag.trim())
            .filter(Boolean)
        )
      ].slice(0, 50)
    }
    if (typeof rawPatch.note === 'string') metaPatch.note = rawPatch.note.slice(0, 20000)
    if (Object.keys(metaPatch).length > 0) ctx.library.update(newKey, metaPatch)
    pushUndo(ctx, '编辑本地书签', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'local:delete', (event, id) => {
    const bookmarkId = asString(id, '书签 ID')
    const before = captureStores(ctx)
    const removed = ctx.local.remove(bookmarkId)
    if (!removed) throw new Error('本地书签不存在')
    pushUndo(ctx, '删除本地书签', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'collections:create', (event, name) => {
    const before = captureStores(ctx)
    ctx.library.createCollection(asString(name, '集合名称'))
    pushUndo(ctx, '新建集合', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'collections:update', (event, id, patch) => {
    if (!isRecord(patch)) throw new Error('集合参数无效')
    const collectionId = asString(id, '集合 ID')
    const before = captureStores(ctx)
    ctx.library.updateCollection(collectionId, {
      name: typeof patch.name === 'string' ? patch.name : undefined
    })
    pushUndo(ctx, '重命名集合', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'collections:delete', (event, id) => {
    const collectionId = asString(id, '集合 ID')
    const before = captureStores(ctx)
    ctx.library.deleteCollection(collectionId)
    pushUndo(ctx, '删除集合', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'collections:add-items', (event, ids, keys) => {
    const collectionIds = asStringArray(ids, '集合列表')
    const itemKeys = asStringArray(keys, '书签列表')
    const before = captureStores(ctx)
    ctx.library.addToCollections(collectionIds, itemKeys)
    pushUndo(ctx, '加入集合', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'collections:remove-items', (event, ids, keys) => {
    const collectionIds = asStringArray(ids, '集合列表')
    const itemKeys = asStringArray(keys, '书签列表')
    const before = captureStores(ctx)
    ctx.library.removeFromCollections(collectionIds, itemKeys)
    pushUndo(ctx, '移出集合', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'saved-views:create', (event, name, rawView) => {
    const before = captureStores(ctx)
    ctx.library.createSavedView(asString(name, '视图名称'), sanitizeView(rawView))
    pushUndo(ctx, '保存视图', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'saved-views:update', (event, id, patch) => {
    if (!isRecord(patch)) throw new Error('视图参数无效')
    const before = captureStores(ctx)
    ctx.library.updateSavedView(asString(id, '视图 ID'), {
      name: typeof patch.name === 'string' ? patch.name : undefined,
      view: patch.view === undefined ? undefined : sanitizeView(patch.view)
    })
    pushUndo(ctx, '更新视图', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'saved-views:delete', (event, id) => {
    const before = captureStores(ctx)
    ctx.library.deleteSavedView(asString(id, '视图 ID'))
    pushUndo(ctx, '删除视图', before)
    void event
    return broadcastSnapshot(ctx)
  })

  register(ctx, 'undo:state', () => ctx.undo.state())

  register(ctx, 'undo:pop', () => {
    const entry = ctx.undo.pop()
    if (!entry) throw new Error('没有可撤销的操作')
    entry.undo()
    const snapshot = broadcastSnapshot(ctx)
    return { label: entry.label, snapshot }
  })

  register(ctx, 'orders:save', (event, viewKey, keys) => {
    const key = asString(viewKey, '视图')
    const itemKeys = asStringArray(keys, '顺序')
    ctx.library.setOrder(key, itemKeys)
    void event
    return { saved: true }
  })

  register(ctx, 'open:url', async (event, rawUrl, key) => {
    const url = asString(rawUrl, '链接')
    if (url.length > 20000) throw new Error('链接过长')
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new Error('链接格式无效')
    }
    const allowed = ['http:', 'https:', 'file:', 'mailto:']
    if (!allowed.includes(parsed.protocol)) throw new Error('出于安全考虑，不支持打开该类型链接')
    if (process.env.BOOKMARKWALL_TEST_OPEN_LOG) {
      fs.appendFileSync(process.env.BOOKMARKWALL_TEST_OPEN_LOG, `${url}\n`, 'utf8')
    } else if (parsed.protocol === 'file:') {
      let filePath: string
      try {
        filePath = fileURLToPath(parsed)
      } catch {
        throw new Error('本地路径无效')
      }
      if (!fs.existsSync(filePath)) throw new Error('本地文件不存在')
      const error = await shell.openPath(filePath)
      if (error) throw new Error(error)
    } else {
      await shell.openExternal(url)
    }
    let meta: LocalItemMeta | undefined
    if (typeof key === 'string' && key) {
      const current = ctx.library.get(key)
      meta = ctx.library.update(key, {
        openCount: current.openCount + 1,
        lastOpenedAt: new Date().toISOString()
      })
    }
    void event
    return { ok: true, meta }
  })

  register(ctx, 'media:screenshot', (event, itemKey, _url, force) => {
    const key = asString(itemKey, '书签')
    const item = ctx.snapshot().items.find((candidate) => candidate.key === key)
    if (!item) throw new Error('书签不存在')
    ctx.screenshots.request(item.key, item.url, Boolean(force))
    void event
    return { queued: true }
  })

  register(ctx, 'media:shots', () => ctx.snapshot().shots)

  register(ctx, 'media:clear-cache', () => {
    ctx.screenshots.clearCache()
    ctx.favicons.clearCache()
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    return { cleared: true }
  })

  register(ctx, 'health:duplicates', () => {
    const snapshot = ctx.snapshot()
    const byKey = new Map(snapshot.items.map((item) => [item.key, item]))
    const groups: DuplicateGroup[] = findPossibleDuplicates(snapshot.items).map((group) => ({
      id: group.id,
      normalizedUrl: group.normalizedUrl,
      items: group.keys.map((key) => byKey.get(key)).filter((item): item is NonNullable<typeof item> => Boolean(item))
    }))
    return groups
  })

  register(ctx, 'health:check', async (event, keys) => {
    if (ctx.checker.isRunning()) throw new Error('已有失效检查在进行')
    if (ctx.settings.get().system.offline) throw new Error('离线模式下已禁用联网检查')
    let items = ctx.snapshot().items.filter((item) => ['http', 'https', 'file'].includes(item.scheme))
    if (keys !== undefined) {
      const selected = new Set(asStringArray(keys, '书签列表'))
      items = items.filter((item) => selected.has(item.key))
    }
    if (items.length === 0) return { checked: 0, cancelled: false }
    const settings = ctx.settings.get()
    const results = await ctx.checker.check(
      items,
      { timeoutMs: settings.healthCheck.timeoutMs, concurrency: settings.healthCheck.concurrency },
      (progress) => ctx.broadcast('health:progress', progress)
    )
    ctx.health.setMany(results)
    ctx.health.flush()
    const snapshot = ctx.refresh()
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return { checked: Object.keys(results).length, cancelled: false }
  })

  register(ctx, 'health:cancel', () => {
    ctx.checker.cancel()
    return { cancelled: true }
  })

  register(ctx, 'ai:get-config', () => ctx.ai.view())

  register(ctx, 'ai:set-config', (event, patch) => {
    if (!isRecord(patch)) throw new Error('AI 配置无效')
    const view = ctx.ai.setConfig({
      preset: patch.preset as never,
      baseUrl: typeof patch.baseUrl === 'string' ? patch.baseUrl : undefined,
      model: typeof patch.model === 'string' ? patch.model : undefined,
      temperature: typeof patch.temperature === 'number' ? patch.temperature : undefined,
      autoApply: typeof patch.autoApply === 'boolean' ? patch.autoApply : undefined,
      taxonomy: Array.isArray(patch.taxonomy)
        ? (patch.taxonomy as unknown[]).filter((item): item is string => typeof item === 'string')
        : undefined,
      apiKey: typeof patch.apiKey === 'string' ? patch.apiKey : undefined,
      clearKey: patch.clearKey === true
    })
    void event
    return view
  })

  register(ctx, 'ai:test', async () => {
    if (ctx.settings.get().system.offline) throw new Error('离线模式下已禁用 AI 服务')
    const reply = await ctx.ai.test()
    return { reply }
  })

  register(ctx, 'ai:classify', async (event, keys) => {
    if (ctx.settings.get().system.offline) throw new Error('离线模式下已禁用 AI 服务')
    if (ctx.ai.isRunning()) throw new Error('已有 AI 任务在进行')
    const snapshot = ctx.snapshot()
    let items = snapshot.items
    if (keys !== undefined) {
      const selected = new Set(asStringArray(keys, '书签列表'))
      items = items.filter((item) => selected.has(item.key))
    }
    if (items.length === 0) return { suggestions: [] }
    const suggestions = await ctx.ai.classify(items, snapshot.sources)
    void event
    return { suggestions }
  })

  register(ctx, 'ai:cancel', () => {
    ctx.ai.cancel()
    return { cancelled: true }
  })

  register(ctx, 'ai:apply', (event, rawSuggestions) => {
    if (!Array.isArray(rawSuggestions)) throw new Error('AI 结果无效')
    const snapshot = ctx.snapshot()
    const known = new Set(snapshot.items.map((item) => item.key))
    for (const raw of rawSuggestions) {
      if (!isRecord(raw)) continue
      const key = typeof raw.key === 'string' ? raw.key : ''
      if (!known.has(key)) continue
      const current = ctx.library.get(key)
      const tags = [
        ...new Set([
          ...current.tags,
          ...(Array.isArray(raw.tags) ? (raw.tags as string[]).filter((tag) => typeof tag === 'string') : [])
        ])
      ].slice(0, 50)
      ctx.library.update(key, {
        tags,
        ai: {
          category: typeof raw.category === 'string' ? raw.category.slice(0, 40) : '其他',
          tags: tags.slice(0, 8),
          summary: typeof raw.summary === 'string' ? raw.summary.slice(0, 200) : '',
          model: typeof raw.model === 'string' ? raw.model.slice(0, 80) : '',
          at: typeof raw.at === 'string' ? raw.at : new Date().toISOString(),
          applied: true
        }
      })
    }
    const next = ctx.refresh()
    ctx.broadcast('bookmarks:changed', next)
    void event
    return next
  })

  register(ctx, 'ai:clear-cache', () => {
    ctx.ai.clearCache()
    return { cleared: true }
  })

  register(ctx, 'transfer:export-json', async (event) => {
    const result = await ctx.transfer.exportJson(ctx.getWindow())
    void event
    return result
  })

  register(ctx, 'transfer:export-html', async (event) => {
    const result = await ctx.transfer.exportHtml(ctx.getWindow())
    void event
    return result
  })

  register(ctx, 'transfer:import-html', async (event) => {
    const result = await ctx.transfer.importHtml(ctx.getWindow())
    ctx.broadcast('bookmarks:changed', ctx.refresh())
    void event
    return result
  })

  register(ctx, 'transfer:backup-now', () => ctx.transfer.backupNow())

  register(ctx, 'transfer:list-backups', () => ctx.transfer.list())

  register(ctx, 'transfer:restore', (event, id) => {
    const snapshot = ctx.transfer.restore(asString(id, '备份'))
    ctx.broadcast('bookmarks:changed', snapshot)
    void event
    return snapshot
  })

  register(ctx, 'app:info', (): AppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron ?? '',
      chrome: process.versions.chrome ?? '',
      node: process.versions.node ?? '',
      dataDir: ctx.paths.userData,
      logDir: ctx.paths.logDir,
      cacheDir: ctx.paths.cacheDir,
      platform: process.platform
    }
  })

  register(ctx, 'app:open-data-folder', async () => {
    await shell.openPath(ctx.paths.userData)
    return { opened: true }
  })

  register(ctx, 'app:open-log-folder', async () => {
    await shell.openPath(ctx.paths.logDir)
    return { opened: true }
  })

  register(ctx, 'app:quit', () => {
    ctx.quit()
    return { quitting: true }
  })
}
