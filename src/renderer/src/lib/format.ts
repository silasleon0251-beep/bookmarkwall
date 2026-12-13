export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '未知'
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return '未知'
  const diff = Date.now() - time
  if (diff < 0) return '刚刚'
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`
  return absoluteDate(iso)
}

export function absoluteDate(iso: string | null | undefined): string {
  if (!iso) return '未知'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知'
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

export function absoluteDateTime(iso: string | null | undefined): string {
  if (!iso) return '未知'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知'
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function initialOf(domain: string): string {
  const clean = domain.replace(/^www\./i, '').trim()
  const first = Array.from(clean)[0] ?? '?'
  return first.toUpperCase()
}

const COVER_HUES = [204, 222, 240, 258, 278, 300, 326, 188, 214, 268]

export function hueOf(value: string): number {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) % 100000
  }
  return COVER_HUES[hash % COVER_HUES.length]
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(value)
}

export function shortDomain(domain: string): string {
  return domain.replace(/^www\./i, '')
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}
