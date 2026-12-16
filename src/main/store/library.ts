import crypto from 'node:crypto'
import type { WidgetCommand, Collection, LocalFolder, LocalItemMeta, Page, SavedView, ViewState } from '@shared/types'
import { librarySchema, normalizeLocalMeta, savedViewStateSchema } from '@shared/schema'
import { preserveOriginal, readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

export interface LibraryUndoSnapshot {
  items: Record<string, LocalItemMeta>
  collections: Collection[]
  savedViews: SavedView[]
  tagVocabulary: string[]
  localFolders: LocalFolder[]
  folderAssignments: Record<string, string>
  pages: Page[]
  pageOrder: string[]
}

export interface LibraryData {
  version: 3
  widgetReceipts: string[]
  updatedAt: string
  items: Record<string, LocalItemMeta>
  orders: Record<string, string[]>
  tagVocabulary: string[]
  collections: Collection[]
  savedViews: SavedView[]
  localFolders: LocalFolder[]
  folderAssignments: Record<string, string>
  pages: Page[]
  pageOrder: string[]
}

function emptyLibrary(): LibraryData {
  return {
    version: 3,
    widgetReceipts: [],
    updatedAt: new Date().toISOString(),
    items: {},
    orders: {},
    tagVocabulary: [],
    collections: [],
    savedViews: [],
    localFolders: [],
    folderAssignments: {},
    pages: [],
    pageOrder: []
  }
}

function cloneMeta(meta: LocalItemMeta): LocalItemMeta {
  return {
    ...meta,
    tags: [...meta.tags],
    ai: meta.ai ? { ...meta.ai, tags: [...meta.ai.tags] } : null
  }
}

function normalizeCollections(raw: unknown): Collection[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: Collection[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    result.push({
      id,
      name: name.slice(0, 80),
      itemKeys: Array.isArray(record.itemKeys)
        ? [...new Set(record.itemKeys.filter((key): key is string => typeof key === 'string'))].slice(0, 100000)
        : [],
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString()
    })
  }
  return result.slice(0, 200)
}

function normalizeSavedViews(raw: unknown): SavedView[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: SavedView[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    const parsedView = savedViewStateSchema.safeParse(record.view)
    const view = (parsedView.success ? parsedView.data : {}) as Partial<ViewState>
    result.push({
      id,
      name: name.slice(0, 80),
      view: {
        smart: view.smart ?? 'all',
        sourceIds: Array.isArray(view.sourceIds) ? view.sourceIds.filter((value): value is string => typeof value === 'string') : [],
        folderKey: typeof view.folderKey === 'string' ? view.folderKey : null,
        tag: typeof view.tag === 'string' ? view.tag : null,
        query: typeof view.query === 'string' ? view.query : '',
        sort: view.sort ?? 'default',
        groupByFolder: view.groupByFolder === true,
        pinnedOnly: view.pinnedOnly === true,
        collectionId: typeof view.collectionId === 'string' ? view.collectionId : null,
        pageId: typeof view.pageId === 'string' && view.pageId ? view.pageId : 'all',
        localFolderId: typeof view.localFolderId === 'string' ? view.localFolderId : null,
        groupMode: view.groupMode === 'local' ? 'local' : 'browser'
      },
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString()
    })
  }
  return result.slice(0, 200)
}

function normalizeLocalFolders(raw: unknown): LocalFolder[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: LocalFolder[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!id || !name || id === 'all' || seen.has(id)) continue
    seen.add(id)
    result.push({
      id,
      name: name.slice(0, 120),
      parentId: typeof record.parentId === 'string' && record.parentId.trim() ? record.parentId.trim() : null,
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString()
    })
  }
  const ids = new Set(result.map((folder) => folder.id))
  for (const folder of result) {
    if (folder.parentId && (folder.parentId === folder.id || !ids.has(folder.parentId))) folder.parentId = null
  }
  // Break accidental parent cycles.
  for (const folder of result) {
    const visited = new Set<string>([folder.id])
    let cursor: LocalFolder | undefined = folder
    while (cursor?.parentId) {
      if (visited.has(cursor.parentId)) {
        cursor.parentId = null
        break
      }
      visited.add(cursor.parentId)
      cursor = result.find((candidate) => candidate.id === cursor?.parentId)
    }
  }
  return result.slice(0, 500)
}

