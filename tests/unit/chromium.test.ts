import { describe, expect, it } from 'vitest'
import {
  chromeTimeToIso,
  flattenBookmarks,
  parseBookmarkJson
} from '@main/sources/chromium'

const fixture = {
  checksum: 'abc',
  version: 1,
  roots: {
    bookmark_bar: {
      type: 'folder',
      name: '收藏夹栏',
      children: [
        {
          type: 'folder',
          name: '编程',
          children: [
            {
              type: 'url',
              id: '10',
              guid: 'guid-10',
              name: 'Example',
              url: 'https://example.com/',
              date_added: '13300000000000000',
              date_last_used: '0'
            },
            {
              type: 'url',
              id: '11',
              name: 'Second',
              url: 'https://second.example/path',
              date_added: '13300000000000001'
            }
          ]
        },
        {
          type: 'url',
          id: '12',
          name: 'Root level',
          url: 'https://root.example/'
        }
      ]
    },
    other: { type: 'folder', name: '其他书签', children: [] },
    synced: { type: 'folder', name: '移动设备书签', children: [] }
  }
}

describe('chromium bookmark parser', () => {
  it('parses nested folders and root level urls', () => {
    const parsed = parseBookmarkJson(JSON.stringify(fixture))
    const entries = flattenBookmarks(parsed, {
      sourceId: 'edge:Default',
      sourceLabel: 'Edge · 默认',
      browser: 'edge',
      profile: 'Default'
    })
    expect(entries).toHaveLength(3)
    expect(entries[0].folderPath).toEqual(['收藏夹栏', '编程'])
    expect(entries[0].title).toBe('Example')
    expect(entries[0].sourceId).toBe('edge:Default')
    expect(entries[2].folderPath).toEqual(['收藏夹栏'])
    expect(entries[0].dateAdded).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('rejects malformed json and missing roots', () => {
    expect(() => parseBookmarkJson('{bad')).toThrow(/合法 JSON/)
    expect(() => parseBookmarkJson('{"version":1}')).toThrow(/roots/)
    expect(() => parseBookmarkJson('[]')).toThrow(/结构/)
  })

  it('converts chrome timestamps and handles empty values', () => {
    expect(chromeTimeToIso('0')).toBeNull()
    expect(chromeTimeToIso('11644473600000000')).toBeNull()
    expect(chromeTimeToIso(undefined)).toBeNull()
    expect(chromeTimeToIso('13300000000000000')).toBe('2022-06-18T04:26:40.000Z')
  })
})
