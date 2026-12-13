import type { JSX, RefObject } from 'react'
import type { AiProgressEvent, Density, HealthProgressEvent, SortKey } from '@shared/types'
import {
  Activity,
  BookmarkPlus,
  CheckSquare,
  FolderTree,
  LayoutGrid,
  ListFilter,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  X
} from 'lucide-react'
import { formatNumber } from '../lib/format'

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'default', label: '默认顺序' },
  { value: 'recent-added', label: '最近添加' },
  { value: 'recent-opened', label: '最近打开' },
  { value: 'frequent', label: '打开次数' },
  { value: 'title', label: '标题' },
  { value: 'custom', label: '自定义排序' }
]

interface ToolbarProps {
  searchRef: RefObject<HTMLInputElement | null>
  query: string
  onQuery: (query: string) => void
  sort: SortKey
  onSort: (sort: SortKey) => void
  groupByFolder: boolean
  onGroupByFolder: (value: boolean) => void
  density: Density
  onDensity: (value: Density) => void
  total: number
  raw: number
  unique: number
  busy: { scan: boolean; health: boolean; ai: boolean }
  healthProgress: HealthProgressEvent | null
  aiProgress: AiProgressEvent | null
  aiConfigured: boolean
  selectionMode: boolean
  selectedCount: number
  onToggleSelect: () => void
  onCreateLocal: () => void
  onSaveView: () => void
  onRefresh: () => void
  onCheck: () => void
  onAI: () => void
  onSettings: () => void
}

export default function Toolbar({
  searchRef,
  query,
  onQuery,
  sort,
  onSort,
  groupByFolder,
  onGroupByFolder,
  density,
  onDensity,
  total,
  raw,
  unique,
  busy,
  healthProgress,
  aiProgress,
  aiConfigured,
  selectionMode,
  selectedCount,
  onToggleSelect,
  onCreateLocal,
  onSaveView,
  onRefresh,
  onCheck,
  onAI,
  onSettings
}: ToolbarProps): JSX.Element {
  const progress = healthProgress && !healthProgress.finished ? healthProgress : aiProgress && !aiProgress.finished ? aiProgress : null

  return (
    <header className="toolbar">
      <div className="search-box">
        <Search size={17} className="search-icon" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          placeholder="搜索标题、网址、域名、标签、备注…"
          onChange={(event) => onQuery(event.target.value)}
          aria-label="搜索书签"
        />
        {query ? (
          <button type="button" className="search-clear" onClick={() => onQuery('')} title="清空搜索">
            <X size={15} />
          </button>
        ) : (
          <kbd className="search-kbd">/</kbd>
        )}
      </div>

      <div className="toolbar-meta">
        <span>
          显示 <strong>{formatNumber(total)}</strong> 条
        </span>
        <span className="muted">去重前 {formatNumber(raw)} · 合并 {formatNumber(unique)}</span>
      </div>

      <div className="toolbar-actions">
        <button type="button" className="primary-button small new-bookmark" onClick={onCreateLocal} title="新建本地书签">
          <Plus size={15} />
          新建
        </button>

        <button
          type="button"
          className={`toolbar-button ${selectionMode ? 'on' : ''}`}
          onClick={onToggleSelect}
          title={selectionMode ? '退出多选' : '多选'}
        >
          <CheckSquare size={16} />
          {selectedCount > 0 && <span className="toolbar-badge">{selectedCount}</span>}
        </button>

        <button type="button" className="toolbar-button" onClick={onSaveView} title="保存当前视图">
          <BookmarkPlus size={16} />
        </button>

        <label className="select-wrap" title="排序">
          <ListFilter size={15} />
          <select value={sort} onChange={(event) => onSort(event.target.value as SortKey)} aria-label="排序方式">
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className={`toolbar-button ${groupByFolder ? 'on' : ''}`}
          onClick={() => onGroupByFolder(!groupByFolder)}
          title="按文件夹分组"
        >
          <FolderTree size={16} />
        </button>

        <button
          type="button"
          className={`toolbar-button ${density === 'compact' ? 'on' : ''}`}
          onClick={() => onDensity(density === 'compact' ? 'comfortable' : 'compact')}
          title={density === 'compact' ? '切换舒适视图' : '切换紧凑视图'}
        >
          <LayoutGrid size={16} />
        </button>

        <button type="button" className="toolbar-button" onClick={onRefresh} title="重新扫描书签" disabled={busy.scan}>
          {busy.scan ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
        </button>

        <button
          type="button"
          className={`toolbar-button ${busy.health ? 'on' : ''}`}
          onClick={onCheck}
          title="检查失效链接"
          disabled={busy.health}
        >
          {busy.health ? <Loader2 size={16} className="spin" /> : <Activity size={16} />}
        </button>

        <button
          type="button"
          className={`toolbar-button ai ${busy.ai ? 'on' : ''}`}
          onClick={onAI}
          title={aiConfigured ? 'AI 分类与摘要' : '先配置 AI 服务'}
        >
          {busy.ai ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
        </button>

        <button type="button" className="toolbar-button" onClick={onSettings} title="设置">
          <Settings size={16} />
        </button>
      </div>

      {progress && (
        <div className="progress-strip">
          <div
            className="progress-fill"
            style={{ width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
          />
          <span>
            {healthProgress && !healthProgress.finished
              ? `检查失效链接 ${healthProgress.done}/${healthProgress.total}`
              : `AI 分析 ${aiProgress?.done ?? 0}/${aiProgress?.total ?? 0}`}
          </span>
        </div>
      )}
    </header>
  )
}
