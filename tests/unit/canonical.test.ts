import { describe, expect, it } from 'vitest'
import {
  canonicalizeUrl,
  duplicateNormalizedUrl,
  itemKey,
  isSupportedScheme
} from '@main/sources/canonical'

describe('url canonicalization', () => {
  it('normalizes http urls and removes a trailing slash', () => {
    const result = canonicalizeUrl('HTTPS://Example.COM/Path/?utm_source=x#frag')
    expect(result.scheme).toBe('https')
    expect(result.canonicalUrl).toBe('https://example.com/Path?utm_source=x#frag')
    expect(result.domain).toBe('example.com')
  })

  it('treats /page and /page/ as the same key', () => {
    expect(itemKey(canonicalizeUrl('https://example.com/page').canonicalUrl)).toBe(
      itemKey(canonicalizeUrl('https://example.com/page/').canonicalUrl)
    )
  })

  it('keeps query strings that matter', () => {
    const a = canonicalizeUrl('https://example.com/p?id=1')
    const b = canonicalizeUrl('https://example.com/p?id=2')
    expect(a.canonicalUrl).not.toBe(b.canonicalUrl)
  })

  it('normalizes tracking params for possible-duplicate detection', () => {
    const a = duplicateNormalizedUrl('https://example.com/p?utm_source=a&id=3#x')
    const b = duplicateNormalizedUrl('https://example.com/p?id=3&utm_medium=b')
    expect(a).toBe(b)
  })

  it('handles file urls case-insensitively on windows', () => {
    const a = canonicalizeUrl('file:///C:/Users/Test/Page.html')
    const b = canonicalizeUrl('file:///c:/users/test/page.html')
    expect(a.scheme).toBe('file')
    expect(a.canonicalUrl).toBe(b.canonicalUrl)
    expect(a.domain).toBe('本地文件')
  })

  it('handles mailto and javascript safely', () => {
    expect(canonicalizeUrl('mailto:A@Example.com').scheme).toBe('mailto')
    expect(canonicalizeUrl('javascript:alert(1)').scheme).toBe('other')
    expect(isSupportedScheme('javascript' as never)).toBe(false)
    expect(isSupportedScheme('https')).toBe(true)
  })

  it('prefixes scheme-less domains when importing', () => {
    expect(canonicalizeUrl('example.com/path').canonicalUrl).toBe('https://example.com/path')
  })
})
