export type ThemeMode = 'system' | 'dark' | 'light'
export type Density = 'comfortable' | 'compact'
export type CardSize = 'large' | 'medium' | 'small' | 'list'
export type AccentColor = 'green' | 'blue' | 'purple' | 'warm'
export type WidgetTheme = 'system' | 'dark' | 'light' | 'warm' | 'cool' | 'paper'
export type WidgetIconSize = 'small' | 'medium' | 'large'
export type Scheme = 'http' | 'https' | 'file' | 'mailto' | 'other'

export type SmartView =
  | 'all'
  | 'recent-added'
  | 'recent-opened'
  | 'frequent'
  | 'untagged'
  | 'pinned'
  | 'ai-suggested'
  | 'duplicates'
  | 'broken'
  | 'hidden'

export type SortKey = 'default' | 'recent-added' | 'recent-opened' | 'frequent' | 'title' | 'custom'

export type HealthStatus = 'ok' | 'dead' | 'unreachable' | 'blocked' | 'unknown'

export interface HealthInfo {
  status: HealthStatus
  httpStatus?: number
  checkedAt: string
  finalUrl?: string
  message?: string
}

export interface AiMeta {
  category: string
  tags: string[]
  summary: string
  model: string
  at: string
  applied: boolean
}

export interface LocalItemMeta {
  tags: string[]
  note: string
  pinned: boolean
  hidden: boolean
  openCount: number
  lastOpenedAt: string | null
  cover: string | null
  icon: string | null
  ai: AiMeta | null
}

export interface BookmarkEntryRef {
  sourceId: string
  sourceLabel: string
  browser: string
  id: string
  guid?: string
  folderPath: string[]
  dateAdded: string | null
}

export interface BookmarkItem {
  key: string
  title: string
  url: string
  canonicalUrl: string
  domain: string
  scheme: Scheme
  entries: BookmarkEntryRef[]
  sourceIds: string[]
  addedAt: string | null
  lastUsedAt: string | null
  local: LocalItemMeta
}

export interface FolderNode {
  key: string
  sourceId: string
  sourceLabel: string
  name: string
  path: string[]
  count: number
  children: FolderNode[]
}

export type SourceKind = 'chromium' | 'imported' | 'custom' | 'local'
export type SourceBrowser =
  | 'edge'
  | 'chrome'
  | 'chrome-backup'
  | 'quark'
  | 'doubao'
  | 'qianwen'
  | 'local'
  | 'imported'
  | 'custom'

export interface SourceInfo {
  id: string
  label: string
  browser: SourceBrowser
  profile: string
  filePath: string
  enabled: boolean
  available: boolean
  fromBackup: boolean
  kind: SourceKind
  count: number
  mtime: string | null
  error?: string
  warning?: string
}

export interface SnapshotStats {
  raw: number
  unique: number
  duplicates: number
  bySource: Record<string, number>
}

export interface Snapshot {
  generatedAt: string
  items: BookmarkItem[]
  folders: FolderNode[]
  sources: SourceInfo[]
  stats: SnapshotStats
  warnings: string[]
  health: Record<string, HealthInfo>
  shots: Record<string, string>
  orders: Record<string, string[]>
  collections: Collection[]
  savedViews: SavedView[]
  hiddenCount: number
  localFolders: LocalFolder[]
  folderAssignments: Record<string, string>
  pages: Page[]
  pageOrder: string[]
}

export interface Collection {
  id: string
  name: string
  itemKeys: string[]
  createdAt: string
  updatedAt: string
}

export interface LocalFolder {
  id: string
  name: string
  parentId: string | null
  createdAt: string
  updatedAt: string
}

export interface PageBackground {
  type: 'solid' | 'gradient'
  colors: string[]
}

export interface Page {
  id: string
  name: string
  icon: string
  background: PageBackground
  itemKeys: string[]
  createdAt: string
  updatedAt: string
}

export interface SavedView {
  id: string
  name: string
  view: ViewState
  createdAt: string
  updatedAt: string
}

export interface LocalBookmark {
  id: string
  title: string
  url: string
  folderPath: string[]
  createdAt: string
  updatedAt: string
}

export interface LocalBookmarkInput {
  title?: string
  url: string
  folderPath?: string[]
  tags?: string[]
  note?: string
}

export interface DuplicateGroup {
  id: string
  normalizedUrl: string
  items: BookmarkItem[]
}

export interface CustomSource {
  id: string
  label: string
  path: string
  enabled: boolean
}

export type AiPreset = 'deepseek' | 'openai' | 'ollama' | 'custom'

export interface AiSettings {
  preset: AiPreset
  baseUrl: string
  model: string
  temperature: number
  apiKeyEncrypted?: string
  autoApply: boolean
  taxonomy: string[]
}

