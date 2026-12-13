import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type MouseEvent as ReactMouseEvent } from 'react'
import type {
  AiProgressEvent,
  AiSuggestion,
  BookmarkItem,
  Collection,
  HealthProgressEvent,
  SavedView,
  Snapshot,
  UndoState,
  ViewState
} from '@shared/types'
import Sidebar from './components/Sidebar'
import Toolbar from './components/Toolbar'
import CardGrid from './components/CardGrid'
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
import { errorText, unwrap } from './lib/api'
import {
  EMPTY_VIEW,
  allTagsOf,
  baseFilter,
  computeSmartCounts,
  computeTagCounts,
  findFolder,
  groupItems,
  smartFilter,
  sortItems,
  sourceMapOf,
  viewKey
} from './lib/filter'
import { isEditableTarget } from './lib/format'
import { useBookmarkSnapshot } from './hooks/useBookmarkSnapshot'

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
  const [view, setView] = useState<ViewState>(EMPTY_VIEW)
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
  const [undoState, setUndoState] = useState<UndoState>({ available: false, label: null, count: 0 })
  const searchRef = useRef<HTMLInputElement>(null)
  const toastId = useRef(1)
  const manualShots = useRef(new Set<string>())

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

  useEffect(() => {
    if (!settings) return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = (): void => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    if (settings.theme === 'system') {
      media.addEventListener('change', apply)
      return () => media.removeEventListener('change', apply)
    }
    return undefined
  }, [settings])

  useEffect(() => {
    document.title = snapshot ? `书签墙 · ${snapshot.stats.unique} 条收藏` : '书签墙'
  }, [snapshot])



  const folder = useMemo(() => (snapshot ? findFolder(snapshot.folders, view.folderKey) : null), [snapshot, view.folderKey])

  const activeCollection = useMemo(
    () => (snapshot && view.collectionId ? snapshot.collections.find((collection) => collection.id === view.collectionId) ?? null : null),
    [snapshot, view.collectionId]
  )
  const collectionKeys = useMemo(
    () => (activeCollection ? new Set(activeCollection.itemKeys) : view.collectionId ? new Set<string>() : null),
    [activeCollection, view.collectionId]
  )

  const baseItems = useMemo(
    () => (snapshot ? baseFilter(snapshot.items, view, folder, collectionKeys) : []),
    [snapshot, view, folder, collectionKeys]
  )

  const items = useMemo(
    () => (snapshot ? smartFilter(baseItems, view.smart, duplicateKeys, snapshot.health) : []),
    [snapshot, baseItems, view.smart, duplicateKeys]
  )

  const sorted = useMemo(
    () => (snapshot ? sortItems(items, view, snapshot.orders) : []),
    [snapshot, items, view]
  )

  const groups = useMemo(() => groupItems(sorted, view.groupByFolder), [sorted, view.groupByFolder])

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

  const saveSettings = useCallback(
    async (patch: Record<string, unknown>): Promise<void> => {
      try {
        const result = await unwrap(window.api.settings.set(patch))
        setSettings(result.settings)
        for (const [id, state] of Object.entries(result.hotkeys)) {
          if (!state.registered && state.message) {
            notify('warn', `${id === 'main' ? '主窗口' : id === 'quick' ? '快捷面板' : '小组件'}快捷键未生效：${state.message}`)
          }
        }
      } catch (error) {
        notify('error', errorText(error))
      }
    },
    [notify]
  )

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
  const dragEnabled = !view.groupByFolder && !view.query && sorted.length > 0
  const aiConfigured = settings.ai.hasKey || settings.ai.preset === 'ollama'

  return (
    <div className={`app density-${density}`}>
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
      />

      <main className="main">
        <Toolbar
          searchRef={searchRef}
          query={view.query}
          onQuery={(query) => setView((current) => ({ ...current, query }))}
          sort={view.sort}
          onSort={(sort) => setView((current) => ({ ...current, sort }))}
          groupByFolder={view.groupByFolder}
          onGroupByFolder={(groupByFolder) => setView((current) => ({ ...current, groupByFolder }))}
          density={density}
          onDensity={(nextDensity) => void saveSettings({ density: nextDensity })}
          total={sorted.length}
          raw={snapshot.stats.raw}
          unique={snapshot.stats.unique}
          busy={busy}
          healthProgress={healthProgress}
          aiProgress={aiProgress}
          aiConfigured={aiConfigured}
          selectionMode={selectionMode}
          selectedCount={selection.size}
          onToggleSelect={toggleSelectionMode}
          onCreateLocal={() => setLocalModal({ mode: 'create', item: null })}
          onSaveView={() => setSaveViewOpen(true)}
          onRefresh={() => void refresh()}
          onCheck={() => void checkHealth()}
          onAI={() => void runAi()}
          onSettings={() => setSettingsOpen(true)}
        />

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
          hoverPreview={hoverPreview}
          offline={offline}
          selectedKeys={selection}
          selectionMode={selectionMode}
          onOpen={(item) => void openItem(item)}
          onSelect={(item) => setSelectedKey(item.key)}
          onSelectToggle={selectItem}
          onUpdate={(key, patch) => void updateMeta(key, patch)}
          onScreenshot={requestScreenshot}
          onReorder={(keys) => void handleReorder(keys)}
          onResetFilters={resetFilters}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </main>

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
        allTags={allTags}
        onClose={() => setLocalModal(null)}
        onSubmit={submitLocal}
        onDelete={deleteLocal}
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

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
