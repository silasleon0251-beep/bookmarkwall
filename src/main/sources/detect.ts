import fs from 'node:fs'
import path from 'node:path'
import type { AppSettings, SourceBrowser } from '@shared/types'
import { BROWSER_DIRS, SOURCE_META } from '@shared/defaults'
import type { DetectedSource } from './types'

const PROFILE_SKIP = new Set([
  'Guest Profile',
  'System Profile',
  'Crashpad',
  'ShaderCache',
  'GrShaderCache',
  'GraphiteDawnCache',
  'GPUPersistentCache',
  'component_crx_cache',
  'extensions_crx_cache',
  'BrowserMetrics',
  'Snapshots',
  'Safe Browsing',
  'CertificateRevocation'
])

function profileLabel(name: string): string {
  if (name === 'Default') return '默认'
  const match = name.match(/^Profile (\d+)$/)
  if (match) return `配置 ${match[1]}`
  return name
}

function safeReadDir(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

export function detectSources(localAppData: string, settings: AppSettings): DetectedSource[] {
  const detected: DetectedSource[] = []
  const seenPaths = new Set<string>()

  const testSources = process.env.BOOKMARKWALL_TEST_SOURCES
  if (testSources) {
    try {
      const parsed = JSON.parse(testSources) as Array<{ id: string; label: string; path: string; browser?: SourceBrowser }>
      for (const item of parsed) {
        if (!item?.path) continue
        const resolved = path.resolve(item.path)
        if (seenPaths.has(resolved.toLowerCase())) continue
        seenPaths.add(resolved.toLowerCase())
        const browser = (item.browser ?? 'custom') as SourceBrowser
        detected.push({
          id: item.id || `custom:${path.basename(path.dirname(resolved))}`,
          browser,
          label: item.label || SOURCE_META[browser]?.label || '测试来源',
          profile: '',
          filePath: resolved,
          fromBackup: false,
          kind: 'custom',
          customEnabled: true
        })
      }
      return detected
    } catch {
      /* fall through to real detection */
    }
  }

  for (const [browserKey, meta] of Object.entries(BROWSER_DIRS)) {
    const userDataDir = path.join(localAppData, ...meta.parts)
    const entries = safeReadDir(userDataDir)
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && !PROFILE_SKIP.has(entry.name))
      .sort((a, b) => {
        if (a.name === 'Default') return -1
        if (b.name === 'Default') return 1
        return a.name.localeCompare(b.name)
      })

    for (const entry of entries) {
      const base = path.join(userDataDir, entry.name)
      const bookmarks = path.join(base, 'Bookmarks')
      if (fs.existsSync(bookmarks)) {
        const resolved = bookmarks
        if (!seenPaths.has(resolved.toLowerCase())) {
          seenPaths.add(resolved.toLowerCase())
          detected.push({
            id: `${browserKey}:${entry.name}`,
            browser: meta.browser,
            label: `${meta.label} · ${profileLabel(entry.name)}`,
            profile: entry.name,
            filePath: resolved,
            fromBackup: false,
            kind: 'chromium'
          })
        }
      }

      if (browserKey === 'chrome') {
        const backup = path.join(base, 'Bookmarks.bak')
        if (fs.existsSync(backup)) {
          const resolved = backup
          if (!seenPaths.has(resolved.toLowerCase())) {
            seenPaths.add(resolved.toLowerCase())
            detected.push({
              id: `chrome:${entry.name}:backup`,
              browser: 'chrome-backup',
              label: `${meta.label} 备份 · ${profileLabel(entry.name)}`,
              profile: entry.name,
              filePath: resolved,
              fromBackup: true,
              kind: 'chromium'
            })
          }
        }
      }
    }
  }

  for (const custom of settings.sources.custom) {
    const resolved = path.resolve(custom.path)
    if (seenPaths.has(resolved.toLowerCase())) continue
    seenPaths.add(resolved.toLowerCase())
    detected.push({
      id: `custom:${custom.id}`,
      browser: 'custom',
      label: custom.label || '自定义书签',
      profile: '',
      filePath: resolved,
      fromBackup: false,
      kind: 'custom',
      customEnabled: custom.enabled
    })
  }

  return detected
}
