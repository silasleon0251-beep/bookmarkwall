import { useEffect, useRef, useState, type CSSProperties, type JSX, type MouseEvent as ReactMouseEvent } from 'react'
import type { BookmarkItem, Density, HealthInfo, SourceInfo } from '@shared/types'
import { useSortable } from '@dnd-kit/sortable'
import { AlertTriangle, Ellipsis, ExternalLink, GripVertical, Image, Info, Loader2, Pin, Sparkles } from 'lucide-react'
import { hueOf, initialOf, shortDomain } from '../lib/format'
import { sourceColor } from '@shared/defaults'

interface BookmarkCardProps {
  item: BookmarkItem
  shot?: string
  shotStatus?: 'queued' | 'failed'
  sourceMap: Map<string, SourceInfo>
  health?: HealthInfo
  density: Density
  dragEnabled: boolean
  hoverPreview: boolean
  offline: boolean
  selected: boolean
  selectionMode: boolean
  onOpen: (item: BookmarkItem) => void
  onSelect: (item: BookmarkItem) => void
  onSelectToggle: (item: BookmarkItem, event: ReactMouseEvent) => void
  onUpdate: (key: string, patch: Partial<BookmarkItem['local']>) => void
  onScreenshot: (item: BookmarkItem, force?: boolean) => void
  onContextMenu: (item: BookmarkItem, event: ReactMouseEvent) => void
  onTagContext: (tag: string, item: BookmarkItem, event: ReactMouseEvent) => void
}

type CardStyle = CSSProperties & { '--hue': string }

