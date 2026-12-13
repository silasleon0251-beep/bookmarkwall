import type {
  AiConfigView,
  AiProgressEvent,
  AiSuggestion,
  AppInfo,
  BackupInfo,
  DuplicateGroup,
  ExportResult,
  HealthProgressEvent,
  HotkeyState,
  ImportResult,
  IpcResult,
  LocalItemMeta,
  OpenResult,
  ScreenshotEvent,
  SettingsView,
  Snapshot,
  TransferBundle
} from './types'

export interface SettingsSetResult {
  settings: SettingsView['settings']
  hotkey: HotkeyState
}

export interface MetaUpdateResult {
  meta: LocalItemMeta
}

export interface OpenUrlResult extends OpenResult {
  meta?: LocalItemMeta
}

export interface ScreenshotRequestResult {
  queued: boolean
}

export interface MediaCacheResult {
  cleared: boolean
}

export interface HealthCheckResult {
  checked: number
  cancelled: boolean
}

export interface AiClassifyResult {
  suggestions: AiSuggestion[]
}

export interface BookmarkWallApi {
  settings: {
    get(): Promise<IpcResult<SettingsView['settings']>>
    set(patch: Record<string, unknown>): Promise<IpcResult<SettingsSetResult>>
  }
  sources: {
    list(): Promise<IpcResult<Snapshot['sources']>>
    rescan(): Promise<IpcResult<Snapshot>>
    setEnabled(id: string, enabled: boolean): Promise<IpcResult<Snapshot>>
    pickFile(): Promise<IpcResult<Snapshot>>
  }
  bookmarks: {
    get(): Promise<IpcResult<Snapshot>>
    refresh(): Promise<IpcResult<Snapshot>>
  }
  library: {
    update(key: string, patch: Partial<LocalItemMeta>): Promise<IpcResult<MetaUpdateResult>>
    bulkUpdate(keys: string[], patch: Partial<LocalItemMeta>): Promise<IpcResult<Snapshot>>
    saveOrder(viewKey: string, keys: string[]): Promise<IpcResult<{ saved: boolean }>>
  }
  open: {
    url(url: string, key?: string): Promise<IpcResult<OpenUrlResult>>
  }
  media: {
    screenshot(itemKey: string, url: string, force?: boolean): Promise<IpcResult<ScreenshotRequestResult>>
    clearCache(): Promise<IpcResult<MediaCacheResult>>
    shots(): Promise<IpcResult<Record<string, string>>>
  }
  health: {
    duplicates(): Promise<IpcResult<DuplicateGroup[]>>
    check(keys?: string[]): Promise<IpcResult<HealthCheckResult>>
    cancel(): Promise<IpcResult<{ cancelled: boolean }>>
  }
  ai: {
    getConfig(): Promise<IpcResult<AiConfigView>>
    setConfig(patch: Record<string, unknown>): Promise<IpcResult<AiConfigView>>
    test(): Promise<IpcResult<{ reply: string }>>
    classify(keys?: string[]): Promise<IpcResult<AiClassifyResult>>
    cancel(): Promise<IpcResult<{ cancelled: boolean }>>
    apply(suggestions: AiSuggestion[]): Promise<IpcResult<Snapshot>>
    clearCache(): Promise<IpcResult<{ cleared: boolean }>>
  }
  transfer: {
    exportJson(): Promise<IpcResult<ExportResult>>
    exportHtml(): Promise<IpcResult<ExportResult>>
    importHtml(): Promise<IpcResult<ImportResult>>
    backupNow(): Promise<IpcResult<BackupInfo | null>>
    listBackups(): Promise<IpcResult<BackupInfo[]>>
    restore(id: string): Promise<IpcResult<Snapshot>>
    exportBundle?(): Promise<IpcResult<TransferBundle>>
  }
  app: {
    info(): Promise<IpcResult<AppInfo>>
    openDataFolder(): Promise<IpcResult<{ opened: boolean }>>
    openLogFolder(): Promise<IpcResult<{ opened: boolean }>>
    quit(): Promise<IpcResult<{ quitting: boolean }>>
    hotkey(hotkey: string): Promise<IpcResult<HotkeyState>>
  }
  events: {
    onBookmarksChanged(callback: (snapshot: Snapshot) => void): () => void
    onScreenshot(callback: (event: ScreenshotEvent) => void): () => void
    onHealthProgress(callback: (event: HealthProgressEvent) => void): () => void
    onAiProgress(callback: (event: AiProgressEvent) => void): () => void
    onOpenSettings(callback: () => void): () => void
  }
}
