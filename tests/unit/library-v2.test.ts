import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LibraryStore, normalizeLibrary } from '@main/store/library'

const dirs: string[] = []

function store(): LibraryStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-libv2-'))
  dirs.push(dir)
  const instance = new LibraryStore(path.join(dir, 'library.json'))
  instance.load()
  return instance
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('library v2', () => {
  it('migrates v1 data and fills hidden/collections/savedViews defaults', () => {
    const migrated = normalizeLibrary({
      version: 1,
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: { key: { tags: ['a'], note: 'n', pinned: true } },
      orders: { 'smart:all': ['key'] },
      tagVocabulary: ['a']
    })
    expect(migrated.version).toBe(3)
    expect(migrated.items.key.hidden).toBe(false)
    expect(migrated.collections).toEqual([])
    expect(migrated.savedViews).toEqual([])
    expect(migrated.items.key.tags).toEqual(['a'])
  })

  it('manages collections and saved views with dedupe and names', () => {
    const instance = store()
    const collection = instance.createCollection('学习')
    expect(() => instance.createCollection('学习')).toThrow(/同名/)
    instance.addToCollections([collection.id], ['a', 'b', 'a'])
    expect(instance.listCollections()[0].itemKeys).toEqual(['a', 'b'])
    instance.removeFromCollections([collection.id], ['a'])
    expect(instance.listCollections()[0].itemKeys).toEqual(['b'])

    const view = {
      smart: 'all' as const,
      sourceIds: ['edge:Default'],
      folderKey: null,
      tag: null,
      query: 'python',
      sort: 'recent-added' as const,
      groupByFolder: false,
      pinnedOnly: false,
      collectionId: collection.id,
      pageId: 'all',
      localFolderId: null,
      groupMode: 'browser' as const
    }
    const saved = instance.createSavedView('Python', view)
    expect(instance.data.savedViews[0].name).toBe('Python')
    instance.updateSavedView(saved.id, { name: 'Python 2' })
    expect(instance.data.savedViews[0].name).toBe('Python 2')
    instance.deleteSavedView(saved.id)
    expect(instance.data.savedViews).toHaveLength(0)
  })

  it('renames, merges and deletes tags and can restore via undo snapshot', () => {
    const instance = store()
    instance.update('a', { tags: ['旧', '保留'] })
    instance.update('b', { tags: ['旧', '其他'] })
    const before = instance.captureUndo()
    expect(instance.renameTag('旧', '新')).toBe(2)
    expect(instance.get('a').tags).toEqual(['新', '保留'])
    expect(instance.mergeTags(['新'], '合并目标')).toBe(2)
    expect(instance.get('a').tags).toContain('合并目标')
    expect(instance.deleteTag('合并目标')).toBe(2)
    instance.restoreUndo(before)
    expect(instance.get('a').tags).toEqual(['旧', '保留'])
    expect(instance.get('b').tags).toEqual(['旧', '其他'])
  })

  it('copies metadata to a new key without overwriting existing metadata', () => {
    const instance = store()
    instance.update('old', { tags: ['x'], note: 'n' })
    expect(instance.copyMeta('old', 'new')).toBe(true)
    expect(instance.get('new').tags).toEqual(['x'])
    instance.update('new', { note: 'keep' })
    expect(instance.copyMeta('old', 'new')).toBe(false)
    expect(instance.get('new').note).toBe('keep')
  })
})
