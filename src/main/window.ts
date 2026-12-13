import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow, screen, shell } from 'electron'
import type { AppSettings, WindowMode } from '@shared/types'
import { readJsonUnknown, writeJsonAtomic } from './store/atomic'
import { logWarn } from './logger'

interface WindowState {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

const DEFAULT_STATE: WindowState = { width: 1280, height: 820, maximized: false }

function loadState(file: string): WindowState {
  const raw = readJsonUnknown(file)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_STATE }
  const record = raw as Record<string, unknown>
  return {
    x: typeof record.x === 'number' ? record.x : undefined,
    y: typeof record.y === 'number' ? record.y : undefined,
    width: typeof record.width === 'number' ? record.width : DEFAULT_STATE.width,
    height: typeof record.height === 'number' ? record.height : DEFAULT_STATE.height,
    maximized: record.maximized === true
  }
}

function visibleOnSomeDisplay(state: WindowState): boolean {
  if (state.x === undefined || state.y === undefined) return false
  return screen.getAllDisplays().some((display) => {
    const area = display.workArea
    return (
      state.x! + 80 > area.x &&
      state.y! + 80 > area.y &&
      state.x! < area.x + area.width - 80 &&
      state.y! < area.y + area.height - 80
    )
  })
}

export function createMainWindow(options: {
  stateFile: string
  startHidden: boolean
  settings: AppSettings
}): BrowserWindow {
  const state = loadState(options.stateFile)
  const validPosition = visibleOnSomeDisplay(state)
  const window = new BrowserWindow({
    width: Math.max(960, state.width),
    height: Math.max(600, state.height),
    ...(validPosition ? { x: state.x, y: state.y } : {}),
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#0b0f18',
    title: '书签墙',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  })

  window.removeMenu()
  window.setMenuBarVisibility(false)

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    const current = window.webContents.getURL()
    if (url !== current) {
      event.preventDefault()
      if (/^https?:/i.test(url)) void shell.openExternal(url)
    }
  })

  window.once('ready-to-show', () => {
    if (!options.startHidden) {
      window.show()
      window.focus()
    }
  })

  if (state.maximized) window.maximize()

  let timer: NodeJS.Timeout | null = null
  const persist = (): void => {
    if (window.isDestroyed()) return
    const maximized = window.isMaximized()
    const bounds = window.getNormalBounds()
    const payload: WindowState = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      maximized
    }
    try {
      writeJsonAtomic(options.stateFile, payload)
    } catch (error) {
      logWarn('window state save failed', { error: String(error) })
    }
  }
  const schedule = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      persist()
    }, 400)
  }
  window.on('resize', schedule)
  window.on('move', schedule)
  window.on('maximize', schedule)
  window.on('unmaximize', schedule)
  window.on('close', () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    persist()
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return window
}

