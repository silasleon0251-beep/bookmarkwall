import type {
  AiConfigView,
  AiProgressEvent,
  AiSuggestion,
  AppInfo,
  BackupInfo,
  Collection,
  DuplicateGroup,
  ExportResult,
  HealthProgressEvent,
  HotkeyId,
  HotkeyState,
  ImportResult,
  IpcResult,
  LocalBookmarkInput,
  LocalItemMeta,
  OpenResult,
  Page,
  SavedView,
  ScreenshotEvent,
  SettingsView,
  Snapshot,
  TransferBundle,
  UndoResult,
  UndoState,
  ViewState
} from './types'

export interface SettingsSetResult {
  settings: SettingsView['settings']
  hotkeys: Record<HotkeyId, HotkeyState>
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

export interface WidgetToggleResult {
  visible: boolean
  enabled: boolean
}

export interface BookmarkWallApi {
  settings: {
    get(): Promise<IpcResult<SettingsView['settings']>>
    set(patch: Record<string, unknown>): Promise<IpcResult<SettingsSetResult>>
  }
  windows: {
    openMain(): Promise<IpcResult<{ shown: boolean }>>
    openQuick(): Promise<IpcResult<{ shown: boolean }>>
    hideQuick(): Promise<IpcResult<{ hidden: boolean }>>
    toggleWidget(): Promise<IpcResult<WidgetToggleResult>>
    hideWidget(): Promise<IpcResult<{ hidden: boolean }>>
    setWidgetAlwaysOnTop(value: boolean): Promise<IpcResult<WidgetToggleResult>>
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
    bulkTags(keys: string[], add: string[], remove: string[]): Promise<IpcResult<Snapshot>>
    renameTag(from: string, to: string): Promise<IpcResult<Snapshot>>
    mergeTags(sources: string[], target: string): Promise<IpcResult<Snapshot>>
    deleteTag(tag: string): Promise<IpcResult<Snapshot>>
    saveOrder(viewKey: string, keys: string[]): Promise<IpcResult<{ saved: boolean }>>
  }
  local: {
    create(input: LocalBookmarkInput): Promise<IpcResult<Snapshot>>
    update(
      id: string,
      patch: { title?: string; url?: string; folderPath?: string[]; tags?: string[]; note?: string }
    ): Promise<IpcResult<Snapshot>>
    delete(id: string): Promise<IpcResult<Snapshot>>
    setIcon(key: string): Promise<IpcResult<Snapshot>>
    clearIcon(key: string): Promise<IpcResult<Snapshot>>
  }
  pages: {
    create(input: { name: string; icon?: string; background?: Page['background'] }): Promise<IpcResult<Snapshot>>
    update(
      id: string,
      patch: { name?: string; icon?: string; background?: Page['background'] }
    ): Promise<IpcResult<Snapshot>>
    delete(id: string): Promise<IpcResult<Snapshot>>
    reorder(ids: string[]): Promise<IpcResult<Snapshot>>
    addItems(id: string, keys: string[]): Promise<IpcResult<Snapshot>>
    removeItems(id: string, keys: string[]): Promise<IpcResult<Snapshot>>
    reorderItems(id: string, keys: string[]): Promise<IpcResult<Snapshot>>
  }
  folders: {
    create(name: string, parentId: string | null): Promise<IpcResult<Snapshot>>
    update(id: string, patch: { name?: string; parentId?: string | null }): Promise<IpcResult<Snapshot>>
    delete(id: string): Promise<IpcResult<Snapshot>>
    assign(key: string, folderId: string | null): Promise<IpcResult<Snapshot>>
  }
  collections: {
    create(name: string): Promise<IpcResult<Snapshot>>
    update(id: string, patch: { name?: string }): Promise<IpcResult<Snapshot>>
    delete(id: string): Promise<IpcResult<Snapshot>>
    addItems(ids: string[], keys: string[]): Promise<IpcResult<Snapshot>>
    removeItems(ids: string[], keys: string[]): Promise<IpcResult<Snapshot>>
  }
  savedViews: {
    create(name: string, view: ViewState): Promise<IpcResult<Snapshot>>
    update(id: string, patch: { name?: string; view?: ViewState }): Promise<IpcResult<Snapshot>>
    delete(id: string): Promise<IpcResult<Snapshot>>
  }
  undo: {
    state(): Promise<IpcResult<UndoState>>
    pop(): Promise<IpcResult<UndoResult>>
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
    backupNow(): Promise<IpcResult<BackupInfo>>
    listBackups(): Promise<IpcResult<BackupInfo[]>>
    restore(id: string | null): Promise<IpcResult<Snapshot | null>>
    exportBundle?(): Promise<IpcResult<TransferBundle>>
  }
  app: {
    info(): Promise<IpcResult<AppInfo>>
    openDataFolder(): Promise<IpcResult<{ opened: boolean }>>
    openLogFolder(): Promise<IpcResult<{ opened: boolean }>>
    quit(): Promise<IpcResult<{ quitting: boolean }>>
    setUiScale(scale: number): Promise<IpcResult<{ scale: number }>>
  }
  clipboard: {
    readText(): Promise<IpcResult<string>>
  }
  events: {
    onBookmarksChanged(callback: (snapshot: Snapshot) => void): () => void
    onSettingsChanged(callback: (settings: SettingsView['settings']) => void): () => void
    onScreenshot(callback: (event: ScreenshotEvent) => void): () => void
    onHealthProgress(callback: (event: HealthProgressEvent) => void): () => void
    onAiProgress(callback: (event: AiProgressEvent) => void): () => void
    onOpenSettings(callback: () => void): () => void
  }
}

export type { Collection, SavedView }
