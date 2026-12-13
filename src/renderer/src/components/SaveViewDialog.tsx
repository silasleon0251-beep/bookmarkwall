import { useEffect, useState, type JSX } from 'react'
import { BookmarkPlus, Loader2, X } from 'lucide-react'

interface SaveViewDialogProps {
  open: boolean
  onClose: () => void
  onSave: (name: string) => Promise<void>
}

export default function SaveViewDialog({ open, onClose, onSave }: SaveViewDialogProps): JSX.Element | null {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setName('')
      setBusy(false)
      setError(null)
    }
  }, [open])

  if (!open) return null

  const save = async (): Promise<void> => {
    if (!name.trim()) {
      setError('请输入视图名称')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSave(name.trim())
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal save-view-modal" onClick={(event) => event.stopPropagation()}>
        <header className="modal-header">
          <div>
            <span className="drawer-eyebrow">Saved view</span>
            <h2>保存当前视图</h2>
            <p className="modal-subtitle">保存当前的搜索、来源、文件夹、标签、排序和集合筛选。</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </header>
        <div className="save-view-body">
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：本周学习 / Python 资料"
            onKeyDown={(event) => {
              if (event.key === 'Enter') void save()
            }}
          />
          {error && <div className="form-error">{error}</div>}
        </div>
        <footer className="modal-footer">
          <button type="button" className="ghost-button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="primary-button" onClick={() => void save()} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <BookmarkPlus size={14} />}
            保存
          </button>
        </footer>
      </div>
    </div>
  )
}
