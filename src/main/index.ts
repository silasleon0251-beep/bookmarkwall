import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { app, dialog, Menu, protocol, type BrowserWindow, type WebContents } from 'electron'
import type { HotkeyId, HotkeyState, Snapshot, WidgetCommand } from '@shared/types'
import type { WidgetToggleResult } from '@shared/api'
import { APP_INTERNAL_NAME } from '@shared/defaults'
import { librarySchema, localStoreSchema } from '@shared/schema'
import { resolveAppPaths, ensureAppPaths, type AppPaths } from './paths'
import { initLogger, logError, logInfo, logWarn } from './logger'
import { SettingsStore } from './store/settings'
import { LibraryStore, normalizeLibrary } from './store/library'
import { HealthStore } from './store/health'
import { ImportedStore } from './store/imported'
import { LocalStore } from './store/local'
import { listBackups, readBackup } from './store/backups'
import { SnapshotBuilder } from './snapshot'
import { canonicalizeUrl, itemKey } from './sources/canonical'
import { FaviconService } from './media/favicon'
import { ScreenshotService } from './media/screenshot'
import { registerMediaProtocol } from './media/protocol'
import { LinkChecker } from './health/checker'
import { AiService } from './ai/service'
import { TransferService, ensureDailyBackup, type TransferDeps } from './transfer/service'
import { registerIpc, type IpcContext } from './ipc'
import {
  applyWidgetSettings,
  createMainWindow,
  createQuickWindow,
  createWidgetWindow,
  positionQuickWindow,
  showMainWindow,
  toggleMainWindow
} from './window'
import { HotkeyManager } from './shortcuts'
import { createTray, setAppUserModelId, showTrayHint } from './tray'
import { SourceWatcher } from './watcher'
import { UndoStack } from './undo'
import { writeWidgetData } from './widget-index'
import { HostIpcClient } from './host-ipc'

app.setName(APP_INTERNAL_NAME)
const userDataOverride = process.env.BOOKMARKWALL_USER_DATA
app.setPath(
  'userData',
  userDataOverride ? path.resolve(userDataOverride) : path.join(app.getPath('appData'), APP_INTERNAL_NAME)
)

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
  }
])

const hostManaged = process.argv.includes('--host-managed')

function delegateToNativeHost(): boolean {
  if (!app.isPackaged || hostManaged || process.argv.includes('--standalone')) return false
  const hostExecutable = path.join(process.resourcesPath, 'host', 'BookmarkWall.Host.exe')
  if (!fs.existsSync(hostExecutable)) return false
  try {
    const child = spawn(hostExecutable, ['--open-main'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    })
    child.unref()
    setTimeout(() => app.exit(0), 80)
    return true
  } catch {
    return false
  }
}

const delegated = delegateToNativeHost()

const gotLock = delegated ? false : app.requestSingleInstanceLock()
let mainWindow: BrowserWindow | null = null
let quickWindow: BrowserWindow | null = null
let widgetWindow: BrowserWindow | null = null
let tray: ReturnType<typeof createTray> | null = null
let quitting = false
let initialized = false

let paths: AppPaths
let settings: SettingsStore
let library: LibraryStore
let health: HealthStore
let imported: ImportedStore
let local: LocalStore
let undo: UndoStack
let builder: SnapshotBuilder
let favicons: FaviconService
let screenshots: ScreenshotService
let checker: LinkChecker
let ai: AiService
let transfer: TransferService
let watcher: SourceWatcher
let snapshot: Snapshot | null = null
let hotkeys: HotkeyManager
let hostIpc: HostIpcClient | null = null

function allWindows(): BrowserWindow[] {
  return [mainWindow, quickWindow, widgetWindow].filter(
    (window): window is BrowserWindow => Boolean(window) && !window!.isDestroyed()
  )
}

function isTrusted(sender: WebContents): boolean {
  return allWindows().some((window) => window.webContents === sender)
}

function broadcast(channel: string, payload: unknown): void {
  for (const window of allWindows()) {
    window.webContents.send(channel, payload)
  }
}

function exportWidgetData(): void {
  if (!snapshot || !paths || !settings) return
  writeWidgetData(paths, snapshot, app.getVersion(), settings.get())
}

