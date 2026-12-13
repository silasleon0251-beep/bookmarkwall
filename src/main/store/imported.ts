import { importedStoreSchema } from '@shared/schema'
import type { RawEntry } from '@main/sources/types'
import { readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

export interface ImportedEntry {
  title: string
  url: string
  folderPath: string[]
  addedAt: string | null
}

export interface ImportedData {
  version: number
  updatedAt: string
  items: ImportedEntry[]
}

function emptyImported(): ImportedData {
  return { version: 1, updatedAt: new Date().toISOString(), items: [] }
}

export class ImportedStore {
  data: ImportedData = emptyImported()
  private dirty = false

  constructor(private file: string) {}

  load(): void {
    if (statSafe(this.file) == null) {
      this.data = emptyImported()
      return
    }
    const parsed = importedStoreSchema.safeParse(readJsonUnknown(this.file))
    if (!parsed.success) {
      this.data = emptyImported()
      return
    }
    this.data = {
      version: 1,
      updatedAt: parsed.data.updatedAt || new Date().toISOString(),
      items: (parsed.data.items ?? []).map((item) => ({
        title: item.title || '',
        url: item.url || '',
        folderPath: item.folderPath ?? [],
        addedAt: item.addedAt ?? null
      }))
    }
  }

  getAll(): ImportedEntry[] {
    return this.data.items
  }

  addMany(entries: ImportedEntry[]): number {
    const seen = new Set(this.data.items.map((item) => item.url))
    let added = 0
    for (const entry of entries) {
      if (!entry.url || seen.has(entry.url)) continue
      seen.add(entry.url)
      this.data.items.push(entry)
      added += 1
    }
    if (added > 0) {
      this.data.updatedAt = new Date().toISOString()
      this.save()
    }
    return added
  }

  toRawEntries(): RawEntry[] {
    return this.data.items.map((item, index) => ({
      sourceId: 'imported',
      sourceLabel: '本地导入',
      browser: 'imported',
      profile: '',
      id: `imported-${index}`,
      title: item.title,
      url: item.url,
      folderPath: item.folderPath.length > 0 ? item.folderPath : ['本地导入'],
      dateAdded: item.addedAt,
      dateLastUsed: null
    }))
  }

  replaceAll(items: ImportedEntry[]): void {
    this.data = {
      version: 1,
      updatedAt: new Date().toISOString(),
      items: items.filter((item) => Boolean(item.url))
    }
    this.save()
  }

  save(): void {
    this.dirty = false
    try {
      writeJsonAtomic(this.file, this.data)
    } catch {
      this.dirty = true
    }
  }

  flush(): void {
    if (this.dirty) this.save()
  }
}
