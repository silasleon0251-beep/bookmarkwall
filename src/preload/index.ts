import { contextBridge, ipcRenderer } from 'electron'
import type { BookmarkWallApi } from '@shared/api'

function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args) as Promise<T>
}

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: BookmarkWallApi = {
  settings: {
    get: () => invoke('settings:get'),
    set: (patch) => invoke('settings:set', patch)
  },
  sources: {
    list: () => invoke('sources:list'),
    rescan: () => invoke('sources:rescan'),
    setEnabled: (id, enabled) => invoke('sources:set-enabled', id, enabled),
    pickFile: () => invoke('sources:pick-file')
  },
  bookmarks: {
    get: () => invoke('bookmarks:get'),
    refresh: () => invoke('bookmarks:refresh')
  },
  library: {
    update: (key, patch) => invoke('library:update', key, patch),
    bulkUpdate: (keys, patch) => invoke('library:bulk-update', keys, patch),
    saveOrder: (viewKey, keys) => invoke('orders:save', viewKey, keys)
  },
  open: {
    url: (url, key) => invoke('open:url', url, key)
  },
  media: {
    screenshot: (itemKey, url, force) => invoke('media:screenshot', itemKey, url, force),
    clearCache: () => invoke('media:clear-cache'),
    shots: () => invoke('media:shots')
  },
  health: {
    duplicates: () => invoke('health:duplicates'),
    check: (keys) => invoke('health:check', keys),
    cancel: () => invoke('health:cancel')
  },
  ai: {
    getConfig: () => invoke('ai:get-config'),
    setConfig: (patch) => invoke('ai:set-config', patch),
    test: () => invoke('ai:test'),
    classify: (keys) => invoke('ai:classify', keys),
    cancel: () => invoke('ai:cancel'),
    apply: (suggestions) => invoke('ai:apply', suggestions),
    clearCache: () => invoke('ai:clear-cache')
  },
  transfer: {
    exportJson: () => invoke('transfer:export-json'),
    exportHtml: () => invoke('transfer:export-html'),
    importHtml: () => invoke('transfer:import-html'),
    backupNow: () => invoke('transfer:backup-now'),
    listBackups: () => invoke('transfer:list-backups'),
    restore: (id) => invoke('transfer:restore', id)
  },
  app: {
    info: () => invoke('app:info'),
    openDataFolder: () => invoke('app:open-data-folder'),
    openLogFolder: () => invoke('app:open-log-folder'),
    quit: () => invoke('app:quit'),
    hotkey: (hotkey) => invoke('app:hotkey', hotkey)
  },
  events: {
    onBookmarksChanged: (callback) => subscribe('bookmarks:changed', callback),
    onScreenshot: (callback) => subscribe('media:screenshot', callback),
    onHealthProgress: (callback) => subscribe('health:progress', callback),
    onAiProgress: (callback) => subscribe('ai:progress', callback),
    onOpenSettings: (callback) => subscribe('ui:open-settings', callback)
  }
}

contextBridge.exposeInMainWorld('api', api)
