import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow, screen, shell } from 'electron'
import type { AppSettings } from '@shared/types'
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
