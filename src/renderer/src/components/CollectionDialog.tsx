import { useEffect, useState, type JSX } from 'react'
import type { Collection } from '@shared/types'
import { FolderPlus, Loader2, X } from 'lucide-react'

interface CollectionDialogProps {
  open: boolean
  mode: 'create' | 'add'
  collections: Collection[]
  targetKeys: string[]
  onClose: () => void
  onCreate: (name: string) => Promise<void>
  onAdd: (collectionIds: string[]) => Promise<void>
}

export default function CollectionDialog({
  open,
  mode,
  collections,
  targetKeys,
  onClose,
  onCreate,
  onAdd
}: CollectionDialogProps): JSX.Element | null {
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName('')
    setSelected([])
    setError(null)
    setBusy(false)
  }, [open])

  if (!open) return null

  const create = async (): Promise<void> => {
    if (!name.trim()) {
      setError('请输入集合名称')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onCreate(name.trim())
      setName('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  const add = async (): Promise<void> => {
    if (selected.length === 0) {
      setError('请选择至少一个集合')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onAdd(selected)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal collection-modal" onClick={(event) => event.stopPropagation()}>
        <header className="modal-header">
          <div>
            <span className="drawer-eyebrow">Collections</span>
            <h2>{mode === 'create' ? '新建集合' : `加入集合（${targetKeys.length} 项）`}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </header>

        <div className="collection-body">
          <div className="collection-create">
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="集合名称，例如：学习资料"
              onKeyDown={(event) => {
                if (event.key === 'Enter') void create()
              }}
            />
            <button type="button" className="ghost-button" onClick={() => void create()} disabled={busy}>
              {busy ? <Loader2 size={14} className="spin" /> : <FolderPlus size={14} />}
              创建
            </button>
          </div>

          {mode === 'add' && (
            <>
              <h4>选择集合</h4>
              <ul className="collection-pick-list">
                {collections.map((collection) => (
                  <li key={collection.id}>
                    <label className="check-line">
                      <input
                        type="checkbox"
                        checked={selected.includes(collection.id)}
                        onChange={() =>
                          setSelected((current) =>
                            current.includes(collection.id)
                              ? current.filter((id) => id !== collection.id)
                              : [...current, collection.id]
                          )
                        }
                      />
                      {collection.name}
                      <span className="muted">{collection.itemKeys.length} 项</span>
                    </label>
                  </li>
                ))}
                {collections.length === 0 && <li className="empty-line">还没有集合，先创建一个</li>}
              </ul>
              {error && <div className="form-error">{error}</div>}
              <footer className="modal-footer">
                <button type="button" className="ghost-button" onClick={onClose}>
                  取消
                </button>
                <button type="button" className="primary-button" onClick={() => void add()} disabled={busy}>
                  加入 {selected.length} 个集合
                </button>
              </footer>
            </>
          )}
          {mode === 'create' && error && <div className="form-error">{error}</div>}
        </div>
      </div>
    </div>
  )
}
