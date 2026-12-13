import fs from 'node:fs'
import crypto from 'node:crypto'
import type { Collection, LocalItemMeta, SavedView, ViewState } from '@shared/types'
import { librarySchema, normalizeLocalMeta, savedViewStateSchema } from '@shared/schema'
import { readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

export interface LibraryUndoSnapshot {
  items: Record<string, LocalItemMeta>
  collections: Collection[]
  savedViews: SavedView[]
  tagVocabulary: string[]
}

export interface LibraryData {
  version: 2
  updatedAt: string
  items: Record<string, LocalItemMeta>
  orders: Record<string, string[]>
  tagVocabulary: string[]
  collections: Collection[]
  savedViews: SavedView[]
}

function emptyLibrary(): LibraryData {
  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    items: {},
    orders: {},
    tagVocabulary: [],
    collections: [],
    savedViews: []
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
        collectionId: typeof view.collectionId === 'string' ? view.collectionId : null
      },
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString()
    })
  }
  return result.slice(0, 200)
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
  return {
    version: 2,
    updatedAt: typeof parsed.data.updatedAt === 'string' ? parsed.data.updatedAt : new Date().toISOString(),
    items,
    orders,
    tagVocabulary: (parsed.data.tagVocabulary ?? []).filter((tag): tag is string => typeof tag === 'string'),
    collections: normalizeCollections(parsed.data.collections),
    savedViews: normalizeSavedViews(parsed.data.savedViews)
  }
}

export class LibraryStore {
  data: LibraryData = emptyLibrary()
  corrupt = false
  private timer: NodeJS.Timeout | null = null
  private dirty = false

  constructor(private file: string) {}

  load(): void {
    const exists = statSafe(this.file) != null
    if (!exists) {
      this.data = emptyLibrary()
      return
    }
    const raw = readJsonUnknown(this.file)
    if (raw == null || !librarySchema.safeParse(raw).success) {
      this.corrupt = true
      this.quarantineCorruptFile()
      this.data = emptyLibrary()
      return
    }
    this.data = normalizeLibrary(raw)
  }

  private quarantineCorruptFile(): void {
    try {
      fs.renameSync(this.file, `${this.file}.corrupt-${Date.now()}`)
    } catch {
      /* ignore */
    }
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
        tagVocabulary: this.data.tagVocabulary
      })
    ) as LibraryUndoSnapshot
  }

  restoreUndo(snapshot: LibraryUndoSnapshot): void {
    this.data.items = JSON.parse(JSON.stringify(snapshot.items)) as Record<string, LocalItemMeta>
    this.data.collections = JSON.parse(JSON.stringify(snapshot.collections)) as Collection[]
    this.data.savedViews = JSON.parse(JSON.stringify(snapshot.savedViews)) as SavedView[]
    this.data.tagVocabulary = [...snapshot.tagVocabulary]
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
    this.data = normalizeLibrary(data)
    this.dirty = true
    this.flush()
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

  flush(): void {
    if (!this.dirty) return
    this.dirty = false
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    try {
      writeJsonAtomic(this.file, this.data)
    } catch {
      this.dirty = true
    }
  }

  parseItem(raw: unknown): LocalItemMeta {
    return normalizeLocalMeta(raw)
  }
}
