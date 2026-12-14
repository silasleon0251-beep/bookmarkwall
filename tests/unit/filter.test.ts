import { describe, expect, it } from 'vitest'
import type { BookmarkItem, FolderNode, LocalFolder, Page, ViewState } from '@shared/types'
import {
  EMPTY_VIEW,
  baseFilter,
  computeSmartCounts,
  filterByLocalFolder,
  filterByPage,
  filterItems,
  groupItems,
  localFolderDescendants,
  localFolderPath,
  orderByPage,
  sortItems,
  viewKey
} from '@renderer/lib/filter'

function makeItem(
  key: string,
  title: string,
  url: string,
  overrides: Partial<BookmarkItem> & { tags?: string[]; pinned?: boolean; hidden?: boolean; openCount?: number } = {}
): BookmarkItem {
  return {
    key,
    title,
    url,
    canonicalUrl: url,
    domain: new URL(url).host,
    scheme: 'https',
    entries: [
      {
        sourceId: 'edge:Default',
        sourceLabel: 'Edge',
        browser: 'edge',
        id: key,
        folderPath: ['收藏夹栏', '编程'],
        dateAdded: '2026-01-01T00:00:00.000Z'
      }
    ],
    sourceIds: ['edge:Default'],
    addedAt: '2026-01-01T00:00:00.000Z',
    lastUsedAt: null,
    local: {
      tags: overrides.tags ?? [],
      note: '',
      pinned: overrides.pinned ?? false,
      hidden: overrides.hidden ?? false,
      openCount: overrides.openCount ?? 0,
      lastOpenedAt: null,
      cover: null,
      icon: null,
      ai: null
    }
  }
}

const items = [
  makeItem('1', 'LeetCode 刷题', 'https://leetcode.cn/problems/', { tags: ['算法'] }),
  makeItem('2', 'Example', 'https://example.com/', { pinned: true }),
  makeItem('3', 'Python 文档', 'https://docs.python.org/3/', { openCount: 5 })
]

const view = { ...EMPTY_VIEW }

describe('filtering', () => {
  it('searches across title, domain, folder and tags', () => {
    expect(baseFilter(items, { ...view, query: 'leetcode' }, null)).toHaveLength(1)
    expect(baseFilter(items, { ...view, query: 'example.com' }, null)).toHaveLength(1)
    expect(baseFilter(items, { ...view, query: '算法' }, null)).toHaveLength(1)
    expect(baseFilter(items, { ...view, query: '找不到' }, null)).toHaveLength(0)
  })

  it('filters by source and folder', () => {
    expect(baseFilter(items, { ...view, sourceIds: ['edge:Default'] }, null)).toHaveLength(3)
    const folder: FolderNode = {
      key: 'edge:Default|收藏夹栏',
      sourceId: 'edge:Default',
      sourceLabel: 'Edge',
      name: '收藏夹栏',
      path: ['收藏夹栏'],
      count: 3,
      children: []
    }
    expect(baseFilter(items, view, folder)).toHaveLength(3)
  })

  it('supports smart views, duplicates and broken links', () => {
    const duplicates = new Set(['3'])
    const health = { '2': { status: 'dead' } }
    const filtered = filterItems(items, { ...view, smart: 'pinned' }, null, duplicates, health)
    expect(filtered.map((item) => item.key)).toEqual(['2'])
    expect(
      filterItems(items, { ...view, smart: 'duplicates' }, null, duplicates, health).map((item) => item.key)
    ).toEqual(['3'])
    expect(
      filterItems(items, { ...view, smart: 'broken' }, null, duplicates, health).map((item) => item.key)
    ).toEqual(['2'])
    const counts = computeSmartCounts(items, duplicates, health)
    expect(counts.pinned).toBe(1)
    expect(counts.duplicates).toBe(1)
    expect(counts.broken).toBe(1)
  })
})

describe('sorting and grouping', () => {
  it('keeps pinned first and sorts by title', () => {
    const sorted = sortItems(items, { ...view, sort: 'title' }, {})
    expect(sorted[0].key).toBe('2')
    expect(sorted.slice(1).map((item) => item.title)).toEqual(['LeetCode 刷题', 'Python 文档'])
  })

  it('uses saved custom order', () => {
    const key = viewKey({ ...view, sort: 'custom' })
    const sorted = sortItems(items, { ...view, sort: 'custom' }, { [key]: ['3', '1', '2'] })
    expect(sorted.map((item) => item.key)).toEqual(['2', '3', '1'])
  })

  it('groups by primary folder', () => {
    const groups = groupItems(items, true)
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toContain('收藏夹栏 / 编程')
  })
})

describe('v2 hidden and collections', () => {
  it('excludes hidden from normal views and exposes them in hidden view', () => {
    const withHidden = [...items, makeItem('4', 'Hidden', 'https://hidden.example/', { hidden: true })]
    const visible = filterItems(withHidden, { ...view, smart: 'all' }, null, new Set(), {})
    expect(visible.map((item) => item.key)).not.toContain('4')
    const hidden = filterItems(withHidden, { ...view, smart: 'hidden' }, null, new Set(), {})
    expect(hidden.map((item) => item.key)).toEqual(['4'])
    const counts = computeSmartCounts(withHidden, new Set(), {})
    expect(counts.all).toBe(3)
    expect(counts.hidden).toBe(1)
  })

  it('filters by collection membership and treats missing collection as empty', () => {
    const collectionKeys = new Set(['1', '3'])
    const filtered = filterItems(items, { ...view, collectionId: 'c1' }, null, new Set(), {}, collectionKeys)
    expect(filtered.map((item) => item.key)).toEqual(['1', '3'])
    const empty = filterItems(items, { ...view, collectionId: 'missing' }, null, new Set(), {}, new Set())
    expect(empty).toHaveLength(0)
  })
})

describe('v0.4 pages and local folders', () => {
  const page: Page = {
    id: 'page-1',
    name: '工作台',
    icon: '💻',
    background: { type: 'solid', colors: ['#223344'] },
    itemKeys: ['3', '1'],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
  const folders: LocalFolder[] = [
    { id: 'root', name: '工作', parentId: null, createdAt: '', updatedAt: '' },
    { id: 'child', name: '项目', parentId: 'root', createdAt: '', updatedAt: '' }
  ]
  const assignments = { '1': 'root', '2': 'child', '3': 'child' }

  it('filters pages and preserves page item order', () => {
    expect(filterByPage(items, [page], page.id).map((item) => item.key)).toEqual(['1', '3'])
    expect(orderByPage(items, [page], page.id).map((item) => item.key)).toEqual(['3', '1', '2'])
    expect(filterByPage(items, [page], 'all')).toEqual(items)
  })

  it('filters local folders including descendants and builds paths', () => {
    expect(localFolderDescendants(folders, 'root')).toEqual(['root', 'child'])
    expect(localFolderPath(folders, 'child')).toEqual(['工作', '项目'])
    expect(filterByLocalFolder(items, assignments, folders, 'root').map((item) => item.key)).toEqual(['1', '2', '3'])
  })

  it('groups by local folders and view keys include page/folder state', () => {
    const groups = groupItems(items, true, 'local', folders, assignments)
    expect(groups.find((group) => group.key === 'local:child')?.items.map((item) => item.key)).toEqual(['2', '3'])
    expect(viewKey({ ...view, pageId: 'page-1', localFolderId: 'child' })).toContain('page:page-1')
    expect(viewKey({ ...view, pageId: 'page-1', localFolderId: 'child' })).toContain('localfolder:child')
  })
})
