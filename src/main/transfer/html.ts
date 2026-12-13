export interface HtmlBookmark {
  title: string
  url: string
  folderPath: string[]
  addedAt: string | null
}

function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const regex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g
  for (const match of tag.matchAll(regex)) {
    const value = match[2] ?? match[3] ?? match[4] ?? ''
    attrs[match[1].toLowerCase()] = decodeEntities(value)
  }
  return attrs
}

function addDateToIso(value: string | undefined): string | null {
  if (!value) return null
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) return null
  const ms = numeric > 1e12 ? numeric : numeric * 1000
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return null
  const year = date.getUTCFullYear()
  if (year < 1970 || year > 3000) return null
  return date.toISOString()
}

export function parseNetscapeHtml(html: string): HtmlBookmark[] {
  const entries: HtmlBookmark[] = []
  const stack: string[] = []
  let pendingFolder: string | null = null
  const regex =
    /<dl\b[^>]*>|<\/dl>|<dt>\s*<h3\b([^>]*)>([\s\S]*?)<\/h3>|<dt>\s*<a\b([^>]*)>([\s\S]*?)<\/a>/gi
  let match: RegExpExecArray | null
  while ((match = regex.exec(html)) !== null) {
    const token = match[0].toLowerCase()
    if (token.startsWith('<dl')) {
      if (pendingFolder !== null) {
        stack.push(pendingFolder)
        pendingFolder = null
      }
      continue
    }
    if (token.startsWith('</dl')) {
      stack.pop()
      continue
    }
    if (match[2] !== undefined) {
      pendingFolder = decodeEntities(match[2]).trim() || '未命名文件夹'
      continue
    }
    if (match[3] !== undefined) {
      const attrs = parseAttributes(match[3])
      const url = (attrs.href ?? '').trim()
      if (!url) continue
      const title = decodeEntities(match[4] ?? '').trim()
      entries.push({
        title: title || url,
        url,
        folderPath: stack.length > 0 ? [...stack] : ['导入的书签'],
        addedAt: addDateToIso(attrs.add_date)
      })
    }
  }
  return entries
}

interface ExportFolder {
  name: string
  folders: Map<string, ExportFolder>
  items: HtmlBookmark[]
}

function ensureFolder(root: ExportFolder, path: string[]): ExportFolder {
  let current = root
  for (const part of path) {
    const name = part || '未命名文件夹'
    let next = current.folders.get(name)
    if (!next) {
      next = { name, folders: new Map(), items: [] }
      current.folders.set(name, next)
    }
    current = next
  }
  return current
}

function indent(level: number): string {
  return '    '.repeat(level)
}

function renderFolder(folder: ExportFolder, level: number): string {
  const lines: string[] = []
  lines.push(`${indent(level)}<DT><H3>${escapeHtml(folder.name)}</H3>`)
  lines.push(`${indent(level)}<DL><p>`)
  for (const child of folder.folders.values()) {
    lines.push(renderFolder(child, level + 1))
  }
  for (const item of folder.items) {
    const addDate = item.addedAt ? Math.floor(Date.parse(item.addedAt) / 1000) : 0
    const dateAttr = addDate > 0 ? ` ADD_DATE="${addDate}"` : ''
    lines.push(`${indent(level + 1)}<DT><A HREF="${escapeHtml(item.url)}"${dateAttr}>${escapeHtml(item.title)}</A>`)
  }
  lines.push(`${indent(level)}</DL><p>`)
  return lines.join('\n')
}

export function buildNetscapeHtml(items: Array<{ title: string; url: string; addedAt: string | null; folderPath: string[] }>): string {
  const root: ExportFolder = { name: 'root', folders: new Map(), items: [] }
  for (const item of items) {
    const folder = ensureFolder(root, item.folderPath.length > 0 ? item.folderPath : ['未分类'])
    folder.items.push({ title: item.title, url: item.url, folderPath: item.folderPath, addedAt: item.addedAt })
  }
  const header = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file. It will be read and overwritten. -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>'
  ].join('\n')
  const body = [...root.folders.values()].map((folder) => renderFolder(folder, 1)).join('\n')
  const rootItems = root.items
    .map((item) => {
      const addDate = item.addedAt ? Math.floor(Date.parse(item.addedAt) / 1000) : 0
      const dateAttr = addDate > 0 ? ` ADD_DATE="${addDate}"` : ''
      return `    <DT><A HREF="${escapeHtml(item.url)}"${dateAttr}>${escapeHtml(item.title)}</A>`
    })
    .join('\n')
  return `${header}\n${body}\n${rootItems}\n</DL><p>\n`
}
