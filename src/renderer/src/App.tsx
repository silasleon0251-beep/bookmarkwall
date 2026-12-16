import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type MouseEvent as ReactMouseEvent } from 'react'
import type {
  AiProgressEvent,
  AiSuggestion,
  BookmarkItem,
  Collection,
  HealthProgressEvent,
  LocalFolder,
  Page,
  SavedView,
  Snapshot,
  UndoState,
  ViewState
} from '@shared/types'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core'
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import Sidebar from './components/Sidebar'
import CardGrid from './components/CardGrid'
import PageTabs from './components/PageTabs'
import LocalFolderTree from './components/LocalFolderTree'
import ContextMenu, { type ContextMenuItem } from './components/ContextMenu'
import PageDialog from './components/PageDialog'
import NameDialog from './components/NameDialog'
import DetailDrawer from './components/DetailDrawer'
import SettingsModal from './components/SettingsModal'
import AiReview from './components/AiReview'
import Toasts, { type ToastItem } from './components/Toasts'
import BulkActionBar from './components/BulkActionBar'
import BulkTagDialog from './components/BulkTagDialog'
import CollectionDialog from './components/CollectionDialog'
import LocalBookmarkModal, { type LocalBookmarkDraft } from './components/LocalBookmarkModal'
import SaveViewDialog from './components/SaveViewDialog'
import TagManager from './components/TagManager'
import { Bookmark, Command, Ellipsis, PanelLeft, PanelsTopLeft, Plus, Search, Settings, X } from 'lucide-react'
import { copyText, errorText, unwrap } from './lib/api'
import {
  EMPTY_VIEW,
  allTagsOf,
  baseFilter,
  computeSmartCounts,
  computeTagCounts,
  filterByLocalFolder,
  filterByPage,
  findFolder,
  groupItems,
  localFolderPath,
  orderByPage,
  smartFilter,
  sortItems,
  sourceMapOf,
  viewKey
} from './lib/filter'
import { isEditableTarget } from './lib/format'
import { useBookmarkSnapshot } from './hooks/useBookmarkSnapshot'
import { useDocumentTheme } from './hooks/useDocumentTheme'
import { loadWorkspace, saveWorkspace } from './lib/workspace'
import { SMART_VIEW_META } from '@shared/defaults'

