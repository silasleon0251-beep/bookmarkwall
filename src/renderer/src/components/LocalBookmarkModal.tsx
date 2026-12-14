import { useEffect, useState, type JSX } from 'react'
import type { BookmarkItem } from '@shared/types'
import { Loader2, Trash2, X } from 'lucide-react'
import TagEditor from './TagEditor'

export interface LocalBookmarkDraft {
  localId?: string
  title: string
  url: string
  folderPath: string[]
  tags: string[]
  note: string
}

interface LocalBookmarkModalProps {
  open: boolean
  mode: 'create' | 'edit'
  item?: BookmarkItem | null
  initialUrl?: string
  allTags: string[]
  onClose: () => void
  onSubmit: (draft: LocalBookmarkDraft) => Promise<void>
  onDelete: (localId: string) => Promise<void>
  onSetIcon?: (key: string) => Promise<void>
  onClearIcon?: (key: string) => Promise<void>
}

function localIdOf(item: BookmarkItem | null | undefined): string | undefined {
  const entry = item?.entries.find((candidate) => candidate.sourceId === 'local')
  return entry?.id.startsWith('local-') ? entry.id.slice('local-'.length) : undefined
}

export default function LocalBookmarkModal({
  open,
  mode,
  item,
  initialUrl = '',
  allTags,
  onClose,
  onSubmit,
  onDelete,
  onSetIcon,
  onClearIcon
}: LocalBookmarkModalProps): JSX.Element | null {
  const localId = localIdOf(item)
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [folder, setFolder] = useState('本地书签')
  const [tags, setTags] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    if (mode === 'edit' && item) {
      const entry = item.entries.find((candidate) => candidate.sourceId === 'local')
      setTitle(item.title)
      setUrl(item.url)
      setFolder(entry?.folderPath.join(' / ') ?? '本地书签')
      setTags(item.local.tags)
      setNote(item.local.note)
    } else {
      setTitle('')
      setUrl(initialUrl)
      setFolder('本地书签')
      setTags([])
      setNote('')
    }
    setError(null)
    setBusy(false)
  }, [open, mode, item, initialUrl])

  if (!open) return null

  const submit = async (): Promise<void> => {
    if (!url.trim()) {
      setError('请填写链接')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSubmit({
        localId: mode === 'edit' ? localId : undefined,
        title: title.trim(),
        url: url.trim(),
        folderPath: folder
          .split(/[/／]/)
          .map((part) => part.trim())
          .filter(Boolean),
        tags,
        note
      })
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal local-modal" onClick={(event) => event.stopPropagation()}>
        <header className="modal-header">
          <div>
            <span className="drawer-eyebrow">Local bookmark</span>
            <h2>{mode === 'create' ? '新建本地书签' : '编辑本地书签'}</h2>
            <p className="modal-subtitle">只保存在应用本地库；不会修改浏览器书签。</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </header>

        <div className="local-form">
          <label>
            <span>链接</span>
            <input
              autoFocus
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com/"
              spellCheck={false}
            />
          </label>
          <label>
            <span>标题</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="留空则使用域名" />
          </label>
          <label>
            <span>文件夹</span>
            <input
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
              placeholder="本地书签 / 学习"
            />
          </label>
          <label>
            <span>标签</span>
            <TagEditor tags={tags} suggestions={allTags} onChange={setTags} />
          </label>
          <label>
            <span>备注</span>
            <textarea
              className="note-input"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="可选备注…"
            />
          </label>
          {mode === 'edit' && item && (
            <label>
              <span>自定义图标</span>
              <div className="local-icon-row">
                {item.local.icon ? (
                  <img className="local-icon-preview" src={`media://icon/${encodeURIComponent(item.local.icon)}`} alt="" />
                ) : (
                  <span className="local-icon-empty">默认 favicon</span>
                )}
                <button
                  type="button"
                  className="ghost-button tiny"
                  disabled={busy || !onSetIcon}
                  onClick={() => void onSetIcon?.(item.key)}
                >
                  更换图标
                </button>
                <button
                  type="button"
                  className="ghost-button tiny"
                  disabled={busy || !item.local.icon || !onClearIcon}
                  onClick={() => void onClearIcon?.(item.key)}
                >
                  清除
                </button>
              </div>
            </label>
          )}
          {error && <div className="form-error">{error}</div>}
        </div>

        <footer className="modal-footer">
          {mode === 'edit' && localId && (
            <button
              type="button"
              className="danger-link"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm('删除这条本地书签？如果浏览器里也有同一链接，卡片仍会保留。')) return
                setBusy(true)
                try {
                  await onDelete(localId)
                  onClose()
                } catch (reason) {
                  setError(reason instanceof Error ? reason.message : String(reason))
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Trash2 size={14} />
              删除
            </button>
          )}
          <span className="modal-spacer" />
          <button type="button" className="ghost-button" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="button" className="primary-button" onClick={() => void submit()} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : null}
            {mode === 'create' ? '创建' : '保存'}
          </button>
        </footer>
      </div>
    </div>
  )
}