function refreshSnapshot(send = true): Snapshot {
  if (!builder) throw new Error('应用尚未初始化')
  try {
    snapshot = builder.build()
    watcher?.sync()
  } catch (error) {
    logError('snapshot build failed', { error: error instanceof Error ? error.message : String(error) })
    if (!snapshot) throw error
  }
  exportWidgetData()
  if (send) broadcast('bookmarks:changed', snapshot)
  return snapshot as Snapshot
}

function getSnapshot(): Snapshot {
  return snapshot ?? refreshSnapshot(false)
}

function flushStores(): void {
  try {
    library?.flush()
    health?.flush()
  } catch {
    /* ignore */
  }
}

function quitApp(): void {
  quitting = true
  flushStores()
  try {
    hostIpc?.close()
    hostIpc = null
    screenshots?.dispose()
    watcher?.dispose()
    hotkeys?.dispose()
    quickWindow?.destroy()
    widgetWindow?.destroy()
  } catch {
    /* ignore */
  }
  app.quit()
}

function applyLoginItem(): void {
  if (hostManaged || !app.isPackaged) return
  try {
    const portable = process.env.PORTABLE_EXECUTABLE_FILE
    app.setLoginItemSettings({
      openAtLogin: settings.get().system.startAtLogin,
      path: portable || process.execPath,
      args: ['--hidden']
    })
  } catch (error) {
    logWarn('login item update failed', { error: String(error) })
  }
}

function broadcastSettings(): void {
  if (!settings) return
  broadcast('settings:changed', settings.view())
}

function ensureQuickWindow(): BrowserWindow {
  if (quickWindow && !quickWindow.isDestroyed()) return quickWindow
  quickWindow = createQuickWindow()
  const window = quickWindow
  window.on('blur', () => {
    if (!quitting && !window.webContents.isDevToolsOpened()) window.hide()
  })
  window.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    window.hide()
  })
  window.on('closed', () => {
    quickWindow = null
  })
  return window
}

function showQuickWindow(): void {
  if (hostManaged) {
    if (!hostIpc?.send({ type: 'open-quick' })) throw new Error('后台尚未连接，请稍后再试。')
    return
  }
  const window = ensureQuickWindow()
  positionQuickWindow(window)
  window.show()
  window.focus()
  window.webContents.send('quick:focus')
}

function hideQuickWindow(): void {
  if (quickWindow && !quickWindow.isDestroyed()) quickWindow.hide()
}

function toggleQuickWindow(): void {
  if (quickWindow && !quickWindow.isDestroyed() && quickWindow.isVisible() && quickWindow.isFocused()) {
    quickWindow.hide()
    return
  }
  showQuickWindow()
}

function ensureWidgetWindow(): BrowserWindow {
  if (widgetWindow && !widgetWindow.isDestroyed()) return widgetWindow
  widgetWindow = createWidgetWindow({
    stateFile: paths.widgetStateFile,
    settings: settings.get().widget
  })
  const window = widgetWindow
  window.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    window.hide()
    settings.set({ widget: { enabled: false } })
    broadcastSettings()
  })
  window.on('closed', () => {
    widgetWindow = null
  })
  return window
}

function showWidgetWindow(persist = true): WidgetToggleResult {
  if (hostManaged) return { visible: false, enabled: false }
  const window = ensureWidgetWindow()
  applyWidgetSettings(window, settings.get().widget)
  window.showInactive()
  if (persist) {
    settings.set({ widget: { enabled: true } })
    broadcastSettings()
  }
  return { visible: true, enabled: true }
}

function hideWidgetWindow(persist = true): WidgetToggleResult {
  if (widgetWindow && !widgetWindow.isDestroyed()) widgetWindow.hide()
  if (persist) {
    settings.set({ widget: { enabled: false } })
    broadcastSettings()
  }
  return { visible: false, enabled: false }
}

function toggleWidgetWindow(): WidgetToggleResult {
  if (hostManaged) {
    if (!hostIpc?.send({ type: 'toggle-widget' })) throw new Error('后台尚未连接，请稍后再试。')
    const enabled = !settings.get().widget.enabled
    return { visible: enabled, enabled }
  }
  if (widgetWindow && !widgetWindow.isDestroyed() && widgetWindow.isVisible()) {
    return hideWidgetWindow()
  }
  return showWidgetWindow()
}

function setWidgetAlwaysOnTop(value: boolean): WidgetToggleResult {
  settings.set({ widget: { alwaysOnTop: value } })
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    applyWidgetSettings(widgetWindow, settings.get().widget)
  }
  broadcastSettings()
  return { visible: Boolean(widgetWindow?.isVisible()), enabled: settings.get().widget.enabled }
}