function normalizePages(raw: unknown): Page[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: Page[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    if (!id || !name || id === 'all' || seen.has(id)) continue
    seen.add(id)
    const background = record.background && typeof record.background === 'object' && !Array.isArray(record.background)
      ? (record.background as Record<string, unknown>)
      : {}
    const colors = Array.isArray(background.colors)
      ? background.colors.filter((color): color is string => typeof color === 'string' && /^#[0-9a-f]{3,8}$/i.test(color)).slice(0, 4)
      : []
    result.push({
      id,
      name: name.slice(0, 80),
      icon: typeof record.icon === 'string' ? record.icon.trim().slice(0, 24) : '📌',
      background: {
        type: background.type === 'gradient' ? 'gradient' : 'solid',
        colors: colors.length > 0 ? colors : ['#25324d']
      },
      itemKeys: Array.isArray(record.itemKeys)
        ? [...new Set(record.itemKeys.filter((key): key is string => typeof key === 'string'))].slice(0, 100000)
        : [],
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString()
    })
  }
  return result.slice(0, 100)
}

export function normalizeLibrary(raw: unknown): LibraryData {
  const parsed = librarySchema.safeParse(raw)
  if (!parsed.success) return emptyLibrary()
  const items: Record<string, LocalItemMeta> = {}
  for (const [key, value] of Object.entries(parsed.data.items ?? {})) {
    items[key] = normalizeLocalMeta(value)
  }
  const orders: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(parsed.data.orders ?? {})) {
    if (Array.isArray(value)) orders[key] = value.filter((item): item is string => typeof item === 'string')
  }
  const localFolders = normalizeLocalFolders(parsed.data.localFolders)
  const folderIds = new Set(localFolders.map((folder) => folder.id))
  const folderAssignments: Record<string, string> = {}
  for (const [key, value] of Object.entries(parsed.data.folderAssignments ?? {})) {
    if (typeof value === 'string' && folderIds.has(value)) folderAssignments[key] = value
  }
  const pages = normalizePages(parsed.data.pages)
  const pageIds = new Set(pages.map((page) => page.id))
  const pageOrder = [...new Set(
    (parsed.data.pageOrder ?? []).filter((id): id is string => typeof id === 'string' && pageIds.has(id))
  )]
  for (const page of pages) {
    if (!pageOrder.includes(page.id)) pageOrder.push(page.id)
  }
  return {
    version: 3,
    widgetReceipts: parsed.data.widgetReceipts,
    updatedAt: typeof parsed.data.updatedAt === 'string' ? parsed.data.updatedAt : new Date().toISOString(),
    items,
    orders,
    tagVocabulary: (parsed.data.tagVocabulary ?? []).filter((tag): tag is string => typeof tag === 'string'),
    collections: normalizeCollections(parsed.data.collections),
    savedViews: normalizeSavedViews(parsed.data.savedViews),
    localFolders,
    folderAssignments,
    pages,
    pageOrder
  }
}

export class LibraryStore {
  data: LibraryData = emptyLibrary()
  corrupt = false
  warning = ''
  private timer: NodeJS.Timeout | null = null
  private dirty = false
  private saveFailed = false
  onSaveState?: (failed: boolean) => void

  constructor(private file: string) {}

  load(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.markSaved()
    this.corrupt = false
    this.warning = ''
    const exists = statSafe(this.file) != null
    if (!exists) {
      this.data = emptyLibrary()
      return
    }
    const raw = readJsonUnknown(this.file)
    if (raw == null || !librarySchema.safeParse(raw).success) {
      this.corrupt = true
      preserveOriginal(this.file)
      this.warning = '整理信息损坏，已保留原文件，未找到有效备份。'
      this.data = emptyLibrary()
      return
    }
    this.data = normalizeLibrary(raw)
  }

  getAll(): Record<string, LocalItemMeta> {
    return this.data.items
  }

  get(key: string): LocalItemMeta {
    return this.data.items[key] ?? normalizeLocalMeta(undefined)
  }

  clone(key: string): LocalItemMeta {
    return cloneMeta(this.get(key))
  }

  update(key: string, patch: Partial<LocalItemMeta>): LocalItemMeta {
    const current = this.get(key)
    const next = normalizeLocalMeta({ ...current, ...patch })
    this.data.items[key] = next
    for (const tag of next.tags) {
      if (!this.data.tagVocabulary.includes(tag)) this.data.tagVocabulary.push(tag)
    }
    this.touch()
    return next
  }

