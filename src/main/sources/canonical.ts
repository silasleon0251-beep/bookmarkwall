import crypto from 'node:crypto'
import path from 'node:path'
import { domainToUnicode } from 'node:url'
import type { Scheme } from '@shared/types'

export interface CanonicalUrl {
  url: string
  canonicalUrl: string
  domain: string
  scheme: Scheme
}

const TRACKING_EXACT = new Set([
  'gclid',
  'fbclid',
  'msclkid',
  'yclid',
  'dclid',
  'gbraid',
  'wbraid',
  'igshid',
  'mc_cid',
  'mc_eid',
  '_openstat',
  'spm',
  'scm',
  'share_source',
  'share_medium',
  'share_plat',
  'share_session_id',
  'share_tag',
  'from_source'
])

function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.startsWith('utm_') || TRACKING_EXACT.has(lower)
}

function normalizeFileUrl(url: URL): { canonicalUrl: string; domain: string } {
  let rawPath = url.pathname
  try {
    rawPath = decodeURIComponent(rawPath)
  } catch {
    /* keep encoded */
  }
  let winPath = rawPath.replace(/^\//, '').replace(/\//g, '\\')
  if (/^[a-zA-Z]:\\/.test(winPath)) {
    winPath = path.win32.normalize(winPath)
    winPath = winPath.charAt(0).toLowerCase() + winPath.slice(1)
  }
  return {
    canonicalUrl: `file:///${winPath.toLowerCase()}`,
    domain: '本地文件'
  }
}

export function canonicalizeUrl(raw: string): CanonicalUrl {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { url: '', canonicalUrl: '', domain: '', scheme: 'other' }
  }
  const lower = trimmed.toLowerCase()
  if (lower.startsWith('javascript:')) {
    return { url: trimmed, canonicalUrl: `javascript:${trimmed.slice(11)}`, domain: '书签小工具', scheme: 'other' }
  }
  if (lower.startsWith('mailto:')) {
    const address = trimmed.slice(7).split('?')[0]
    const at = address.lastIndexOf('@')
    return {
      url: trimmed,
      canonicalUrl: `mailto:${address.toLowerCase()}`,
      domain: at >= 0 ? address.slice(at + 1).toLowerCase() : '邮件',
      scheme: 'mailto'
    }
  }

  let candidate = trimmed
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate) && /^[\w.-]+\.[a-z]{2,}/i.test(candidate)) {
    candidate = `https://${candidate}`
  }

  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return { url: trimmed, canonicalUrl: trimmed, domain: guessDomain(trimmed), scheme: 'other' }
  }

  if (url.protocol === 'http:' || url.protocol === 'https:') {
    const host = url.host.toLowerCase()
    const pathname = url.pathname === '' ? '/' : url.pathname
    const trimmedPath = pathname.length > 1 && pathname.endsWith('/') ? pathname.replace(/\/+$/, '') : pathname
    const canonicalUrl = `${url.protocol}//${host}${trimmedPath}${url.search}${url.hash}`
    let domain = host
    try {
      domain = domainToUnicode(url.hostname) + (url.port ? `:${url.port}` : '')
    } catch {
      /* keep host */
    }
    return { url: trimmed, canonicalUrl, domain, scheme: url.protocol === 'https:' ? 'https' : 'http' }
  }

  if (url.protocol === 'file:') {
    const { canonicalUrl, domain } = normalizeFileUrl(url)
    return { url: trimmed, canonicalUrl, domain, scheme: 'file' }
  }

  return {
    url: trimmed,
    canonicalUrl: `${url.protocol}//${url.host}${url.pathname}${url.search}${url.hash}`,
    domain: url.host || guessDomain(trimmed),
    scheme: 'other'
  }
}

function guessDomain(value: string): string {
  try {
    const match = value.match(/^[a-z][a-z0-9+.-]*:\/\/([^/]+)/i)
    if (match) return domainToUnicode(match[1]).toLowerCase()
  } catch {
    /* ignore */
  }
  return ''
}

export function itemKey(canonicalUrl: string): string {
  return crypto.createHash('sha1').update(canonicalUrl, 'utf8').digest('hex')
}

export function duplicateNormalizedUrl(raw: string): string {
  const canonical = canonicalizeUrl(raw)
  if (canonical.scheme !== 'http' && canonical.scheme !== 'https') {
    return canonical.canonicalUrl
  }
  try {
    const url = new URL(canonical.canonicalUrl)
    const params = new URLSearchParams()
    const entries = [...url.searchParams.entries()].filter(([name]) => !isTrackingParam(name))
    entries.sort(([a], [b]) => a.localeCompare(b))
    for (const [name, value] of entries) params.append(name, value)
    const search = params.toString()
    return `${url.protocol}//${url.host}${url.pathname}${search ? `?${search}` : ''}`
  } catch {
    return canonical.canonicalUrl
  }
}

export function isSupportedScheme(scheme: Scheme): boolean {
  return scheme === 'http' || scheme === 'https' || scheme === 'file' || scheme === 'mailto'
}
