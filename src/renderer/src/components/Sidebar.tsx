import type { ComponentType, JSX, MouseEvent as ReactMouseEvent } from 'react'
import type { BookmarkItem, Collection, SavedView, SmartView, Snapshot, SourceInfo, ViewState } from '@shared/types'
import {
  AlertTriangle,
  Clock,
  Copy,
  EyeOff,
  Flame,
  FolderTree,
  History,
  LayoutGrid,
  Pin,
  Plus,
  Settings,
  Sparkles,
  Tag,
  Trash2,
  BookmarkCheck,
  Pencil
} from 'lucide-react'
import { flattenFolders } from '../lib/filter'
import { sourceColor } from '@shared/defaults'
import { formatNumber } from '../lib/format'

const SMART_ICONS: Record<SmartView, ComponentType<{ size?: number; className?: string }>> = {
  all: LayoutGrid,
  'recent-added': Clock,
  'recent-opened': History,
  frequent: Flame,
  untagged: Tag,
  pinned: Pin,
  'ai-suggested': Sparkles,
  duplicates: Copy,
  broken: AlertTriangle,
  hidden: EyeOff
}

const SMART_LABELS: Record<SmartView, string> = {
  all: '全部收藏',
  'recent-added': '最近添加',
  'recent-opened': '最近打开',
  frequent: '常用',
  untagged: '未分类',
  pinned: '已置顶',
  'ai-suggested': 'AI 建议',
  duplicates: '可能重复',
  broken: '失效链接',
  hidden: '已隐藏'
}

interface SidebarProps {
  snapshot: Snapshot
  view: ViewState
  smartCounts: Record<SmartView, number>
  tagCounts: Array<{ tag: string; count: number }>
  allItems: BookmarkItem[]
  onView: (patch: Partial<ViewState>) => void
  onToggleSource: (id: string) => void
  onOpenSettings: () => void
  onCreateCollection: () => void
  onRenameCollection: (collection: Collection) => void
  onDeleteCollection: (collection: Collection) => void
  onDeleteSavedView: (saved: SavedView) => void
  onManageTags: () => void
  onTagContext?: (tag: string, event: ReactMouseEvent) => void
  onFolderContext?: (folderKey: string, event: ReactMouseEvent) => void
}

function SourceRow({
  source,
  active,
  onToggle
}: {
  source: SourceInfo
  active: boolean
  onToggle: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      className={`side-row source-row ${active ? 'active' : ''} ${source.enabled ? '' : 'off'}`}
      onClick={onToggle}
      title={`${source.filePath}\n点击${source.enabled ? '关闭' : '开启'}该来源`}
    >
      <span className="source-dot" style={{ background: sourceColor(source.browser) }} />
      <span className="side-row-label">
        {source.label}
        {!source.enabled && source.count > 0 && <span className="mini-badge muted">已关闭</span>}
        {source.error && <span className="mini-badge danger">读取失败</span>}
      </span>
      <span className="side-row-count">{formatNumber(source.count)}</span>
    </button>
  )
}

