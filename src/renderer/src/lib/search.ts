import { pinyin } from 'pinyin-pro'
import type { BookmarkItem } from '@shared/types'

export interface SearchEntry {
  item: BookmarkItem
  title: string
  domain: string
  url: string
  tags: string
  folders: string
  note: string
  pinyin: string
  initials: string
}

export interface RankedItem {
  item: BookmarkItem
  score: number
}

function pinyinTexts(text: string): { full: string; initials: string } {
  if (!text) return { full: '', initials: '' }
  try {
    const full = pinyin(text, { toneType: 'none', type: 'array' }).join('').toLowerCase()
    const initials = pinyin(text, { pattern: 'first', toneType: 'none', type: 'array' }).join('').toLowerCase()
    return { full, initials }
  } catch {
    return { full: '', initials: '' }
  }
}

export function buildSearchIndex(items: BookmarkItem[]): SearchEntry[] {
  return items
    .filter((item) => !item.local.hidden)
    .map((item) => {
      const folders = item.entries.map((entry) => entry.folderPath.join(' ')).join(' ')
      const tags = item.local.tags.join(' ')
      const titlePinyin = pinyinTexts(item.title)
      return {
        item,
        title: item.title.toLowerCase(),
        domain: item.domain.toLowerCase(),
        url: item.url.toLowerCase(),
        tags: tags.toLowerCase(),
        folders: folders.toLowerCase(),
        note: item.local.note.toLowerCase(),
        pinyin: titlePinyin.full,
        initials: titlePinyin.initials
      }
    })
}

function timeValue(iso: string | null): number {
  if (!iso) return 0
  const value = Date.parse(iso)
  return Number.isFinite(value) ? value : 0
}

function emptyRanking(entries: SearchEntry[], limit: number): RankedItem[] {
  return [...entries]
    .sort((a, b) => {
      const aItem = a.item
      const bItem = b.item
      if (aItem.local.pinned !== bItem.local.pinned) return aItem.local.pinned ? -1 : 1
      const opened = timeValue(bItem.local.lastOpenedAt) - timeValue(aItem.local.lastOpenedAt)
      if (opened !== 0) return opened
      const count = bItem.local.openCount - aItem.local.openCount
      if (count !== 0) return count
      return timeValue(bItem.addedAt) - timeValue(aItem.addedAt)
    })
    .slice(0, limit)
    .map((entry, index) => ({ item: entry.item, score: limit - index }))
}

export function rankItems(entries: SearchEntry[], rawQuery: string, limit = 12): RankedItem[] {
  const query = rawQuery.trim().toLowerCase()
  if (!query) return emptyRanking(entries, limit)
  const tokens = query.split(/\s+/).filter(Boolean)
  const results: RankedItem[] = []

  for (const entry of entries) {
    let total = 0
    let matchedAll = true
    for (const token of tokens) {
      let score = 0
      if (entry.title === token) score += 220
      else if (entry.title.startsWith(token)) score += 160
      else if (entry.title.includes(token)) score += 110
      if (entry.domain.includes(token)) score += 90
      if (entry.url.includes(token)) score += 35
      if (entry.tags.includes(token)) score += 100
      if (entry.folders.includes(token)) score += 45
      if (entry.note.includes(token)) score += 20
      if (entry.pinyin.includes(token)) score += 75
      if (entry.initials.includes(token)) score += 55
      if (score === 0) {
        matchedAll = false
        break
      }
      total += score
    }
    if (!matchedAll) continue
    if (entry.item.local.pinned) total += 30
    total += Math.min(20, entry.item.local.openCount * 2)
    if (timeValue(entry.item.local.lastOpenedAt) > 0) total += 8
    results.push({ item: entry.item, score: total })
  }

  results.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, 'zh-Hans-CN'))
  return results.slice(0, limit)
}
