import fs from 'node:fs'
import type { LocalItemMeta } from '@shared/types'
import { librarySchema, normalizeLocalMeta } from '@shared/schema'
import { readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

export interface LibraryData {
  version: number
  updatedAt: string
  items: Record<string, LocalItemMeta>
  orders: Record<string, string[]>
  tagVocabulary: string[]
}

function emptyLibrary(): LibraryData {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    items: {},
    orders: {},
    tagVocabulary: []
  }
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
    version: 1,
    updatedAt: typeof parsed.data.updatedAt === 'string' ? parsed.data.updatedAt : new Date().toISOString(),
    items,
    orders,
    tagVocabulary: (parsed.data.tagVocabulary ?? []).filter((tag): tag is string => typeof tag === 'string')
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
