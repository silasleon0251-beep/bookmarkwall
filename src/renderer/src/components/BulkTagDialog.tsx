import { useEffect, useState, type JSX } from 'react'
import { Loader2, X } from 'lucide-react'
import TagEditor from './TagEditor'

interface BulkTagDialogProps {
  open: boolean
  count: number
  allTags: string[]
  onClose: () => void
  onApply: (add: string[], remove: string[]) => Promise<void>
}

export default function BulkTagDialog({ open, count, allTags, onClose, onApply }: BulkTagDialogProps): JSX.Element | null {
  const [add, setAdd] = useState<string[]>([])
  const [remove, setRemove] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setAdd([])
      setRemove([])
      setBusy(false)
    }
  }, [open])

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal bulk-tag-modal" onClick={(event) => event.stopPropagation()}>
        <header className="modal-header">
          <div>
            <span className="drawer-eyebrow">Bulk edit</span>
            <h2>批量修改标签</h2>
            <p className="modal-subtitle">对选中的 {count} 条书签添加或移除标签。</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </header>

        <div className="bulk-tag-body">
          <h4>添加标签</h4>
          <TagEditor tags={add} suggestions={allTags.filter((tag) => !remove.includes(tag))} onChange={setAdd} />
          <h4>移除标签</h4>
          <div className="tag-cloud">
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`tag-chip ${remove.includes(tag) ? 'active' : ''}`}
                onClick={() =>
                  setRemove((current) =>
                    current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]
                  )
                }
              >
                {tag}
              </button>
            ))}
            {allTags.length === 0 && <span className="muted">还没有标签</span>}
          </div>
        </div>

        <footer className="modal-footer">
          <button type="button" className="ghost-button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={busy || (add.length === 0 && remove.length === 0)}
            onClick={async () => {
              setBusy(true)
              try {
                await onApply(add, remove)
                onClose()
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? <Loader2 size={14} className="spin" /> : null}
            应用
          </button>
        </footer>
      </div>
    </div>
  )
}
