import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { _electron as electron } from '@playwright/test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-demo-'))
const chromeTime = (offsetDays = 0) => String((Date.now() - offsetDays * 86400000 + 11644473600000) * 1000)

function url(id, name, href, days = 0) {
  return {
    date_added: chromeTime(days),
    date_last_used: '0',
    guid: `demo-guid-${id}`,
    id,
    name,
    type: 'url',
    url: href
  }
}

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
          name: '开发',
          children: [
            url('1', 'GitHub · 代码托管', 'https://github.com/', 1),
            url('2', 'MDN Web Docs', 'https://developer.mozilla.org/', 2),
            url('3', 'Stack Overflow', 'https://stackoverflow.com/', 3)
          ]
        },
        {
          type: 'folder',
          name: '设计',
          children: [
            url('4', 'Figma', 'https://www.figma.com/', 4),
            url('5', 'Dribbble', 'https://dribbble.com/', 5),
            url('6', 'Excalidraw', 'https://excalidraw.com/', 6)
          ]
        },
        {
          type: 'folder',
          name: '学习',
          children: [
            url('7', 'Wikipedia', 'https://www.wikipedia.org/', 7),
            url('8', 'Coursera', 'https://www.coursera.org/', 8)
          ]
        },
        {
          type: 'folder',
          name: '工具',
          children: [
            url('9', 'Notion', 'https://www.notion.so/', 9),
            url('10', 'DeepSeek', 'https://www.deepseek.com/', 10)
          ]
        }
      ]
    },
    other: { type: 'folder', name: '其他书签', children: [] },
    synced: { type: 'folder', name: '移动设备书签', children: [] }
  }
}

const fixtureFile = path.join(root, 'Bookmarks')
fs.writeFileSync(fixtureFile, JSON.stringify(fixture, null, 2), 'utf8')

const app = await electron.launch({
  args: ['.'],
  env: {
    ...process.env,
    BOOKMARKWALL_USER_DATA: path.join(root, 'userdata'),
    BOOKMARKWALL_TEST_SOURCES: JSON.stringify([
      { id: 'demo', label: '示例收藏', path: fixtureFile, browser: 'custom' }
    ])
  }
})
const page = await app.firstWindow()
await page.waitForSelector('.bookmark-card', { timeout: 30000 })
await page.waitForTimeout(4000)
fs.mkdirSync('docs', { recursive: true })
await page.screenshot({ path: 'docs/screenshot.png' })
await app.close()
fs.rmSync(root, { recursive: true, force: true })
console.log('docs/screenshot.png generated with synthetic demo data')
