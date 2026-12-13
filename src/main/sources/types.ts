import type { SourceBrowser, SourceKind } from '@shared/types'

export interface RawEntry {
  sourceId: string
  sourceLabel: string
  browser: SourceBrowser
  profile: string
  id: string
  guid?: string
  title: string
  url: string
  folderPath: string[]
  dateAdded: string | null
  dateLastUsed: string | null
}

export interface DetectedSource {
  id: string
  browser: SourceBrowser
  label: string
  profile: string
  filePath: string
  fromBackup: boolean
  kind: SourceKind
  customEnabled?: boolean
}
