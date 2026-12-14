import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BookmarkItem } from '@shared/types'
import { LinkChecker } from '@main/health/checker'

let server: http.Server
let base = ''
let tempFile = ''

function item(key: string, url: string, scheme: BookmarkItem['scheme']): BookmarkItem {
  return {
    key,
    title: key,
    url,
    canonicalUrl: url,
    domain: '127.0.0.1',
    scheme,
    entries: [],
    sourceIds: ['test'],
    addedAt: null,
    lastUsedAt: null,
    local: {
      tags: [],
      note: '',
      pinned: false,
      hidden: false,
      openCount: 0,
      lastOpenedAt: null,
      cover: null,
      icon: null,
      ai: null
    }
  }
}

beforeAll(async () => {
  server = http.createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
    if (pathname === '/ok') {
      response.writeHead(200, { 'content-type': 'text/html' })
      response.end('ok')
    } else if (pathname === '/missing') {
      response.writeHead(404)
      response.end('missing')
    } else if (pathname === '/forbidden') {
      response.writeHead(403)
      response.end('forbidden')
    } else if (pathname === '/redirect') {
      response.writeHead(302, { location: '/ok' })
      response.end()
    } else if (pathname === '/slow') {
      setTimeout(() => {
        response.writeHead(200)
        response.end('slow')
      }, 5000)
    } else {
      response.writeHead(200)
      response.end('ok')
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  base = `http://127.0.0.1:${port}`
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-check-'))
  tempFile = path.join(dir, 'exists.html')
  fs.writeFileSync(tempFile, 'ok')
})

afterAll(async () => {
  server.closeAllConnections?.()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  fs.rmSync(path.dirname(tempFile), { recursive: true, force: true })
})

describe('link checker', () => {
  it('classifies ok, dead, blocked, redirect and local files', async () => {
    const checker = new LinkChecker()
    const items = [
      item('ok', `${base}/ok`, 'http'),
      item('missing', `${base}/missing`, 'http'),
      item('forbidden', `${base}/forbidden`, 'http'),
      item('redirect', `${base}/redirect`, 'http'),
      item('file-ok', `file:///${tempFile.replace(/\\/g, '/')}`, 'file'),
      item('file-missing', 'file:///C:/definitely-not-here/bookmarkwall.txt', 'file'),
      item('mail', 'mailto:test@example.com', 'mailto')
    ]
    const results = await checker.check(items, { timeoutMs: 2000, concurrency: 3 }, () => undefined)
    expect(results.ok.status).toBe('ok')
    expect(results.missing.status).toBe('dead')
    expect(results.missing.httpStatus).toBe(404)
    expect(results.forbidden.status).toBe('blocked')
    expect(results.redirect.status).toBe('ok')
    expect(results.redirect.finalUrl).toContain('/ok')
    expect(results['file-ok'].status).toBe('ok')
    expect(results['file-missing'].status).toBe('dead')
    expect(results.mail).toBeUndefined()
  })

  it('marks a timeout as unreachable and supports cancellation', async () => {
    const checker = new LinkChecker()
    const run = checker.check([item('slow', `${base}/slow`, 'http')], { timeoutMs: 700, concurrency: 1 }, () => undefined)
    setTimeout(() => checker.cancel(), 100)
    const results = await run
    expect(['unreachable', 'unknown']).toContain(results.slow.status)
    expect(checker.isRunning()).toBe(false)
  })
})
