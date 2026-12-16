import type { HealthInfo } from '@shared/types'
import { healthStoreSchema, normalizeHealth } from '@shared/schema'
import { readJsonUnknown, statSafe, writeJsonAtomic } from './atomic'

export interface HealthData {
  version: number
  updatedAt: string
  items: Record<string, HealthInfo>
}

function emptyHealth(): HealthData {
  return { version: 1, updatedAt: new Date().toISOString(), items: {} }
}

export class HealthStore {
  data: HealthData = emptyHealth()
  private timer: NodeJS.Timeout | null = null
  private dirty = false

  constructor(private file: string) {}

  load(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.dirty = false
    if (statSafe(this.file) == null) {
      this.data = emptyHealth()
      return
    }
    const raw = readJsonUnknown(this.file)
    const parsed = healthStoreSchema.safeParse(raw)
    if (!parsed.success) {
      this.data = emptyHealth()
      return
    }
    const items: Record<string, HealthInfo> = {}
    for (const [key, value] of Object.entries(parsed.data.items ?? {})) {
      const normalized = normalizeHealth(value)
      if (normalized) items[key] = normalized
    }
    this.data = { version: 1, updatedAt: parsed.data.updatedAt || new Date().toISOString(), items }
    this.prune()
  }

  getMap(): Record<string, HealthInfo> {
    return this.data.items
  }

  setMany(entries: Record<string, HealthInfo>): void {
    Object.assign(this.data.items, entries)
    this.touch()
  }

  replaceAll(entries: Record<string, HealthInfo>): void {
    this.data = { version: 1, updatedAt: new Date().toISOString(), items: entries }
    this.dirty = true
    this.flush()
  }

  prune(maxAgeDays = 90): void {
    const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
    let changed = false
    for (const [key, value] of Object.entries(this.data.items)) {
      const time = Date.parse(value.checkedAt)
      if (Number.isFinite(time) && time < cutoff) {
        delete this.data.items[key]
        changed = true
      }
    }
    if (changed) this.touch()
  }

  private touch(): void {
    this.data.updatedAt = new Date().toISOString()
    this.dirty = true
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.flush()
    }, 250)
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
}
