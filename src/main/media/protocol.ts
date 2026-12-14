import fs from 'node:fs'
import path from 'node:path'
import { protocol } from 'electron'
import type { FaviconService } from './favicon'

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml'
}

function notFound(): Response {
  return new Response('Not found', { status: 404 })
}

function fileResponse(file: string): Response {
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile() || stat.size === 0) return notFound()
    return new Response(new Uint8Array(fs.readFileSync(file)), {
      headers: {
        'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
        'cache-control': 'public, max-age=86400'
      }
    })
  } catch {
    return notFound()
  }
}

export function registerMediaProtocol(options: {
  favicons: FaviconService
  shotDir: string
  coverDir: string
  iconDir: string
}): void {
  const { favicons, shotDir, coverDir, iconDir } = options
  const shotRoot = path.resolve(shotDir)
  const coverRoot = path.resolve(coverDir)
  const iconRoot = path.resolve(iconDir)

  protocol.handle('media', async (request) => {
    try {
      const url = new URL(request.url)
      if (url.host === 'favicon') {
        const domain = decodeURIComponent(url.pathname.replace(/^\//, ''))
        const result = await favicons.get(domain)
        if (!result) return notFound()
        return new Response(new Uint8Array(result.body), {
          headers: { 'content-type': result.contentType, 'cache-control': 'public, max-age=86400' }
        })
      }
      if (url.host === 'shot') {
        const key = url.pathname.replace(/^\//, '').replace(/\.png$/i, '')
        if (!/^[a-f0-9]{40}$/i.test(key)) return notFound()
        const file = path.resolve(shotRoot, `${key}.png`)
        if (!file.startsWith(`${shotRoot}${path.sep}`)) return notFound()
        return fileResponse(file)
      }
      if (url.host === 'cover') {
        const name = path.basename(decodeURIComponent(url.pathname.replace(/^\//, '')))
        const file = path.resolve(coverRoot, name)
        if (!file.startsWith(`${coverRoot}${path.sep}`)) return notFound()
        return fileResponse(file)
      }
      if (url.host === 'icon') {
        const name = path.basename(decodeURIComponent(url.pathname.replace(/^\//, '')))
        if (!/^[a-z0-9-]+\.(png|ico|webp)$/i.test(name)) return notFound()
        const file = path.resolve(iconRoot, name)
        if (!file.startsWith(`${iconRoot}${path.sep}`)) return notFound()
        return fileResponse(file)
      }
      return notFound()
    } catch {
      return notFound()
    }
  })
}
