import path from 'node:path'
import { app, dialog, Menu, protocol } from 'electron'
import type { HealthInfo, HotkeyState, Snapshot } from '@shared/types'
import { APP_INTERNAL_NAME } from '@shared/defaults'
import { importedStoreSchema, normalizeHealth } from '@shared/schema'
import { resolveAppPaths, ensureAppPaths, type AppPaths } from './paths'
import { initLogger, logError, logInfo, logWarn } from './logger'
import { SettingsStore } from './store/settings'
import { LibraryStore, normalizeLibrary } from './store/library'
import { HealthStore } from './store/health'
import { ImportedStore } from './store/imported'
import { listBackups, readBackup } from './store/backups'
import { SnapshotBuilder } from './snapshot'
import { FaviconService } from './media/favicon'
import { ScreenshotService } from './media/screenshot'
import { registerMediaProtocol } from './media/protocol'
import { LinkChecker } from './health/checker'
import { AiService } from './ai/service'
import { TransferService, ensureDailyBackup, type TransferDeps } from './transfer/service'
import { registerIpc, type IpcContext } from './ipc'
import { createMainWindow, showMainWindow, toggleMainWindow } from './window'
import { HotkeyManager } from './shortcuts'
import { createTray, setAppUserModelId, showTrayHint } from './tray'
import { SourceWatcher } from './watcher'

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

const gotLock = app.requestSingleInstanceLock()
let mainWindow: ReturnType<typeof createMainWindow> | null = null
let tray: ReturnType<typeof createTray> | null = null
let quitting = false
let initialized = false

let paths: AppPaths
let settings: SettingsStore
let library: LibraryStore
let health: HealthStore
let imported: ImportedStore
let builder: SnapshotBuilder
let favicons: FaviconService
let screenshots: ScreenshotService
let checker: LinkChecker
let ai: AiService
let transfer: TransferService
let watcher: SourceWatcher
let snapshot: Snapshot | null = null
let hotkeys: HotkeyManager
let hotkeyState: HotkeyState = { hotkey: '', registered: false }

function broadcast(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload)
  }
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
    imported?.flush()
  } catch {
    /* ignore */
  }
}

function quitApp(): void {
  quitting = true
  flushStores()
  try {
    screenshots?.dispose()
    watcher?.dispose()
    hotkeys?.dispose()
  } catch {
    /* ignore */
  }
  app.quit()
}

function applyLoginItem(): void {
  if (!app.isPackaged) return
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

function registerHotkey(value: string): HotkeyState {
  hotkeyState = hotkeys.register(value)
  if (hotkeyState.registered) {
    logInfo('hotkey registered', { hotkey: value })
  } else {
    logWarn('hotkey not registered', { hotkey: value, reason: hotkeyState.message })
  }
  return hotkeyState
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

function restoreFromLatestBackup(): boolean {
  for (const info of listBackups(paths.backupDir)) {
    const bundle = readBackup(paths.backupDir, info.id)
    if (!bundle?.library) continue
    try {
      library.replaceAll(normalizeLibrary(bundle.library))
      const importedParsed = importedStoreSchema.safeParse(bundle.imported)
      if (importedParsed.success) imported.replaceAll(importedParsed.data.items)
      const healthItems: Record<string, HealthInfo> = {}
      const rawHealth = bundle.health as { items?: Record<string, unknown> } | undefined
      if (rawHealth?.items) {
        for (const [key, value] of Object.entries(rawHealth.items)) {
          const normalized = normalizeHealth(value)
          if (normalized) healthItems[key] = normalized
        }
      }
      health.replaceAll(healthItems)
      logWarn('library recovered from backup', { id: info.id })
      return true
    } catch (error) {
      logWarn('backup restore attempt failed', { id: info.id, error: String(error) })
    }
  }
  logError('no usable backup found for corrupt library')
  return false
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
  health = new HealthStore(paths.healthFile)
  health.load()
  imported = new ImportedStore(paths.importedFile)
  imported.load()

  if (library.corrupt) {
    restoreFromLatestBackup()
  }

  builder = new SnapshotBuilder({ paths, settings, library, health, imported })

  favicons = new FaviconService(
    paths.faviconDir,
    settings.get().preview.ttlDays,
    6,
    () => settings.get().system.offline
  )
  registerMediaProtocol({ favicons, shotDir: paths.shotDir, coverDir: paths.coverDir })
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
      orders: {}
    }
  }

  const transferDeps: TransferDeps = {
    paths,
    library,
    imported,
    health,
    settings,
    getSnapshot,
    refresh: () => refreshSnapshot(true)
  }
  transfer = new TransferService(transferDeps)
  ensureDailyBackup(transferDeps)

  hotkeys = new HotkeyManager()
  hotkeys.setCallback(() => toggleMainWindow(mainWindow))

  const ctx: IpcContext = {
    getWindow: () => mainWindow,
    paths,
    settings,
    library,
    health,
    imported,
    favicons,
    screenshots,
    checker,
    ai,
    transfer,
    snapshot: getSnapshot,
    refresh: () => refreshSnapshot(true),
    broadcast,
    registerHotkey,
    applyLoginItem,
    quit: quitApp
  }
  registerIpc(ctx)

  const startHidden = process.argv.includes('--hidden')
  mainWindow = createMainWindow({
    stateFile: paths.stateFile,
    startHidden,
    settings: settings.get()
  })

  mainWindow.on('close', (event) => {
    if (quitting) return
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
  })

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

  tray = createTray({
    onToggle: () => toggleMainWindow(mainWindow),
    onShow: () => showMainWindow(mainWindow),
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

  registerHotkey(settings.get().system.hotkey)
  applyLoginItem()

  watcher = new SourceWatcher(() => refreshSnapshot(true), () => builder.getWatchPaths())
  watcher.start()

  initialized = true

  if (settings.get().healthCheck.checkOnStart && !settings.get().system.offline) {
    setTimeout(() => void runHealthCheck(), 5000)
  }
}

if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow(mainWindow)
  })

  app.on('window-all-closed', () => {
    if (!settings || !settings.get().system.closeToTray) app.quit()
  })

  app.on('before-quit', () => {
    quitting = true
    flushStores()
    try {
      screenshots?.dispose()
      watcher?.dispose()
      hotkeys?.dispose()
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
