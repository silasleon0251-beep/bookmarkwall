import { useEffect, useMemo, useState, type JSX } from 'react'
import type { BookmarkItem } from '@shared/types'
import { ExternalLink, Maximize2, Pin, Search, X } from 'lucide-react'
import { useBookmarkSnapshot } from './hooks/useBookmarkSnapshot'
import { useDocumentTheme } from './hooks/useDocumentTheme'
import { errorText, unwrap } from './lib/api'
import { initialOf, shortDomain } from './lib/format'

function WidgetIcon({ item }: { item: BookmarkItem }): JSX.Element {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="widget-letter">{initialOf(item.domain)}</span>
  return (
    <img
      src={`media://favicon/${encodeURIComponent(item.domain)}`}
      alt=""
      onError={() => setFailed(true)}
    />
  )
}

function timeValue(iso: string | null): number {
  if (!iso) return 0
  const value = Date.parse(iso)
  return Number.isFinite(value) ? value : 0
}

export default function WidgetApp(): JSX.Element {
  const { snapshot, settings, loading, error } = useBookmarkSnapshot()
  useDocumentTheme(settings)
  const [message, setMessage] = useState<string | null>(null)
  const fallbackToRecent = useMemo(() => {
    if (!snapshot || (settings?.widget.mode ?? 'pinned') !== 'pinned') return false
    return !snapshot.items.some((item) => !item.local.hidden && item.local.pinned)
  }, [snapshot, settings?.widget.mode])

  const visible = useMemo(() => {
    if (!snapshot) return []
    const mode = settings?.widget.mode ?? 'pinned'
    const base = snapshot.items.filter((item) => !item.local.hidden)
    const pinned = base.filter((item) => item.local.pinned)
    const source = mode === 'pinned' && pinned.length > 0 ? pinned : base
    return [...source]
      .sort((a, b) => {
        if (a.local.pinned !== b.local.pinned) return a.local.pinned ? -1 : 1
        const opened = timeValue(b.local.lastOpenedAt) - timeValue(a.local.lastOpenedAt)
        if (opened !== 0) return opened
        const count = b.local.openCount - a.local.openCount
        if (count !== 0) return count
        return timeValue(b.addedAt) - timeValue(a.addedAt)
      })
      .slice(0, 8)
  }, [snapshot, settings?.widget.mode])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') void unwrap(window.api.windows.hideWidget()).catch(() => undefined)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const openItem = async (item: BookmarkItem): Promise<void> => {
    try {
      await unwrap(window.api.open.url(item.url, item.key))
    } catch (reason) {
      setMessage(errorText(reason))
    }
  }

  const pinned = settings?.widget.alwaysOnTop ?? true

  return (
    <div className="widget-app">
      <header className="widget-header">
        <span className="widget-drag">
          <span className="widget-brand-dot" />
          书签墙
        </span>
        <span className="widget-actions">
          <button type="button" title="快速搜索" onClick={() => void unwrap(window.api.windows.openQuick())}>
            <Search size={14} />
          </button>
          <button
            type="button"
            title={pinned ? '取消置顶' : '窗口置顶'}
            className={pinned ? 'on' : ''}
            onClick={() => void unwrap(window.api.windows.setWidgetAlwaysOnTop(!pinned)).catch(() => undefined)}
          >
            <Pin size={14} />
          </button>
          <button type="button" title="打开主窗口" onClick={() => void unwrap(window.api.windows.openMain())}>
            <Maximize2 size={14} />
          </button>
          <button type="button" title="关闭小组件" onClick={() => void unwrap(window.api.windows.hideWidget())}>
            <X size={14} />
          </button>
        </span>
      </header>

      <div className="widget-body">
        {loading && <div className="widget-hint">读取中…</div>}
        {error && <div className="widget-hint error">{error}</div>}
        {!loading && !error && visible.length === 0 && (
          <div className="widget-empty">
            还没有置顶收藏
            <button type="button" onClick={() => void unwrap(window.api.windows.openMain())}>
              去添加
            </button>
          </div>
        )}
        <div className="widget-list">
          {visible.map((item) => (
            <button key={item.key} type="button" className="widget-item" onClick={() => void openItem(item)}>
              <span className="widget-icon">
                <WidgetIcon item={item} />
              </span>
              <span className="widget-item-main">
                <strong>{item.title}</strong>
                <span>{shortDomain(item.domain)}</span>
              </span>
              {item.local.pinned && <Pin size={11} className="widget-pin" />}
              <ExternalLink size={11} className="widget-open" />
            </button>
          ))}
        </div>
      </div>

      <footer className="widget-footer">
        <span>{settings?.widget.mode === 'recent' || fallbackToRecent ? '最近使用' : '置顶收藏'}</span>
        <span>{visible.length}/8</span>
      </footer>
      {message && <div className="widget-message">{message}</div>}
    </div>
  )
}
