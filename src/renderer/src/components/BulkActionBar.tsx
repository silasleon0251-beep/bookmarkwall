import type { JSX } from 'react'
import { EyeOff, Eye, FolderPlus, Pin, Tags, Trash2, X } from 'lucide-react'

interface BulkActionBarProps {
  count: number
  hasLocal: boolean
  onClear: () => void
  onTags: () => void
  onPin: (value: boolean) => void
  onHide: (value: boolean) => void
  onCollection: () => void
  onDeleteLocal: () => void
  onUndo: () => void
  undoAvailable: boolean
}

export default function BulkActionBar({
  count,
  hasLocal,
  onClear,
  onTags,
  onPin,
  onHide,
  onCollection,
  onDeleteLocal,
  onUndo,
  undoAvailable
}: BulkActionBarProps): JSX.Element {
  return (
    <div className="bulk-bar">
      <strong>已选 {count} 项</strong>
      <span className="bulk-actions">
        <button type="button" onClick={onTags}>
          <Tags size={14} />
          标签
        </button>
        <button type="button" onClick={() => onPin(true)}>
          <Pin size={14} />
          置顶
        </button>
        <button type="button" onClick={() => onPin(false)}>
          取消置顶
        </button>
        <button type="button" onClick={() => onHide(true)}>
          <EyeOff size={14} />
          隐藏
        </button>
        <button type="button" onClick={() => onHide(false)}>
          <Eye size={14} />
          取消隐藏
        </button>
        <button type="button" onClick={onCollection}>
          <FolderPlus size={14} />
          集合
        </button>
        {hasLocal && (
          <button type="button" className="danger" onClick={onDeleteLocal}>
            <Trash2 size={14} />
            删除本地
          </button>
        )}
        <button type="button" onClick={onUndo} disabled={!undoAvailable}>
          撤销
        </button>
      </span>
      <button type="button" className="bulk-clear" onClick={onClear} title="取消选择">
        <X size={15} />
      </button>
    </div>
  )
}
