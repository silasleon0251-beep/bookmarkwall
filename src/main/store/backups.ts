import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import path from 'node:path'
import type { BackupInfo, TransferBundle } from '@shared/types'
import { ensureDir, listFiles, readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

export interface BackupPayload {
  library: unknown
  imported: unknown
  local?: unknown
  health: unknown
  settings?: unknown
  icons?: Record<string, string>
}

function timestamp(): string {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')
}

export function createBackup(dir: string, payload: BackupPayload): BackupInfo {
  const fileName = `backup-${timestamp()}-${randomUUID()}.json`
  const bundle: TransferBundle = {
    format: 'bookmarkwall-backup',
    version: 3,
    exportedAt: new Date().toISOString(),
    settings: (payload.settings ?? undefined) as TransferBundle['settings'],
    library: payload.library,
    imported: payload.imported,
    local: payload.local,
    health: payload.health,
    icons: payload.icons
  }
  try {
    ensureDir(dir)
    writeJsonAtomic(path.join(dir, fileName), bundle)
    if (!isDeepStrictEqual(readBackup(dir, fileName), JSON.parse(JSON.stringify(bundle)))) throw new Error('备份回读不一致')
    pruneBackups(dir)
  } catch {
    throw new Error('备份失败，请检查磁盘空间和数据目录权限。未执行后续覆盖操作。')
  }
  const stat = statSafe(path.join(dir, fileName))
  return {
    id: fileName,
    fileName,
    createdAt: stat?.birthtime.toISOString() ?? new Date().toISOString(),
    size: stat?.size ?? 0,
    kind: 'bundle'
  }
}

export function listBackups(dir: string): BackupInfo[] {
  const result: BackupInfo[] = []
  for (const fileName of listFiles(dir)) {
    if (!fileName.endsWith('.json')) continue
    const file = path.join(dir, fileName)
    const stat = statSafe(file)
    if (!stat) continue
    result.push({
      id: fileName,
      fileName,
      createdAt: stat.mtime.toISOString(),
      size: stat.size,
      kind: 'bundle'
    })
  }
  return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function readBackup(dir: string, id: string): TransferBundle | null {
  const safe = path.basename(id)
  if (safe !== id || !safe.endsWith('.json')) return null
  const raw = readJsonUnknown(path.join(dir, safe))
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const bundle = raw as Partial<TransferBundle>
  if (bundle.format !== 'bookmarkwall-backup') return null
  return raw as TransferBundle
}

export function pruneBackups(dir: string): void {
  const backups = listBackups(dir)
  if (backups.length === 0) return
  const keep = new Set<string>()
  for (const backup of backups.slice(0, 20)) keep.add(backup.id)
  const days = new Map<string, string>()
  for (const backup of backups) {
    const day = backup.createdAt.slice(0, 10)
    if (!days.has(day)) days.set(day, backup.id)
  }
  let index = 0
  for (const [day, id] of days) {
    if (index >= 7) break
    keep.add(id)
    index += 1
    void day
  }
  for (const backup of backups) {
    if (!keep.has(backup.id)) {
      try {
        fs.rmSync(path.join(dir, backup.id), { force: true })
      } catch {
        /* ignore */
      }
    }
  }
}