  // Commit the action and its receipt in one rename. Failed writes leave both unchanged.
  commitWidgetCommand(key: string, command: WidgetCommand): boolean {
    if (this.data.widgetReceipts.includes(command.id)) return false
    const current = this.get(key)
    const next = { ...current }
    switch (command.type) {
      case 'opened':
        next.openCount++
        if (!current.lastOpenedAt || Date.parse(command.createdAt) > Date.parse(current.lastOpenedAt)) {
          next.lastOpenedAt = command.createdAt
        }
        break
      case 'pin':
      case 'unpin':
        next.pinned = command.type === 'pin'
        break
      case 'hide':
      case 'unhide':
        next.hidden = command.type === 'hide'
        break
      default:
        throw new Error('未知小组件操作')
    }
    const data = {
      ...this.data, updatedAt: new Date().toISOString(),
      items: { ...this.data.items, [key]: next },
      widgetReceipts: [...this.data.widgetReceipts, command.id]
    }
    writeJsonAtomic(this.file, data)
    this.data = data
    this.markSaved()
    return true
  }

  bulkUpdate(keys: string[], patch: Partial<LocalItemMeta>): void {
    for (const key of keys) {
      const current = this.get(key)
      const next = normalizeLocalMeta({ ...current, ...patch })
      this.data.items[key] = next
      for (const tag of next.tags) {
        if (!this.data.tagVocabulary.includes(tag)) this.data.tagVocabulary.push(tag)
      }
    }
    this.touch()
  }

  bulkTags(keys: string[], add: string[], remove: string[]): void {
    const addSet = new Set(add.map((tag) => tag.trim()).filter(Boolean))
    const removeSet = new Set(remove.map((tag) => tag.trim()).filter(Boolean))
    for (const key of keys) {
      const current = this.get(key)
      const tags = [...current.tags.filter((tag) => !removeSet.has(tag))]
      for (const tag of addSet) {
        if (!tags.includes(tag)) tags.push(tag)
      }
      this.data.items[key] = normalizeLocalMeta({ ...current, tags: tags.slice(0, 50) })
    }
    this.touch()
  }

  setOrder(viewKey: string, keys: string[]): void {
    this.data.orders[viewKey] = keys.filter((key): key is string => typeof key === 'string')
    this.touch()
  }

  getOrder(viewKey: string): string[] {
    return this.data.orders[viewKey] ?? []
  }

  removeItem(key: string): void {
    delete this.data.items[key]
    this.touch()
  }

  captureUndo(): LibraryUndoSnapshot {
    return JSON.parse(
      JSON.stringify({
        items: this.data.items,
        collections: this.data.collections,
        savedViews: this.data.savedViews,
        tagVocabulary: this.data.tagVocabulary,
        localFolders: this.data.localFolders,
        folderAssignments: this.data.folderAssignments,
        pages: this.data.pages,
        pageOrder: this.data.pageOrder
      })
    ) as LibraryUndoSnapshot
  }

  restoreUndo(snapshot: LibraryUndoSnapshot): void {
    this.data.items = JSON.parse(JSON.stringify(snapshot.items)) as Record<string, LocalItemMeta>
    this.data.collections = JSON.parse(JSON.stringify(snapshot.collections)) as Collection[]
    this.data.savedViews = JSON.parse(JSON.stringify(snapshot.savedViews)) as SavedView[]
    this.data.tagVocabulary = [...snapshot.tagVocabulary]
    this.data.localFolders = JSON.parse(JSON.stringify(snapshot.localFolders ?? [])) as LocalFolder[]
    this.data.folderAssignments = { ...(snapshot.folderAssignments ?? {}) }
    this.data.pages = JSON.parse(JSON.stringify(snapshot.pages ?? [])) as Page[]
    this.data.pageOrder = [...(snapshot.pageOrder ?? [])]
    this.touch()
  }

  /** 复制元数据到新 key；目标已有元数据时不动。 */
  copyMeta(oldKey: string, newKey: string): boolean {
    if (oldKey === newKey || !this.data.items[oldKey] || this.data.items[newKey]) return false
    this.data.items[newKey] = cloneMeta(this.data.items[oldKey])
    this.touch()
    return true
  }

  renameTag(from: string, to: string): number {
    const source = from.trim()
    const target = to.trim()
    if (!source || !target || source === target) return 0
    let changed = 0
    for (const [key, meta] of Object.entries(this.data.items)) {
      if (!meta.tags.includes(source)) continue
      const tags = meta.tags.map((tag) => (tag === source ? target : tag))
      this.data.items[key] = normalizeLocalMeta({ ...meta, tags: [...new Set(tags)] })
      changed += 1
    }
    this.data.tagVocabulary = [...new Set(this.data.tagVocabulary.map((tag) => (tag === source ? target : tag)))]
    if (changed > 0) this.touch()
    return changed
  }

