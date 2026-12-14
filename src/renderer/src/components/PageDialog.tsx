import { useEffect, useState, type JSX } from 'react'
import type { Page } from '@shared/types'

interface PageDialogProps {
  open: boolean
  page: Page | null
  onClose: () => void
  onSave: (input: { name: string; icon: string; background: Page['background'] }) => Promise<void> | void
}

const ICONS = ['📌', '⭐', '📚', '🧭', '💻', '🎨', '🎮', '📰', '🛠️', '🌙', '🔥', '💡', '🎵', '📷', '🌐', '🗂️']
const PRESETS: Page['background'][] = [
  { type: 'solid', colors: ['#25324d'] },
  { type: 'solid', colors: ['#2d2438'] },
  { type: 'solid', colors: ['#1f3b36'] },
  { type: 'gradient', colors: ['#1b2a4a', '#3b2460'] },
  { type: 'gradient', colors: ['#2b1d35', '#5a2a3b'] },
  { type: 'gradient', colors: ['#153a3b', '#1d2b55'] },
  { type: 'solid', colors: ['#f4f1e8'] },
  { type: 'gradient', colors: ['#eef2ff', '#fdf2f8'] }
]

export default function PageDialog({ open, page, onClose, onSave }: PageDialogProps): JSX.Element | null {
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('📌')
  const [background, setBackground] = useState<Page['background']>(PRESETS[0])
  const [customColor, setCustomColor] = useState('#25324d')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(page?.name ?? '')
    setIcon(page?.icon ?? '📌')
    setBackground(page?.background ?? PRESETS[0])
    setCustomColor(page?.background.colors[0] ?? '#25324d')
  }, [open, page])

  if (!open) return null

  const save = async (): Promise<void> => {
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      await onSave({ name: name.trim(), icon, background })
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <div className="modal-card page-dialog" role="dialog" aria-modal="true" aria-label={page ? '编辑页面' : '新建页面'}>
        <header className="modal-head">
          <div>
            <h2>{page ? '编辑页面' : '新建页面'}</h2>
            <p>页面是展示板，不会改变卡片所属文件夹。</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose}>×</button>
        </header>
        <div className="modal-body">
          <label className="field-label">
            页面名称
            <input autoFocus value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="例如：工作台" />
          </label>
          <div className="field-label">页面图标</div>
          <div className="emoji-picker">
            {ICONS.map((value) => (
              <button key={value} type="button" className={`emoji-choice ${icon === value ? 'active' : ''}`} onClick={() => setIcon(value)}>
                {value}
              </button>
            ))}
          </div>
          <div className="field-label">页面背景</div>
          <div className="background-picker">
            {PRESETS.map((preset, index) => (
              <button
                key={`${preset.type}-${index}`}
                type="button"
                className={`background-choice ${JSON.stringify(preset) === JSON.stringify(background) ? 'active' : ''}`}
                style={{
                  background: preset.type === 'gradient'
                    ? `linear-gradient(135deg, ${preset.colors[0]}, ${preset.colors[1] ?? preset.colors[0]})`
                    : preset.colors[0]
                }}
                onClick={() => setBackground(preset)}
                title={`${preset.type === 'gradient' ? '渐变' : '纯色'} ${preset.colors[0]}`}
              />
            ))}
          </div>
          <label className="field-label">
            自定义纯色
            <input type="color" value={customColor} onChange={(event) => {
              setCustomColor(event.target.value)
              setBackground({ type: 'solid', colors: [event.target.value] })
            }} />
          </label>
        </div>
        <footer className="modal-foot">
          <button type="button" className="ghost-button" onClick={onClose}>取消</button>
          <button type="button" className="primary-button" disabled={!name.trim() || busy} onClick={() => void save()}>
            {busy ? '保存中…' : '保存页面'}
          </button>
        </footer>
      </div>
    </div>
  )
}