export interface AppSettings {
  version: number
  theme: ThemeMode
  accentColor: AccentColor
  density: Density
  uiScale: number
  iconScale: number
  cardSize: CardSize
  sources: {
    overrides: Record<string, boolean>
    custom: CustomSource[]
  }
  preview: {
    hoverGenerate: boolean
    ttlDays: number
    concurrency: number
  }
  healthCheck: {
    timeoutMs: number
    concurrency: number
    checkOnStart: boolean
  }
  ai: AiSettings
  system: {
    hotkey: string
    quickHotkey: string
    widgetHotkey: string
    closeToTray: boolean
    startAtLogin: boolean
    offline: boolean
  }
  widget: {
    enabled: boolean
    alwaysOnTop: boolean
    opacity: number
    mode: WidgetMode
    display: WidgetDisplay
    collapsedStyle: WidgetCollapsedStyle
    defaultView: WidgetDefaultView
    iconSize: WidgetIconSize
    theme: WidgetTheme
  }
  firstRun: boolean
}

export interface SettingsView {
  settings: Omit<AppSettings, 'ai'> & {
    ai: Omit<AiSettings, 'apiKeyEncrypted'> & { hasKey: boolean }
  }
}

export interface AppInfo {
  name: string
  version: string
  electron: string
  chrome: string
  node: string
  dataDir: string
  logDir: string
  cacheDir: string
  platform: string
}

export interface OpenResult {
  ok: boolean
  error?: string
}

export interface ScreenshotEvent {
  itemKey: string
  url: string
  status: 'queued' | 'ready' | 'failed'
  src?: string
  message?: string
}

export interface HealthProgressEvent {
  done: number
  total: number
  current?: string
  finished?: boolean
  cancelled?: boolean
}

export interface AiSuggestion {
  key: string
  category: string
  tags: string[]
  summary: string
  model: string
  at: string
}

export interface AiProgressEvent {
  done: number
  total: number
  finished?: boolean
  cancelled?: boolean
  error?: string
}

export interface AiConfigView {
  preset: AiPreset
  baseUrl: string
  model: string
  temperature: number
  autoApply: boolean
  taxonomy: string[]
  hasKey: boolean
}

export interface BackupInfo {
  id: string
  fileName: string
  createdAt: string
  size: number
  kind: 'library' | 'bundle'
}

export interface ImportResult {
  imported: number
  skipped: number
  total: number
}

export interface ExportResult {
  path: string
  count: number
}

export interface TransferBundle {
  format: 'bookmarkwall-backup'
  version: number
  exportedAt: string
  settings?: Partial<AppSettings>
  library: unknown
  imported: unknown
  local?: unknown
  health: unknown
  icons?: Record<string, string>
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }

export interface ViewState {
  smart: SmartView
  sourceIds: string[]
  folderKey: string | null
  tag: string | null
  query: string
  sort: SortKey
  groupByFolder: boolean
  pinnedOnly: boolean
  collectionId: string | null
  pageId: string
  localFolderId: string | null
  groupMode: 'browser' | 'local'
}

export interface HotkeyState {
  hotkey: string
  registered: boolean
  message?: string
}

export type HotkeyId = 'main' | 'quick' | 'widget'
export type WidgetMode = 'pinned' | 'recent'
export type WidgetDisplay = 'expanded' | 'collapsed'
export type WidgetCollapsedStyle = 'capsule' | 'icon'
export type WidgetDefaultView = 'pinned' | 'recent' | 'all'

export interface WidgetIndexItem {
  key: string
  title: string
  url: string
  domain: string
  scheme: Scheme
  sourceIds: string[]
  sourceLabels: string[]
  folderPath: string[]
  tags: string[]
  collectionIds: string[]
  pinned: boolean
  hidden: boolean
  openCount: number
  lastOpenedAt: string | null
  addedAt: string | null
  faviconKey: string
  iconFile: string | null
  folderId: string | null
  pageIds: string[]
  searchText: string
}

export interface WidgetIndex {
  schemaVersion: number
  generatedAt: string
  appVersion: string
  items: WidgetIndexItem[]
  collections: Array<{ id: string; name: string; itemKeys: string[] }>
  folders: Array<{ key: string; name: string; path: string[]; count: number; sourceId: string }>
  localFolders: Array<{ id: string; name: string; parentId: string | null; path: string[] }>
  sources: Array<{ id: string; label: string; browser: string; enabled: boolean; count: number }>
}

export interface WidgetSourcesManifest {
  schemaVersion: number
  generatedAt: string
  sources: Array<{
    id: string
    label: string
    browser: string
    profile: string
    filePath: string
    enabled: boolean
    kind: string
    fromBackup: boolean
  }>
}

export type WidgetCommandType = 'pin' | 'unpin' | 'hide' | 'unhide' | 'opened'

export interface WidgetCommand {
  id: string
  type: WidgetCommandType
  key: string
  url: string
  createdAt: string
}
export type WindowMode = 'main' | 'quick' | 'widget'

export interface UndoState {
  available: boolean
  label: string | null
  count: number
}

export interface UndoResult {
  label: string
  snapshot: Snapshot
}
