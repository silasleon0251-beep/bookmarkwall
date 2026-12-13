import { describe, expect, it } from 'vitest'
import { buildNetscapeHtml, parseNetscapeHtml } from '@main/transfer/html'

const sample = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3>收藏夹栏</H3>
    <DL><p>
        <DT><H3>编程 &amp; 工具</H3>
        <DL><p>
            <DT><A HREF="https://example.com/?a=1&amp;b=2" ADD_DATE="1700000000">示例 &amp; 标题</A>
        </DL><p>
        <DT><A HREF="https://second.example/" ADD_DATE="1700000100">第二个</A>
    </DL><p>
</DL><p>`

describe('netscape html', () => {
  it('parses nested folders, entities and dates', () => {
    const entries = parseNetscapeHtml(sample)
    expect(entries).toHaveLength(2)
    expect(entries[0].folderPath).toEqual(['收藏夹栏', '编程 & 工具'])
    expect(entries[0].url).toBe('https://example.com/?a=1&b=2')
    expect(entries[0].title).toBe('示例 & 标题')
    expect(entries[0].addedAt).toBe('2023-11-14T22:13:20.000Z')
    expect(entries[1].folderPath).toEqual(['收藏夹栏'])
  })

  it('exports and re-imports the same bookmarks', () => {
    const html = buildNetscapeHtml([
      { title: '示例 <一>', url: 'https://example.com/a?x=1&y=2', addedAt: '2024-01-01T00:00:00.000Z', folderPath: ['源', '文件夹'] },
      { title: '第二个', url: 'https://second.example/', addedAt: null, folderPath: ['源'] }
    ])
    expect(html).toContain('NETSCAPE-Bookmark-file-1')
    const entries = parseNetscapeHtml(html)
    expect(entries).toHaveLength(2)
    expect(entries[0].title).toBe('示例 <一>')
    expect(entries[0].folderPath).toEqual(['源', '文件夹'])
    expect(entries[0].url).toBe('https://example.com/a?x=1&y=2')
    expect(entries[1].folderPath).toEqual(['源'])
  })
})