async function applyHotkeys(): Promise<Record<HotkeyId, HotkeyState>> {
  if (hostManaged) {
    const { hotkey, quickHotkey, widgetHotkey } = settings.get().system
    const actual = await hostIpc?.reloadSettings()
    const state = (id: HotkeyId, key: string): HotkeyState => {
      const result = actual?.[id]
      return result?.hotkey === key && typeof result.registered === 'boolean'
        ? result : { hotkey: key, registered: false, message: '尚未收到后台确认，请重新应用快捷键' }
    }
    return { main: state('main', hotkey), quick: state('quick', quickHotkey), widget: state('widget', widgetHotkey) }
  }
  const system = settings.get().system
  const result: Record<HotkeyId, HotkeyState> = {
    main: hotkeys.register('main', system.hotkey, () => toggleMainWindow(mainWindow)),
    quick: hotkeys.register('quick', system.quickHotkey, () => toggleQuickWindow()),
    widget: hotkeys.register('widget', system.widgetHotkey, () => toggleWidgetWindow())
  }
  for (const [id, state] of Object.entries(result)) {
    if (state.registered) logInfo('hotkey registered', { id, hotkey: state.hotkey })
    else logWarn('hotkey not registered', { id, hotkey: state.hotkey, reason: state.message })
  }
  return result
}

function syncWidgetFromSettings(): void {
  if (hostManaged) return
  const config = settings.get().widget
  if (config.enabled) {
    const window = ensureWidgetWindow()
    applyWidgetSettings(window, config)
    if (!window.isVisible()) window.showInactive()
  } else if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.hide()
  }
}

async function runHealthCheck(): Promise<void> {
  if (!initialized || checker.isRunning() || settings.get().system.offline) return
  const items = getSnapshot().items.filter((item) => ['http', 'https', 'file'].includes(item.scheme))
  if (items.length === 0) return
  const config = settings.get().healthCheck
  try {
    const results = await checker.check(
      items,
      { timeoutMs: config.timeoutMs, concurrency: config.concurrency },
      (progress) => broadcast('health:progress', progress)
    )
    health.setMany(results)
    health.flush()
    refreshSnapshot(true)
  } catch (error) {
    logWarn('health check failed', { error: error instanceof Error ? error.message : String(error) })
  }
}

function resolveHostKey(command: WidgetCommand): string | null {
  if (!command) return null
  if (command.key && getSnapshot().items.some((item) => item.key === command.key)) return command.key
  if (command.url) {
    const canonical = canonicalizeUrl(command.url)
    if (canonical.canonicalUrl) {
      const key = itemKey(canonical.canonicalUrl)
      if (getSnapshot().items.some((item) => item.key === key)) return key
    }
  }
  return null
}

function applyHostCommand(command: WidgetCommand): void {
  if (!command?.id) return
  try {
    if (!library.data.widgetReceipts.includes(command.id)) {
      const key = resolveHostKey(command)
      if (!key) return // The source may be temporarily unavailable.
      const before = command.type === 'opened' ? null : library.captureUndo()
      library.commitWidgetCommand(key, command)
      if (before) {
        const labels = { pin: '置顶', unpin: '取消置顶', hide: '隐藏', unhide: '取消隐藏', opened: '打开' }
        undo.push({
          label: '小组件' + labels[command.type],
          undo: () => {
            library.restoreUndo(before)
            refreshSnapshot(true)
          }
        })
      }
      refreshSnapshot(true)
    }
    hostIpc?.ack([command.id])
  } catch (error) {
    logWarn('widget action pending retry', { error: String(error) })
  }
}

function recoverDamagedStores(): void {
  let needLibrary = library.corrupt
  let needLocal = local.corrupt
  if (!needLibrary && !needLocal) return
  for (const info of listBackups(paths.backupDir)) {
    const bundle = readBackup(paths.backupDir, info.id)
    if (!bundle || ![1, 2, 3].includes(bundle.version)) continue
    if (needLibrary && librarySchema.safeParse(bundle.library).success) {
      library.replaceAll(normalizeLibrary(bundle.library))
      library.warning = '整理信息损坏，已从备份单独恢复，原文件已保留。'
      needLibrary = false
    }
    if (needLocal) {
      const result = localStoreSchema.safeParse(bundle.local)
      if (result.success) {
        local.replaceAll(result.data.items)
        local.warning = '本地书签损坏，已从备份单独恢复，原文件已保留。'
        needLocal = false
      }
    }
    if (!needLibrary && !needLocal) break
  }
}

