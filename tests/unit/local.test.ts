import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LocalStore } from '@main/store/local'

const dirs: string[] = []

function store(): LocalStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-local-'))
  dirs.push(dir)
  const instance = new LocalStore(path.join(dir, 'local.json'))
  instance.load()
  return instance
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('local bookmark store', () => {
  it('creates, lists and converts local bookmarks to raw entries', () => {
    const instance = store()
    const bookmark = instance.create({
      title: 'Local example',
      url: 'https://example.com/local/',
      folderPath: ['本地书签', '测试']
    })
    expect(bookmark.title).toBe('Local example')
    expect(instance.getAll()).toHaveLength(1)
    const raw = instance.toRawEntries()
    expect(raw[0].sourceId).toBe('local')
    expect(raw[0].browser).toBe('local')
    expect(raw[0].folderPath).toEqual(['本地书签', '测试'])
    expect(raw[0].id).toBe(`local-${bookmark.id}`)
  })

  it('rejects duplicate canonical urls and falls back to domain titles', () => {
    const instance = store()
    instance.create({ url: 'https://example.com/page/' })
    expect(() => instance.create({ url: 'https://example.com/page' })).toThrow(/已存在/)
    const second = instance.create({ url: 'https://second.example/' })
    expect(second.title).toBe('second.example')
  })

  it('updates urls and restores deleted bookmarks with undo snapshots', () => {
    const instance = store()
    const bookmark = instance.create({ title: 'Old', url: 'https://example.com/old' })
    const before = instance.captureUndo()
    const updated = instance.update(bookmark.id, {
      title: 'New',
      url: 'https://example.com/new',
      folderPath: ['本地书签', '新']
    })
    expect(updated.oldUrl).toContain('/old')
    expect(instance.get(bookmark.id)?.title).toBe('New')
    const removed = instance.remove(bookmark.id)
    expect(removed?.title).toBe('New')
    instance.restoreUndo(before)
    expect(instance.getAll()).toHaveLength(1)
    expect(instance.getAll()[0].title).toBe('Old')
    expect(instance.getAll()[0].url).toContain('/old')
  })

  it('keeps valid records and the original file when one row is malformed', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-mixed-'))
    dirs.push(dir)
    const file = path.join(dir, 'local.json')
    const original = JSON.stringify({ items: [
      { id: 'a', url: 'https://a.invalid' }, { id: 'bad' }, { id: 'b', url: 'https://b.invalid' }
    ] })
    fs.writeFileSync(file, original)
    const store = new LocalStore(file)
    store.load()
    expect(store.getAll().map(row => row.id)).toEqual(['a', 'b'])
    expect(store.warning).toContain('1 条')
    store.create({ url: 'https://c.invalid' })
    const restarted = new LocalStore(file)
    restarted.load()
    expect(restarted.getAll()).toHaveLength(3)
    const copy = fs.readdirSync(dir).find(name => name.includes('.corrupt-'))!
    expect(fs.readFileSync(path.join(dir, copy), 'utf8')).toBe(original)
  })

  it('leaves the live list untouched if a write fails', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-blocked-'))
    dirs.push(dir)
    const store = new LocalStore(dir)
    expect(() => store.create({ url: 'https://a.invalid' })).toThrow()
    expect(store.getAll()).toHaveLength(0)
  })

  it('quarantines corrupt local data', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-local-corrupt-'))
    dirs.push(dir)
    const file = path.join(dir, 'local.json')
    fs.writeFileSync(file, '{ broken', 'utf8')
    const instance = new LocalStore(file)
    instance.load()
    expect(instance.corrupt).toBe(true)
    expect(instance.getAll()).toHaveLength(0)
    expect(fs.readdirSync(dir).some((name) => name.includes('.corrupt-'))).toBe(true)
  })
})
