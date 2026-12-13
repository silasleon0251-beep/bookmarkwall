import { useEffect, useState, type CSSProperties, type JSX } from 'react'
import type { BookmarkItem, Collection, HealthInfo, SourceInfo } from '@shared/types'
import {
  Activity,
  Calendar,
  Copy,
  EyeOff,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Image,
  Link2,
  Loader2,
  Pencil,
  Pin,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import { copyText } from '../lib/api'
import { absoluteDateTime, hueOf, initialOf, relativeTime, shortDomain } from '../lib/format'
import { sourceColor } from '@shared/defaults'
import TagEditor from './TagEditor'

interface DetailDrawerProps {
  item: BookmarkItem
  sourceMap: Map<string, SourceInfo>
  health?: HealthInfo
  shot?: string
  allTags: string[]
  collections: Collection[]
  onClose: () => void
  onOpen: (item: BookmarkItem) => void
  onUpdate: (key: string, patch: Partial<BookmarkItem['local']>) => void
  onScreenshot: (item: BookmarkItem, force?: boolean) => void
  onCheckLink: (key: string) => Promise<void>
  onEditLocal: (item: BookmarkItem) => void
  onDeleteLocal: (localId: string) => void
  onOpenCollections: (item: BookmarkItem) => void
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void
}

const HEALTH_LABEL: Record<string, string> = {
  ok: '正常',
  dead: '已失效',
  unreachable: '无法访问',
  blocked: '被拦截',
  unknown: '未检查'
}

export default function DetailDrawer({
  item,
  sourceMap,
  health,
  shot,
  allTags,
  collections,
  onClose,
  onOpen,
  onUpdate,
  onScreenshot,
  onCheckLink,
  onEditLocal,
  onDeleteLocal,
  onOpenCollections,
  onNotify
}: DetailDrawerProps): JSX.Element {
  const [note, setNote] = useState(item.local.note)
  const [faviconFailed, setFaviconFailed] = useState(false)
  const [coverFailed, setCoverFailed] = useState(false)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    setNote(item.local.note)
  }, [item.key])

  useEffect(() => {
    setFaviconFailed(false)
    setCoverFailed(false)
  }, [item.key, shot])

  useEffect(() => {
    if (note === item.local.note) return
    const timer = setTimeout(() => onUpdate(item.key, { note }), 600)
    return () => clearTimeout(timer)
  }, [note, item.key, item.local.note, onUpdate])

  const coverSrc = shot ?? (item.local.cover ? `media://cover/${encodeURIComponent(item.local.cover)}` : null)
  const showCover = Boolean(coverSrc) && !coverFailed
  const localEntry = item.entries.find((entry) => entry.sourceId === 'local')
  const localId = localEntry?.id.startsWith('local-') ? localEntry.id.slice('local-'.length) : undefined
  const memberOf = collections.filter((collection) => collection.itemKeys.includes(item.key))

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(event) => event.stopPropagation()}>
        <header className="drawer-header">
          <span className="drawer-eyebrow">书签详情</span>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </header>

        <div className="drawer-scroll">
          <div className="drawer-cover">
            {showCover ? (
              <img src={coverSrc ?? ''} alt="" onError={() => setCoverFailed(true)} draggable={false} />
            ) : (
              <div className="drawer-cover-fallback">
                <div className="favicon-badge large" style={{ '--hue': String(hueOf(item.domain)) } as CSSProperties}>
                  <span className="letter-avatar">{initialOf(item.domain)}</span>
                  {!faviconFailed && (
                    <img
                      className="favicon-corner"
                      src={`media://favicon/${encodeURIComponent(item.domain)}`}
                      alt=""
                      onError={() => setFaviconFailed(true)}
                      draggable={false}
                    />
                  )}
                </div>
                <span>{shortDomain(item.domain) || '本地文件'}</span>
              </div>
            )}
            <button
              type="button"
              className="cover-refresh"
              onClick={() => onScreenshot(item, true)}
              title="重新生成网页预览"
            >
              <Image size={14} />
              重新截图
            </button>
          </div>

          <h1 className="drawer-title">{item.title}</h1>
          <button
            type="button"
            className="drawer-url"
            onClick={() => {
              void copyText(item.url)
              onNotify('success', '链接已复制')
            }}
            title="点击复制链接"
          >
            <Link2 size={13} />
            <span>{item.url}</span>
            <Copy size={13} />
          </button>

          <div className="drawer-actions">
            <button type="button" className="primary-button" onClick={() => onOpen(item)}>
              <ExternalLink size={15} />
              用浏览器打开
            </button>
            <button
              type="button"
              className={`ghost-button ${item.local.pinned ? 'on' : ''}`}
              onClick={() => onUpdate(item.key, { pinned: !item.local.pinned })}
            >
              <Pin size={15} />
              {item.local.pinned ? '取消置顶' : '置顶'}
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                void copyText(item.title)
                onNotify('success', '标题已复制')
              }}
            >
              <Copy size={15} />
              复制标题
            </button>
            <button
              type="button"
              className={`ghost-button ${item.local.hidden ? 'on' : ''}`}
              onClick={() => onUpdate(item.key, { hidden: !item.local.hidden })}
            >
              <EyeOff size={15} />
              {item.local.hidden ? '取消隐藏' : '隐藏'}
            </button>
            <button type="button" className="ghost-button" onClick={() => onOpenCollections(item)}>
              <FolderPlus size={15} />
              集合
            </button>
            {localId && (
              <>
                <button type="button" className="ghost-button" onClick={() => onEditLocal(item)}>
                  <Pencil size={15} />
                  编辑本地
                </button>
                <button
                  type="button"
                  className="ghost-button danger-ghost"
                  onClick={() => {
                    if (!window.confirm('删除这条本地书签？浏览器中同一链接仍会保留。')) return
                    onDeleteLocal(localId)
                  }}
                >
                  <Trash2 size={15} />
                  删除本地
                </button>
              </>
            )}
          </div>

          {memberOf.length > 0 && (
            <section className="drawer-section">
              <h3>所属集合</h3>
              <div className="collection-membership">
                {memberOf.map((collection) => (
                  <span key={collection.id} className="mini-tag">
                    {collection.name}
                  </span>
                ))}
              </div>
            </section>
          )}

          <section className="drawer-section">
            <h3>标签</h3>
            <TagEditor
              tags={item.local.tags}
              suggestions={allTags}
              onChange={(tags) => onUpdate(item.key, { tags })}
            />
          </section>

          <section className="drawer-section">
            <h3>备注</h3>
            <textarea
              className="note-input"
              value={note}
              placeholder="给这条收藏写点备注，自动保存…"
              maxLength={20000}
              onChange={(event) => setNote(event.target.value)}
              onBlur={() => {
                if (note !== item.local.note) onUpdate(item.key, { note })
              }}
            />
          </section>

          {item.local.ai && (
            <section className="drawer-section ai-section">
              <h3>
                <Sparkles size={14} />
                AI {item.local.ai.applied ? '分类' : '建议'}
              </h3>
              <div className="ai-category">{item.local.ai.category}</div>
              {item.local.ai.tags.length > 0 && (
                <div className="ai-tags">
                  {item.local.ai.tags.map((tag) => (
                    <span key={tag} className="mini-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {item.local.ai.summary && <p className="ai-summary">{item.local.ai.summary}</p>}
            </section>
          )}

          <section className="drawer-section">
            <h3>来源与位置</h3>
            <ul className="meta-list">
              {item.entries.map((entry) => {
                const source = sourceMap.get(entry.sourceId)
                return (
                  <li key={`${entry.sourceId}-${entry.id}-${entry.folderPath.join('/')}`}>
                    <span
                      className="source-dot"
                      style={{ background: source ? sourceColor(source.browser) : '#94a3b8' }}
                    />
                    <span className="meta-main">{source?.label ?? entry.sourceLabel}</span>
                    <span className="meta-sub">
                      <FolderOpen size={12} />
                      {entry.folderPath.join(' / ')}
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="drawer-section">
            <h3>链接状态</h3>
            <div className="health-row">
              <span className={`status-pill ${health?.status ?? 'unknown'}`}>
                {HEALTH_LABEL[health?.status ?? 'unknown']}
                {health?.httpStatus ? ` · HTTP ${health.httpStatus}` : ''}
              </span>
              <span className="muted">{health ? `检查于 ${relativeTime(health.checkedAt)}` : '尚未检查'}</span>
              <button
                type="button"
                className="ghost-button small"
                disabled={checking}
                onClick={async () => {
                  setChecking(true)
                  try {
                    await onCheckLink(item.key)
                  } finally {
                    setChecking(false)
                  }
                }}
              >
                {checking ? <Loader2 size={14} className="spin" /> : <Activity size={14} />}
                检查
              </button>
            </div>
          </section>

          <section className="drawer-section">
            <h3>时间</h3>
            <ul className="time-list">
              <li>
                <Calendar size={13} />
                添加于 {absoluteDateTime(item.addedAt)}
              </li>
              <li>
                <Calendar size={13} />
                最近打开 {item.local.lastOpenedAt ? relativeTime(item.local.lastOpenedAt) : '从未'}
              </li>
              <li>
                <Calendar size={13} />
                打开次数 {item.local.openCount}
              </li>
              {item.lastUsedAt && (
                <li>
                  <Calendar size={13} />
                  浏览器最近使用 {relativeTime(item.lastUsedAt)}
                </li>
              )}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  )
}