  mergeTags(sources: string[], target: string): number {
    const targetTag = target.trim()
    if (!targetTag) return 0
    const sourceSet = new Set(sources.map((tag) => tag.trim()).filter((tag) => tag && tag !== targetTag))
    if (sourceSet.size === 0) return 0
    let changed = 0
    for (const [key, meta] of Object.entries(this.data.items)) {
      if (!meta.tags.some((tag) => sourceSet.has(tag))) continue
      const tags = meta.tags.map((tag) => (sourceSet.has(tag) ? targetTag : tag))
      this.data.items[key] = normalizeLocalMeta({ ...meta, tags: [...new Set(tags)] })
      changed += 1
    }
    this.data.tagVocabulary = [...new Set(this.data.tagVocabulary.map((tag) => (sourceSet.has(tag) ? targetTag : tag)))]
    if (changed > 0) this.touch()
    return changed
  }

  deleteTag(tag: string): number {
    const target = tag.trim()
    if (!target) return 0
    let changed = 0
    for (const [key, meta] of Object.entries(this.data.items)) {
      if (!meta.tags.includes(target)) continue
      this.data.items[key] = normalizeLocalMeta({ ...meta, tags: meta.tags.filter((item) => item !== target) })
      changed += 1
    }
    this.data.tagVocabulary = this.data.tagVocabulary.filter((item) => item !== target)
    if (changed > 0) this.touch()
    return changed
  }

  listLocalFolders(): LocalFolder[] {
    return this.data.localFolders
  }

  createLocalFolder(name: string, parentId: string | null): LocalFolder {
    const trimmed = name.trim().slice(0, 120)
    if (!trimmed) throw new Error('文件夹名称不能为空')
    if (parentId && !this.data.localFolders.some((folder) => folder.id === parentId)) throw new Error('父文件夹不存在')
    const now = new Date().toISOString()
    const folder: LocalFolder = { id: crypto.randomUUID(), name: trimmed, parentId, createdAt: now, updatedAt: now }
    this.data.localFolders.push(folder)
    this.touch()
    return folder
  }

  updateLocalFolder(id: string, patch: { name?: string; parentId?: string | null }): LocalFolder {
    const folder = this.data.localFolders.find((item) => item.id === id)
    if (!folder) throw new Error('文件夹不存在')
    if (patch.name !== undefined) {
      const name = patch.name.trim().slice(0, 120)
      if (!name) throw new Error('文件夹名称不能为空')
      folder.name = name
    }
    if (patch.parentId !== undefined) {
      const parentId = patch.parentId
      if (parentId === id) throw new Error('不能移动到自身')
      if (parentId && !this.data.localFolders.some((item) => item.id === parentId)) throw new Error('父文件夹不存在')
      if (parentId) {
        let cursor: LocalFolder | undefined = this.data.localFolders.find((item) => item.id === parentId)
        while (cursor) {
          if (cursor.id === id) throw new Error('不能移动到自己的子文件夹')
          cursor = cursor.parentId ? this.data.localFolders.find((item) => item.id === cursor?.parentId) : undefined
        }
      }
      folder.parentId = parentId
    }
    folder.updatedAt = new Date().toISOString()
    this.touch()
    return folder
  }

  deleteLocalFolder(id: string): void {
    const folder = this.data.localFolders.find((item) => item.id === id)
    if (!folder) throw new Error('文件夹不存在')
    const parentId = folder.parentId
    for (const child of this.data.localFolders) {
      if (child.parentId === id) child.parentId = parentId
    }
    for (const [key, folderId] of Object.entries(this.data.folderAssignments)) {
      if (folderId === id) {
        if (parentId) this.data.folderAssignments[key] = parentId
        else delete this.data.folderAssignments[key]
      }
    }
    this.data.localFolders = this.data.localFolders.filter((item) => item.id !== id)
    this.touch()
  }

  assignFolder(key: string, folderId: string | null): void {
    if (folderId && !this.data.localFolders.some((folder) => folder.id === folderId)) throw new Error('文件夹不存在')
    if (folderId) this.data.folderAssignments[key] = folderId
    else delete this.data.folderAssignments[key]
    this.touch()
  }

  listPages(): Page[] {
    return this.data.pages
  }

