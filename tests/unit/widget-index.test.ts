import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { BookmarkItem, Snapshot } from '@shared/types'
import { buildWidgetIndex, buildWidgetSources } from '@main/widget-index'

function item(): BookmarkItem {
  return {
    key: 'key-1',
    title: '本地测试页面',
    url: 'https://example.com/page/',
    canonicalUrl: 'https://example.com/page',
    domain: 'example.com',
    scheme: 'https',
    entries: [
      {
        sourceId: 'edge:Default',
        sourceLabel: 'Edge · 默认',
        browser: 'edge',
        id: '1',
        folderPath: ['书签栏', '学习'],
        dateAdded: '2026-01-01T00:00:00.000Z'
      }
    ],
    sourceIds: ['edge:Default'],
    addedAt: '2026-01-01T00:00:00.000Z',
    lastUsedAt: null,
    local: {
      tags: ['测试'],
      note: '备注',
      pinned: true,
      hidden: false,
      openCount: 3,
      lastOpenedAt: null,
      cover: null,
      icon: null,
      ai: null
    }
  }
}

function snapshot(): Snapshot {
  return {
    generatedAt: '2026-01-01T00:00:00.000Z',
    items: [item()],
    folders: [
      {
        key: 'edge:Default|书签栏',
        sourceId: 'edge:Default',
        sourceLabel: 'Edge · 默认',
        name: '书签栏',
        path: ['书签栏'],
        count: 1,
        children: []
      }
    ],
    sources: [
      {
        id: 'edge:Default',
        label: 'Edge · 默认',
        browser: 'edge',
        profile: 'Default',
        filePath: 'C:\\Bookmarks',
        enabled: true,
        available: true,
        fromBackup: false,
        kind: 'chromium',
        count: 1,
        mtime: null
      }
    ],
    stats: { raw: 1, unique: 1, duplicates: 0, bySource: { 'edge:Default': 1 } },
    warnings: [],
    health: {},
    shots: {},
    orders: {},
    collections: [
      {
        id: 'c1',
        name: '学习',
        itemKeys: ['key-1'],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z'
      }
    ],
    savedViews: [],
    hiddenCount: 0,
    localFolders: [],
    folderAssignments: {},
    pages: [],
    pageOrder: []
  }
}

describe('widget index export', () => {
  it('exports compact item metadata, pinyin and search text', () => {
    const index = buildWidgetIndex(snapshot(), '0.3.0')
    expect(index.schemaVersion).toBe(2)
    expect(index.items).toHaveLength(1)
    const exported = index.items[0]
    expect(exported.key).toBe('key-1')
    expect(exported.pinned).toBe(true)
    expect(exported.tags).toEqual(['测试'])
    expect(exported.collectionIds).toEqual(['c1'])
    expect(exported.folderPath).toEqual(['书签栏', '学习'])
    expect(exported.sourceLabels).toEqual(['Edge · 默认'])
    expect(exported.faviconKey).toBe(crypto.createHash('sha1').update('example.com').digest('hex'))
    expect(exported.searchText).toContain('bendi')
    expect(exported.searchText).toContain('测试')
    expect(index.collections[0].itemKeys).toEqual(['key-1'])
    expect(index.folders[0].key).toBe('edge:Default|书签栏')
  })

  it('exports sources manifest with paths and enabled flags', () => {
    const manifest = buildWidgetSources(snapshot())
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.sources[0].filePath).toBe('C:\\Bookmarks')
    expect(manifest.sources[0].enabled).toBe(true)
  })
})