export default function Sidebar({
  snapshot,
  view,
  smartCounts,
  tagCounts,
  allItems,
  onView,
  onToggleSource,
  onOpenSettings,
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
  onDeleteSavedView,
  onManageTags,
  onTagContext,
  onFolderContext
}: SidebarProps): JSX.Element {
  const folders = flattenFolders(snapshot.folders)
  const tags = tagCounts.slice(0, 24)
  const enabledSources = snapshot.sources.filter((source) => source.enabled)
  const total = formatNumber(snapshot.stats.unique)
  const visibleKeys = new Set(snapshot.items.filter((item) => !item.local.hidden).map((item) => item.key))

  const clearCollection = { collectionId: null }

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">墙</div>
        <div className="brand-text">
          <strong>书签墙</strong>
          <span>
            {total} 条收藏 · {enabledSources.length} 个来源
          </span>
        </div>
      </div>

      <div className="side-scroll">
        <section className="side-section">
          <div className="side-title">智能视图</div>
          {(Object.keys(SMART_LABELS) as SmartView[]).map((id) => {
            const Icon = SMART_ICONS[id]
            return (
              <button
                key={id}
                type="button"
                className={`side-row ${view.smart === id && !view.collectionId ? 'active' : ''}`}
                onClick={() => onView({ smart: id, ...clearCollection })}
              >
                <Icon size={15} className="side-icon" />
                <span className="side-row-label">{SMART_LABELS[id]}</span>
                <span className="side-row-count">{formatNumber(smartCounts[id] ?? 0)}</span>
              </button>
            )
          })}
        </section>

        <section className="side-section">
          <div className="side-title">
            集合
            <button type="button" className="link-button" onClick={onCreateCollection}>
              <Plus size={12} />
              新建
            </button>
          </div>
          {snapshot.collections.map((collection) => (
            <div
              key={collection.id}
              className={`side-row collection-row ${view.collectionId === collection.id ? 'active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => onView({ collectionId: collection.id, smart: 'all', folderKey: null, tag: null })}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onView({ collectionId: collection.id, smart: 'all', folderKey: null, tag: null })
              }}
            >
              <BookmarkCheck size={15} className="side-icon" />
              <span className="side-row-label">{collection.name}</span>
              <span className="side-row-count">
                {collection.itemKeys.filter((key) => visibleKeys.has(key)).length}
              </span>
              <span className="row-actions">
                <button
                  type="button"
                  className="row-action"
                  title="重命名"
                  onClick={(event) => {
                    event.stopPropagation()
                    onRenameCollection(collection)
                  }}
                >
                  <Pencil size={11} />
                </button>
                <button
                  type="button"
                  className="row-action"
                  title="删除集合"
                  onClick={(event) => {
                    event.stopPropagation()
                    onDeleteCollection(collection)
                  }}
                >
                  <Trash2 size={11} />
                </button>
              </span>
            </div>
          ))}
          {snapshot.collections.length === 0 && <div className="side-empty">把收藏整理成自己的集合</div>}
        </section>

        {snapshot.savedViews.length > 0 && (
          <section className="side-section">
            <div className="side-title">已保存视图</div>
            {snapshot.savedViews.map((saved) => (
              <div
                key={saved.id}
                className="side-row"
                role="button"
                tabIndex={0}
                onClick={() => onView(saved.view)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onView(saved.view)
                }}
              >
                <BookmarkCheck size={15} className="side-icon" />
                <span className="side-row-label">{saved.name}</span>
                <span className="row-actions">
                  <button
                    type="button"
                    className="row-action"
                    title="删除视图"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDeleteSavedView(saved)
                    }}
                  >
                    <Trash2 size={11} />
                  </button>
                </span>
              </div>
            ))}
          </section>
        )}

        <section className="side-section">
          <div className="side-title">来源</div>
          <button
            type="button"
            className={`side-row ${view.sourceIds.length === 0 ? 'active' : ''}`}
            onClick={() => onView({ sourceIds: [], ...clearCollection })}
          >
            <span className="source-dot all" />
            <span className="side-row-label">全部来源</span>
            <span className="side-row-count">{formatNumber(allItems.length)}</span>
          </button>
          {snapshot.sources.map((source) => (
            <SourceRow
              key={source.id}
              source={source}
              active={view.sourceIds.includes(source.id)}
              onToggle={() => onToggleSource(source.id)}
            />
          ))}
        </section>

        {folders.length > 0 && (
          <section className="side-section">
            <div className="side-title">
              文件夹
              <button
                type="button"
                className="link-button"
                onClick={() => onView({ folderKey: null, ...clearCollection })}
                disabled={!view.folderKey}
              >
                全部
              </button>
            </div>
            <button
              type="button"
              className={`side-row ${view.folderKey === null ? 'active' : ''}`}
              onClick={() => onView({ folderKey: null, ...clearCollection })}
            >
              <FolderTree size={15} className="side-icon" />
              <span className="side-row-label">所有文件夹</span>
              <span className="side-row-count">{formatNumber(allItems.length)}</span>
            </button>
            {folders.map((folder) => (
              <button
                key={folder.key}
                type="button"
                className={`side-row folder-row ${view.folderKey === folder.key ? 'active' : ''}`}
                style={{ paddingLeft: `${10 + Math.max(0, folder.path.length - 1) * 12}px` }}
                onClick={() => onView({ folderKey: folder.key, collectionId: null })}
                onContextMenu={(event) => {
                  if (!onFolderContext) return
                  event.preventDefault()
                  onFolderContext(folder.key, event)
                }}
                title={`${folder.sourceLabel} / ${folder.path.join(' / ')}`}
              >
                <span className="folder-bullet" />
                <span className="side-row-label">{folder.name}</span>
                <span className="side-row-count">{formatNumber(folder.count)}</span>
              </button>
            ))}
          </section>
        )}

        {tags.length > 0 && (
          <section className="side-section">
            <div className="side-title">
              标签
              <button type="button" className="link-button" onClick={onManageTags}>
                管理
              </button>
            </div>
            <div className="tag-cloud">
              {tags.map((entry) => (
                <button
                  key={entry.tag}
                  type="button"
                  className={`tag-chip ${view.tag === entry.tag ? 'active' : ''}`}
                  onClick={() => onView({ tag: view.tag === entry.tag ? null : entry.tag, collectionId: null })}
                  onContextMenu={(event) => {
                    if (!onTagContext) return
                    event.preventDefault()
                    onTagContext(entry.tag, event)
                  }}
                  title={`${entry.tag} · ${entry.count} 条`}
                >
                  {entry.tag}
                  <span>{entry.count}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      <div className="sidebar-footer">
        <span className="update-time">
          更新于{' '}
          {new Date(snapshot.generatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
        </span>
        <button type="button" className="icon-button" onClick={onOpenSettings} title="设置">
          <Settings size={16} />
        </button>
      </div>
    </aside>
  )
}
