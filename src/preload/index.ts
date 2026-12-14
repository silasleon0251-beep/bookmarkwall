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
  windows: {
    openMain: () => invoke('windows:open-main'),
    openQuick: () => invoke('windows:open-quick'),
    hideQuick: () => invoke('windows:hide-quick'),
    toggleWidget: () => invoke('windows:toggle-widget'),
    hideWidget: () => invoke('windows:hide-widget'),
    setWidgetAlwaysOnTop: (value) => invoke('windows:widget-always-on-top', value)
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
    bulkTags: (keys, add, remove) => invoke('library:bulk-tags', keys, add, remove),
    renameTag: (from, to) => invoke('library:rename-tag', from, to),
    mergeTags: (sources, target) => invoke('library:merge-tags', sources, target),
    deleteTag: (tag) => invoke('library:delete-tag', tag),
    saveOrder: (viewKey, keys) => invoke('orders:save', viewKey, keys)
  },
  local: {
    create: (input) => invoke('local:create', input),
    update: (id, patch) => invoke('local:update', id, patch),
    delete: (id) => invoke('local:delete', id),
    setIcon: (key) => invoke('local:set-icon', key),
    clearIcon: (key) => invoke('local:clear-icon', key)
  },
  pages: {
    create: (input) => invoke('pages:create', input),
    update: (id, patch) => invoke('pages:update', id, patch),
    delete: (id) => invoke('pages:delete', id),
    reorder: (ids) => invoke('pages:reorder', ids),
    addItems: (id, keys) => invoke('pages:add-items', id, keys),
    removeItems: (id, keys) => invoke('pages:remove-items', id, keys),
    reorderItems: (id, keys) => invoke('pages:reorder-items', id, keys)
  },
  folders: {
    create: (name, parentId) => invoke('folders:create', name, parentId),
    update: (id, patch) => invoke('folders:update', id, patch),
    delete: (id) => invoke('folders:delete', id),
    assign: (key, folderId) => invoke('folders:assign', key, folderId)
  },
  collections: {
    create: (name) => invoke('collections:create', name),
    update: (id, patch) => invoke('collections:update', id, patch),
    delete: (id) => invoke('collections:delete', id),
    addItems: (ids, keys) => invoke('collections:add-items', ids, keys),
    removeItems: (ids, keys) => invoke('collections:remove-items', ids, keys)
  },
  savedViews: {
    create: (name, view) => invoke('saved-views:create', name, view),
    update: (id, patch) => invoke('saved-views:update', id, patch),
    delete: (id) => invoke('saved-views:delete', id)
  },
  undo: {
    state: () => invoke('undo:state'),
    pop: () => invoke('undo:pop')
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
    setUiScale: (scale) => invoke('app:set-ui-scale', scale)
  },
  clipboard: {
    readText: () => invoke('clipboard:read-text')
  },
  events: {
    onBookmarksChanged: (callback) => subscribe('bookmarks:changed', callback),
    onSettingsChanged: (callback) => subscribe('settings:changed', callback),
    onScreenshot: (callback) => subscribe('media:screenshot', callback),
    onHealthProgress: (callback) => subscribe('health:progress', callback),
    onAiProgress: (callback) => subscribe('ai:progress', callback),
    onOpenSettings: (callback) => subscribe('ui:open-settings', callback)
  }
}

contextBridge.exposeInMainWorld('api', api)
