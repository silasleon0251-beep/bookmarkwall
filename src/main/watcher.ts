import fs from 'node:fs'
import path from 'node:path'
import { logWarn } from './logger'

export class SourceWatcher {
  private watchers = new Map<string, fs.FSWatcher>()
  private timer: NodeJS.Timeout | null = null
  private pollTimer: NodeJS.Timeout | null = null
  private mtimes = new Map<string, number>()
  private disposed = false

  constructor(
    private onChange: () => void,
    private getPaths: () => string[],
    private debounceMs = 800
  ) {}

  start(): void {
    this.sync()
    this.pollTimer = setInterval(() => this.poll(), 60000)
    if (this.pollTimer.unref) this.pollTimer.unref()
  }

  sync(): void {
    if (this.disposed) return
    const wanted = new Set(this.getPaths().map((file) => path.dirname(file)))
    for (const [dir, watcher] of this.watchers) {
      if (!wanted.has(dir)) {
        watcher.close()
        this.watchers.delete(dir)
      }
    }
    for (const dir of wanted) {
      if (this.watchers.has(dir)) continue
      try {
        const watcher = fs.watch(dir, { persistent: false }, (_event, fileName) => {
          const name = fileName ? fileName.toString() : ''
          if (!name || /^Bookmarks(\.bak)?$/i.test(name)) this.trigger()
        })
        watcher.on('error', () => {
          try {
            watcher.close()
          } catch {
            /* ignore */
          }
          this.watchers.delete(dir)
        })
        this.watchers.set(dir, watcher)
      } catch (error) {
        logWarn('watch failed', { dir, error: String(error) })
      }
    }
    this.poll()
  }

  private poll(): void {
    let changed = false
    for (const file of this.getPaths()) {
      try {
        const stat = fs.statSync(file)
        const previous = this.mtimes.get(file)
        if (previous !== undefined && previous !== stat.mtimeMs) changed = true
        this.mtimes.set(file, stat.mtimeMs)
      } catch {
        /* file may be missing */
      }
    }
    if (changed) this.trigger()
  }

  private trigger(): void {
    if (this.disposed) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      this.onChange()
    }, this.debounceMs)
  }

  dispose(): void {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
    if (this.pollTimer) clearInterval(this.pollTimer)
    for (const watcher of this.watchers.values()) {
      try {
        watcher.close()
      } catch {
        /* ignore */
      }
    }
    this.watchers.clear()
  }
}
