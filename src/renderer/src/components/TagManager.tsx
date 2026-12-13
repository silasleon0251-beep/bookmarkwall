import { useMemo, useState, type JSX } from 'react'
import { Check, Loader2, Merge, Pencil, Trash2, X } from 'lucide-react'

interface TagManagerProps {
  open: boolean
  tags: Array<{ tag: string; count: number }>
  onClose: () => void
  onRename: (from: string, to: string) => Promise<void>
  onMerge: (sources: string[], target: string) => Promise<void>
  onDelete: (tag: string) => Promise<void>
}

export default function TagManager({ open, tags, onClose, onRename, onMerge, onDelete }: TagManagerProps): JSX.Element | null {
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState('')

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase()
    return value ? tags.filter((entry) => entry.tag.toLowerCase().includes(value)) : tags
  }, [tags, query])

  if (!open) return null

  const run = async (key: string, task: () => Promise<void>): Promise<void> => {
    setBusy(key)
    try {
      await task()
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal tag-manager" onClick={(event) => event.stopPropagation()}>
        <header className="modal-header">
          <div>
            <span className="drawer-eyebrow">Tags</span>
            <h2>标签管理</h2>
            <p className="modal-subtitle">重命名、合并或删除标签会同步更新本地库，不影响浏览器书签。</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </header>

        <div className="tag-manager-tools">
          <input
            type="search"
            placeholder="搜索标签…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <span className="muted">{filtered.length} 个标签</span>
        </div>

        <ul className="tag-manager-list">
          {filtered.map((entry) => (
            <li key={entry.tag}>
              {editing === entry.tag ? (
                <form
                  className="tag-rename-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (!draft.trim() || draft.trim() === entry.tag) {
                      setEditing(null)
                      return
                    }
                    void run(`rename-${entry.tag}`, async () => {
                      await onRename(entry.tag, draft.trim())
                      setEditing(null)
                      setDraft('')
                    })
                  }}
                >
                  <input autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} />
                  <button type="submit" className="ghost-button tiny" disabled={busy === `rename-${entry.tag}`}>
                    {busy === `rename-${entry.tag}` ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
                  </button>
                  <button type="button" className="ghost-button tiny" onClick={() => setEditing(null)}>
                    <X size={12} />
                  </button>
                </form>
              ) : (
                <span className="tag-manager-name">
                  {entry.tag}
                  <span className="tag-manager-count">{entry.count}</span>
                </span>
              )}
              <span className="tag-manager-actions">
                <button
                  type="button"
                  className="icon-button"
                  title="重命名"
                  onClick={() => {
                    setEditing(entry.tag)
                    setDraft(entry.tag)
                  }}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="选择用于合并"
                  onClick={() =>
                    setSelected((current) =>
                      current.includes(entry.tag) ? current.filter((tag) => tag !== entry.tag) : [...current, entry.tag]
                    )
                  }
                >
                  <Merge size={14} className={selected.includes(entry.tag) ? 'selected-tag' : ''} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="删除标签"
                  onClick={() => {
                    if (!window.confirm(`从所有书签中删除标签「${entry.tag}」？`)) return
                    void run(`delete-${entry.tag}`, () => onDelete(entry.tag))
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </span>
            </li>
          ))}
          {filtered.length === 0 && <li className="empty-line">没有匹配的标签</li>}
        </ul>

        {selected.length > 0 && (
          <div className="tag-merge-bar">
            <span>合并 {selected.length} 个标签到</span>
            <input value={target} onChange={(event) => setTarget(event.target.value)} placeholder="目标标签" />
            <button
              type="button"
              className="primary-button small"
              disabled={!target.trim() || busy === 'merge'}
              onClick={() =>
                void run('merge', async () => {
                  await onMerge(selected, target.trim())
                  setSelected([])
                  setTarget('')
                })
              }
            >
              {busy === 'merge' ? <Loader2 size={13} className="spin" /> : <Merge size={13} />}
              合并
            </button>
            <button type="button" className="ghost-button small" onClick={() => setSelected([])}>
              取消
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