export default function App(): JSX.Element {
  const {
    settings,
    snapshot,
    loading,
    error: loadError,
    reload,
    setSettings,
    setSnapshot
  } = useBookmarkSnapshot()
  const [view, setView] = useState<ViewState>(() => loadWorkspace().view)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [suggestions, setSuggestions] = useState<AiSuggestion[]>([])
  const [applyBusy, setApplyBusy] = useState(false)
  const [busy, setBusy] = useState({ scan: false, health: false, ai: false })
  const [healthProgress, setHealthProgress] = useState<HealthProgressEvent | null>(null)
  const [aiProgress, setAiProgress] = useState<AiProgressEvent | null>(null)
  const [shotMap, setShotMap] = useState<Record<string, string>>({})
  const [shotStatus, setShotStatus] = useState<Record<string, 'queued' | 'failed'>>({})
  const [duplicateKeys, setDuplicateKeys] = useState<Set<string>>(new Set())
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [warningsDismissed, setWarningsDismissed] = useState(false)
  const [selection, setSelection] = useState<Set<string>>(new Set())
  const [selectionMode, setSelectionMode] = useState(false)
  const [lastSelectedKey, setLastSelectedKey] = useState<string | null>(null)
  const [localModal, setLocalModal] = useState<{ mode: 'create' | 'edit'; item: BookmarkItem | null } | null>(null)
  const [collectionDialog, setCollectionDialog] = useState<{ mode: 'create' | 'add'; targets: string[] } | null>(null)
  const [bulkTagKeys, setBulkTagKeys] = useState<string[] | null>(null)
  const [tagManagerOpen, setTagManagerOpen] = useState(false)
  const [saveViewOpen, setSaveViewOpen] = useState(false)
  const [sidebarOpen, setDrawerOpen] = useState(() => loadWorkspace().sidebarOpen)
  const [pageDialog, setPageDialog] = useState<{ open: boolean; page: Page | null }>({ open: false, page: null })
  const [folderDialog, setFolderDialog] = useState<{
    mode: 'create' | 'rename'
    parentId?: string | null
    folder?: LocalFolder
  } | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null)
  const [dragCardKey, setDragCardKey] = useState<string | null>(null)
  const [dragPageId, setDragPageId] = useState<string | null>(null)
  const [drawerAutoOpened, setDrawerAutoOpened] = useState(false)
  const drawerOpen = sidebarOpen || drawerAutoOpened
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('bookmarkwall.collapsedGroups')
      return new Set(Array.isArray(JSON.parse(raw ?? '[]')) ? (JSON.parse(raw ?? '[]') as string[]) : [])
    } catch {
      return new Set()
    }
  })
  const [localInitialUrl, setLocalInitialUrl] = useState('')
  const [undoState, setUndoState] = useState<UndoState>({ available: false, label: null, count: 0 })
  const searchRef = useRef<HTMLInputElement>(null)
  const toastId = useRef(1)
  const manualShots = useRef(new Set<string>())
  const appliedUiScale = useRef<number | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const collisionDetection = useCallback<CollisionDetection>((args) => {
    const pointed = pointerWithin(args)
    return pointed.length > 0 ? pointed : closestCenter(args)
  }, [])

  const notify = useCallback((kind: ToastItem['kind'], message: string): void => {
    const id = toastId.current++
    setToasts((current) => [...current, { id, kind, message }])
    setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 4800)
  }, [])

  const dismissToast = useCallback((id: number): void => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  useEffect(() => {
    if (!snapshot) return
    setShotMap(snapshot.shots)
  }, [snapshot])

  useEffect(() => {
    const offScreenshot = window.api.events.onScreenshot((event) => {
      if (event.status === 'ready' && event.src) {
        setShotMap((current) => ({ ...current, [event.itemKey]: event.src as string }))
        setShotStatus((current) => {
          const next = { ...current }
          delete next[event.itemKey]
          return next
        })
        manualShots.current.delete(event.itemKey)
      } else if (event.status === 'queued') {
        setShotStatus((current) => ({ ...current, [event.itemKey]: 'queued' }))
      } else if (event.status === 'failed') {
        setShotStatus((current) => ({ ...current, [event.itemKey]: 'failed' }))
        if (manualShots.current.has(event.itemKey)) {
          manualShots.current.delete(event.itemKey)
          notify('error', event.message ?? '预览生成失败')
        }
      }
    })
    const offHealth = window.api.events.onHealthProgress((event) => {
      setHealthProgress(event)
      if (event.finished) {
        setBusy((current) => ({ ...current, health: false }))
        if (event.cancelled) notify('info', '已取消失效检查')
        else notify('success', `失效检查完成：${event.done}/${event.total}`)
        setTimeout(() => setHealthProgress(null), 900)
      }
    })
    const offAi = window.api.events.onAiProgress((event) => {
      setAiProgress(event)
      if (event.finished) {
        setBusy((current) => ({ ...current, ai: false }))
        if (event.error) notify('warn', event.error)
        setTimeout(() => setAiProgress(null), 900)
      }
    })
    const offSettings = window.api.events.onOpenSettings(() => setSettingsOpen(true))
    return () => {
      offScreenshot()
      offHealth()
      offAi()
      offSettings()
    }
  }, [notify])

  useEffect(() => {
    if (!snapshot) return
    let alive = true
    unwrap(window.api.health.duplicates())
      .then((groups) => {
        if (alive) setDuplicateKeys(new Set(groups.flatMap((group) => group.items.map((item) => item.key))))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [snapshot])

  useEffect(() => {
    if (!snapshot) return
    setSelection((current) => {
      const valid = new Set(snapshot.items.map((item) => item.key))
      const next = new Set([...current].filter((key) => valid.has(key)))
      return next.size === current.size ? current : next
    })
  }, [snapshot])

  useEffect(() => {
    if (!snapshot) return
    let alive = true
    unwrap(window.api.undo.state())
      .then((state) => {
        if (alive) setUndoState(state)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [snapshot])

  useEffect(() => {
    setSelection(new Set())
    setLastSelectedKey(null)
  }, [view.smart, view.sourceIds.join(','), view.folderKey, view.tag, view.collectionId, view.query])

  const undoLast = useCallback(async (): Promise<void> => {
    try {
      const result = await unwrap(window.api.undo.pop())
      setSnapshot(result.snapshot)
      setShotMap(result.snapshot.shots)
      setUndoState(await unwrap(window.api.undo.state()))
      notify('success', `已撤销：${result.label}`)
    } catch (error) {
      notify('info', errorText(error))
    }
  }, [notify, setSnapshot])

  useDocumentTheme(settings)

  useEffect(() => {
    saveWorkspace({ view, sidebarOpen })
  }, [view, sidebarOpen])

  useEffect(() => {
    document.title = snapshot ? `书签墙 · ${snapshot.stats.unique} 条收藏` : '书签墙'
  }, [snapshot])

  useEffect(() => {
    try {
      localStorage.setItem('bookmarkwall.collapsedGroups', JSON.stringify([...collapsedGroups]))
    } catch {
      /* ignore storage errors */
    }
  }, [collapsedGroups])

  useEffect(() => {
    if (!settings) return
    document.documentElement.style.setProperty('--icon-scale', String(settings.iconScale ?? 1))
    if (appliedUiScale.current !== settings.uiScale) {
      appliedUiScale.current = settings.uiScale
      void window.api.app.setUiScale(settings.uiScale ?? 1).catch(() => undefined)
    }
  }, [settings])



  const folder = useMemo(() => (snapshot ? findFolder(snapshot.folders, view.folderKey) : null), [snapshot, view.folderKey])

  const activeCollection = useMemo(
    () => (snapshot && view.collectionId ? snapshot.collections.find((collection) => collection.id === view.collectionId) ?? null : null),
    [snapshot, view.collectionId]
  )
  const collectionKeys = useMemo(
    () => (activeCollection ? new Set(activeCollection.itemKeys) : view.collectionId ? new Set<string>() : null),
    [activeCollection, view.collectionId]
  )

  const pages = snapshot?.pages ?? []
  const activePage = useMemo(
    () => (view.pageId === 'all' ? null : pages.find((page) => page.id === view.pageId) ?? null),
    [pages, view.pageId]
  )

  useEffect(() => {
    if (!snapshot) return
    if (view.pageId !== 'all' && !snapshot.pages.some((page) => page.id === view.pageId)) {
      setView((current) => ({ ...current, pageId: 'all' }))
    }
    if (view.localFolderId && !snapshot.localFolders.some((folder) => folder.id === view.localFolderId)) {
      setView((current) => ({ ...current, localFolderId: null }))
    }
    if (view.collectionId && !snapshot.collections.some((collection) => collection.id === view.collectionId)) {
      setView((current) => ({ ...current, collectionId: null }))
    }
    if (view.folderKey && !findFolder(snapshot.folders, view.folderKey)) {
      setView((current) => ({ ...current, folderKey: null }))
    }
    if (view.sourceIds.some((id) => !snapshot.sources.some((source) => source.id === id))) {
      setView((current) => ({
        ...current, sourceIds: current.sourceIds.filter((id) => snapshot.sources.some((source) => source.id === id))
      }))
    }
  }, [snapshot, view.pageId, view.localFolderId, view.collectionId, view.folderKey, view.sourceIds])

  const baseItems = useMemo(() => {
    if (!snapshot) return []
    let list = filterByPage(snapshot.items, snapshot.pages, view.pageId)
    list = filterByLocalFolder(list, snapshot.folderAssignments, snapshot.localFolders, view.localFolderId)
    return baseFilter(list, view, folder, collectionKeys)
  }, [snapshot, view, folder, collectionKeys])

  const items = useMemo(
    () => (snapshot ? smartFilter(baseItems, view.smart, duplicateKeys, snapshot.health) : []),
    [snapshot, baseItems, view.smart, duplicateKeys]
  )

  const sorted = useMemo(() => {
    if (!snapshot) return []
    const list = sortItems(items, view, snapshot.orders)
    if (view.pageId !== 'all' && (view.sort === 'default' || view.sort === 'custom')) {
      return orderByPage(list, snapshot.pages, view.pageId)
    }
    return list
  }, [snapshot, items, view])

  const groups = useMemo(
    () =>
      snapshot
        ? groupItems(
            sorted,
            view.groupByFolder,
            view.groupMode,
            snapshot.localFolders,
            snapshot.folderAssignments
          )
        : [],
    [snapshot, sorted, view.groupByFolder, view.groupMode]
  )

  const smartCounts = useMemo(
    () => computeSmartCounts(baseItems, duplicateKeys, snapshot?.health ?? {}),
    [baseItems, duplicateKeys, snapshot?.health]
  )

  const tagCounts = useMemo(() => computeTagCounts(snapshot?.items ?? []), [snapshot])
  const allTags = useMemo(() => allTagsOf(snapshot?.items ?? []), [snapshot])
  const sourceMap = useMemo(() => sourceMapOf(snapshot?.sources ?? []), [snapshot])
  const itemMap = useMemo(() => new Map((snapshot?.items ?? []).map((item) => [item.key, item])), [snapshot])
  const selectedItem = useMemo(
    () => (snapshot && selectedKey ? snapshot.items.find((item) => item.key === selectedKey) ?? null : null),
    [snapshot, selectedKey]
  )

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      const editable = isEditableTarget(event.target)
      if (event.key === '/' && !editable) {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      } else if (event.key === 'Escape') {
        if (aiOpen) {
          setAiOpen(false)
        } else if (settingsOpen) {
          setSettingsOpen(false)
        } else if (localModal) {
          setLocalModal(null)
        } else if (collectionDialog) {
          setCollectionDialog(null)
        } else if (bulkTagKeys) {
          setBulkTagKeys(null)
        } else if (tagManagerOpen) {
          setTagManagerOpen(false)
        } else if (saveViewOpen) {
          setSaveViewOpen(false)
        } else if (selectedKey) {
          setSelectedKey(null)
        } else if (selection.size > 0) {
          setSelection(new Set())
          setSelectionMode(false)
        } else if (view.query) {
          setView((current) => ({ ...current, query: '' }))
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && !editable) {
        event.preventDefault()
        setSelection(new Set(sorted.map((item) => item.key)))
        setSelectionMode(true)
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !editable) {
        event.preventDefault()
        void undoLast()
      } else if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        setSettingsOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    aiOpen,
    settingsOpen,
    selectedKey,
    view.query,
    selection.size,
    sorted,
    undoLast,
    localModal,
    collectionDialog,
    bulkTagKeys,
    tagManagerOpen,
    saveViewOpen
  ])

  const updateLocal = useCallback((key: string, meta: BookmarkItem['local']): void => {
    setSnapshot((current) =>
      current
        ? { ...current, items: current.items.map((item) => (item.key === key ? { ...item, local: meta } : item)) }
        : current
    )
  }, [])

  const openItem = useCallback(
    async (item: BookmarkItem): Promise<void> => {
      try {
        const result = await unwrap(window.api.open.url(item.url, item.key))
        if (result.meta) updateLocal(item.key, result.meta)
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [notify, updateLocal]
  )

  const updateMeta = useCallback(
    async (key: string, patch: Partial<BookmarkItem['local']>): Promise<void> => {
      try {
        const result = await unwrap(window.api.library.update(key, patch))
        updateLocal(key, result.meta)
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [notify, updateLocal]
  )

  const requestScreenshot = useCallback(
    (item: BookmarkItem, force = false): void => {
      manualShots.current.add(item.key)
      setShotStatus((current) => ({ ...current, [item.key]: 'queued' }))
      void unwrap(window.api.media.screenshot(item.key, item.url, force)).catch((error) => {
        setShotStatus((current) => {
          const next = { ...current }
          delete next[item.key]
          return next
        })
        notify('error', errorText(error))
      })
    },
    [notify]
  )

  const refresh = useCallback(async (): Promise<void> => {
    setBusy((current) => ({ ...current, scan: true }))
    try {
      const next = await unwrap(window.api.bookmarks.refresh())
      setSnapshot(next)
      setShotMap(next.shots)
    } catch (error) {
      notify('error', errorText(error))
    } finally {
      setBusy((current) => ({ ...current, scan: false }))
    }
  }, [notify])

  const checkHealth = useCallback(
    async (keys?: string[]): Promise<void> => {
      const targets = keys ?? sorted.map((item) => item.key)
      if (targets.length === 0) return
      setBusy((current) => ({ ...current, health: true }))
      setHealthProgress({ done: 0, total: targets.length })
      try {
        await unwrap(window.api.health.check(targets))
      } catch (error) {
        notify('error', errorText(error))
      } finally {
        setBusy((current) => ({ ...current, health: false }))
        setTimeout(() => setHealthProgress(null), 1000)
      }
    },
    [notify, sorted]
  )

  const checkOne = useCallback(
    async (key: string): Promise<void> => {
      try {
        await unwrap(window.api.health.check([key]))
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [notify]
  )

  const runAi = useCallback(async (): Promise<void> => {
    if (!settings?.ai) return
    const configured = settings.ai.hasKey || settings.ai.preset === 'ollama'
    if (!configured) {
      notify('info', '请先在设置里配置 AI 服务')
      setSettingsOpen(true)
      return
    }
    const keys = sorted.map((item) => item.key)
    if (keys.length === 0) return
    setBusy((current) => ({ ...current, ai: true }))
    setAiProgress({ done: 0, total: keys.length })
    try {
      const result = await unwrap(window.api.ai.classify(keys))
      if (result.suggestions.length === 0) {
        notify('info', '没有生成新的 AI 建议')
        return
      }
      if (settings.ai.autoApply) {
        const next = await unwrap(window.api.ai.apply(result.suggestions))
        setSnapshot(next)
        setShotMap(next.shots)
        notify('success', `已按设置自动应用 ${result.suggestions.length} 条 AI 建议`)
      } else {
        setSuggestions(result.suggestions)
        setAiOpen(true)
      }
    } catch (error) {
      notify('error', errorText(error))
    } finally {
      setBusy((current) => ({ ...current, ai: false }))
      setTimeout(() => setAiProgress(null), 1000)
    }
  }, [notify, settings, sorted])

  const applyAi = useCallback(
    async (chosen: AiSuggestion[]): Promise<void> => {
      setApplyBusy(true)
      try {
        const next = await unwrap(window.api.ai.apply(chosen))
        setSnapshot(next)
        setShotMap(next.shots)
        setAiOpen(false)
        notify('success', `已应用 ${chosen.length} 条 AI 建议`)
      } catch (error) {
        notify('error', errorText(error))
      } finally {
        setApplyBusy(false)
      }
    },
    [notify]
  )

  const handleReorder = useCallback(
    async (keys: string[]): Promise<void> => {
      if (view.pageId !== 'all') {
        setView((current) => ({ ...current, sort: 'custom' }))
        setSnapshot((current) =>
          current
            ? {
                ...current,
                pages: current.pages.map((page) =>
                  page.id === view.pageId ? { ...page, itemKeys: keys } : page
                )
              }
            : current
        )
        try {
          const next = await unwrap(window.api.pages.reorderItems(view.pageId, keys))
          setSnapshot(next)
          setShotMap(next.shots)
          void window.api.undo.state().then((state) => {
            if (state.ok) setUndoState(state.data)
          })
        } catch (error) {
          notify('error', errorText(error))
        }
        return
      }
      const nextView: ViewState = { ...view, sort: 'custom' }
      const key = viewKey(nextView)
      setView((current) => ({ ...current, sort: 'custom' }))
      setSnapshot((current) => (current ? { ...current, orders: { ...current.orders, [key]: keys } } : current))
      try {
        await unwrap(window.api.library.saveOrder(key, keys))
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [notify, view]
  )

  const toggleSource = useCallback((id: string): void => {
    setView((current) => ({
      ...current,
      sourceIds: current.sourceIds.includes(id)
        ? current.sourceIds.filter((item) => item !== id)
        : [...current.sourceIds, id],
      collectionId: null
    }))
  }, [])

  const refreshUndoState = useCallback(async (): Promise<void> => {
    try {
      setUndoState(await unwrap(window.api.undo.state()))
    } catch {
      /* ignore */
    }
  }, [])

  const applySnapshot = useCallback(
    (next: Snapshot): void => {
      setSnapshot(next)
      setShotMap(next.shots)
      void refreshUndoState()
    },
    [refreshUndoState, setSnapshot]
  )

  const setLocalIcon = useCallback(
    async (key: string): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.local.setIcon(key)))
        notify('success', '图标已更新')
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const clearLocalIcon = useCallback(
    async (key: string): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.local.clearIcon(key)))
        notify('success', '图标已清除')
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const selectItem = useCallback(
    (item: BookmarkItem, event: ReactMouseEvent): void => {
      const keys = sorted.map((candidate) => candidate.key)
      const toggled = new Set(selection)
      if (event.shiftKey && lastSelectedKey) {
        const start = keys.indexOf(lastSelectedKey)
        const end = keys.indexOf(item.key)
        if (start >= 0 && end >= 0) {
          for (let index = Math.min(start, end); index <= Math.max(start, end); index += 1) {
            toggled.add(keys[index])
          }
        } else {
          toggled.add(item.key)
        }
      } else if (toggled.has(item.key)) {
        toggled.delete(item.key)
      } else {
        toggled.add(item.key)
      }
      setSelection(toggled)
      setSelectionMode(true)
      setLastSelectedKey(item.key)
    },
    [lastSelectedKey, selection, sorted]
  )

  const toggleSelectionMode = useCallback((): void => {
    if (selectionMode) {
      setSelection(new Set())
      setSelectionMode(false)
      setLastSelectedKey(null)
    } else {
      setSelectionMode(true)
    }
  }, [selectionMode])

  const selectedItems = useMemo(
    () => sorted.filter((item) => selection.has(item.key)),
    [sorted, selection]
  )

  const bulkUpdate = useCallback(
    async (patch: Partial<BookmarkItem['local']>, message: string): Promise<void> => {
      const keys = [...selection]
      if (keys.length === 0) return
      try {
        const next = await unwrap(window.api.library.bulkUpdate(keys, patch))
        applySnapshot(next)
        notify('success', message)
        setSelection(new Set())
        setSelectionMode(false)
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify, selection]
  )

  const bulkDeleteLocal = useCallback(async (): Promise<void> => {
    const ids = selectedItems
      .map((item) => item.entries.find((entry) => entry.sourceId === 'local')?.id)
      .filter((id): id is string => Boolean(id))
      .map((id) => id.replace(/^local-/, ''))
    if (ids.length === 0) return
    if (!window.confirm(`删除选中的 ${ids.length} 条本地书签？浏览器中同一链接仍会保留。`)) return
    try {
      let next = snapshot
      for (const id of ids) {
        next = await unwrap(window.api.local.delete(id))
      }
      if (next) applySnapshot(next)
      notify('success', `已删除 ${ids.length} 条本地书签`)
      setSelection(new Set())
      setSelectionMode(false)
    } catch (error) {
      notify('error', errorText(error))
    }
  }, [applySnapshot, notify, selectedItems, snapshot])

  const submitLocal = useCallback(
    async (draft: LocalBookmarkDraft): Promise<void> => {
      try {
        const next = draft.localId
          ? await unwrap(
              window.api.local.update(draft.localId, {
                title: draft.title,
                url: draft.url,
                folderPath: draft.folderPath,
                tags: draft.tags,
                note: draft.note
              })
            )
          : await unwrap(
              window.api.local.create({
                title: draft.title,
                url: draft.url,
                folderPath: draft.folderPath,
                tags: draft.tags,
                note: draft.note
              })
            )
        applySnapshot(next)
        notify('success', draft.localId ? '本地书签已更新' : '本地书签已创建')
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, notify]
  )

  const deleteLocal = useCallback(
    async (localId: string): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.local.delete(localId)))
        notify('success', '本地书签已删除')
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const createCollection = useCallback(
    async (name: string): Promise<void> => {
      try {
        const next = await unwrap(window.api.collections.create(name))
        applySnapshot(next)
        notify('success', `集合「${name}」已创建`)
        if (collectionDialog?.mode === 'create') setCollectionDialog(null)
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, collectionDialog, notify]
  )

  const addToCollections = useCallback(
    async (ids: string[]): Promise<void> => {
      const targets = collectionDialog?.targets ?? []
      if (!collectionDialog || targets.length === 0) return
      try {
        applySnapshot(await unwrap(window.api.collections.addItems(ids, targets)))
        notify('success', '已加入集合')
        setCollectionDialog(null)
        setSelection(new Set())
        setSelectionMode(false)
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, collectionDialog, notify]
  )

  const renameCollection = useCallback(
    async (collection: Collection): Promise<void> => {
      const name = window.prompt('集合名称', collection.name)?.trim()
      if (!name || name === collection.name) return
      try {
        applySnapshot(await unwrap(window.api.collections.update(collection.id, { name })))
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const deleteCollection = useCallback(
    async (collection: Collection): Promise<void> => {
      if (!window.confirm(`删除集合「${collection.name}」？不会删除集合里的书签。`)) return
      try {
        applySnapshot(await unwrap(window.api.collections.delete(collection.id)))
        notify('success', '集合已删除')
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const deleteSavedView = useCallback(
    async (saved: SavedView): Promise<void> => {
      if (!window.confirm(`删除已保存视图「${saved.name}」？`)) return
      try {
        applySnapshot(await unwrap(window.api.savedViews.delete(saved.id)))
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const saveCurrentView = useCallback(
    async (name: string): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.savedViews.create(name, view)))
        notify('success', `视图「${name}」已保存`)
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, notify, view]
  )

  const bulkTagApply = useCallback(
    async (add: string[], remove: string[]): Promise<void> => {
      const keys = bulkTagKeys ?? []
      if (keys.length === 0) return
      try {
        applySnapshot(await unwrap(window.api.library.bulkTags(keys, add, remove)))
        notify('success', `已更新 ${keys.length} 条书签的标签`)
        setBulkTagKeys(null)
        setSelection(new Set())
        setSelectionMode(false)
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, bulkTagKeys, notify]
  )

  const renameTag = useCallback(
    async (from: string, to: string): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.library.renameTag(from, to)))
        notify('success', `标签「${from}」已重命名`)
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, notify]
  )

  const mergeTags = useCallback(
    async (sources: string[], target: string): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.library.mergeTags(sources, target)))
        notify('success', '标签已合并')
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, notify]
  )

  const deleteTag = useCallback(
    async (tag: string): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.library.deleteTag(tag)))
        notify('success', `标签「${tag}」已删除`)
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, notify]
  )

  const topMenu = useCallback((event: ReactMouseEvent, items: ContextMenuItem[]): void => {
    event.preventDefault()
    setContextMenu({ x: event.clientX, y: event.clientY, items })
  }, [])

  const savePage = useCallback(
    async (input: { name: string; icon: string; background: Page['background'] }): Promise<void> => {
      try {
        const next = pageDialog.page
          ? await unwrap(window.api.pages.update(pageDialog.page.id, input))
          : await unwrap(window.api.pages.create(input))
        applySnapshot(next)
        notify('success', pageDialog.page ? '页面已更新' : '页面已创建')
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, notify, pageDialog.page]
  )

  const saveFolder = useCallback(
    async (name: string): Promise<void> => {
      if (!folderDialog) return
      try {
        const next =
          folderDialog.mode === 'rename' && folderDialog.folder
            ? await unwrap(window.api.folders.update(folderDialog.folder.id, { name }))
            : await unwrap(window.api.folders.create(name, folderDialog.parentId ?? null))
        applySnapshot(next)
        notify('success', folderDialog.mode === 'rename' ? '文件夹已重命名' : '文件夹已创建')
      } catch (error) {
        notify('error', errorText(error))
        throw error
      }
    },
    [applySnapshot, folderDialog, notify]
  )

  const deletePage = useCallback(
    async (page: Page): Promise<void> => {
      if (!window.confirm(`删除页面「${page.name}」？不会删除页面里的书签。`)) return
      try {
        applySnapshot(await unwrap(window.api.pages.delete(page.id)))
        if (view.pageId === page.id) setView((current) => ({ ...current, pageId: 'all' }))
        notify('success', '页面已删除')
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify, view.pageId]
  )

  const deleteFolder = useCallback(
    async (folder: LocalFolder): Promise<void> => {
      if (!window.confirm(`删除文件夹「${folder.name}」？子文件夹和卡片会移到上一级，书签不会删除。`)) return
      try {
        applySnapshot(await unwrap(window.api.folders.delete(folder.id)))
        notify('success', '文件夹已删除')
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const assignFolder = useCallback(
    async (key: string, folderId: string | null): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.folders.assign(key, folderId)))
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const addToPage = useCallback(
    async (pageId: string, keys: string[]): Promise<void> => {
      if (pageId === 'all' || keys.length === 0) return
      try {
        applySnapshot(await unwrap(window.api.pages.addItems(pageId, keys)))
        notify('success', '已加入页面')
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const removeFromPage = useCallback(
    async (pageId: string, keys: string[]): Promise<void> => {
      try {
        applySnapshot(await unwrap(window.api.pages.removeItems(pageId, keys)))
        notify('success', '已从当前页面移除')
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [applySnapshot, notify]
  )

  const openCardMenu = useCallback(
    (item: BookmarkItem, event: ReactMouseEvent): void => {
      const isLocal = item.entries.some((entry) => entry.sourceId === 'local')
      const localEntry = item.entries.find((entry) => entry.sourceId === 'local')
      const localId = localEntry?.id.startsWith('local-') ? localEntry.id.slice('local-'.length) : null
      const items: ContextMenuItem[] = [
        { label: '打开', onClick: () => void openItem(item) },
        { label: '查看详情', onClick: () => setSelectedKey(item.key) },
        { separator: true },
        { label: item.local.pinned ? '取消置顶' : '置顶', onClick: () => void updateMeta(item.key, { pinned: !item.local.pinned }) },
        { label: item.local.hidden ? '取消隐藏' : '隐藏', onClick: () => void updateMeta(item.key, { hidden: !item.local.hidden }) },
        { label: '编辑标签 / 备注', onClick: () => setSelectedKey(item.key) },
        { separator: true },
        { label: '复制链接', onClick: () => void copyText(item.url) },
        { label: '复制标题', onClick: () => void copyText(item.title) },
        {
          label: '移动到本地文件夹',
          submenu: [
            { label: '不归属本地文件夹', disabled: !snapshot?.folderAssignments[item.key], onClick: () => void assignFolder(item.key, null) },
            ...(snapshot?.localFolders ?? []).map((folder) => ({
              label: localFolderPath(snapshot?.localFolders ?? [], folder.id).join(' / '),
              hint: snapshot?.folderAssignments[item.key] === folder.id ? '当前' : undefined,
              onClick: () => void assignFolder(item.key, folder.id)
            }))
          ]
        },
        {
          label: '加入页面',
          disabled: (snapshot?.pages.length ?? 0) === 0,
          submenu: (snapshot?.pages ?? []).map((page) => ({
            label: `${page.icon} ${page.name}`,
            hint: page.itemKeys.includes(item.key) ? '已在页面' : undefined,
            disabled: page.itemKeys.includes(item.key),
            onClick: () => void addToPage(page.id, [item.key])
          }))
        },
        {
          label: '从当前页面移除',
          disabled: view.pageId === 'all',
          onClick: () => void removeFromPage(view.pageId, [item.key])
        },
        { label: '选择', onClick: () => setSelection(new Set([item.key])) },
        { separator: true },
        ...(isLocal
          ? [
              { label: '编辑本地书签', onClick: () => setLocalModal({ mode: 'edit', item }) },
              {
                label: '更换图标',
                onClick: () => {
                  void window.api.local
                    .setIcon(item.key)
                    .then((result) => {
                      if (!result.ok) throw new Error(result.error)
                      applySnapshot(result.data)
                    })
                    .catch((error: unknown) => notify('error', errorText(error)))
                }
              },
              {
                label: '清除图标',
                disabled: !item.local.icon,
                onClick: () => {
                  void window.api.local
                    .clearIcon(item.key)
                    .then((result) => {
                      if (!result.ok) throw new Error(result.error)
                      applySnapshot(result.data)
                    })
                    .catch((error: unknown) => notify('error', errorText(error)))
                }
              },
              {
                label: '删除本地书签',
                danger: true,
                onClick: () => {
                  if (!localId || !window.confirm('删除这条本地书签？浏览器中的同一链接仍会保留。')) return
                  void deleteLocal(localId)
                }
              }
            ]
          : [{ label: '浏览器卡片：标题/URL/图标只读', disabled: true }])
      ]
      topMenu(event, items)
    },
    [
      addToPage,
      applySnapshot,
      assignFolder,
      deleteLocal,
      notify,
      openItem,
      removeFromPage,
      setSelectedKey,
      snapshot,
      topMenu,
      updateMeta,
      view.pageId
    ]
  )

  const openBlankMenu = useCallback(
    (event: ReactMouseEvent): void => {
      const items: ContextMenuItem[] = [
        {
          label: '新建本地书签',
          onClick: () => {
            setLocalInitialUrl('')
            setLocalModal({ mode: 'create', item: null })
          }
        },
        {
          label: '新建文件夹',
          onClick: () => setFolderDialog({ mode: 'create', parentId: view.localFolderId })
        },
        { label: '新建页面', onClick: () => setPageDialog({ open: true, page: null }) },
        {
          label: '粘贴链接',
          onClick: () => {
            void window.api.clipboard
              .readText()
              .then((result) => {
                if (!result.ok) throw new Error(result.error)
                const text = result.data.trim()
                if (!/^https?:\/\//i.test(text)) {
                  notify('info', '剪贴板里没有可用的 http/https 链接')
                  return
                }
                setLocalInitialUrl(text)
                setLocalModal({ mode: 'create', item: null })
              })
              .catch((error: unknown) => notify('error', errorText(error)))
          }
        },
        { separator: true },
        { label: '刷新书签', onClick: () => void refresh() },
        {
          label: '全选当前结果',
          onClick: () => {
            setSelection(new Set(sorted.map((item) => item.key)))
            setSelectionMode(true)
          }
        },
        {
          label: '排序',
          submenu: [
            { label: '默认顺序', onClick: () => setView((current) => ({ ...current, sort: 'default' })) },
            { label: '最近添加', onClick: () => setView((current) => ({ ...current, sort: 'recent-added' })) },
            { label: '最近打开', onClick: () => setView((current) => ({ ...current, sort: 'recent-opened' })) },
            { label: '打开次数', onClick: () => setView((current) => ({ ...current, sort: 'frequent' })) },
            { label: '标题', onClick: () => setView((current) => ({ ...current, sort: 'title' })) },
            { label: '自定义顺序', onClick: () => setView((current) => ({ ...current, sort: 'custom' })) }
          ]
        },
        {
          label: '分组',
          submenu: [
            { label: '不分组', onClick: () => setView((current) => ({ ...current, groupByFolder: false })) },
            {
              label: '按浏览器文件夹',
              onClick: () => setView((current) => ({ ...current, groupByFolder: true, groupMode: 'browser' }))
            },
            {
              label: '按本地文件夹',
              onClick: () => setView((current) => ({ ...current, groupByFolder: true, groupMode: 'local' }))
            }
          ]
        },
        {
          label: '卡片大小',
          submenu: [
            { label: '大卡片', hint: settings?.cardSize === 'large' ? '当前' : undefined, onClick: () => void saveSettings({ cardSize: 'large' }) },
            { label: '中卡片', hint: settings?.cardSize === 'medium' ? '当前' : undefined, onClick: () => void saveSettings({ cardSize: 'medium' }) },
            { label: '小卡片', hint: settings?.cardSize === 'small' ? '当前' : undefined, onClick: () => void saveSettings({ cardSize: 'small' }) }
          ]
        },
        {
          label: '界面缩放',
          submenu: [0.9, 1, 1.1, 1.2].map((scale) => ({
            label: `${Math.round(scale * 100)}%`,
            hint: Math.round((settings?.uiScale ?? 1) * 100) === Math.round(scale * 100) ? '当前' : undefined,
            onClick: () => void saveSettings({ uiScale: scale })
          }))
        },
        { separator: true },
        { label: '打开筛选与导航', onClick: () => setDrawerOpen(true) },
        { label: '检查失效链接', onClick: () => void checkHealth() },
        { label: 'AI 分类', onClick: () => void runAi() },
        { label: '保存当前视图', onClick: () => setSaveViewOpen(true) },
        { label: '设置', onClick: () => setSettingsOpen(true) }
      ]
      topMenu(event, items)
    },
    [checkHealth, notify, refresh, runAi, saveSettings, settings, sorted, topMenu, view.localFolderId]
  )

  const openMoreMenu = useCallback(
    (event: ReactMouseEvent): void => {
      const items: ContextMenuItem[] = [
        { label: '筛选与导航', onClick: () => setDrawerOpen(true) },
        { label: '多选', onClick: () => toggleSelectionMode() },
        {
          label: '排序',
          submenu: [
            { label: '默认顺序', onClick: () => setView((current) => ({ ...current, sort: 'default' })) },
            { label: '最近添加', onClick: () => setView((current) => ({ ...current, sort: 'recent-added' })) },
            { label: '最近打开', onClick: () => setView((current) => ({ ...current, sort: 'recent-opened' })) },
            { label: '打开次数', onClick: () => setView((current) => ({ ...current, sort: 'frequent' })) },
            { label: '标题', onClick: () => setView((current) => ({ ...current, sort: 'title' })) }
          ]
        },
        {
          label: '分组',
          submenu: [
            { label: '不分组', onClick: () => setView((current) => ({ ...current, groupByFolder: false })) },
            { label: '按浏览器文件夹', onClick: () => setView((current) => ({ ...current, groupByFolder: true, groupMode: 'browser' })) },
            { label: '按本地文件夹', onClick: () => setView((current) => ({ ...current, groupByFolder: true, groupMode: 'local' })) }
          ]
        },
        {
          label: '卡片大小',
          submenu: [
            { label: '大卡片', hint: settings?.cardSize === 'large' ? '当前' : undefined, onClick: () => void saveSettings({ cardSize: 'large' }) },
            { label: '中卡片', hint: settings?.cardSize === 'medium' ? '当前' : undefined, onClick: () => void saveSettings({ cardSize: 'medium' }) },
            { label: '小卡片', hint: settings?.cardSize === 'small' ? '当前' : undefined, onClick: () => void saveSettings({ cardSize: 'small' }) }
          ]
        },
        {
          label: '界面缩放',
          submenu: [0.9, 1, 1.1, 1.2].map((scale) => ({
            label: `${Math.round(scale * 100)}%`,
            hint: Math.round((settings?.uiScale ?? 1) * 100) === Math.round(scale * 100) ? '当前' : undefined,
            onClick: () => void saveSettings({ uiScale: scale })
          }))
        },
        { separator: true },
        { label: '保存当前视图', onClick: () => setSaveViewOpen(true) },
        { label: '刷新书签', onClick: () => void refresh() },
        { label: '检查失效链接', onClick: () => void checkHealth() },
        { label: 'AI 分类', onClick: () => void runAi() },
        { label: '设置', onClick: () => setSettingsOpen(true) }
      ]
      topMenu(event, items)
    },
    [checkHealth, refresh, runAi, saveSettings, settings, toggleSelectionMode, topMenu]
  )

  const openTagMenu = useCallback(
    (tag: string, event: ReactMouseEvent, item?: BookmarkItem): void => {
      const items: ContextMenuItem[] = [
        { label: '按此标签筛选', onClick: () => setView((current) => ({ ...current, tag, collectionId: null })) },
        { label: '复制标签名', onClick: () => void copyText(tag) },
        { separator: true },
        ...(item
          ? [
              {
                label: '从此卡片移除标签',
                onClick: () => void updateMeta(item.key, { tags: item.local.tags.filter((value) => value !== tag) })
              }
            ]
          : []),
        {
          label: '重命名标签',
          onClick: () => {
            const to = window.prompt('新标签名', tag)?.trim()
            if (!to || to === tag) return
            void renameTag(tag, to)
          }
        },
        {
          label: '删除标签（所有书签）',
          danger: true,
          onClick: () => {
            if (!window.confirm(`删除标签「${tag}」？不会删除书签。`)) return
            void deleteTag(tag)
          }
        }
      ]
      topMenu(event, items)
    },
    [deleteTag, renameTag, topMenu, updateMeta]
  )

  const openFolderMenu = useCallback(
    (folder: LocalFolder, event: ReactMouseEvent): void => {
      const items: ContextMenuItem[] = [
        { label: '筛选此文件夹', onClick: () => setView((current) => ({ ...current, localFolderId: folder.id })) },
        { label: '新建子文件夹', onClick: () => setFolderDialog({ mode: 'create', parentId: folder.id }) },
        { label: '重命名', onClick: () => setFolderDialog({ mode: 'rename', folder }) },
        {
          label: '移动到',
          submenu: [
            {
              label: '根目录',
              hint: folder.parentId === null ? '当前' : undefined,
              disabled: folder.parentId === null,
              onClick: () => {
                void window.api.folders
                  .update(folder.id, { parentId: null })
                  .then((result) => {
                    if (!result.ok) throw new Error(result.error)
                    applySnapshot(result.data)
                  })
                  .catch((error: unknown) => notify('error', errorText(error)))
              }
            },
            ...(snapshot?.localFolders ?? [])
              .filter((candidate) => candidate.id !== folder.id)
              .map((candidate) => ({
                label: localFolderPath(snapshot?.localFolders ?? [], candidate.id).join(' / '),
                hint: folder.parentId === candidate.id ? '当前' : undefined,
                onClick: () => {
                  void window.api.folders
                    .update(folder.id, { parentId: candidate.id })
                    .then((result) => {
                      if (!result.ok) throw new Error(result.error)
                      applySnapshot(result.data)
                    })
                    .catch((error: unknown) => notify('error', errorText(error)))
                }
              }))
          ]
        },
        { label: '复制文件夹路径', onClick: () => void copyText(localFolderPath(snapshot?.localFolders ?? [], folder.id).join(' / ')) },
        { separator: true },
        { label: '删除文件夹', danger: true, onClick: () => void deleteFolder(folder) }
      ]
      topMenu(event, items)
    },
    [applySnapshot, deleteFolder, notify, snapshot, topMenu]
  )

  const openPageMenu = useCallback(
    (page: Page | null, event: ReactMouseEvent): void => {
      const items: ContextMenuItem[] = page
        ? [
            { label: '切换到此页面', onClick: () => setView((current) => ({ ...current, pageId: page.id })) },
            { label: '编辑名称 / 图标 / 背景', onClick: () => setPageDialog({ open: true, page }) },
            { separator: true },
            { label: '删除页面', danger: true, onClick: () => void deletePage(page) }
          ]
        : [{ label: '新建页面', onClick: () => setPageDialog({ open: true, page: null }) }]
      topMenu(event, items)
    },
    [deletePage, topMenu]
  )

  const openBrowserFolderMenu = useCallback(
    (folderKey: string, event: ReactMouseEvent): void => {
      const folder = snapshot ? findFolder(snapshot.folders, folderKey) : null
      if (!folder) return
      const items: ContextMenuItem[] = [
        { label: '筛选此文件夹', onClick: () => setView((current) => ({ ...current, folderKey: folder.key })) },
        { label: '复制文件夹路径', onClick: () => void copyText([folder.sourceLabel, ...folder.path].join(' / ')) },
        { label: '浏览器文件夹为只读', disabled: true }
      ]
      topMenu(event, items)
    },
    [snapshot, topMenu]
  )

  const openGroupMenu = useCallback(
    (group: { key: string; label: string }, event: ReactMouseEvent): void => {
      const folderId = group.key.startsWith('local:') ? group.key.slice('local:'.length) : null
      const folder = folderId && folderId !== 'unassigned' ? snapshot?.localFolders.find((item) => item.id === folderId) ?? null : null
      const collapsed = collapsedGroups.has(group.key)
      const items: ContextMenuItem[] = [
        {
          label: collapsed ? '展开分组' : '折叠分组',
          onClick: () => {
            setCollapsedGroups((current) => {
              const next = new Set(current)
              if (next.has(group.key)) next.delete(group.key)
              else next.add(group.key)
              return next
            })
          }
        },
        { separator: true },
        ...(folder
          ? [
              { label: '重命名文件夹', onClick: () => setFolderDialog({ mode: 'rename', folder }) },
              { label: '新建子文件夹', onClick: () => setFolderDialog({ mode: 'create', parentId: folder.id }) },
              { label: '删除文件夹', danger: true, onClick: () => void deleteFolder(folder) }
            ]
          : [{ label: '浏览器分组为只读', disabled: true }])
      ]
      topMenu(event, items)
    },
    [collapsedGroups, deleteFolder, snapshot, topMenu]
  )

  const openFilterTagMenu = openTagMenu

  const handleDragStart = useCallback(
    (event: DragStartEvent): void => {
      const id = String(event.active.id)
      setContextMenu(null)
      if (id.startsWith('pagetab:')) {
        setDragPageId(id.slice('pagetab:'.length))
        setDragCardKey(null)
        return
      }
      setDragCardKey(id)
      setDragPageId(null)
      if (!sidebarOpen) setDrawerAutoOpened(true)
    },
    [sidebarOpen]
  )

  const handleDragEnd = useCallback(
    (event: DragEndEvent): void => {
      const activeId = String(event.active.id)
      const overId = event.over ? String(event.over.id) : ''
      setDragCardKey(null)
      setDragPageId(null)
      setDrawerAutoOpened(false)
      if (!overId) return

      if (activeId.startsWith('pagetab:')) {
        const activePage = activeId.slice('pagetab:'.length)
        if (!overId.startsWith('pagetab:')) return
        const overPage = overId.slice('pagetab:'.length)
        if (activePage === overPage || activePage === 'all' || overPage === 'all') return
        const order = [...(snapshot?.pageOrder ?? [])]
        const oldIndex = order.indexOf(activePage)
        const newIndex = order.indexOf(overPage)
        if (oldIndex < 0 || newIndex < 0) return
        const next = arrayMove(order, oldIndex, newIndex)
        void window.api.pages
          .reorder(next)
          .then((result) => {
            if (!result.ok) throw new Error(result.error)
            applySnapshot(result.data)
          })
          .catch((error: unknown) => notify('error', errorText(error)))
        return
      }

      if (activeId.startsWith('folder:') || activeId.startsWith('page:')) return
      const key = activeId
      if (overId.startsWith('folder:')) {
        void assignFolder(key, overId.slice('folder:'.length))
        return
      }
      if (overId.startsWith('pagetab:')) {
        const pageId = overId.slice('pagetab:'.length)
        if (pageId !== 'all') void addToPage(pageId, [key])
        return
      }
      if (overId.startsWith('page:')) return
      const keys = sorted.map((item) => item.key)
      const oldIndex = keys.indexOf(key)
      const newIndex = keys.indexOf(overId)
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return
      void handleReorder(arrayMove(keys, oldIndex, newIndex))
    },
    [
      addToPage,
      applySnapshot,
      assignFolder,
      handleReorder,
      notify,
      snapshot,
      sorted
    ]
  )

  async function saveSettings(patch: Record<string, unknown>): Promise<void> {
    try {
      const result = await unwrap(window.api.settings.set(patch))
      setSettings(result.settings)
      for (const [id, state] of Object.entries(result.hotkeys)) {
        if (state.hotkey && !state.registered && state.message) {
          notify('warn', `${id === 'main' ? '主窗口' : id === 'quick' ? '快捷面板' : '小组件'}快捷键未生效：${state.message}`)
        }
      }
    } catch (error) {
      notify('error', errorText(error))
    }
  }

  const resetFilters = useCallback((): void => {
    setView((current) => ({
      ...EMPTY_VIEW,
      sort: current.sort,
      groupByFolder: current.groupByFolder
    }))
  }, [])

  if (loading) {
    return (
      <div className="app loading-app">
        <div className="loading-card">
          <div className="brand-mark large">墙</div>
          <h1>书签墙</h1>
          <p>正在读取浏览器收藏…</p>
          <div className="loading-bar">
            <span />
          </div>
        </div>
      </div>
    )
  }

  if (loadError && (!snapshot || !settings)) {
    return (
      <div className="app loading-app">
        <div className="loading-card error-card">
          <div className="brand-mark large">墙</div>
          <h1>启动遇到问题</h1>
          <p>{loadError}</p>
          <button type="button" className="primary-button" onClick={() => window.location.reload()}>
            重新加载
          </button>
        </div>
      </div>
    )
  }

  if (!snapshot || !settings) {
    return (
      <div className="app loading-app">
        <div className="loading-card">
          <p>没有可用的书签数据</p>
          <button type="button" className="primary-button" onClick={() => window.location.reload()}>
            重新加载
          </button>
        </div>
      </div>
    )
  }

  const density = settings.density
  const offline = settings.system.offline
  const hoverPreview = settings.preview.hoverGenerate
  const dragEnabled = !view.groupByFolder && !view.query && !selectionMode && sorted.length > 0
  const activeLocalFolder = view.localFolderId
    ? snapshot.localFolders.find((folder) => folder.id === view.localFolderId) ?? null
    : null
  const pageStyle = activePage
    ? {
        background:
          activePage.background.type === 'gradient'
            ? `linear-gradient(135deg, ${activePage.background.colors.join(', ')})`
            : activePage.background.colors[0]
      }
    : undefined
  const draggingItem = dragCardKey ? itemMap.get(dragCardKey) ?? null : null
  const activeFilters: Array<{ label: string; clear: () => void; context?: (event: ReactMouseEvent) => void }> = []
  if (view.tag) {
    activeFilters.push({
      label: `标签：${view.tag}`,
      clear: () => setView((current) => ({ ...current, tag: null })),
      context: (event) => openTagMenu(view.tag as string, event)
    })
  }
  if (activeLocalFolder) {
    activeFilters.push({
      label: `文件夹：${localFolderPath(snapshot.localFolders, activeLocalFolder.id).join(' / ')}`,
      clear: () => setView((current) => ({ ...current, localFolderId: null })),
      context: (event) => topMenu(event, [
        { label: '筛选此文件夹', onClick: () => setView((current) => ({ ...current, localFolderId: activeLocalFolder.id })) },
        { label: '新建子文件夹', onClick: () => setFolderDialog({ mode: 'create', parentId: activeLocalFolder.id }) },
        { label: '重命名', onClick: () => setFolderDialog({ mode: 'rename', folder: activeLocalFolder }) },
        { label: '清除文件夹筛选', onClick: () => setView((current) => ({ ...current, localFolderId: null })) }
      ])
    })
  }
  if (activeCollection) {
    activeFilters.push({
      label: `集合：${activeCollection.name}`,
      clear: () => setView((current) => ({ ...current, collectionId: null }))
    })
  }

  return (
    <div className={`app density-${density} card-size-${settings.cardSize}`}>
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setDragCardKey(null)
          setDragPageId(null)
          setDrawerAutoOpened(false)
        }}
      >
        <div className="app-shell">
          <header className="topbar">
            <div className="topbar-main">
              <span className="workspace-brand"><Bookmark size={16} aria-hidden="true" />书签墙</span>
              <button
                type="button"
                className={`topbar-icon ${drawerOpen ? 'on' : ''}`}
                aria-expanded={drawerOpen}
                aria-controls="workspace-sidebar"
                aria-label={drawerOpen ? '收起侧栏' : '展开侧栏'}
                title="筛选与导航"
                onClick={() => setDrawerOpen((open) => !open)}
              ><PanelLeft size={17} /></button>
              <div className="search-box topbar-search">
                <Search size={17} className="search-icon" />
                <input
                  ref={searchRef}
                  type="search"
                  value={view.query}
                  placeholder="搜索书签、网址、标签、备注…"
                  onChange={(event) => setView((current) => ({ ...current, query: event.target.value }))}
                  aria-label="搜索书签"
                />
                {view.query && (
                  <button type="button" className="search-clear" onClick={() => setView((current) => ({ ...current, query: '' }))} title="清空搜索">
                    <X size={15} />
                  </button>
                )}
              </div>
              <button
                type="button"
                className="primary-button small topbar-new"
                onClick={() => {
                  setLocalInitialUrl('')
                  setLocalModal({ mode: 'create', item: null })
                }}
              >
                <Plus size={15} />
                新建
              </button>
              <button type="button" className="topbar-icon" onClick={(event) => openMoreMenu(event)} title="更多">
                <Ellipsis size={18} />
              </button>
              <button type="button" className="topbar-icon" aria-label="快捷搜索" title="快捷搜索"
                onClick={() => void unwrap(window.api.windows.openQuick()).catch((error) => notify('error', errorText(error)))}>
                <Command size={17} />
              </button>
              <button type="button" className="topbar-icon" aria-label="桌面小组件" title="桌面小组件"
                onClick={() => void unwrap(window.api.windows.toggleWidget()).catch((error) => notify('error', errorText(error)))}>
                <PanelsTopLeft size={17} />
              </button>
              <button type="button" className="workspace-settings" onClick={() => setSettingsOpen(true)}>
                <Settings size={16} aria-hidden="true" />设置
              </button>
            </div>
            <PageTabs
              pages={pages}
              pageOrder={snapshot.pageOrder}
              activeId={view.pageId}
              allCount={snapshot.items.filter((item) => !item.local.hidden).length}
              items={snapshot.items}
              onSelect={(pageId) => setView((current) => ({ ...current, pageId }))}
              onCreate={() => setPageDialog({ open: true, page: null })}
              onContextMenu={(page, event) => openPageMenu(page, event)}
            />
            {activeFilters.length > 0 && (
              <div className="active-filters">
                {activeFilters.map((filter) => (
                  <button
                    key={filter.label}
                    type="button"
                    className="filter-chip"
                    onClick={filter.clear}
                    onContextMenu={(event) => {
                      if (!filter.context) return
                      event.preventDefault()
                      filter.context(event)
                    }}
                    title="点击清除；右键更多"
                  >
                    {filter.label} ×
                  </button>
                ))}
              </div>
            )}
            <div className="topbar-progress" aria-hidden="true">
              {healthProgress && !healthProgress.finished && (
                <span style={{ width: `${Math.round((healthProgress.done / Math.max(1, healthProgress.total)) * 100)}%` }} />
              )}
              {aiProgress && !aiProgress.finished && (
                <span style={{ width: `${Math.round((aiProgress.done / Math.max(1, aiProgress.total)) * 100)}%` }} />
              )}
            </div>
          </header>

          <div className="workspace-body">
          {drawerOpen && (
            <div
              className="filter-drawer-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setDrawerOpen(false)
              }}
            >
              <aside id="workspace-sidebar" className="filter-drawer" aria-label="筛选与导航">
                <div className="filter-drawer-head">
                  <strong>筛选与导航</strong>
                  <button type="button" className="icon-button" aria-label="收起侧栏" onClick={() => setDrawerOpen(false)}>×</button>
                </div>
                <div className="filter-drawer-body">
                  <LocalFolderTree
                    folders={snapshot.localFolders}
                    assignments={snapshot.folderAssignments}
                    items={snapshot.items}
                    view={view}
                    onSelect={(localFolderId) => setView((current) => ({ ...current, localFolderId }))}
                    onCreate={(parentId) => setFolderDialog({ mode: 'create', parentId })}
                    onContextMenu={(folder, event) => openFolderMenu(folder, event)}
                  />
                  <Sidebar
                    snapshot={snapshot}
                    view={view}
                    smartCounts={smartCounts}
                    tagCounts={tagCounts}
                    allItems={snapshot.items}
                    onView={(patch) => setView((current) => ({ ...current, ...patch }))}
                    onToggleSource={toggleSource}
                    onOpenSettings={() => setSettingsOpen(true)}
                    onCreateCollection={() => setCollectionDialog({ mode: 'create', targets: [] })}
                    onRenameCollection={(collection) => void renameCollection(collection)}
                    onDeleteCollection={(collection) => void deleteCollection(collection)}
                    onDeleteSavedView={(saved) => void deleteSavedView(saved)}
                    onManageTags={() => setTagManagerOpen(true)}
                    onTagContext={(tag, event) => openTagMenu(tag, event)}
                    onFolderContext={(folderKey, event) => openBrowserFolderMenu(folderKey, event)}
                  />
                </div>
                {dragCardKey && <div className="drawer-drop-hint">拖到文件夹上即可归类</div>}
              </aside>
            </div>
          )}

          <main className="main page-main" style={pageStyle}>
            <div className="workspace-heading">
              <div>
                <h1>{view.query ? '搜索结果' : activeCollection?.name ?? activePage?.name ??
                  (view.localFolderId ? localFolderPath(snapshot.localFolders, view.localFolderId).join(' / ') : null) ??
                  (view.smart === 'all' ? '全部书签' : SMART_VIEW_META.find((item) => item.id === view.smart)?.label)}</h1>
                <span aria-live="polite">{sorted.length} 个书签</span>
              </div>
              <div className="workspace-controls">
                <select aria-label="书签排序" value={view.sort}
                  onChange={(event) => setView((current) => ({ ...current, sort: event.target.value as ViewState['sort'] }))}>
                  <option value="default">默认顺序</option><option value="recent-added">最近添加</option>
                  <option value="recent-opened">最近打开</option><option value="frequent">打开次数</option>
                  <option value="title">按标题</option><option value="custom">自定义顺序</option>
                </select>
                <select aria-label="书签分组" value={view.groupByFolder ? view.groupMode : 'none'} onChange={(event) => {
                  const mode = event.target.value
                  setView((current) => ({ ...current, groupByFolder: mode !== 'none', groupMode: mode === 'local' ? 'local' : 'browser' }))
                }}>
                  <option value="none">不分组</option><option value="local">本地文件夹</option>
                  <option value="browser">浏览器文件夹</option>
                </select>
                <select aria-label="书签样式" value={settings.cardSize}
                  onChange={(event) => void saveSettings({ cardSize: event.target.value })}>
                  <option value="small">小卡片</option><option value="medium">中卡片</option>
                  <option value="large">大卡片</option><option value="list">列表</option>
                </select>
              </div>
            </div>
            {selection.size > 0 && (
              <BulkActionBar
                count={selection.size}
                hasLocal={selectedItems.some((item) => item.entries.some((entry) => entry.sourceId === 'local'))}
                onClear={() => {
                  setSelection(new Set())
                  setSelectionMode(false)
                }}
                onTags={() => setBulkTagKeys([...selection])}
                onPin={(value) => void bulkUpdate({ pinned: value }, value ? '已批量置顶' : '已批量取消置顶')}
                onHide={(value) => void bulkUpdate({ hidden: value }, value ? '已批量隐藏' : '已批量取消隐藏')}
                onCollection={() => setCollectionDialog({ mode: 'add', targets: [...selection] })}
                onDeleteLocal={() => void bulkDeleteLocal()}
                onUndo={() => void undoLast()}
                undoAvailable={undoState.available}
              />
            )}

            {snapshot.warnings.length > 0 && !warningsDismissed && (
              <div className="warning-banner">
                <div>
                  <strong>数据源提示</strong>
                  <ul>
                    {snapshot.warnings.slice(0, 3).map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
                <button type="button" className="icon-button" onClick={() => setWarningsDismissed(true)} title="忽略">
                  ×
                </button>
              </div>
            )}

            {dragCardKey && (
              <div className="drop-rail">
                <span>拖到页面标签或左侧文件夹</span>
                <strong>{draggingItem?.title ?? '正在拖动'}</strong>
              </div>
            )}

            <CardGrid
              items={sorted}
              groups={groups}
              groupByFolder={view.groupByFolder}
              shots={shotMap}
              shotStatus={shotStatus}
              sourceMap={sourceMap}
              health={snapshot.health}
              density={density}
              dragEnabled={dragEnabled}
              hoverPreview={hoverPreview && settings.cardSize === 'large'}
              showPinnedGroup={view.smart === 'all' && view.sort === 'default' && view.pageId === 'all' && !view.query && !view.pinnedOnly && !view.localFolderId && !view.folderKey && !view.collectionId && !view.tag && view.sourceIds.length === 0}
              offline={offline}
              selectedKeys={selection}
              selectionMode={selectionMode}
              onOpen={(item) => void openItem(item)}
              onSelect={(item) => setSelectedKey(item.key)}
              onSelectToggle={selectItem}
              onUpdate={(key, patch) => void updateMeta(key, patch)}
              onScreenshot={requestScreenshot}
              onResetFilters={resetFilters}
              onOpenSettings={() => setSettingsOpen(true)}
              onContextMenu={openCardMenu}
              onTagContext={(tag, item, event) => openTagMenu(tag, event, item)}
              onBlankContextMenu={openBlankMenu}
              onGroupContextMenu={openGroupMenu}
              collapsedGroups={collapsedGroups}
            />
          </main>
          </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {draggingItem ? (
            <div className="drag-overlay-card">
              <strong>{draggingItem.title}</strong>
              <span>{draggingItem.domain}</span>
            </div>
          ) : dragPageId ? (
            <div className="drag-overlay-page">{pages.find((page) => page.id === dragPageId)?.name ?? '页面'}</div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {selectedItem && (
        <DetailDrawer
          item={selectedItem}
          sourceMap={sourceMap}
          health={snapshot.health[selectedItem.key]}
          shot={shotMap[selectedItem.key]}
          allTags={allTags}
          collections={snapshot.collections}
          onClose={() => setSelectedKey(null)}
          onOpen={(item) => void openItem(item)}
          onUpdate={(key, patch) => void updateMeta(key, patch)}
          onScreenshot={requestScreenshot}
          onCheckLink={checkOne}
          onEditLocal={(item) => setLocalModal({ mode: 'edit', item })}
          onDeleteLocal={(id) => void deleteLocal(id)}
          onOpenCollections={(item) => setCollectionDialog({ mode: 'add', targets: [item.key] })}
          onNotify={notify}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        snapshot={snapshot}
        sidebarOpen={sidebarOpen}
        onSidebarChange={setDrawerOpen}
        onClose={() => setSettingsOpen(false)}
        onSettings={setSettings}
        onReload={reload}
        onNotify={notify}
      />

      {aiOpen && (
        <AiReview
          suggestions={suggestions}
          items={itemMap}
          busy={applyBusy}
          onApply={applyAi}
          onClose={() => setAiOpen(false)}
        />
      )}

      <LocalBookmarkModal
        open={Boolean(localModal)}
        mode={localModal?.mode ?? 'create'}
        item={localModal?.item ?? null}
        initialUrl={localInitialUrl}
        allTags={allTags}
        onClose={() => setLocalModal(null)}
        onSubmit={submitLocal}
        onDelete={deleteLocal}
        onSetIcon={setLocalIcon}
        onClearIcon={clearLocalIcon}
      />

      <CollectionDialog
        open={Boolean(collectionDialog)}
        mode={collectionDialog?.mode ?? 'create'}
        collections={snapshot.collections}
        targetKeys={collectionDialog?.targets ?? []}
        onClose={() => setCollectionDialog(null)}
        onCreate={createCollection}
        onAdd={addToCollections}
      />

      <BulkTagDialog
        open={bulkTagKeys !== null}
        count={bulkTagKeys?.length ?? 0}
        allTags={allTags}
        onClose={() => setBulkTagKeys(null)}
        onApply={bulkTagApply}
      />

      <TagManager
        open={tagManagerOpen}
        tags={tagCounts}
        onClose={() => setTagManagerOpen(false)}
        onRename={renameTag}
        onMerge={mergeTags}
        onDelete={deleteTag}
      />

      <SaveViewDialog open={saveViewOpen} onClose={() => setSaveViewOpen(false)} onSave={saveCurrentView} />

      <PageDialog
        open={pageDialog.open}
        page={pageDialog.page}
        onClose={() => setPageDialog({ open: false, page: null })}
        onSave={savePage}
      />

      <NameDialog
        open={Boolean(folderDialog)}
        title={folderDialog?.mode === 'rename' ? '重命名文件夹' : folderDialog?.parentId ? '新建子文件夹' : '新建文件夹'}
        initial={folderDialog?.folder?.name ?? ''}
        placeholder="文件夹名称"
        confirmLabel={folderDialog?.mode === 'rename' ? '保存' : '创建'}
        onClose={() => setFolderDialog(null)}
        onSave={saveFolder}
      />

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