async function initialize(): Promise<void> {
  paths = resolveAppPaths(app.getPath('userData'))
  ensureAppPaths(paths)
  initLogger(paths.logDir)
  setAppUserModelId()
  Menu.setApplicationMenu(null)
  logInfo('starting', {
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome
  })

  settings = new SettingsStore(paths.settingsFile)
  library = new LibraryStore(paths.libraryFile)
  library.load()
  library.onSaveState = (failed) => {
    if (!snapshot) return
    const warning = '整理信息尚未保存，正在重试。请检查磁盘空间和数据目录权限。'
    library.warning = failed ? warning : ''
    snapshot.warnings = snapshot.warnings.filter(item => item !== warning)
    if (failed) snapshot.warnings.unshift(warning)
    broadcast('bookmarks:changed', snapshot)
  }
  health = new HealthStore(paths.healthFile)
  health.load()
  imported = new ImportedStore(paths.importedFile)
  imported.load()
  local = new LocalStore(paths.localFile)
  local.load()
  undo = new UndoStack()

  recoverDamagedStores()

  builder = new SnapshotBuilder({ paths, settings, library, health, imported, local })

  favicons = new FaviconService(
    paths.faviconDir,
    settings.get().preview.ttlDays,
    6,
    () => settings.get().system.offline
  )
  registerMediaProtocol({ favicons, shotDir: paths.shotDir, coverDir: paths.coverDir, iconDir: paths.iconDir })
  screenshots = new ScreenshotService(
    paths.shotDir,
    settings.get().preview.ttlDays,
    (event) => broadcast('media:screenshot', event),
    () => settings.get().system.offline
  )

  checker = new LinkChecker()
  ai = new AiService(settings, (event) => broadcast('ai:progress', event))

  try {
    snapshot = builder.build()
    exportWidgetData()
  } catch (error) {
    logError('initial snapshot failed', { error: error instanceof Error ? error.message : String(error) })
    snapshot = {
      generatedAt: new Date().toISOString(),
      items: [],
      folders: [],
      sources: [],
      stats: { raw: 0, unique: 0, duplicates: 0, bySource: {} },
      warnings: ['初始化书签数据失败，请在设置中检查数据源'],
      health: {},
      shots: {},
      orders: {},
      collections: [],
      savedViews: [],
      hiddenCount: 0,
      localFolders: [],
      folderAssignments: {},
      pages: [],
      pageOrder: []
    }
  }

  const transferDeps: TransferDeps = {
    paths,
    library,
    imported,
    local,
    health,
    settings,
    getSnapshot,
    refresh: () => refreshSnapshot(true)
  }
  transfer = new TransferService(transferDeps)
  try {
    if (!library.corrupt && !local.corrupt && !imported.warning && !local.warning) {
      ensureDailyBackup(transferDeps)
    }
  } catch {
    logWarn('daily backup failed')
    library.warning += ' 每日备份失败，请检查磁盘空间和数据目录权限。'
    snapshot.warnings.unshift('每日备份失败，请检查磁盘空间和数据目录权限。')
  }

  hotkeys = new HotkeyManager()

  const ctx: IpcContext = {
    getWindow: () => mainWindow,
    isTrusted,
    paths,
    settings,
    library,
    local,
    health,
    imported,
    favicons,
    screenshots,
    checker,
    ai,
    transfer,
    undo,
    snapshot: getSnapshot,
    refresh: () => refreshSnapshot(true),
    broadcast,
    broadcastSettings,
    applyHotkeys,
    syncWidgetFromSettings,
    applyLoginItem,
    openQuick: showQuickWindow,
    hideQuick: hideQuickWindow,
    toggleWidget: toggleWidgetWindow,
    hideWidget: hideWidgetWindow,
    setWidgetAlwaysOnTop,
    quit: quitApp
  }
  registerIpc(ctx)

  const startHidden = process.argv.includes('--hidden')
  mainWindow = createMainWindow({
    stateFile: paths.stateFile,
    startHidden,
    settings: settings.get()
  })
  mainWindow.webContents.once('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.setZoomFactor(Math.min(1.25, Math.max(0.85, settings.get().uiScale)))
    }
  })

  mainWindow.on('close', (event) => {
    if (quitting) return
    if (hostManaged) {
      event.preventDefault()
      quitApp()
      return
    }
    if (settings.get().system.closeToTray) {
      event.preventDefault()
      mainWindow?.hide()
      if (settings.get().firstRun) {
        settings.set({ firstRun: false })
        showTrayHint(tray)
      }
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    if (!settings.get().system.closeToTray && !quitting) quitApp()
  })

  if (hostManaged && process.argv.includes('--open-settings')) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => broadcast('ui:open-settings', {}), 350)
    })
  }

  let focusTimer: NodeJS.Timeout | null = null
  mainWindow.on('focus', () => {
    if (focusTimer) clearTimeout(focusTimer)
    focusTimer = setTimeout(() => {
      focusTimer = null
      try {
        refreshSnapshot(true)
      } catch {
        /* ignore */
      }
    }, 600)
  })

  if (hostManaged) {
    hostIpc = new HostIpcClient({
      onOpenMain: () => showMainWindow(mainWindow),
      onToggleMain: () => {
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()) {
          mainWindow.close()
        } else {
          showMainWindow(mainWindow)
        }
      },
      onOpenSettings: () => {
        showMainWindow(mainWindow)
        broadcast('ui:open-settings', {})
      },
      onRefreshIndex: () => {
        try {
          refreshSnapshot(true)
        } catch {
          /* ignore */
        }
      },
      onCommand: applyHostCommand,
      onDelivered: (ids) => {
        // Release receipts only after the host has persisted removal from its queue.
        const done = new Set(ids)
        library.data.widgetReceipts = library.data.widgetReceipts.filter(id => !done.has(id))
      },
      onQuit: () => quitApp(),
      onWidgetSettingsUpdated: () => {
        settings.syncWidgetWindowSettings()
        broadcastSettings()
      }
    })
    hostIpc.connect()
  }

  if (!hostManaged) {
    tray = createTray({
      onToggle: () => toggleMainWindow(mainWindow),
      onShow: () => showMainWindow(mainWindow),
      onQuick: () => showQuickWindow(),
      onToggleWidget: () => toggleWidgetWindow(),
      isWidgetVisible: () => Boolean(widgetWindow && !widgetWindow.isDestroyed() && widgetWindow.isVisible()),
      onRefresh: () => {
        try {
          refreshSnapshot(true)
        } catch {
          /* ignore */
        }
      },
      onCheck: () => void runHealthCheck(),
      onSettings: () => {
        showMainWindow(mainWindow)
        broadcast('ui:open-settings', {})
      },
      onQuit: quitApp
    })

    applyHotkeys()
    applyLoginItem()
    if (settings.get().widget.enabled) {
      syncWidgetFromSettings()
    }
    if (process.argv.includes('--quick')) showQuickWindow()
    if (process.argv.includes('--widget')) showWidgetWindow(false)
  }

  watcher = new SourceWatcher(() => refreshSnapshot(true), () => builder.getWatchPaths())
  watcher.start()

  initialized = true

  if (settings.get().healthCheck.checkOnStart && !settings.get().system.offline) {
    setTimeout(() => void runHealthCheck(), 5000)
  }
}

