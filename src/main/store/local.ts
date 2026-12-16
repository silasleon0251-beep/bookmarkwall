import crypto from 'node:crypto'
import type { LocalBookmark } from '@shared/types'
import { localBookmarkSchema, localStoreSchema } from '@shared/schema'
import { canonicalizeUrl } from '@main/sources/canonical'
import type { RawEntry } from '@main/sources/types'
import { preserveOriginal, readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

export interface LocalData {
  version: number
  updatedAt: string
  items: LocalBookmark[]
}

function emptyLocal(): LocalData {
  return { version: 1, updatedAt: new Date().toISOString(), items: [] }
}

function normalizeFolderPath(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ['本地书签']
  const parts = raw
    .filter((part): part is string => typeof part === 'string')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 20)
  return parts.length > 0 ? parts : ['本地书签']
}

function normalizeUrl(raw: string): { url: string; canonicalUrl: string; domain: string } {
  const canonical = canonicalizeUrl(raw)
  if (!canonical.canonicalUrl || !['http', 'https', 'file', 'mailto'].includes(canonical.scheme)) {
    throw new Error('请输入有效的 http/https/file/mailto 链接')
  }
  return { url: canonical.url, canonicalUrl: canonical.canonicalUrl, domain: canonical.domain }
}

export class LocalStore {
  data: LocalData = emptyLocal()
  corrupt = false
  warning = ''

  constructor(private file: string) {}

  load(): void {
    this.corrupt = false
    this.warning = ''
    if (statSafe(this.file) == null) {
      this.data = emptyLocal()
      return
    }
    const raw = readJsonUnknown(this.file)
    let parsed = localStoreSchema.safeParse(raw)
    if (!parsed.success) {
      preserveOriginal(this.file)
      const rows = (raw as { items?: unknown } | null)?.items
      const valid = Array.isArray(rows) ? rows.flatMap(row => {
        const result = localBookmarkSchema.safeParse(row)
        return result.success ? [result.data] : []
      }) : []
      if (!valid.length) {
        this.corrupt = true
        this.warning = '本地书签无法读取，已保留原文件。请在备份与数据中检查备份。'
        this.data = emptyLocal()
        return
      }
      this.warning = '本地书签中有 ' + ((rows as unknown[]).length - valid.length) + ' 条异常，已跳过并保留原文件。'
      parsed = localStoreSchema.safeParse({ items: valid })
      if (!parsed.success) throw new Error('本地书签校验失败')
    }
    this.data = {
      version: 1,
      updatedAt: parsed.data.updatedAt || new Date().toISOString(),
      items: (parsed.data.items ?? []).map((item) => ({
        id: item.id,
        title: item.title ?? '',
        url: item.url,
        folderPath: normalizeFolderPath(item.folderPath),
        createdAt: item.createdAt || new Date().toISOString(),
        updatedAt: item.updatedAt || item.createdAt || new Date().toISOString()
      }))
    }
  }

  getAll(): LocalBookmark[] {
    return this.data.items
  }

  get(id: string): LocalBookmark | null {
    return this.data.items.find((item) => item.id === id) ?? null
  }

  findByCanonicalUrl(canonicalUrl: string, excludeId?: string): LocalBookmark | null {
    return (
      this.data.items.find(
        (item) => item.id !== excludeId && canonicalizeUrl(item.url).canonicalUrl === canonicalUrl
      ) ?? null
    )
  }

  create(input: { title?: string; url: string; folderPath?: string[] }): LocalBookmark {
    const normalized = normalizeUrl(input.url)
    if (this.findByCanonicalUrl(normalized.canonicalUrl)) {
      throw new Error('本地书签中已存在这个链接')
    }
    const now = new Date().toISOString()
    const title = (input.title ?? '').trim().slice(0, 300) || normalized.domain || normalized.url
    const bookmark: LocalBookmark = {
      id: crypto.randomUUID(),
      title,
      url: normalized.url,
      folderPath: normalizeFolderPath(input.folderPath),
      createdAt: now,
      updatedAt: now
    }
    this.persist([...this.data.items, bookmark])
    return bookmark
  }

  update(
    id: string,
    patch: { title?: string; url?: string; folderPath?: string[] }
  ): { bookmark: LocalBookmark; oldUrl: string } {
    const previous = this.get(id)
    if (!previous) throw new Error('本地书签不存在')
    const bookmark = { ...previous }
    const oldUrl = bookmark.url
    if (patch.url !== undefined) {
      const normalized = normalizeUrl(patch.url)
      if (this.findByCanonicalUrl(normalized.canonicalUrl, id)) {
        throw new Error('本地书签中已存在这个链接')
      }
      bookmark.url = normalized.url
    }
    if (patch.title !== undefined) {
      bookmark.title = patch.title.trim().slice(0, 300) || canonicalizeUrl(bookmark.url).domain || bookmark.url
    }
    if (patch.folderPath !== undefined) {
      bookmark.folderPath = normalizeFolderPath(patch.folderPath)
    }
    bookmark.updatedAt = new Date().toISOString()
    this.persist(this.data.items.map(row => row.id === id ? bookmark : row))
    return { bookmark, oldUrl }
  }

  remove(id: string): LocalBookmark | null {
    const bookmark = this.get(id)
    if (!bookmark) return null
    this.persist(this.data.items.filter((item) => item.id !== id))
    return bookmark
  }

  restore(bookmark: LocalBookmark): void {
    if (this.data.items.some((item) => item.id === bookmark.id)) return
    this.persist([...this.data.items, { ...bookmark, folderPath: [...bookmark.folderPath] }])
  }

  captureUndo(): LocalBookmark[] {
    return JSON.parse(JSON.stringify(this.data.items)) as LocalBookmark[]
  }

  restoreUndo(items: LocalBookmark[]): void {
    this.persist(structuredClone(items))
  }

  toRawEntries(): RawEntry[] {
    return this.data.items.map((item) => ({
      sourceId: 'local',
      sourceLabel: '本地书签',
      browser: 'local',
      profile: '',
      id: `local-${item.id}`,
      title: item.title,
      url: item.url,
      folderPath: item.folderPath,
      dateAdded: item.createdAt,
      dateLastUsed: null
    }))
  }

  replaceAll(items: LocalBookmark[]): void {
    this.persist(items.map(item => ({ ...item, folderPath: normalizeFolderPath(item.folderPath) })))
  }

  private persist(items: LocalBookmark[]): void {
    const next = { version: 1, updatedAt: new Date().toISOString(), items }
    writeJsonAtomic(this.file, next)
    this.data = next
  }
}
