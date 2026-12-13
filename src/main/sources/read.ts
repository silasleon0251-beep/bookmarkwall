import fs from 'node:fs'
import path from 'node:path'
import type { AppSettings, SourceInfo } from '@shared/types'
import { flattenBookmarks, parseBookmarkJson } from './chromium'
import type { DetectedSource, RawEntry } from './types'
import { ensureDir, listFiles, readText, statSafe, writeTextAtomic } from '../store/atomic'

export interface ScanResult {
  entries: RawEntry[]
  sources: SourceInfo[]
  warnings: string[]
}

function safeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '_')
}

function readWithRetry(file: string): string {
  let lastError: unknown
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return fs.readFileSync(file, 'utf8')
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

function latestCachedSource(dir: string, sourceId: string): string | null {
  const prefix = `${safeName(sourceId)}-`
  const files = listFiles(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
    .sort()
  return files.length > 0 ? path.join(dir, files[files.length - 1]) : null
}

function storeSourceCache(dir: string, sourceId: string, mtimeMs: number, raw: string): void {
  ensureDir(dir)
  const file = path.join(dir, `${safeName(sourceId)}-${Math.round(mtimeMs)}.json`)
  if (fs.existsSync(file)) return
  try {
    writeTextAtomic(file, raw)
  } catch {
    return
  }
  const prefix = `${safeName(sourceId)}-`
  const stale = listFiles(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
    .sort()
    .slice(0, -3)
  for (const name of stale) {
    try {
      fs.rmSync(path.join(dir, name), { force: true })
    } catch {
      /* ignore */
    }
  }
}

function enabledFor(
  source: DetectedSource,
  count: number,
  settings: AppSettings,
  mainCounts: Map<string, number>
): boolean {
  const explicit = settings.sources.overrides[source.id]
  if (typeof explicit === 'boolean') return explicit
  if (source.kind === 'custom') {
    return source.customEnabled !== false && count > 0
  }
  if (source.fromBackup) {
    const mainKey = `chrome:${source.profile}`
    const mainCount = mainCounts.get(mainKey) ?? 0
    return count > 0 && mainCount === 0
  }
  return count > 0
}

export function scanSources(detected: DetectedSource[], settings: AppSettings, sourceCacheDir: string): ScanResult {
  const warnings: string[] = []
  const entries: RawEntry[] = []
  const sources: SourceInfo[] = []
  const counts = new Map<string, number>()

  for (const source of detected) {
    const stat = statSafe(source.filePath)
    let sourceEntries: RawEntry[] = []
    let error: string | undefined
    let warning: string | undefined
    let raw: string | null = null

    if (!stat) {
      error = '文件不存在'
    } else {
      try {
        raw = readWithRetry(source.filePath)
        const parsed = parseBookmarkJson(raw)
        sourceEntries = flattenBookmarks(parsed, {
          sourceId: source.id,
          sourceLabel: source.label,
          browser: source.browser,
          profile: source.profile
        })
        storeSourceCache(sourceCacheDir, source.id, stat.mtimeMs, raw)
      } catch (readError) {
        const cached = latestCachedSource(sourceCacheDir, source.id)
        if (cached) {
          const cachedRaw = readText(cached)
          if (cachedRaw) {
            try {
              const parsed = parseBookmarkJson(cachedRaw)
              sourceEntries = flattenBookmarks(parsed, {
                sourceId: source.id,
                sourceLabel: source.label,
                browser: source.browser,
                profile: source.profile
              })
              warning = `读取失败，使用 ${new Date(stat.mtimeMs).toLocaleString('zh-CN')} 的缓存快照`
            } catch {
              error = readError instanceof Error ? readError.message : String(readError)
            }
          } else {
            error = readError instanceof Error ? readError.message : String(readError)
          }
        } else {
          error = readError instanceof Error ? readError.message : String(readError)
        }
      }
    }

    if (!error && sourceEntries.length === 0 && stat) {
      warning = warning ?? '书签文件为空'
    }
    if (error) {
      warnings.push(`${source.label}：${error}`)
    }
    if (warning && !error) {
      warnings.push(`${source.label}：${warning}`)
    }

    counts.set(source.id, sourceEntries.length)
    entries.push(...sourceEntries)
    sources.push({
      id: source.id,
      label: source.label,
      browser: source.browser,
      profile: source.profile,
      filePath: source.filePath,
      enabled: false,
      available: Boolean(stat),
      fromBackup: source.fromBackup,
      kind: source.kind,
      count: sourceEntries.length,
      mtime: stat ? new Date(stat.mtimeMs).toISOString() : null,
      error,
      warning
    })
  }

  const mainCounts = new Map<string, number>()
  for (const source of detected) {
    if (source.fromBackup) continue
    const count = counts.get(source.id) ?? 0
    mainCounts.set(source.id, count)
  }

  for (const info of sources) {
    const source = detected.find((item) => item.id === info.id)
    if (!source) continue
    info.enabled = enabledFor(source, info.count, settings, mainCounts)
  }

  return { entries, sources, warnings }
}
