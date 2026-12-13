import type { JSX } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

export interface ToastItem {
  id: number
  kind: 'success' | 'error' | 'info' | 'warn'
  message: string
}

interface ToastsProps {
  toasts: ToastItem[]
  onDismiss: (id: number) => void
}

export default function Toasts({ toasts, onDismiss }: ToastsProps): JSX.Element {
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.kind}`}>
          {toast.kind === 'success' && <CheckCircle2 size={16} />}
          {toast.kind === 'error' && <AlertTriangle size={16} />}
          {toast.kind === 'warn' && <AlertTriangle size={16} />}
          {toast.kind === 'info' && <Info size={16} />}
          <span>{toast.message}</span>
          <button type="button" onClick={() => onDismiss(toast.id)} title="关闭">
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  )
}
