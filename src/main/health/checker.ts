import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { BookmarkItem, HealthInfo, HealthProgressEvent } from '@shared/types'

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36'

interface CheckOptions {
  timeoutMs: number
  concurrency: number
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

function classify(status: number): HealthInfo['status'] {
  if (status >= 200 && status < 400) return 'ok'
  if (status === 404 || status === 410) return 'dead'
  if (status === 401 || status === 403 || status === 429) return 'blocked'
  return 'unreachable'
}

export class LinkChecker {
  private cancelled = false
  private controllers = new Set<AbortController>()
  private active = 0
  private hostActive = new Map<string, number>()
  private waiters: Array<() => void> = []
  private running = false

  isRunning(): boolean {
    return this.running
  }

  cancel(): void {
    this.cancelled = true
    for (const controller of this.controllers) controller.abort()
    for (const waiter of this.waiters.splice(0)) waiter()
  }

  async check(
    items: BookmarkItem[],
    options: CheckOptions,
    onProgress: (event: HealthProgressEvent) => void
  ): Promise<Record<string, HealthInfo>> {
    if (this.running) throw new Error('已有检查任务在进行')
    this.running = true
    this.cancelled = false
    this.active = 0
    this.hostActive.clear()
    this.waiters = []

    const results: Record<string, HealthInfo> = {}
    let done = 0
    const total = items.length

    try {
      await Promise.all(
        items.map(async (item, index) => {
          if (this.cancelled) return
          const result = await this.checkItem(item, options)
          if (!result) return
          results[item.key] = result
          done += 1
          onProgress({ done, total, current: item.title })
          void index
        })
      )
    } finally {
      this.running = false
      onProgress({ done, total, finished: true, cancelled: this.cancelled })
      this.controllers.clear()
    }
    return results
  }

  private async acquire(host: string, concurrency: number): Promise<void> {
    while (!this.cancelled && (this.active >= concurrency || (this.hostActive.get(host) ?? 0) >= 2)) {
      await new Promise<void>((resolve) => this.waiters.push(resolve))
    }
    this.active += 1
    this.hostActive.set(host, (this.hostActive.get(host) ?? 0) + 1)
  }

  private release(host: string): void {
    this.active = Math.max(0, this.active - 1)
    this.hostActive.set(host, Math.max(0, (this.hostActive.get(host) ?? 1) - 1))
    const waiters = this.waiters.splice(0)
    for (const waiter of waiters) waiter()
  }

  private async checkItem(item: BookmarkItem, options: CheckOptions): Promise<HealthInfo | null> {
    if (item.scheme === 'file') {
      const now = new Date().toISOString()
      try {
        const filePath = fileURLToPath(item.url)
        return {
          status: fs.existsSync(filePath) ? 'ok' : 'dead',
          checkedAt: now,
          message: fs.existsSync(filePath) ? undefined : '本地文件不存在'
        }
      } catch {
        return { status: 'dead', checkedAt: now, message: '本地路径无效' }
      }
    }
    if (item.scheme !== 'http' && item.scheme !== 'https') return null

    const host = hostOf(item.url)
    await this.acquire(host, options.concurrency)
    try {
      if (this.cancelled) return null
      return await this.probe(item.url, options.timeoutMs, host)
    } finally {
      this.release(host)
    }
  }

  private async probe(url: string, timeoutMs: number, host: string): Promise<HealthInfo> {
    const controller = new AbortController()
    this.controllers.add(controller)
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const checkedAt = new Date().toISOString()
    try {
      let response = await fetch(url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'user-agent': USER_AGENT, accept: '*/*' }
      })
      if (response.status === 405 || response.status === 501) {
        response = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal,
          headers: { 'user-agent': USER_AGENT, accept: 'text/html,*/*' }
        })
      }
      const status = response.status
      const finalUrl = response.url || url
      try {
        await response.body?.cancel()
      } catch {
        /* ignore */
      }
      return {
        status: classify(status),
        httpStatus: status,
        checkedAt,
        finalUrl: finalUrl !== url ? finalUrl : undefined
      }
    } catch (error) {
      if (this.cancelled) {
        return { status: 'unknown', checkedAt, message: '已取消' }
      }
      const message = error instanceof Error ? error.message : String(error)
      return {
        status: 'unreachable',
        checkedAt,
        message: message.includes('abort') ? '连接超时' : message
      }
    } finally {
      clearTimeout(timer)
      this.controllers.delete(controller)
      void host
    }
  }
}
