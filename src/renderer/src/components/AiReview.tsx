import { useEffect, useState, type JSX } from 'react'
import type { AiSuggestion, BookmarkItem } from '@shared/types'
import { Check, Loader2, Sparkles, X } from 'lucide-react'

interface AiReviewProps {
  suggestions: AiSuggestion[]
  items: Map<string, BookmarkItem>
  busy: boolean
  onApply: (selected: AiSuggestion[]) => Promise<void>
  onClose: () => void
}

export default function AiReview({ suggestions, items, busy, onApply, onClose }: AiReviewProps): JSX.Element {
  const [selected, setSelected] = useState<Set<string>>(new Set())

  useEffect(() => {
    setSelected(new Set(suggestions.map((suggestion) => suggestion.key)))
  }, [suggestions])

  const toggle = (key: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const chosen = suggestions.filter((suggestion) => selected.has(suggestion.key))

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal ai-modal" onClick={(event) => event.stopPropagation()}>
        <header className="modal-header">
          <div>
            <span className="drawer-eyebrow">AI Review</span>
            <h2>
              <Sparkles size={18} />
              AI 分类与摘要
            </h2>
            <p className="modal-subtitle">
              共 {suggestions.length} 条建议。确认后会把分类标签写入本地库，不会修改浏览器书签。
            </p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </header>

        <div className="ai-review-toolbar">
          <label className="check-line">
            <input
              type="checkbox"
              checked={selected.size === suggestions.length && suggestions.length > 0}
              onChange={(event) => {
                setSelected(event.target.checked ? new Set(suggestions.map((suggestion) => suggestion.key)) : new Set())
              }}
            />
            全选
          </label>
          <span className="muted">已选 {selected.size} 条</span>
        </div>

        <ul className="ai-suggestion-list">
          {suggestions.map((suggestion) => {
            const item = items.get(suggestion.key)
            return (
              <li key={suggestion.key} className={selected.has(suggestion.key) ? 'selected' : ''}>
                <input
                  type="checkbox"
                  checked={selected.has(suggestion.key)}
                  onChange={() => toggle(suggestion.key)}
                  aria-label={`选择 ${item?.title ?? suggestion.key}`}
                />
                <div className="ai-suggestion-main">
                  <div className="ai-suggestion-title">
                    <strong>{item?.title ?? suggestion.key}</strong>
                    <span className="ai-category">{suggestion.category}</span>
                  </div>
                  <div className="ai-suggestion-domain">{item?.domain}</div>
                  {suggestion.tags.length > 0 && (
                    <div className="ai-tags">
                      {suggestion.tags.map((tag) => (
                        <span key={tag} className="mini-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {suggestion.summary && <p className="ai-summary">{suggestion.summary}</p>}
                </div>
              </li>
            )
          })}
          {suggestions.length === 0 && <li className="empty-line">没有生成新的建议</li>}
        </ul>

        <footer className="modal-footer">
          <button type="button" className="ghost-button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={busy || chosen.length === 0}
            onClick={() => void onApply(chosen)}
          >
            {busy ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
            应用 {chosen.length} 条
          </button>
        </footer>
      </div>
    </div>
  )
}
