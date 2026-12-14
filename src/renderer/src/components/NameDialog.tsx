import { useEffect, useState, type JSX } from 'react'

interface NameDialogProps {
  open: boolean
  title: string
  initial?: string
  placeholder?: string
  confirmLabel?: string
  onClose: () => void
  onSave: (value: string) => Promise<void> | void
}

export default function NameDialog({
  open,
  title,
  initial = '',
  placeholder = '',
  confirmLabel = '保存',
  onClose,
  onSave
}: NameDialogProps): JSX.Element | null {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setValue(initial)
  }, [open, initial])
  if (!open) return null
  const save = async (): Promise<void> => {
    if (!value.trim() || busy) return
    setBusy(true)
    try {
      await onSave(value.trim())
      onClose()
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <div className="modal-card name-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose}>×</button>
        </header>
        <div className="modal-body">
          <input
            autoFocus
            value={value}
            maxLength={120}
            placeholder={placeholder}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void save()
              if (event.key === 'Escape') onClose()
            }}
          />
        </div>
        <footer className="modal-foot">
          <button type="button" className="ghost-button" onClick={onClose}>取消</button>
          <button type="button" className="primary-button" disabled={!value.trim() || busy} onClick={() => void save()}>
            {busy ? '保存中…' : confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  )
}