export function showMainWindow(window: BrowserWindow | null): void {
  if (!window || window.isDestroyed()) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

export function toggleMainWindow(window: BrowserWindow | null): void {
  if (!window || window.isDestroyed()) return
  if (window.isVisible() && window.isFocused()) {
    window.hide()
    return
  }
  showMainWindow(window)
}

export function fileExists(file: string): boolean {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

export interface WidgetBounds {
  x: number
  y: number
  width: number
  height: number
}

const WIDGET_DEFAULT_WIDTH = 320
const WIDGET_DEFAULT_HEIGHT = 440

function defaultWidgetBounds(): WidgetBounds {
  const display = screen.getPrimaryDisplay()
  const area = display.workArea
  return {
    width: WIDGET_DEFAULT_WIDTH,
    height: WIDGET_DEFAULT_HEIGHT,
    x: area.x + area.width - WIDGET_DEFAULT_WIDTH - 24,
    y: area.y + area.height - WIDGET_DEFAULT_HEIGHT - 24
  }
}

function clampWidgetBounds(bounds: WidgetBounds): WidgetBounds {
  const width = Math.min(520, Math.max(260, Math.round(bounds.width)))
  const height = Math.min(900, Math.max(180, Math.round(bounds.height)))
  const displays = screen.getAllDisplays()
  const visible = displays.some((display) => {
    const area = display.workArea
    return (
      bounds.x + 60 > area.x &&
      bounds.y + 60 > area.y &&
      bounds.x < area.x + area.width - 60 &&
      bounds.y < area.y + area.height - 60
    )
  })
  if (!visible) {
    const fallback = defaultWidgetBounds()
    return { ...fallback, width, height }
  }
  return { x: Math.round(bounds.x), y: Math.round(bounds.y), width, height }
}

export function loadWidgetBounds(file: string): WidgetBounds {
  const raw = readJsonUnknown(file)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultWidgetBounds()
  const record = raw as Record<string, unknown>
  return clampWidgetBounds({
    x: typeof record.x === 'number' ? record.x : defaultWidgetBounds().x,
    y: typeof record.y === 'number' ? record.y : defaultWidgetBounds().y,
    width: typeof record.width === 'number' ? record.width : WIDGET_DEFAULT_WIDTH,
    height: typeof record.height === 'number' ? record.height : WIDGET_DEFAULT_HEIGHT
  })
}

export function saveWidgetBounds(file: string, window: BrowserWindow): void {
  if (window.isDestroyed()) return
  const bounds = window.getBounds()
  try {
    writeJsonAtomic(file, bounds)
  } catch {
    /* ignore */
  }
}

function hardenWindow(window: BrowserWindow): void {
  window.removeMenu()
  window.setMenuBarVisibility(false)
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    event.preventDefault()
    if (/^https?:/i.test(url) && url !== window.webContents.getURL()) void shell.openExternal(url)
  })
}

function loadRenderer(window: BrowserWindow, mode: WindowMode): void {
  const query = mode === 'main' ? '' : `?mode=${mode}`
  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}${query}`)
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/index.html'), mode === 'main' ? undefined : { query: { mode } })
  }
}

export function positionQuickWindow(window: BrowserWindow): void {
  const cursor = screen.getCursorScreenPoint()
  const area = screen.getDisplayNearestPoint(cursor).workArea
  const [width, height] = window.getSize()
  window.setPosition(
    Math.round(area.x + (area.width - width) / 2),
    Math.round(area.y + Math.max(40, (area.height - height) / 3))
  )
}

export function createQuickWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 760,
    height: 560,
    minWidth: 560,
    minHeight: 320,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    roundedCorners: true,
    hasShadow: true,
    title: '快速搜索',
    backgroundColor: '#0b0f18',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  })
  hardenWindow(window)
  window.setAlwaysOnTop(true, 'floating')
  loadRenderer(window, 'quick')
  return window
}

export function createWidgetWindow(options: {
  stateFile: string
  settings: AppSettings['widget']
}): BrowserWindow {
  const bounds = loadWidgetBounds(options.stateFile)
  const window = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    show: false,
    frame: false,
    transparent: true,
    resizable: true,
    movable: true,
    skipTaskbar: true,
    hasShadow: false,
    roundedCorners: true,
    minWidth: 260,
    minHeight: 180,
    maxWidth: 520,
    maxHeight: 900,
    title: '书签墙 · 小组件',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  })
  hardenWindow(window)
  window.setAlwaysOnTop(options.settings.alwaysOnTop, 'floating')
  window.setOpacity(options.settings.opacity)
  let timer: NodeJS.Timeout | null = null
  const save = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      saveWidgetBounds(options.stateFile, window)
    }, 500)
  }
  window.on('move', save)
  window.on('resize', save)
  window.on('close', () => {
    if (timer) clearTimeout(timer)
    saveWidgetBounds(options.stateFile, window)
  })
  loadRenderer(window, 'widget')
  return window
}

export function applyWidgetSettings(window: BrowserWindow | null, settings: AppSettings['widget']): void {
  if (!window || window.isDestroyed()) return
  window.setAlwaysOnTop(settings.alwaysOnTop, 'floating')
  window.setOpacity(settings.opacity)
}
