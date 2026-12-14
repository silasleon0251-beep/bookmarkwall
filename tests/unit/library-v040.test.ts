import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LibraryStore, normalizeLibrary } from '@main/store/library'

const dirs: string[] = []

function store(): LibraryStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmarkwall-libv4-'))
  dirs.push(dir)
  const instance = new LibraryStore(path.join(dir, 'library.json'))
  instance.load()
  return instance
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('library v3:', () => {
  it('migrates old data and fills local folder/page defaults', () => {
    const migrated = normalizeLibrary({ version: 2, items: {}, collections: [], savedViews: [] })
    expect(migrated.version).toBe(3)
    expect(migrated.localFolders).toEqual([])
    expect(migrated.folderAssignments).toEqual({})
    expect(migrated.pages).toEqual([])
    expect(migrated.pageOrder).toEqual([])
  })

  it('creates nested local folders, assigns cards and moves children to parent on delete', () => {
    const instance = store()
    const parent = instance.createLocalFolder('工作', null)
    const child = instance.createLocalFolder('项目', parent.id)
    instance.assignFolder('a', child.id)
    expect(instance.data.folderAssignments.a).toBe(child.id)
    expect(() => instance.updateLocalFolder(parent.id, { parentId: child.id })).toThrow(/子文件夹/)
    instance.deleteLocalFolder(parent.id)
    expect(instance.listLocalFolders().find((folder) => folder.id === child.id)?.parentId).toBeNull()
    expect(instance.data.folderAssignments.a).toBe(child.id)
    instance.deleteLocalFolder(child.id)
    expect(instance.data.folderAssignments.a).toBeUndefined()
  })

  it('supports pages as many-to-many boards and keeps cards on delete', () => {
    const instance = store()
    const first = instance.createPage({ name: '工作台', icon: '💻' })
    const second = instance.createPage({ name: '学习', background: { type: 'gradient', colors: ['#112233', '#445566'] } })
    instance.addToPages(first.id, ['a', 'b', 'a'])
    instance.addToPages(second.id, ['a'])
    expect(instance.data.pages.find((page) => page.id === first.id)?.itemKeys).toEqual(['a', 'b'])
    expect(instance.data.pages.find((page) => page.id === second.id)?.itemKeys).toEqual(['a'])
    instance.setPageItems(first.id, ['b', 'a'])
    expect(instance.data.pages.find((page) => page.id === first.id)?.itemKeys).toEqual(['b', 'a'])
    instance.deletePage(first.id)
    expect(instance.data.pages).toHaveLength(1)
    expect(instance.data.pageOrder).toEqual([second.id])
    expect(() => instance.deletePage('all')).toThrow(/内置/)
  })

  it('remaps keys across folders, pages, collections and orders', () => {
    const instance = store()
    const folder = instance.createLocalFolder('工作', null)
    const page = instance.createPage({ name: '工作台' })
    const collection = instance.createCollection('集合')
    instance.assignFolder('old', folder.id)
    instance.addToPages(page.id, ['old'])
    instance.addToCollections([collection.id], ['old'])
    instance.setOrder('smart:all', ['old'])
    instance.remapKey('old', 'new')
    expect(instance.data.folderAssignments.new).toBe(folder.id)
    expect(instance.data.folderAssignments.old).toBeUndefined()
    expect(instance.data.pages[0].itemKeys).toEqual(['new'])
    expect(instance.data.collections[0].itemKeys).toEqual(['new'])
    expect(instance.data.orders['smart:all']).toEqual(['new'])
  })

  it('keeps local icons in metadata and undo', () => {
    const instance = store()
    instance.update('a', { icon: 'icon.png' })
    const before = instance.captureUndo()
    instance.update('a', { icon: null })
    expect(instance.get('a').icon).toBeNull()
    instance.restoreUndo(before)
    expect(instance.get('a').icon).toBe('icon.png')
  })
})
