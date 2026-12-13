import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { detectSources } from '@main/sources/detect'
import { normalizeSettings } from '@main/store/settings'

const dirs: string[] = []

function makeBookmarkFile(file: string, title: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(
    file,
    JSON.stringify({
      checksum: '',
      version: 1,
      roots: {
        bookmark_bar: {
          type: 'folder',
          name: '收藏夹栏',
          children: [{ type: 'url', id: '1', name: title, url: 'https://example.com/', date_added: '0' }]
        },
        other: { type: 'folder', name: '其他书签', children: [] },
        synced: { type: 'folder', name: '移动设备书签', children: [] }
      }
    }),
    'utf8'
  )
}

function emptyBookmarkFile(file: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      roots: {
        bookmark_bar: { type: 'folder', name: '收藏夹栏', children: [] },
        other: { type: 'folder', name: '其他书签', children: [] },
        synced: { type: 'folder', name: '移动设备书签', children: [] }
      }
    }),
    'utf8'
  )
}

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-detect-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('source detection', () => {
  it('detects edge, chrome, chrome backup and custom sources', () => {
    const root = tempDir()
    const edge = path.join(root, 'Microsoft', 'Edge', 'User Data', 'Default', 'Bookmarks')
    const chrome = path.join(root, 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks')
    const chromeBackup = path.join(root, 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks.bak')
    const quark = path.join(root, 'Quark', 'User Data', 'Default', 'Bookmarks')
    makeBookmarkFile(edge, 'Edge bookmark')
    emptyBookmarkFile(chrome)
    makeBookmarkFile(chromeBackup, 'Chrome backup bookmark')
    makeBookmarkFile(quark, 'Quark bookmark')

    const custom = path.join(root, 'custom', 'Bookmarks')
    makeBookmarkFile(custom, 'Custom bookmark')

    const settings = normalizeSettings({
      sources: { custom: [{ id: 'c1', label: '我的自定义', path: custom, enabled: true }] }
    })
    const sources = detectSources(root, settings)
    const ids = sources.map((source) => source.id)
    expect(ids).toContain('edge:Default')
    expect(ids).toContain('chrome:Default')
    expect(ids).toContain('chrome:Default:backup')
    expect(ids).toContain('quark:Default')
    expect(ids).toContain('custom:c1')
    const backup = sources.find((source) => source.id === 'chrome:Default:backup')
    expect(backup?.fromBackup).toBe(true)
    expect(backup?.browser).toBe('chrome-backup')
    expect(sources.find((source) => source.id === 'custom:c1')?.label).toBe('我的自定义')
  })
})