export default function BookmarkCard({
  item,
  shot,
  shotStatus,
  sourceMap,
  health,
  density,
  dragEnabled,
  hoverPreview,
  offline,
  selected,
  selectionMode,
  onOpen,
  onSelect,
  onSelectToggle,
  onUpdate,
  onScreenshot,
  onContextMenu,
  onTagContext
}: BookmarkCardProps): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.key,
    disabled: !dragEnabled
  })
  const [faviconFailed, setFaviconFailed] = useState(false)
  const [coverFailed, setCoverFailed] = useState(false)
  const [hovering, setHovering] = useState(false)
  const requested = useRef(false)

  useEffect(() => {
    setFaviconFailed(false)
    setCoverFailed(false)
    requested.current = false
  }, [item.key, item.domain, shot, item.local.cover])

  useEffect(() => {
    if (!hovering || !hoverPreview || shot || shotStatus || requested.current || offline) return
    if (!/^https?:/i.test(item.url)) return
    const timer = setTimeout(() => {
      requested.current = true
      onScreenshot(item)
    }, 1200)
    return () => clearTimeout(timer)
  }, [hovering, hoverPreview, shot, shotStatus, offline, item, onScreenshot])

  const sources = item.sourceIds
    .map((id) => sourceMap.get(id))
    .filter((source): source is SourceInfo => Boolean(source))
  const primary = item.entries[0]
  const folder = primary ? primary.folderPath.join(' / ') : ''
  const hue = hueOf(item.domain || item.key)
  const style: CardStyle = {
    '--hue': String(hue),
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0) scaleX(${transform.scaleX}) scaleY(${transform.scaleY})`
      : undefined,
    transition
  }

  const coverSrc = shot ?? (item.local.cover ? `media://cover/${encodeURIComponent(item.local.cover)}` : null)
  const showCover = Boolean(coverSrc) && !coverFailed
  const customIcon = item.local.icon && item.entries.some((entry) => entry.sourceId === 'local')
    ? `media://icon/${encodeURIComponent(item.local.icon)}`
    : null
  const healthTone =
    health?.status === 'dead' ? 'dead' : health?.status === 'unreachable' ? 'warn' : health?.status === 'blocked' ? 'blocked' : ''

  return (
    <article
      ref={setNodeRef}
      style={style}
      data-card-key={item.key}
      className={`bookmark-card ${density} ${isDragging ? 'dragging' : ''} ${selected ? 'selected' : ''} ${item.local.hidden ? 'hidden-card' : ''}`}
      aria-selected={selected}
      onClick={(event) => {
        if (isDragging) return
        if (selectionMode || event.ctrlKey || event.metaKey || event.shiftKey) {
          onSelectToggle(item, event)
        } else {
          onOpen(item)
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onContextMenu(item, event)
      }}
      {...attributes}
      {...(dragEnabled ? listeners : {})}
      aria-disabled={undefined}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      aria-label={`${item.title}，${item.domain}`}
    >
      <div className="card-cover">
        {showCover ? (
          <img
            className="cover-image"
            src={coverSrc ?? ''}
            alt=""
            loading="lazy"
            draggable={false}
            onError={() => setCoverFailed(true)}
          />
        ) : (
          <div className="cover-fallback">
            <div className="favicon-badge">
              <span className="letter-avatar">{initialOf(item.domain)}</span>
              {customIcon ? (
                <img
                  className="favicon-corner custom-icon"
                  src={customIcon}
                  alt=""
                  loading="lazy"
                  draggable={false}
                />
              ) : (
                !faviconFailed && (
                  <img
                    className="favicon-corner"
                    src={`media://favicon/${encodeURIComponent(item.domain)}`}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    onError={() => setFaviconFailed(true)}
                  />
                )
              )}
            </div>
            <span className="cover-domain">{shortDomain(item.domain) || '本地文件'}</span>
          </div>
        )}

        <div className="cover-shade" />

        <div className="card-select">
          <input
            type="checkbox"
            checked={selected}
            aria-label={`选择 ${item.title}`}
            onChange={() => undefined}
            onClick={(event) => {
              event.stopPropagation()
              onSelectToggle(item, event as unknown as ReactMouseEvent)
            }}
          />
        </div>

        <div className="card-top-actions">
          {dragEnabled && (
            <span className="card-action drag-handle" title="拖动卡片" aria-hidden="true">
              <GripVertical size={14} />
            </span>
          )}
          <button
            type="button"
            className={`card-action ${item.local.pinned ? 'on' : ''}`}
            title={item.local.pinned ? '取消置顶' : '置顶'}
            onClick={(event) => {
              event.stopPropagation()
              onUpdate(item.key, { pinned: !item.local.pinned })
            }}
          >
            <Pin size={14} />
          </button>
          <button
            type="button"
            className="card-action"
            title="详情与标签"
            onClick={(event) => {
              event.stopPropagation()
              onSelect(item)
            }}
          >
            <Info size={14} />
          </button>
          <button
            type="button"
            className="card-action"
            title="用默认浏览器打开"
            onClick={(event) => {
              event.stopPropagation()
              onOpen(item)
            }}
          >
            <ExternalLink size={14} />
          </button>
        </div>

        {item.local.ai && (
          <span className={`ai-badge ${item.local.ai.applied ? 'applied' : ''}`} title={item.local.ai.summary || item.local.ai.category}>
            <Sparkles size={11} />
            {item.local.ai.applied ? item.local.ai.category : 'AI 建议'}
          </span>
        )}

        {shotStatus === 'queued' && (
          <div className="cover-status">
            <Loader2 size={18} className="spin" />
            <span>生成预览…</span>
          </div>
        )}
        {shotStatus === 'failed' && (
          <button
            type="button"
            className="cover-status as-button"
            onClick={(event) => {
              event.stopPropagation()
              onScreenshot(item, true)
            }}
          >
            <Image size={16} />
            <span>预览失败，重试</span>
          </button>
        )}
        {!shot && !shotStatus && hovering && !offline && /^https?:/i.test(item.url) && (
          <button
            type="button"
            className="cover-preview-button"
            onClick={(event) => {
              event.stopPropagation()
              onScreenshot(item, true)
            }}
          >
            <Image size={14} />
            生成预览
          </button>
        )}

        {health && healthTone && (
          <span className={`health-dot ${healthTone}`} title={`链接状态：${health.status}${health.httpStatus ? ` (${health.httpStatus})` : ''}`}>
            <AlertTriangle size={11} />
          </span>
        )}
      </div>

      {selectionMode && (
        <label className="compact-card-select" onClick={(event) => event.stopPropagation()}>
          <input type="checkbox" checked={selected} aria-label={`选择 ${item.title}`}
            onChange={() => undefined} onClick={(event) => onSelectToggle(item, event)} />
        </label>
      )}
      <div className="card-identity" aria-hidden="true">
        <span>{initialOf(item.domain || item.title)}</span>
        {(customIcon || !faviconFailed) && (
          <img src={customIcon || `media://favicon/${encodeURIComponent(item.domain)}`}
            alt="" loading="lazy" draggable={false} onError={() => setFaviconFailed(true)} />
        )}
      </div>
      <button type="button" className="card-action card-menu" aria-label={`整理 ${item.title}`}
        title="整理书签" onClick={(event) => {
          event.stopPropagation()
          onContextMenu(item, event)
        }}>
        <Ellipsis size={16} aria-hidden="true" />
      </button>
      <div className="card-body">
        <h3 className="card-title" title={item.title}>
          {item.title}
        </h3>
        <div className="card-meta">
          <span className="card-domain" title={item.url}>
            {shortDomain(item.domain) || item.url}
          </span>
          {folder && <span className="card-folder" title={folder}>{folder}</span>}
        </div>

        <div className="card-foot">
          <div className="source-dots" title={sources.map((source) => source.label).join('、')}>
            {sources.slice(0, 3).map((source) => (
              <span
                key={source.id}
                className="source-dot"
                style={{ background: sourceColor(source.browser) }}
                title={source.label}
              />
            ))}
            {sources.length > 3 && <span className="source-more">+{sources.length - 3}</span>}
            {sources.some((source) => source.browser === 'local') && <span className="local-badge">本地</span>}
          </div>

          <div className="card-tags">
            {item.local.tags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="mini-tag"
                onContextMenu={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  onTagContext(tag, item, event)
                }}
              >
                {tag}
              </span>
            ))}
            {item.local.tags.length > 2 && <span className="mini-tag">+{item.local.tags.length - 2}</span>}
          </div>

          {item.local.pinned && <Pin size={12} className="card-pin" />}
        </div>
      </div>
    </article>
  )
}
