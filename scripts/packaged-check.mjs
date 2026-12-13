import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { _electron as electron } from '@playwright/test'

const exe = path.resolve(process.argv[2] ?? 'release/win-unpacked/书签墙.exe')
if (!fs.existsSync(exe)) {
  console.error(`packaged exe not found: ${exe}`)
  process.exit(2)
}
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-packaged-'))
const app = await electron.launch({
  executablePath: exe,
  env: { ...process.env, BOOKMARKWALL_USER_DATA: userData }
})
const page = await app.firstWindow()
await page.waitForSelector('.bookmark-card', { timeout: 30000 })
await page.waitForTimeout(1500)
await page.screenshot({ path: 'test-results/packaged.png' })
const title = await page.title()
const count = await page.locator('.bookmark-card').count()
console.log(`packaged app title="${title}" cards=${count}`)

await page.evaluate(() => window.api.windows.openQuick())
const quick = await app.waitForEvent('window')
await quick.waitForSelector('.quick-search input', { timeout: 15000 })
console.log('packaged quick panel OK')
await quick.evaluate(() => window.api.windows.hideQuick())

await page.evaluate(() => window.api.windows.toggleWidget())
await page.waitForTimeout(600)
const widget = app.windows().find((candidate) => candidate.url().includes('mode=widget'))
if (widget) {
  await widget.waitForSelector('.widget-app', { timeout: 15000 })
  console.log('packaged widget OK')
  await widget.evaluate(() => window.api.windows.hideWidget())
}

console.log(`userData=${userData}`)
const logFile = path.join(userData, 'logs', 'main.log')
if (fs.existsSync(logFile)) {
  const lines = fs.readFileSync(logFile, 'utf8').split(/\r?\n/).filter(Boolean).slice(-8)
  console.log('--- packaged log tail ---')
  console.log(lines.join('\n'))
}
await app.close()
