import type { RawEntry } from './types'

export interface ChromiumNode {
  type?: string
  name?: string
  url?: string
  children?: ChromiumNode[]
  date_added?: string | number
  date_last_used?: string | number
  id?: string | number
  guid?: string
}

export interface ParsedBookmarkFile {
  version: number
  roots: Record<string, ChromiumNode>
}

export const CHROME_EPOCH_MS = Date.UTC(1601, 0, 1)
export const EMPTY_CHROME_TIME = 11644473600000000

const ROOT_FALLBACK: Record<string, string> = {
  bookmark_bar: '书签栏',
  other: '其他书签',
  synced: '移动设备书签',
  workspaces_v2: '工作区'
}

const MAX_DEPTH = 60
const MAX_ENTRIES = 100000

export function chromeTimeToIso(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric) || numeric <= EMPTY_CHROME_TIME) return null
  const ms = Math.round(numeric / 1000) + CHROME_EPOCH_MS
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return null
  const year = date.getUTCFullYear()
  if (year < 1970 || year > 3000) return null
  return date.toISOString()
}

export function parseBookmarkJson(raw: string): ParsedBookmarkFile {
  const text = raw.replace(/^\uFEFF/, '')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new Error(`书签文件不是合法 JSON：${error instanceof Error ? error.message : String(error)}`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('书签文件结构不正确：根节点不是对象')
  }
  const root = parsed as Record<string, unknown>
  if (!root.roots || typeof root.roots !== 'object' || Array.isArray(root.roots)) {
    throw new Error('书签文件缺少 roots 节点')
  }
  return {
    version: typeof root.version === 'number' ? root.version : 1,
    roots: root.roots as Record<string, ChromiumNode>
  }
}

interface FlattenContext {
  count: number
}

function walkNode(
  node: ChromiumNode,
  folderPath: string[],
  source: { sourceId: string; sourceLabel: string; browser: RawEntry['browser']; profile: string },
  out: RawEntry[],
  ctx: FlattenContext,
  depth: number
): void {
  if (!node || typeof node !== 'object' || depth > MAX_DEPTH || ctx.count > MAX_ENTRIES) return
  const type = node.type
  if (type === 'folder') {
    const name = (node.name || '未命名文件夹').trim()
    const nextPath = [...folderPath, name]
    for (const child of node.children ?? []) {
      walkNode(child, nextPath, source, out, ctx, depth + 1)
    }
    return
  }
  if (type !== 'url') return
  const url = typeof node.url === 'string' ? node.url.trim() : ''
  if (!url) return
  ctx.count += 1
  out.push({
    sourceId: source.sourceId,
    sourceLabel: source.sourceLabel,
    browser: source.browser,
    profile: source.profile,
    id: node.id != null ? String(node.id) : node.guid ?? `node-${ctx.count}`,
    guid: node.guid,
    title: typeof node.name === 'string' ? node.name : '',
    url,
    folderPath: folderPath.length > 0 ? folderPath : ['未分类'],
    dateAdded: chromeTimeToIso(node.date_added),
    dateLastUsed: chromeTimeToIso(node.date_last_used)
  })
}

export function flattenBookmarks(
  file: ParsedBookmarkFile,
  source: { sourceId: string; sourceLabel: string; browser: RawEntry['browser']; profile: string }
): RawEntry[] {
  const out: RawEntry[] = []
  const ctx: FlattenContext = { count: 0 }
  for (const [rootKey, node] of Object.entries(file.roots)) {
    if (!node || typeof node !== 'object') continue
    const rootName = (node.name || ROOT_FALLBACK[rootKey] || rootKey).trim()
    if (node.type === 'url') {
      walkNode(node, [rootName], source, out, ctx, 0)
      continue
    }
    // 根节点本身不计数，从它的子节点开始
    for (const child of node.children ?? []) {
      walkNode(child, [rootName], source, out, ctx, 0)
    }
  }
  return out
}
