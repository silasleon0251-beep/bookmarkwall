import { describe, expect, it } from 'vitest'
import { buildFolderTree, findPossibleDuplicates, mergeEntries } from '@main/merge'
import type { RawEntry } from '@main/sources/types'
import type { SourceInfo } from '@shared/types'

function entry(overrides: Partial<RawEntry> & { url: string }): RawEntry {
  return {
    sourceId: 'test',
    sourceLabel: '测试',
    browser: 'custom',
    profile: '',
    id: Math.random().toString(16).slice(2),
    title: '',
    folderPath: ['文件夹'],
    dateAdded: null,
    dateLastUsed: null,
    ...overrides
  }
}

describe('merge entries', () => {
  it('merges duplicate urls across sources and keeps newest title', () => {
    const entries = [
      entry({ url: 'https://example.com/a', title: 'Old title', sourceId: 'edge:Default', sourceLabel: 'Edge', browser: 'edge', dateAdded: '2024-01-01T00:00:00.000Z' }),
      entry({ url: 'https://example.com/a', title: 'New title', sourceId: 'quark:Default', sourceLabel: '夸克', browser: 'quark', dateAdded: '2025-01-01T00:00:00.000Z' })
    ]
    const items = mergeEntries(entries, {})
    expect(items).toHaveLength(1)
    expect(items[0].title).toBe('New title')
    expect(items[0].sourceIds).toEqual(['edge:Default', 'quark:Default'])
    expect(items[0].entries).toHaveLength(2)
    expect(items[0].local.tags).toEqual([])
  })

  it('builds a folder tree with counts for parent and child', () => {
    const entries = [
      entry({ url: 'https://a.example', folderPath: ['收藏夹栏', '编程'] }),
      entry({ url: 'https://b.example', folderPath: ['收藏夹栏', '编程', 'Python'] }),
      entry({ url: 'https://c.example', folderPath: ['收藏夹栏'] })
    ]
    const source: SourceInfo = {
      id: 'test',
      label: '测试',
      browser: 'custom',
      profile: '',
      filePath: '',
      enabled: true,
      available: true,
      fromBackup: false,
      kind: 'custom',
      count: 3,
      mtime: null
    }
    const folders = buildFolderTree(entries, [source])
    expect(folders).toHaveLength(1)
    expect(folders[0].name).toBe('收藏夹栏')
    expect(folders[0].count).toBe(3)
    expect(folders[0].children[0].count).toBe(2)
    expect(folders[0].children[0].children[0].name).toBe('Python')
  })

  it('detects near duplicates by removing tracking params', () => {
    const entries = [
      entry({ url: 'https://example.com/p?utm_source=x&id=1' }),
      entry({ url: 'https://example.com/p?id=1&utm_medium=y' })
    ]
    const items = mergeEntries(entries, {})
    const groups = findPossibleDuplicates(items)
    expect(groups).toHaveLength(1)
    expect(groups[0].keys).toHaveLength(2)
  })

  it('does not merge urls that only differ by query', () => {
    const entries = [entry({ url: 'https://example.com/p?id=1' }), entry({ url: 'https://example.com/p?id=2' })]
    expect(mergeEntries(entries, {})).toHaveLength(2)
  })
})
