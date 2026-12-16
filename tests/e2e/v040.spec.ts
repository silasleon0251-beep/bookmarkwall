/// <reference path="../../src/preload/index.d.ts" />
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let userData: string
let fixtureFile: string

function chromeTime(): string {
  return String((Date.now() + 11644473600000) * 1000)
}

async function launch(): Promise<void> {
  app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      BOOKMARKWALL_USER_DATA: userData,
      BOOKMARKWALL_TEST_SOURCES: JSON.stringify([
        { id: 'test:v4', label: 'v0.4 测试来源', path: fixtureFile, browser: 'custom' }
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
    await page.waitForTimeout(150)
  }
}

async function closeDrawer(): Promise<void> {
  if ((await page.locator('.filter-drawer').count()) > 0) {
    await page.locator('.filter-drawer-head .icon-button').click()
    await page.waitForTimeout(100)
  }
}

test.beforeAll(async () => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-v040-e2e-'))
  const children = []
  for (let i = 0; i < 8; i++) {
    children.push({
      type: 'url',
      name: `v0.4 书签 ${i}`,
      url: `https://example${i}.com/`,
      date_added: chromeTime(),
      date_last_used: '0',
      guid: `v4-${i}`,
      id: String(i + 1)
    })
  }
  fixtureFile = path.join(userData, 'Bookmarks')
  fs.writeFileSync(
    fixtureFile,
    JSON.stringify({
      checksum: '',
      version: 1,
      roots: {
        bookmark_bar: { type: 'folder', name: '收藏夹栏', children },
        other: { type: 'folder', name: '其他书签', children: [] },
        synced: { type: 'folder', name: '移动设备书签', children: [] }
      }
    }),
    'utf8'
  )
  await launch()
})

test.afterAll(async () => {
  await app?.close()
})

test('default main UI is minimal and top pages work', async () => {
  await expect(page.locator('.topbar')).toBeVisible()
  await expect(page.locator('.page-tabs')).toContainText('全部')
  await expect(page.locator('.sidebar')).toHaveCount(0)
  await expect(page.locator('.toolbar')).toHaveCount(0)
  await expect(page.locator('.bookmark-card')).toHaveCount(8)
  await expect(page.locator('.grid-scroll')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
})

test('creates a page, edits its icon/background, and adds a card by context menu', async () => {
  await page.locator('.page-add').click()
  const dialog = page.locator('.page-dialog')
  await dialog.locator('input').first().fill('工作台')
  await dialog.locator('.background-choice').nth(3).click()
  await dialog.locator('.emoji-choice').filter({ hasText: '💻' }).click()
  await dialog.locator('.primary-button').click()
  await expect(page.locator('.page-tabs')).toContainText('工作台')

  const card = page.locator('.bookmark-card').first()
  await card.click({ button: 'right' })
  await page.locator('.context-menu-item').filter({ hasText: '加入页面' }).hover()
  await page.locator('.context-menu-sub .context-menu-item').filter({ hasText: '工作台' }).click()
  await page.waitForTimeout(300)

  const tab = page.locator('.page-tab').filter({ hasText: '工作台' })
  await tab.click()
  await expect(page.locator('.bookmark-card')).toHaveCount(1)
  await expect(page.locator('.page-tab.active')).toContainText('工作台')
  const snapshot = await page.evaluate(async () => {
    const result = await window.api.bookmarks.get()
    return result.ok
      ? result.data.pages.map((item) => ({ name: item.name, icon: item.icon, background: item.background, count: item.itemKeys.length }))
      : []
  })
  expect(snapshot[0]?.icon).toBe('💻')
  expect(snapshot[0]?.background.type).toBe('gradient')
  expect(snapshot[0]?.count).toBe(1)
})

test('blank area right-click creates a local folder and card drag assigns it', async () => {
  await page.locator('.grid-scroll').click({ button: 'right', position: { x: 8, y: 8 } })
  const menu = page.locator('.context-menu')
  await expect(menu).toContainText('新建文件夹')
  await expect(menu).not.toContainText('重命名标签')
  await page.locator('.context-menu-item').filter({ hasText: '新建文件夹' }).click()
  await page.locator('.name-dialog input').fill('项目资料')
  await page.locator('.name-dialog .primary-button').click()
  await closeDrawer()

  const card = page.locator('.bookmark-card').first()
  const box = await card.boundingBox()
  expect(box).toBeTruthy()
  if (!box) return
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 18, box.y + box.height / 2 - 18, { steps: 4 })
  await page.waitForTimeout(250)
  await expect(page.locator('.local-folder-row').filter({ hasText: '项目资料' })).toHaveCount(1)
  const folder = await page.locator('.local-folder-row').filter({ hasText: '项目资料' }).boundingBox()
  expect(folder).toBeTruthy()
  if (!folder) return
  await page.mouse.move(folder.x + folder.width / 2, folder.y + folder.height / 2, { steps: 20 })
  await page.mouse.up()
  await page.waitForTimeout(500)
  const assignments = await page.evaluate(async () => {
    const result = await window.api.bookmarks.get()
    return result.ok ? result.data.folderAssignments : {}
  })
  expect(Object.keys(assignments)).toHaveLength(1)
  await closeDrawer()
})

