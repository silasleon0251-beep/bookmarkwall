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
      BOOKMARKWALL_TEST_OPEN_LOG: path.join(userData, 'open.log'),
      BOOKMARKWALL_TEST_SOURCES: JSON.stringify([
        { id: 'test:local', label: '测试来源', path: fixtureFile, browser: 'custom' }
      ])
    }
  })
  page = await app.firstWindow()
  page.on('pageerror', (error) => console.log('[pageerror]', error.message))
  await page.waitForSelector('.bookmark-card', { timeout: 30000 })
}

async function openDrawer(): Promise<void> {
  if ((await page.locator('.filter-drawer').count()) === 0) {
    await page.locator('.topbar-icon[title="筛选与导航"]').click()
    await page.waitForTimeout(200)
  }
}

async function closeDrawer(): Promise<void> {
  if ((await page.locator('.filter-drawer').count()) > 0) {
    await page.locator('.filter-drawer-head .icon-button').click()
    await page.waitForTimeout(150)
  }
}

async function openMore(): Promise<void> {
  await page.locator('.topbar-icon[title="更多"]').click()
  await page.waitForTimeout(150)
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
  await expect(page.locator('.page-tabs')).toContainText('全部')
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
  await page.locator('.context-menu-item').filter({ hasText: '编辑标签' }).click()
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
  await expect(page.locator('.card-action[title="取消置顶"]')).toHaveCount(1)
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

test('creates, edits and deletes a local bookmark through the UI', async () => {
  await page.locator('.topbar-new').click()
  const modal = page.locator('.local-modal')
  await expect(modal).toBeVisible()
  const inputs = modal.locator('.local-form input')
  await inputs.nth(0).fill('https://example.org/v2-local-ui')
  await inputs.nth(1).fill('v2 本地收藏')
  await inputs.nth(2).fill('本地书签 / 测试')
  await modal.locator('.primary-button').click()
  await expect(modal).toHaveCount(0, { timeout: 15000 })

  await page.locator('.search-box input').fill('v2 本地')
  await page.waitForTimeout(400)
  const card = page.locator('.bookmark-card').filter({ hasText: 'v2 本地收藏' }).first()
  await expect(card).toHaveCount(1)
  await expect(card.locator('.local-badge')).toHaveCount(1)

  await card.click({ button: 'right' })
  await page.locator('.context-menu-item').filter({ hasText: '查看详情' }).click()
  await expect(page.locator('.drawer')).toBeVisible()
  await page.locator('.drawer-actions').getByText('编辑本地').click()
  const editModal = page.locator('.local-modal')
  await editModal.locator('.local-form input').nth(1).fill('v2 本地收藏（已编辑）')
  await editModal.locator('.primary-button').click()
  await expect(page.locator('.drawer-title')).toContainText('v2 本地收藏（已编辑）')

  page.once('dialog', (dialog) => void dialog.accept())
  await page.locator('.drawer-actions').getByText('删除本地').click()
  await expect(page.locator('.bookmark-card').filter({ hasText: 'v2 本地收藏' })).toHaveCount(0, {
    timeout: 15000
  })
})

test('bulk hide and undo works', async () => {
  await page.locator('.search-box input').fill('')
  await page.waitForTimeout(300)
  const cards = page.locator('.bookmark-card')
  await cards.nth(0).click({ modifiers: ['Control'] })
  await cards.nth(1).click({ modifiers: ['Control'] })
  await expect(page.locator('.bulk-bar')).toContainText('已选 2 项')
  await page.locator('.bulk-actions').getByText('隐藏', { exact: true }).click()
  await page.waitForTimeout(500)
  await openDrawer()
  await page.locator('.side-row').filter({ hasText: '已隐藏' }).click()
  await expect(page.locator('.bookmark-card')).toHaveCount(2)
  await closeDrawer()
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(500)
  await openDrawer()
  await page.locator('.side-row').filter({ hasText: '全部收藏' }).click()
  await closeDrawer()
  await page.waitForTimeout(300)
})

test('creates a collection, adds selected items and saves a view', async () => {
  await openDrawer()
  await page.locator('.side-section').filter({ hasText: '集合' }).getByText('新建', { exact: true }).click()
  const modal = page.locator('.collection-modal')
  await modal.locator('input').first().fill('V2 测试集合')
  await modal.getByText('创建', { exact: true }).click()
  await expect(page.locator('.filter-drawer')).toContainText('V2 测试集合')
  await page.keyboard.press('Escape')

  await page.locator('.side-row').filter({ hasText: '全部收藏' }).click()
  await closeDrawer()
  await page.locator('.search-box input').fill('')
  await page.waitForTimeout(300)
  await page.locator('.bookmark-card').first().click({ modifiers: ['Control'] })
  await page.locator('.bulk-actions').getByText('集合', { exact: true }).click()
  const picker = page.locator('.collection-modal')
  await picker.locator('.check-line').filter({ hasText: 'V2 测试集合' }).locator('input').check()
  await picker.getByText('加入 1 个集合', { exact: false }).click()
  await openDrawer()
  await expect(page.locator('.filter-drawer')).toContainText('V2 测试集合')
  await closeDrawer()

  await openMore()
  await page.locator('.context-menu-item').filter({ hasText: '保存当前视图' }).click()
  const viewModal = page.locator('.save-view-modal')
  await viewModal.locator('input').fill('V2 学习视图')
  await viewModal.getByText('保存', { exact: true }).click()
  await openDrawer()
  await expect(page.locator('.filter-drawer')).toContainText('V2 学习视图')
  await closeDrawer()
})

test('renames a tag through the tag manager', async () => {
  await openDrawer()
  await page.locator('.side-section').filter({ hasText: '标签' }).getByText('管理', { exact: true }).click()
  const manager = page.locator('.tag-manager')
  await expect(manager).toBeVisible()
  const row = manager.locator('.tag-manager-list li').filter({ hasText: '测试标签' }).first()
  await expect(row).toHaveCount(1)
  await row.locator('button[title="重命名"]').click()
  const input = manager.locator('.tag-rename-form input')
  await input.fill('改名标签')
  await input.press('Enter')
  await expect(page.locator('.tag-manager-list')).toContainText('改名标签', { timeout: 15000 })
  await manager.locator('.modal-header .icon-button').click()
  await closeDrawer()
})

test('quick panel searches with pinyin and opens the result', async () => {
  await page.evaluate(() => window.api.windows.openQuick())
  const quick = await app.waitForEvent('window')
  await quick.waitForSelector('.quick-search input', { timeout: 15000 })
  await quick.locator('.quick-search input').fill('bendi')
  await quick.waitForTimeout(500)
  await expect(quick.locator('.quick-result')).toHaveCount(1)
  await quick.locator('.quick-result').first().click()
  await page.waitForTimeout(500)
  const log = path.join(userData, 'open.log')
  expect(fs.existsSync(log)).toBe(true)
  expect(fs.readFileSync(log, 'utf8')).toContain('127.0.0.1')
})

test('opens settings and the efficiency section', async () => {
  await openMore()
  await page.locator('.context-menu-item').filter({ hasText: '设置' }).last().click()
  const settings = page.locator('.settings-modal')
  await expect(settings).toBeVisible()
  await settings.locator('.settings-tabs').getByText('快捷与小组件', { exact: true }).click()
  await expect(settings.locator('.settings-content')).toContainText('快捷面板快捷键')
  await expect(settings.locator('.settings-content')).toContainText('启用桌面小组件')
  await settings.locator('.settings-header .icon-button').click()
})

test('opens the desktop widget and opens a pinned item', async () => {
  const pinResult = await page.evaluate(async () => {
    const snapshot = await window.api.bookmarks.get()
    if (!snapshot.ok) return false
    const item = snapshot.data.items.find((candidate) => !candidate.local.hidden)
    if (!item) return false
    const result = await window.api.library.update(item.key, { pinned: true })
    return result.ok
  })
  expect(pinResult).toBe(true)
  await page.evaluate(() => window.api.windows.toggleWidget())
  await page.waitForTimeout(700)
  const widget = app.windows().find((candidate) => candidate.url().includes('mode=widget'))
  expect(Boolean(widget)).toBe(true)
  if (!widget) return
  await widget.waitForSelector('.widget-app', { timeout: 15000 })
  await expect(widget.locator('.widget-item').first()).toBeVisible()
  await widget.locator('.widget-item').first().click()
  await page.waitForTimeout(400)
  await widget.evaluate(() => window.api.windows.hideWidget())
})
