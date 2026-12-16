import { importedEntrySchema, importedStoreSchema } from '@shared/schema'
import type { RawEntry } from '@main/sources/types'
import { preserveOriginal, readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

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
  warning = ''

  constructor(private file: string) {}

  load(): void {
    if (statSafe(this.file) == null) {
      this.data = emptyImported()
      return
    }
    const raw = readJsonUnknown(this.file)
    let parsed = importedStoreSchema.safeParse(raw)
    if (!parsed.success) {
      preserveOriginal(this.file)
      const rows = (raw as { items?: unknown } | null)?.items
      if (!Array.isArray(rows)) {
        this.warning = '导入记录异常，已保留原文件。请在备份与数据中检查备份。'
        this.data = emptyImported()
        return
      }
      const valid = rows.flatMap(row => {
        const result = importedEntrySchema.safeParse(row)
        return result.success ? [result.data] : []
      })
      this.warning = '导入记录中有 ' + (rows.length - valid.length) + ' 条异常，已跳过并保留原文件。'
      parsed = importedStoreSchema.safeParse({ items: valid })
      if (!parsed.success) throw new Error('导入记录校验失败')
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
    const items = [...this.data.items]
    let added = 0
    for (const entry of entries) {
      if (!entry.url || seen.has(entry.url)) continue
      seen.add(entry.url)
      items.push(entry)
      added += 1
    }
    if (added > 0) {
      this.replaceAll(items)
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
    const next = {
      version: 1,
      updatedAt: new Date().toISOString(),
      items: items.filter((item) => Boolean(item.url))
    }
    writeJsonAtomic(this.file, next)
    this.data = next
  }
}
