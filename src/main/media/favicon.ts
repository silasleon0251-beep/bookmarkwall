import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { ensureDir } from '../store/atomic'

export interface FaviconResult {
  body: Buffer
  contentType: string
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
}

function sha1(value: string): string {
  return crypto.createHash('sha1').update(value).digest('hex')
}

function detectImage(buffer: Buffer): { contentType: string; ext: string } | null {
  if (buffer.length < 4) return null
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { contentType: 'image/png', ext: '.png' }
  }
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
    return { contentType: 'image/x-icon', ext: '.ico' }
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return { contentType: 'image/jpeg', ext: '.jpg' }
  if (buffer.slice(0, 4).toString('ascii') === 'GIF8') return { contentType: 'image/gif', ext: '.gif' }
  if (buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP') {
    return { contentType: 'image/webp', ext: '.webp' }
  }
  const head = buffer.slice(0, 512).toString('utf8').trimStart().toLowerCase()
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    return { contentType: 'image/svg+xml', ext: '.svg' }
  }
  return null
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
        accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
      }
    })
  } finally {
    clearTimeout(timer)
  }
}

export class FaviconService {
  private inflight = new Map<string, Promise<FaviconResult | null>>()
  private active = 0
  private waiters: Array<() => void> = []

  constructor(
    private dir: string,
    private ttlDays = 30,
    private concurrency = 6,
    private offline: () => boolean = () => false
  ) {
    ensureDir(dir)
  }

  setTtlDays(days: number): void {
    this.ttlDays = Math.max(1, days)
  }

  private async withSlot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) {
      await new Promise<void>((resolve) => this.waiters.push(resolve))
    }
    this.active += 1
    try {
      return await fn()
    } finally {
      this.active -= 1
      const next = this.waiters.shift()
      if (next) next()
    }
  }

  private cacheFile(domain: string): { base: string; existing: string | null } {
    const base = path.join(this.dir, sha1(domain))
    for (const ext of Object.keys(MIME_BY_EXT)) {
      const file = `${base}${ext}`
      try {
        if (fs.statSync(file).isFile()) return { base, existing: file }
      } catch {
        /* continue */
      }
    }
    return { base, existing: null }
  }

  private negativeFresh(domain: string): boolean {
    const file = path.join(this.dir, `${sha1(domain)}.miss`)
    try {
      const stat = fs.statSync(file)
      return Date.now() - stat.mtimeMs < 7 * 24 * 60 * 60 * 1000
    } catch {
      return false
    }
  }

  private touchNegative(domain: string): void {
    try {
      fs.writeFileSync(path.join(this.dir, `${sha1(domain)}.miss`), new Date().toISOString())
    } catch {
      /* ignore */
    }
  }

  async get(domain: string): Promise<FaviconResult | null> {
    const clean = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '')
    if (!clean || /[\s/\\]/.test(clean)) return null
    const cached = this.cacheFile(clean)
    if (cached.existing) {
      try {
        const stat = fs.statSync(cached.existing)
        if (Date.now() - stat.mtimeMs < this.ttlDays * 24 * 60 * 60 * 1000) {
          const body = fs.readFileSync(cached.existing)
          return { body, contentType: MIME_BY_EXT[path.extname(cached.existing)] ?? 'image/png' }
        }
      } catch {
        /* refetch */
      }
    }
    if (this.offline()) return null
    if (this.negativeFresh(clean)) return null

    const existing = this.inflight.get(clean)
    if (existing) return existing

    const task = this.withSlot(async () => {
      const result = await this.fetchIcon(clean)
      if (!result) {
        this.touchNegative(clean)
        return null
      }
      try {
        ensureDir(this.dir)
        for (const ext of Object.keys(MIME_BY_EXT)) {
          if (ext !== result.ext) fs.rmSync(`${cached.base}${ext}`, { force: true })
        }
        fs.writeFileSync(`${cached.base}${result.ext}`, result.body)
      } catch {
        /* ignore cache write failure */
      }
      return { body: result.body, contentType: result.contentType }
    }).finally(() => {
      this.inflight.delete(clean)
    })

    this.inflight.set(clean, task)
    return task
  }

  private async fetchIcon(domain: string): Promise<{ body: Buffer; contentType: string; ext: string } | null> {
    const direct = await this.tryCandidates([`https://${domain}/favicon.ico`, `http://${domain}/favicon.ico`])
    if (direct) return direct

    const candidates: string[] = []
    try {
      const homepage = await fetchWithTimeout(`https://${domain}/`, 8000)
      if (homepage.ok) {
        const html = (await homepage.text()).slice(0, 600 * 1024)
        const links = [...html.matchAll(/<link[^>]+>/gi)]
          .map((match) => match[0])
          .filter((tag) => /rel\s*=\s*["'][^"']*icon/i.test(tag))
          .map((tag) => tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1])
          .filter((href): href is string => Boolean(href))
        for (const href of links.slice(0, 4)) {
          try {
            candidates.push(new URL(href, `https://${domain}/`).toString())
          } catch {
            /* ignore malformed icon link */
          }
        }
      }
    } catch {
      /* homepage fetch is best effort */
    }
    return this.tryCandidates(candidates)
  }

  private async tryCandidates(candidates: string[]): Promise<{ body: Buffer; contentType: string; ext: string } | null> {
    for (const candidate of candidates) {
      try {
        const response = await fetchWithTimeout(candidate, 6000)
        if (!response.ok) continue
        const arrayBuffer = await response.arrayBuffer()
        if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > 1024 * 1024) continue
        const body = Buffer.from(arrayBuffer)
        const detected = detectImage(body)
        if (!detected) continue
        return { body, contentType: detected.contentType, ext: detected.ext }
      } catch {
        continue
      }
    }
    return null
  }

  clearCache(): void {
    try {
      for (const name of fs.readdirSync(this.dir)) {
        fs.rmSync(path.join(this.dir, name), { force: true })
      }
    } catch {
      /* ignore */
    }
  }

  cachePathForTest(domain: string): string | null {
    return this.cacheFile(domain).existing
  }
}