if (delegated) {
  /* the native host was started and will launch the managed main window */
} else if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, args) => {
    showMainWindow(mainWindow)
    if (args.includes('--open-settings')) broadcast('ui:open-settings', {})
  })

  app.on('window-all-closed', () => {
    if (hostManaged || !settings || !settings.get().system.closeToTray) app.quit()
  })

  app.on('before-quit', () => {
    quitting = true
    flushStores()
    try {
      hostIpc?.close()
      hostIpc = null
      screenshots?.dispose()
      watcher?.dispose()
      hotkeys?.dispose()
      quickWindow?.destroy()
      widgetWindow?.destroy()
      tray?.destroy()
    } catch {
      /* ignore */
    }
  })

  app.on('activate', () => {
    if (mainWindow) showMainWindow(mainWindow)
  })

  app.whenReady().then(initialize).catch((error) => {
    logError('startup failed', { error: error instanceof Error ? error.message : String(error) })
    dialog.showErrorBox('书签墙启动失败', error instanceof Error ? error.message : String(error))
    app.quit()
  })
}

process.on('uncaughtException', (error) => {
  logError('uncaught exception', { error: error.message, stack: error.stack?.slice(0, 1000) })
})

process.on('unhandledRejection', (reason) => {
  logError('unhandled rejection', { reason: String(reason).slice(0, 1000) })
})