test('card and tag context menus differ from the blank menu', async () => {
  await page.evaluate(async () => {
    const snapshot = await window.api.bookmarks.get()
    if (!snapshot.ok) return
    const item = snapshot.data.items[0]
    if (item) await window.api.library.update(item.key, { tags: ['右键测试'] })
  })
  await page.waitForTimeout(250)
  await page.locator('.grid-scroll').click({ button: 'right', position: { x: 8, y: 8 } })
  await expect(page.locator('.context-menu')).toContainText('新建本地书签')
  await page.keyboard.press('Escape')

  await openDrawer()
  const tag = page.locator('.tag-chip').filter({ hasText: '右键测试' }).first()
  await expect(tag).toHaveCount(1)
  await tag.click({ button: 'right' })
  await expect(page.locator('.context-menu')).toContainText('重命名标签')
  await expect(page.locator('.context-menu')).not.toContainText('查看详情')
  await page.keyboard.press('Escape')
  await closeDrawer()
  const card = page.locator('.bookmark-card').first()
  await card.click({ button: 'right' })
  const cardMenu = page.locator('.context-menu')
  await expect(cardMenu).toContainText('移动到本地文件夹')
  await expect(cardMenu).not.toContainText('新建文件夹')
  await expect(cardMenu).toContainText('浏览器卡片：标题/URL/图标只读')
  await page.keyboard.press('Escape')
})

test('card size and interface scale are adjustable from the More menu', async () => {
  await page.locator('.topbar-icon[title="更多"]').click()
  await page.locator('.context-menu-item').filter({ hasText: '卡片大小' }).hover()
  await page.locator('.context-menu-sub .context-menu-item').filter({ hasText: '中卡片' }).click()
  await page.waitForTimeout(400)
  await expect(page.locator('.app')).toHaveClass(/card-size-medium/)
  const saved = await page.evaluate(async () => {
    const result = await window.api.settings.get()
    return result.ok ? { cardSize: result.data.cardSize, uiScale: result.data.uiScale, widget: result.data.widget } : null
  })
  expect(saved?.cardSize).toBe('medium')
  expect(saved?.uiScale).toBe(1)
  expect(saved?.widget.theme).toBe('system')
})

test('local bookmarks accept an uploaded custom icon', async () => {
  await page.locator('.page-tab').filter({ hasText: '全部' }).click()
  const key = await page.evaluate(async () => {
    const result = await window.api.local.create({ title: '自定义图标测试', url: 'https://custom-icon.example/', tags: [] })
    return result.ok ? result.data.items.find((item) => item.url.includes('custom-icon'))?.key ?? null : null
  })
  expect(key).toBeTruthy()
  const iconFile = path.join(userData, 'custom-icon.png')
  fs.writeFileSync(iconFile, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z0QAAAABJRU5ErkJggg==', 'base64'))
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) as never
  }, iconFile)
  const result = await page.evaluate(async (itemKey) => {
    const changed = await window.api.local.setIcon(itemKey as string)
    return changed.ok ? changed.data.items.find((item) => item.key === itemKey)?.local.icon ?? null : null
  }, key)
  expect(result).toBeTruthy()
  expect(fs.readdirSync(path.join(userData, 'icons')).length).toBeGreaterThan(0)
  await page.locator('.search-box input').fill('自定义图标测试')
  await expect(page.locator('.bookmark-card .custom-icon')).toHaveCount(1)
  await page.locator('.search-box input').fill('')
})

test('local folders keep cards when deleted and delete only membership', async () => {
  const before = await page.locator('.bookmark-card').count()
  const result = await page.evaluate(async () => {
    const snapshot = await window.api.bookmarks.get()
    if (!snapshot.ok) return null
    const folder = snapshot.data.localFolders.find((item) => item.name === '项目资料')
    if (!folder) return null
    const deleted = await window.api.folders.delete(folder.id)
    return deleted.ok ? { folders: deleted.data.localFolders.length, assignments: deleted.data.folderAssignments } : null
  })
  expect(result).not.toBeNull()
  expect(result?.folders).toBe(0)
  expect(result?.assignments).toEqual({})
  await expect(page.locator('.bookmark-card')).toHaveCount(before)
})

test('restores workspace filters, sidebar, list layout and appearance after restart', async () => {
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  const settings = page.getByRole('dialog', { name: '设置', exact: true })
  await settings.getByRole('button', { name: '外观', exact: true }).click()
  await settings.getByRole('button', { name: '湖蓝', exact: true }).click()
  await expect(settings.getByRole('button', { name: '湖蓝', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await settings.getByRole('button', { name: '浅色', exact: true }).click()
  await settings.getByRole('button', { name: '紧凑', exact: true }).click()
  await settings.getByLabel('侧栏', { exact: true }).selectOption('open')
  await settings.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByLabel('书签样式', { exact: true }).selectOption('list')
  await expect(page.locator('.app')).toHaveClass(/card-size-list/)
  await page.getByLabel('书签排序', { exact: true }).selectOption('title')
  await page.getByRole('searchbox', { name: '搜索书签' }).fill('v0.4')
  await expect(page.getByRole('heading', { name: '搜索结果' })).toBeVisible()
  await app.close()
  await launch()
  await expect(page.locator('#workspace-sidebar')).toBeVisible()
  await expect(page.locator('.app')).toHaveClass(/density-compact.*card-size-list/)
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'blue')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.getByLabel('书签排序', { exact: true })).toHaveValue('title')
  await expect(page.getByRole('searchbox', { name: '搜索书签' })).toHaveValue('v0.4')
  await page.getByRole('button', { name: /^整理 v0.4 书签/ }).first().click()
  await expect(page.getByRole('menuitem', { name: '查看详情' })).toBeVisible()
})
