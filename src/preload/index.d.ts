import type { BookmarkWallApi } from '@shared/api'

declare global {
  interface Window {
    api: BookmarkWallApi
  }
}

export {}
