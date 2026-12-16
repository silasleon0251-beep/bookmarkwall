import { test, expect, _electron } from '@playwright/test'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

test('damaged library recovers only metadata and skips invalid backups', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-recover-'))
  const file = (name: string) => path.join(dir, name)
  const write = (name: string, data: unknown) => fs.writeFileSync(file(name), JSON.stringify(data))
  fs.mkdirSync(file('backups'))
  const items = ['A', 'B'].map(id => ({ id, title: id, url: 'https://example.invalid/' + id }))
  write('local.json', { items })
  write('imported.json', { items: [{ title: 'D', url: 'https://example.invalid/D' }] })
  const original = ['local.json', 'imported.json'].map(name => fs.readFileSync(file(name), 'utf8'))
  fs.writeFileSync(file('library.json'), '{')
  const backup = { format: 'bookmarkwall-backup', version: 3, library: { items: { a: { note: 'kept' } } },
    local: { items: items.slice(0, 1) }, imported: { items: [] }, health: { items: {} } }
  write('backups/old.json', backup)
  fs.utimesSync(file('backups/old.json'), 1, 1)
  write('backups/bad.json', { ...backup, library: {} })
  write('settings.json', { system: { offline: true }, widget: { enabled: false } })
  const app = await _electron.launch({ args: ['.', '--hidden'], env: { ...process.env,
    BOOKMARKWALL_USER_DATA: dir, BOOKMARKWALL_LOCAL_APP_DATA: dir, BOOKMARKWALL_TEST_SOURCES: '[]' } })
  try {
    const page = await app.firstWindow()
    const result = await page.evaluate(() => window.api.bookmarks.get())
    expect(result.ok && result.data.items.map(i => i.title).sort()).toEqual(['A', 'B', 'D'])
    expect(JSON.parse(fs.readFileSync(file('library.json'), 'utf8')).items.a.note).toBe('kept')
    expect(['local.json', 'imported.json'].map(name => fs.readFileSync(file(name), 'utf8'))).toEqual(original)
    expect(result.ok && result.data.warnings.join('')).toContain('恢复')
  } finally {
    await app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('external backup preview, cancellation, failed safety backup and successful restore', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-transfer-'))
  const file = (name: string) => path.join(dir, name)
  const env = { ...process.env, BOOKMARKWALL_USER_DATA: dir, BOOKMARKWALL_TEST_SOURCES: '[]',
    BOOKMARKWALL_TEST_EXPORT_DIR: file('exports') }
  fs.writeFileSync(file('settings.json'), JSON.stringify({ version: 4, system: { offline: true, startAtLogin: false } }))
  const app = await _electron.launch({ args: ['.', '--hidden'], env })
  try {
    const page = await app.firstWindow()
    const add = (id: string) => page.evaluate(title => window.api.local.create({ title, url: 'https://example.invalid/' + title }), id)
    expect((await add('A')).ok).toBe(true)
    const exported = await page.evaluate(() => window.api.transfer.exportJson())
    if (!exported.ok) throw new Error(exported.error)
    expect((await add('B')).ok).toBe(true)
    const restore = () => page.evaluate(() => window.api.transfer.restore(null))
    const names = () => JSON.parse(fs.readFileSync(file('local.json'), 'utf8')).items.map((i: { title: string }) => i.title)
    await app.evaluate(({ dialog }, source) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] })
      dialog.showMessageBox = async (...args: unknown[]) => {
        const options = args.at(-1) as { detail: string }
        if (!options.detail.includes('本地书签 2 → 1 条')) throw new Error('Missing restore preview')
        return { response: 0, checkboxChecked: false }
      }
    }, exported.data.path)
    expect(await restore()).toEqual({ ok: true, data: null })
    expect(names()).toEqual(['A', 'B'])
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
    })
    fs.renameSync(file('backups'), file('saved'))
    fs.writeFileSync(file('backups'), 'blocked')
    expect((await page.evaluate(() => window.api.transfer.backupNow())).ok).toBe(false)
    expect((await restore()).ok).toBe(false)
    expect(names()).toEqual(['A', 'B'])
    fs.unlinkSync(file('backups'))
    fs.renameSync(file('saved'), file('backups'))
    // Inject a failure after the first file has been replaced.
    const library = JSON.stringify({ items: { prior: { note: 'previous' } } })
    fs.writeFileSync(file('library.json'), library)
    fs.mkdirSync(file('imported.json'))
    expect((await restore()).ok).toBe(false)
    expect(fs.readFileSync(file('library.json'), 'utf8')).toBe(library)
    expect(names()).toEqual(['A', 'B'])
    fs.rmdirSync(file('imported.json'))
    expect((await restore()).ok).toBe(true)
    expect(names()).toEqual(['A'])
    const backups = fs.readdirSync(file('backups')).map(n => JSON.parse(fs.readFileSync(file('backups/' + n), 'utf8')))
    expect(backups.some(b => b.local.items.length === 2)).toBe(true)
    const broken = JSON.parse(fs.readFileSync(exported.data.path, 'utf8'))
    broken.local.items.push({ id: 'missing-url' })
    fs.writeFileSync(exported.data.path, JSON.stringify(broken))
    expect((await restore()).ok).toBe(false)
    expect(names()).toEqual(['A'])
  } finally {
    await app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('native host retries offline actions and reports Windows hotkey conflicts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-native-'))
  const file = (name: string) => path.join(dir, name)
  const write = (name: string, data: unknown) => fs.writeFileSync(file(name), JSON.stringify(data))
  const env = { ...process.env, BOOKMARKWALL_USER_DATA: dir, BOOKMARKWALL_TEST_INSTANCE: randomUUID(),
    BOOKMARKWALL_TEST_SOURCES: '[]' }
  const url = 'https://example.invalid/item'
  write('widget-sources.json', { sources: [] })
  write('settings.json', { version: 4, widget: { enabled: false }, system: { hotkey: '', quickHotkey: '',
    widgetHotkey: '', offline: true, startAtLogin: false } })
  const command = { key: 'unknown', url, createdAt: new Date().toISOString() }
  write('widget-commands.json', { commands: [
    { ...command, type: 'pin', id: 'one' }, { ...command, type: 'opened', id: 'two' },
    { ...command, type: 'opened', id: 'two' }
  ] })
  const packaged = process.env.BOOKMARKWALL_TEST_PACKAGE
  const exe = packaged ? path.join(packaged, 'resources/host/BookmarkWall.Host.exe') :
    path.resolve('native/dist/BookmarkWall.Host.exe')
  const host = spawn(exe, ['--startup'], { env, windowsHide: true })
  const launch = () => _electron.launch({ env, ...(packaged ? { executablePath: path.join(packaged, '书签墙.exe') } : {}),
    args: [...(packaged ? [] : ['.']), '--host-managed', '--hidden'] })
  let app = await launch()
  try {
    const page = await app.firstWindow()
    const setKeys = (quickHotkey: string) => page.evaluate(key => window.api.settings.set({
      system: { hotkey: 'Control+Alt+Shift+F8', quickHotkey: key }
    }), quickHotkey)
    await expect.poll(async () => {
      const result = await setKeys('Control+Alt+Shift+F8')
      return result.ok && [result.data.hotkeys.main.registered, result.data.hotkeys.quick.registered]
    }).toEqual([true, false])
    const fixed = await setKeys('Control+Alt+Shift+F9')
    expect(fixed.ok && fixed.data.hotkeys.quick.registered).toBe(true)
    const queued = () => JSON.parse(fs.readFileSync(file('widget-commands.json'), 'utf8')).commands.length
    expect(queued()).toBe(3)
    expect((await page.evaluate(link => window.api.local.create({ title: 'A', url: link }), url)).ok).toBe(true)
    await app.close()
    app = await launch()
    await app.firstWindow()
    // Windows may briefly reject opens while the host replaces its queue file.
    await expect.poll(() => {
      try {
        return queued()
      } catch (error) {
        if (['ENOENT', 'EBUSY', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) return -1
        throw error
      }
    }).toBe(0)
    const data = JSON.parse(fs.readFileSync(file('library.json'), 'utf8'))
    expect(Object.values(data.items)).toMatchObject([{ pinned: true, openCount: 1 }])
    const connected = await app.firstWindow()
    expect((await connected.evaluate(() => window.api.settings.set({ widget: { display: 'collapsed' } }))).ok).toBe(true)
    expect((await connected.evaluate(() => window.api.windows.toggleWidget())).ok).toBe(true)
    await expect.poll(async () => {
      const result = await connected.evaluate(() => window.api.settings.get())
      return result.ok && result.data.widget.enabled
    }).toBe(true)
    expect((await connected.evaluate(() => window.api.windows.toggleWidget())).ok).toBe(true)
    await expect.poll(async () => {
      const result = await connected.evaluate(() => window.api.settings.get())
      return result.ok && result.data.widget.enabled
    }).toBe(false)
  } finally {
    await app.close()
    if (host.exitCode === null) {
      const closed = new Promise(resolve => host.once('exit', resolve))
      host.kill()
      await closed
    }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('unreadable files without a usable backup remain untouched through shutdown', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-damaged-'))
  const file = (name: string) => path.join(dir, name)
  fs.writeFileSync(file('local.json'), '{broken')
  fs.writeFileSync(file('library.json'), '{invalid')
  fs.writeFileSync(file('settings.json'), JSON.stringify({ version: 4, system: { offline: true, startAtLogin: false } }))
  const app = await _electron.launch({ args: ['.', '--hidden'], env: { ...process.env,
    BOOKMARKWALL_USER_DATA: dir, BOOKMARKWALL_TEST_SOURCES: '[]' } })
  try {
    const page = await app.firstWindow()
    const result = await page.evaluate(() => window.api.bookmarks.get())
    expect(result.ok && result.data.warnings.join('')).toContain('未找到有效备份')
  } finally {
    await app.close()
  }
  expect(fs.readFileSync(file('local.json'), 'utf8')).toBe('{broken')
  expect(fs.readFileSync(file('library.json'), 'utf8')).toBe('{invalid')
  expect(fs.readdirSync(file('backups'))).toHaveLength(0)
  fs.rmSync(dir, { recursive: true, force: true })
})
