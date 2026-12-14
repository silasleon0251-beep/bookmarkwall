import { describe, expect, it } from 'vitest'
import type { BookmarkItem } from '@shared/types'
import { buildSearchIndex, rankItems } from '@renderer/lib/search'

function item(
  key: string,
  title: string,
  url: string,
  options: { tags?: string[]; pinned?: boolean; hidden?: boolean; openCount?: number } = {}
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
        folderPath: ['收藏夹栏', '学习'],
        dateAdded: '2026-01-01T00:00:00.000Z'
      }
    ],
    sourceIds: ['edge:Default'],
    addedAt: '2026-01-01T00:00:00.000Z',
    lastUsedAt: null,
    local: {
      tags: options.tags ?? [],
      note: '',
      pinned: options.pinned ?? false,
      hidden: options.hidden ?? false,
      openCount: options.openCount ?? 0,
      lastOpenedAt: null,
      cover: null,
      icon: null,
      ai: null
    }
  }
}

const items = [
  item('1', '本地测试页面', 'https://example.com/local', { tags: ['测试'] }),
  item('2', 'LeetCode 刷题', 'https://leetcode.cn/problems/', { pinned: true }),
  item('3', 'GitHub', 'https://github.com/', { openCount: 5 }),
  item('4', '隐藏项', 'https://hidden.example/', { hidden: true })
]

describe('quick search ranking', () => {
  it('matches pinyin full and initials', () => {
    const index = buildSearchIndex(items)
    expect(rankItems(index, 'bendi')[0].item.key).toBe('1')
    expect(rankItems(index, 'bdcs')[0].item.key).toBe('1')
  })

  it('prioritizes pinned items for empty queries and excludes hidden', () => {
    const index = buildSearchIndex(items)
    const empty = rankItems(index, '')
    expect(empty[0].item.key).toBe('2')
    expect(empty.some((entry) => entry.item.key === '4')).toBe(false)
    expect(rankItems(index, '隐藏').length).toBe(0)
  })

  it('matches domain, tags and multiple tokens', () => {
    const index = buildSearchIndex(items)
    expect(rankItems(index, 'github')[0].item.key).toBe('3')
    expect(rankItems(index, 'leetcode cn')[0].item.key).toBe('2')
    expect(rankItems(index, '测试 example')[0].item.key).toBe('1')
  })

  it('respects the result limit', () => {
    const index = buildSearchIndex(items)
    expect(rankItems(index, '', 1)).toHaveLength(1)
  })
})
