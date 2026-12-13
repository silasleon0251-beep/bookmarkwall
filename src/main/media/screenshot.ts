import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow, session } from 'electron'
import type { ScreenshotEvent } from '@shared/types'
import { ensureDir } from '../store/atomic'
import { logWarn } from '../logger'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

interface Job {
  itemKey: string
  url: string
  force: boolean
}

export class ScreenshotService {
  private queue: Job[] = []
  private pending = new Set<string>()
  private activeWindow: BrowserWindow | null = null
  private running = false
  private disposed = false
  private onEvent: (event: ScreenshotEvent) => void
  private offline: () => boolean

  constructor(
    private dir: string,
    private ttlDays: number,
    onEvent: (event: ScreenshotEvent) => void,
    offline: () => boolean
  ) {
    ensureDir(dir)
    this.onEvent = onEvent
    this.offline = offline
    this.configureSession()
  }

  setTtlDays(days: number): void {
    this.ttlDays = Math.max(1, days)
  }

  private configureSession(): void {
    try {
      const shotSession = session.fromPartition('persist:screenshots')
      shotSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
      shotSession.on('will-download', (event) => event.preventDefault())
    } catch (error) {
      logWarn('screenshot session setup failed', { error: String(error) })
    }
  }

  private fileFor(itemKey: string): string {
    return path.join(this.dir, `${itemKey}.png`)
  }

  cachedSrc(itemKey: string): string | null {
    const file = this.fileFor(itemKey)
    try {
      const stat = fs.statSync(file)
      if (stat.size === 0) return null
      if (Date.now() - stat.mtimeMs > this.ttlDays * 24 * 60 * 60 * 1000) return null
      return `media://shot/${itemKey}.png?t=${Math.round(stat.mtimeMs)}`
    } catch {
      return null
    }
  }

  isCached(itemKey: string): boolean {
    return this.cachedSrc(itemKey) != null
  }

  request(itemKey: string, url: string, force = false): void {
    if (!/^[a-f0-9]{40}$/i.test(itemKey)) {
      this.onEvent({ itemKey, url, status: 'failed', message: '书签标识无效' })
      return
    }
    const scheme = (() => {
      try {
        return new URL(url).protocol
      } catch {
        return ''
      }
    })()
    if (!['http:', 'https:', 'file:'].includes(scheme)) {
      this.onEvent({ itemKey, url, status: 'failed', message: '该链接不支持生成预览' })
      return
    }
    if (this.offline() && scheme !== 'file:') {
      this.onEvent({ itemKey, url, status: 'failed', message: '离线模式下不生成网页预览' })
      return
    }
    if (!force) {
      const cached = this.cachedSrc(itemKey)
      if (cached) {
        this.onEvent({ itemKey, url, status: 'ready', src: cached })
        return
      }
    }
    if (this.pending.has(itemKey)) return
    this.pending.add(itemKey)
    this.queue.push({ itemKey, url, force })
    this.onEvent({ itemKey, url, status: 'queued' })
    void this.pump()
  }

  private async pump(): Promise<void> {
    if (this.running || this.disposed) return
    this.running = true
    try {
      while (this.queue.length > 0) {
        const job = this.queue.shift()
        if (!job) break
        try {
          await this.capture(job.itemKey, job.url)
          const src = this.cachedSrc(job.itemKey)
          this.onEvent({ itemKey: job.itemKey, url: job.url, status: 'ready', src: src ?? undefined })
        } catch (error) {
          this.onEvent({
            itemKey: job.itemKey,
            url: job.url,
            status: 'failed',
            message: error instanceof Error ? error.message : '预览生成失败'
          })
        } finally {
          this.pending.delete(job.itemKey)
        }
      }
    } finally {
      this.running = false
    }
  }

  private async capture(itemKey: string, url: string): Promise<void> {
    if (this.disposed) return
    const win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 800,
      useContentSize: true,
      backgroundColor: '#0b1020',
      webPreferences: {
        partition: 'persist:screenshots',
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        images: true,
        webviewTag: false,
        spellcheck: false
      }
    })
    this.activeWindow = win
    win.webContents.setAudioMuted(true)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-attach-webview', (event) => event.preventDefault())

    let timer: NodeJS.Timeout | null = null
    try {
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('页面加载超时')), 25000)
      })
      await Promise.race([win.loadURL(url), timeout])
      await delay(1400)
      let image = await win.webContents.capturePage()
      if (image.isEmpty()) {
        await delay(1500)
        image = await win.webContents.capturePage()
      }
      if (image.isEmpty()) throw new Error('页面未渲染出可截取内容')
      const png = image.toPNG()
      if (png.length === 0) throw new Error('截图内容为空')
      const target = this.fileFor(itemKey)
      ensureDir(this.dir)
      const tmp = `${target}.${process.pid}.tmp`
      fs.writeFileSync(tmp, png)
      fs.renameSync(tmp, target)
    } finally {
      if (timer) clearTimeout(timer)
      this.activeWindow = null
      try {
        win.destroy()
      } catch {
        /* ignore */
      }
    }
  }

  clearCache(): void {
    try {
      for (const name of fs.readdirSync(this.dir)) {
        if (name.endsWith('.png') || name.endsWith('.tmp')) {
          fs.rmSync(path.join(this.dir, name), { force: true })
        }
      }
    } catch {
      /* ignore */
    }
  }

  dispose(): void {
    this.disposed = true
    this.queue = []
    if (this.activeWindow) {
      try {
        this.activeWindow.destroy()
      } catch {
        /* ignore */
      }
    }
  }
}
