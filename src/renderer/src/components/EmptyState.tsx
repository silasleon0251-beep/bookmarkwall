import type { JSX } from 'react'
import { Inbox, RotateCcw, Settings } from 'lucide-react'

interface EmptyStateProps {
  onResetFilters: () => void
  onOpenSettings: () => void
}

export default function EmptyState({ onResetFilters, onOpenSettings }: EmptyStateProps): JSX.Element {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Inbox size={34} />
      </div>
      <h2>这里还没有书签</h2>
      <p>当前筛选下没有结果。可以清空筛选，或到设置里检查浏览器书签路径。</p>
      <div className="empty-actions">
        <button type="button" className="primary-button" onClick={onResetFilters}>
          <RotateCcw size={15} />
          清空筛选
        </button>
        <button type="button" className="ghost-button" onClick={onOpenSettings}>
          <Settings size={15} />
          检查数据源
        </button>
      </div>
    </div>
  )
}
