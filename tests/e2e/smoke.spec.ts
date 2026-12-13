/// <reference path="../../src/preload/index.d.ts" />
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let userData: string
let server: http.Server
let baseUrl = ''
let fixtureFile = ''

function chromeTime(): string {
  return String((Date.now() + 11644473600000) * 1000)
}

function bookmarkNode(id: string, name: string, url: string): Record<string, unknown> {
  return {
    date_added: chromeTime(),
    date_last_used: '0',
    guid: `guid-${id}`,
    id,
    name,
    type: 'url',
    url
  }
}

async function launch(): Promise<void> {
  app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      BOOKMARKWALL_USER_DATA: userData,
      BOOKMARKWALL_TEST_EXPORT_DIR: path.join(userData, 'exports'),
      BOOKMARKWALL_TEST_SOURCES: JSON.stringify([
        { id: 'test:local', label: '测试来源', path: fixtureFile, browser: 'custom' }
      ])
    }
  })
  page = await app.firstWindow()
  page.on('pageerror', (error) => console.log('[pageerror]', error.message))
  await page.waitForSelector('.bookmark-card', { timeout: 30000 })
}

test.beforeAll(async () => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-e2e-'))
  server = http.createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/v1/chat/completions') {
      let body = ''
      request.on('data', (chunk) => {
        body += chunk
      })
      request.on('end', () => {
        const payload = JSON.parse(body) as { messages: Array<{ role: string; content: string }> }
        const first = payload.messages[0]?.content ?? ''
        let content = 'OK'
        if (!first.includes('只回复')) {
          const user = payload.messages[1]?.content ?? '{}'
          const parsed = JSON.parse(user) as { items: Array<{ id: string }> }
          content = JSON.stringify({
            results: parsed.items.map((entry) => ({
              id: entry.id,
              category: '学习课程',
              tags: ['AI测试'],
              summary: '由本地 mock 服务生成的摘要'
            }))
          })
        }
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ choices: [{ message: { content } }] }))
      })
      return
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end(`<!doctype html><html><head><title>本地测试页面</title></head>
      <body style="margin:0;height:100vh;display:grid;place-items:center;background:linear-gradient(135deg,#1e3a8a,#7c3aed);color:#fff;font-family:sans-serif">
        <div style="text-align:center"><h1 style="font-size:56px;margin:0">本地测试页面</h1><p>BookmarkWall screenshot fixture</p></div>
      </body></html>`)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  baseUrl = `http://127.0.0.1:${port}/`

  const fixture = {
    checksum: '',
    version: 1,
    roots: {
      bookmark_bar: {
        type: 'folder',
        name: '收藏夹栏',
        children: [
          {
            type: 'folder',
            name: '测试文件夹',
            children: [bookmarkNode('1', '本地测试页面', baseUrl), bookmarkNode('2', 'Example Domain', 'https://example.com/')]
          },
          bookmarkNode('3', '本地测试页面（重复）', baseUrl)
        ]
      },
      other: { type: 'folder', name: '其他书签', children: [] },
      synced: { type: 'folder', name: '移动设备书签', children: [] }
    }
  }
  fixtureFile = path.join(userData, 'Bookmarks')
  fs.writeFileSync(fixtureFile, JSON.stringify(fixture, null, 2), 'utf8')
  await launch()
})

test.afterAll(async () => {
  await app?.close()
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

test('parses, searches and dedupes bookmarks', async () => {
  const cards = page.locator('.bookmark-card')
  expect(await cards.count()).toBe(2)
  await expect(page.locator('.sidebar')).toContainText('测试来源')
  await page.locator('.search-box input').fill('本地')
  await page.waitForTimeout(350)
  expect(await cards.count()).toBe(1)
})

test('generates a screenshot preview', async () => {
  const card = page.locator('.bookmark-card').first()
  await card.hover()
  await expect(page.locator('.cover-image')).toHaveCount(1, { timeout: 45000 })
})

test('saves tags and pin locally', async () => {
  const card = page.locator('.bookmark-card').first()
  await card.click({ button: 'right' })
  await expect(page.locator('.drawer')).toBeVisible()
  const tagInput = page.locator('.tag-editor input')
  await tagInput.fill('测试标签')
  await tagInput.press('Enter')
  await page.waitForTimeout(600)
  await page.locator('.drawer-header .icon-button').click()
  await expect(page.locator('.bookmark-card .mini-tag').filter({ hasText: '测试标签' })).toHaveCount(1)

  await page.locator('.bookmark-card').first().hover()
  await page.locator('.card-action[title="置顶"]').first().click()
  await page.waitForTimeout(600)
  await expect(page.locator('.sidebar')).toContainText('已置顶')
})

test('exports netscape html', async () => {
  const result = await page.evaluate(async () => {
    return window.api.transfer.exportHtml()
  })
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.data.path).toBeTruthy()
  const html = fs.readFileSync(result.data.path, 'utf8')
  expect(html).toContain('NETSCAPE-Bookmark-file-1')
  expect(html).toContain('本地测试页面')
  expect(fs.existsSync(path.join(userData, 'exports'))).toBe(true)
})

test('configures AI endpoint, encrypts key and applies suggestions', async () => {
  const result = await page.evaluate(async (base) => {
    const configured = await window.api.ai.setConfig({
      preset: 'custom',
      baseUrl: `${base}v1`,
      model: 'mock-model',
      apiKey: 'test-key-123',
      taxonomy: ['学习课程', '工具软件', '其他']
    })
    const tested = await window.api.ai.test()
    const classified = await window.api.ai.classify()
    if (!classified.ok) return { configured, tested, classified, applied: null }
    const applied = await window.api.ai.apply(classified.data.suggestions)
    return { configured, tested, classified, applied }
  }, baseUrl)
  expect(result.configured.ok).toBe(true)
  expect(result.tested.ok).toBe(true)
  expect(result.classified.ok).toBe(true)
  const savedSettings = fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')
  expect(savedSettings).not.toContain('test-key-123')
  expect(savedSettings).toContain('apiKeyEncrypted')
  if (!result.applied?.ok) throw new Error('AI apply failed')
  await expect(page.locator('.bookmark-card .mini-tag').filter({ hasText: 'AI测试' })).toHaveCount(2, {
    timeout: 15000
  })
})

test('persists tags after restart', async () => {
  await app.close()
  await launch()
  await expect(page.locator('.bookmark-card .mini-tag').filter({ hasText: '测试标签' })).toHaveCount(1, {
    timeout: 15000
  })
  await expect(page.locator('.cover-image')).toHaveCount(1, { timeout: 15000 })
})