  createPage(input: { name: string; icon?: string; background?: Page['background'] }): Page {
    const name = input.name.trim().slice(0, 80)
    if (!name) throw new Error('页面名称不能为空')
    if (this.data.pages.length >= 100) throw new Error('页面数量已达上限')
    const now = new Date().toISOString()
    const colors = (input.background?.colors ?? []).filter((color) => /^#[0-9a-f]{3,8}$/i.test(color)).slice(0, 4)
    const page: Page = {
      id: crypto.randomUUID(),
      name,
      icon: (input.icon ?? '📌').trim().slice(0, 24) || '📌',
      background: { type: input.background?.type === 'gradient' ? 'gradient' : 'solid', colors: colors.length ? colors : ['#25324d'] },
      itemKeys: [],
      createdAt: now,
      updatedAt: now
    }
    this.data.pages.push(page)
    this.data.pageOrder.push(page.id)
    this.touch()
    return page
  }

  updatePage(id: string, patch: { name?: string; icon?: string; background?: Page['background'] }): Page {
    const page = this.data.pages.find((item) => item.id === id)
    if (!page) throw new Error('页面不存在')
    if (patch.name !== undefined) {
      const name = patch.name.trim().slice(0, 80)
      if (!name) throw new Error('页面名称不能为空')
      page.name = name
    }
    if (patch.icon !== undefined) page.icon = patch.icon.trim().slice(0, 24) || '📌'
    if (patch.background !== undefined) {
      const colors = (patch.background.colors ?? []).filter((color) => /^#[0-9a-f]{3,8}$/i.test(color)).slice(0, 4)
      page.background = {
        type: patch.background.type === 'gradient' ? 'gradient' : 'solid',
        colors: colors.length ? colors : ['#25324d']
      }
    }
    page.updatedAt = new Date().toISOString()
    this.touch()
    return page
  }

  deletePage(id: string): void {
    if (id === 'all') throw new Error('内置页面不能删除')
    if (!this.data.pages.some((page) => page.id === id)) throw new Error('页面不存在')
    this.data.pages = this.data.pages.filter((page) => page.id !== id)
    this.data.pageOrder = this.data.pageOrder.filter((pageId) => pageId !== id)
    this.touch()
  }

  reorderPages(ids: string[]): void {
    const known = new Set(this.data.pages.map((page) => page.id))
    const next = [...new Set(ids.filter((id) => known.has(id)))]
    for (const page of this.data.pages) if (!next.includes(page.id)) next.push(page.id)
    this.data.pageOrder = next
    this.touch()
  }

  addToPages(pageId: string, keys: string[]): void {
    if (pageId === 'all') return
    const page = this.data.pages.find((item) => item.id === pageId)
    if (!page) throw new Error('页面不存在')
    page.itemKeys = [...new Set([...page.itemKeys, ...keys])]
    page.updatedAt = new Date().toISOString()
    this.touch()
  }

  setPageItems(pageId: string, keys: string[]): void {
    const page = this.data.pages.find((item) => item.id === pageId)
    if (!page) throw new Error('页面不存在')
    const allowed = new Set(page.itemKeys)
    page.itemKeys = [...new Set(keys.filter((key) => allowed.has(key)))]
    page.updatedAt = new Date().toISOString()
    this.touch()
  }

  removeFromPages(pageId: string, keys: string[]): void {
    const page = this.data.pages.find((item) => item.id === pageId)
    if (!page) throw new Error('页面不存在')
    const set = new Set(keys)
    page.itemKeys = page.itemKeys.filter((key) => !set.has(key))
    page.updatedAt = new Date().toISOString()
    this.touch()
  }

  remapKey(oldKey: string, newKey: string): void {
    if (!oldKey || !newKey || oldKey === newKey) return
    if (this.data.folderAssignments[oldKey]) {
      this.data.folderAssignments[newKey] = this.data.folderAssignments[oldKey]
      delete this.data.folderAssignments[oldKey]
    }
    for (const page of this.data.pages) {
      if (!page.itemKeys.includes(oldKey)) continue
      page.itemKeys = [...new Set(page.itemKeys.map((key) => (key === oldKey ? newKey : key)))]
    }
    for (const collection of this.data.collections) {
      if (!collection.itemKeys.includes(oldKey)) continue
      collection.itemKeys = [...new Set(collection.itemKeys.map((key) => (key === oldKey ? newKey : key)))]
    }
    for (const [name, keys] of Object.entries(this.data.orders)) {
      if (!keys.includes(oldKey)) continue
      this.data.orders[name] = [...new Set(keys.map((key) => (key === oldKey ? newKey : key)))]
    }
    this.touch()
  }

  listCollections(): Collection[] {
    return this.data.collections
  }

  createCollection(name: string): Collection {
    const trimmed = name.trim().slice(0, 80)
    if (!trimmed) throw new Error('集合名称不能为空')
    if (this.data.collections.some((collection) => collection.name === trimmed)) {
      throw new Error('已存在同名集合')
    }
    const now = new Date().toISOString()
    const collection: Collection = {
      id: crypto.randomUUID(),
      name: trimmed,
      itemKeys: [],
      createdAt: now,
      updatedAt: now
    }
    this.data.collections.push(collection)
    this.touch()
    return collection
  }

  updateCollection(id: string, patch: { name?: string }): Collection {
    const collection = this.data.collections.find((item) => item.id === id)
    if (!collection) throw new Error('集合不存在')
    if (patch.name !== undefined) {
      const name = patch.name.trim().slice(0, 80)
      if (!name) throw new Error('集合名称不能为空')
      if (this.data.collections.some((item) => item.id !== id && item.name === name)) {
        throw new Error('已存在同名集合')
      }
      collection.name = name
    }
    collection.updatedAt = new Date().toISOString()
    this.touch()
    return collection
  }

  deleteCollection(id: string): void {
    this.data.collections = this.data.collections.filter((collection) => collection.id !== id)
    this.touch()
  }

  addToCollections(ids: string[], keys: string[]): void {
    const keySet = new Set(keys)
    for (const collection of this.data.collections) {
      if (!ids.includes(collection.id)) continue
      collection.itemKeys = [...new Set([...collection.itemKeys, ...keySet])]
      collection.updatedAt = new Date().toISOString()
    }
    this.touch()
  }

  removeFromCollections(ids: string[], keys: string[]): void {
    const keySet = new Set(keys)
    for (const collection of this.data.collections) {
      if (!ids.includes(collection.id)) continue
      collection.itemKeys = collection.itemKeys.filter((key) => !keySet.has(key))
      collection.updatedAt = new Date().toISOString()
    }
    this.touch()
  }

  createSavedView(name: string, view: ViewState): SavedView {
    const trimmed = name.trim().slice(0, 80)
    if (!trimmed) throw new Error('视图名称不能为空')
    if (this.data.savedViews.some((item) => item.name === trimmed)) {
      throw new Error('已存在同名视图')
    }
    const now = new Date().toISOString()
    const saved: SavedView = {
      id: crypto.randomUUID(),
      name: trimmed,
      view: { ...view, sourceIds: [...view.sourceIds] },
      createdAt: now,
      updatedAt: now
    }
    this.data.savedViews.push(saved)
    this.touch()
    return saved
  }

  updateSavedView(id: string, patch: { name?: string; view?: ViewState }): SavedView {
    const saved = this.data.savedViews.find((item) => item.id === id)
    if (!saved) throw new Error('视图不存在')
    if (patch.name !== undefined) {
      const name = patch.name.trim().slice(0, 80)
      if (!name) throw new Error('视图名称不能为空')
      if (this.data.savedViews.some((item) => item.id !== id && item.name === name)) {
        throw new Error('已存在同名视图')
      }
      saved.name = name
    }
    if (patch.view) saved.view = { ...patch.view, sourceIds: [...patch.view.sourceIds] }
    saved.updatedAt = new Date().toISOString()
    this.touch()
    return saved
  }

  deleteSavedView(id: string): void {
    this.data.savedViews = this.data.savedViews.filter((item) => item.id !== id)
    this.touch()
  }

  replaceAll(data: LibraryData): void {
    const next = normalizeLibrary(data)
    writeJsonAtomic(this.file, next)
    this.data = next
    this.markSaved()
  }

  private touch(): void {
    this.data.updatedAt = new Date().toISOString()
    this.dirty = true
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.flush()
    }, 150)
  }

  private markSaved(): void {
    this.dirty = false
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.saveFailed) {
      this.saveFailed = false
      this.onSaveState?.(false)
    }
  }

  flush(): void {
    if (!this.dirty) return
    try {
      writeJsonAtomic(this.file, this.data)
    } catch {
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => this.flush(), 5000)
      this.timer.unref()
      if (!this.saveFailed) {
        this.saveFailed = true
        this.onSaveState?.(true)
      }
      return
    }
    this.markSaved()
  }

  parseItem(raw: unknown): LocalItemMeta {
    return normalizeLocalMeta(raw)
  }
}
