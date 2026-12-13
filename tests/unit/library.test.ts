import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LibraryStore } from '@main/store/library'

const tempDirs: string[] = []

function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-library-'))
  tempDirs.push(dir)
  return path.join(dir, 'library.json')
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('library store', () => {
  it('persists tags, notes, pins and orders atomically', () => {
    const file = tempFile()
    const store = new LibraryStore(file)
    store.load()
    store.update('key-1', { tags: ['编程', '学习'], note: '备注', pinned: true, openCount: 2 })
    store.setOrder('smart:all', ['key-1'])
    store.flush()

    const reloaded = new LibraryStore(file)
    reloaded.load()
    expect(reloaded.get('key-1').tags).toEqual(['编程', '学习'])
    expect(reloaded.get('key-1').note).toBe('备注')
    expect(reloaded.get('key-1').pinned).toBe(true)
    expect(reloaded.getOrder('smart:all')).toEqual(['key-1'])
    expect(reloaded.data.tagVocabulary).toContain('学习')
  })

  it('quarantines corrupt json and starts empty', () => {
    const file = tempFile()
    fs.writeFileSync(file, '{ this is not json', 'utf8')
    const store = new LibraryStore(file)
    store.load()
    expect(store.corrupt).toBe(true)
    expect(store.getAll()).toEqual({})
    const files = fs.readdirSync(path.dirname(file))
    expect(files.some((name) => name.includes('.corrupt-'))).toBe(true)
  })

  it('does not write when nothing changed', () => {
    const file = tempFile()
    const store = new LibraryStore(file)
    store.load()
    store.flush()
    expect(fs.existsSync(file)).toBe(false)
  })
})
