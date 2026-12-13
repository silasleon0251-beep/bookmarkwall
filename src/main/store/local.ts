import fs from 'node:fs'
import crypto from 'node:crypto'
import type { LocalBookmark } from '@shared/types'
import { localStoreSchema } from '@shared/schema'
import { canonicalizeUrl } from '@main/sources/canonical'
import type { RawEntry } from '@main/sources/types'
import { readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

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

  constructor(private file: string) {}

  load(): void {
    if (statSafe(this.file) == null) {
      this.data = emptyLocal()
      return
    }
    const parsed = localStoreSchema.safeParse(readJsonUnknown(this.file))
    if (!parsed.success) {
      this.corrupt = true
      try {
        fs.renameSync(this.file, `${this.file}.corrupt-${Date.now()}`)
      } catch {
        /* ignore */
      }
      this.data = emptyLocal()
      return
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
    this.data.items.push(bookmark)
    this.save()
    return bookmark
  }

  update(
    id: string,
    patch: { title?: string; url?: string; folderPath?: string[] }
  ): { bookmark: LocalBookmark; oldUrl: string } {
    const bookmark = this.get(id)
    if (!bookmark) throw new Error('本地书签不存在')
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
    this.save()
    return { bookmark, oldUrl }
  }

  remove(id: string): LocalBookmark | null {
    const bookmark = this.get(id)
    if (!bookmark) return null
    this.data.items = this.data.items.filter((item) => item.id !== id)
    this.save()
    return bookmark
  }

  restore(bookmark: LocalBookmark): void {
    if (this.data.items.some((item) => item.id === bookmark.id)) return
    this.data.items.push({ ...bookmark, folderPath: [...bookmark.folderPath] })
    this.save()
  }

  captureUndo(): LocalBookmark[] {
    return JSON.parse(JSON.stringify(this.data.items)) as LocalBookmark[]
  }

  restoreUndo(items: LocalBookmark[]): void {
    this.data.items = JSON.parse(JSON.stringify(items)) as LocalBookmark[]
    this.save()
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
    this.data = {
      version: 1,
      updatedAt: new Date().toISOString(),
      items: items
        .filter((item) => item && typeof item.id === 'string' && typeof item.url === 'string')
        .map((item) => ({
          id: item.id,
          title: item.title || '',
          url: item.url,
          folderPath: normalizeFolderPath(item.folderPath),
          createdAt: item.createdAt || new Date().toISOString(),
          updatedAt: item.updatedAt || new Date().toISOString()
        }))
    }
    this.save()
  }

  save(): void {
    this.data.updatedAt = new Date().toISOString()
    writeJsonAtomic(this.file, this.data)
  }
}
