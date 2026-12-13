import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type {
  AiProgressEvent,
  AiSuggestion,
  BookmarkItem,
  HealthProgressEvent,
  SettingsView,
  Snapshot,
  ViewState
} from '@shared/types'
import Sidebar from './components/Sidebar'
import Toolbar from './components/Toolbar'
import CardGrid from './components/CardGrid'
import DetailDrawer from './components/DetailDrawer'
import SettingsModal from './components/SettingsModal'
import AiReview from './components/AiReview'
import Toasts, { type ToastItem } from './components/Toasts'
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

export default function App(): JSX.Element {
  const [settings, setSettings] = useState<SettingsView['settings'] | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [view, setView] = useState<ViewState>(EMPTY_VIEW)
  const [loading, setLoading] = useState(true)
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
  const [loadError, setLoadError] = useState<string | null>(null)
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

  const reload = useCallback(async (): Promise<void> => {
    try {
      const [nextSettings, nextSnapshot] = await Promise.all([
        unwrap(window.api.settings.get()),
        unwrap(window.api.bookmarks.get())
      ])
      setSettings(nextSettings)
      setSnapshot(nextSnapshot)
      setShotMap(nextSnapshot.shots)
    } catch (error) {
      notify('error', `重新加载失败：${errorText(error)}`)
    }
  }, [notify])

  useEffect(() => {
    let alive = true
    Promise.all([unwrap(window.api.settings.get()), unwrap(window.api.bookmarks.get())])
      .then(([nextSettings, nextSnapshot]) => {
        if (!alive) return
        setSettings(nextSettings)
        setSnapshot(nextSnapshot)
        setShotMap(nextSnapshot.shots)
      })
      .catch((error) => {
        if (!alive) return
        const message = `初始化失败：${errorText(error)}`
        setLoadError(message)
        notify('error', message)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [notify])

  useEffect(() => {
    const offSnapshot = window.api.events.onBookmarksChanged((nextSnapshot) => {
      setSnapshot(nextSnapshot)
      setShotMap(nextSnapshot.shots)
    })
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
      offSnapshot()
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

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === '/' && !isEditableTarget(event.target)) {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      } else if (event.key === 'Escape') {
        if (aiOpen) {
          setAiOpen(false)
        } else if (settingsOpen) {
          setSettingsOpen(false)
        } else if (selectedKey) {
          setSelectedKey(null)
        } else if (view.query) {
          setView((current) => ({ ...current, query: '' }))
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        setSettingsOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [aiOpen, settingsOpen, selectedKey, view.query])

  const folder = useMemo(() => (snapshot ? findFolder(snapshot.folders, view.folderKey) : null), [snapshot, view.folderKey])

  const baseItems = useMemo(() => (snapshot ? baseFilter(snapshot.items, view, folder) : []), [snapshot, view, folder])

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
        : [...current.sourceIds, id]
    }))
  }, [])

  const saveSettings = useCallback(
    async (patch: Record<string, unknown>): Promise<void> => {
      try {
        const result = await unwrap(window.api.settings.set(patch))
        setSettings(result.settings)
        if (result.hotkey && !result.hotkey.registered && result.hotkey.message) {
          notify('warn', `快捷键未生效：${result.hotkey.message}`)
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
          onRefresh={() => void refresh()}
          onCheck={() => void checkHealth()}
          onAI={() => void runAi()}
          onSettings={() => setSettingsOpen(true)}
        />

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
          onOpen={(item) => void openItem(item)}
          onSelect={(item) => setSelectedKey(item.key)}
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
          onClose={() => setSelectedKey(null)}
          onOpen={(item) => void openItem(item)}
          onUpdate={(key, patch) => void updateMeta(key, patch)}
          onScreenshot={requestScreenshot}
          onCheckLink={checkOne}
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

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
