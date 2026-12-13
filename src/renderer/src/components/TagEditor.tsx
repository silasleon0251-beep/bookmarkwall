import { useState, type JSX, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'

interface TagEditorProps {
  tags: string[]
  suggestions: string[]
  onChange: (tags: string[]) => void
}

export default function TagEditor({ tags, suggestions, onChange }: TagEditorProps): JSX.Element {
  const [draft, setDraft] = useState('')
  const listId = 'tag-suggestions'

  const add = (value: string): void => {
    const tag = value.trim().replace(/^#/, '')
    if (!tag) return
    if (!tags.includes(tag)) onChange([...tags, tag].slice(0, 50))
    setDraft('')
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
      event.preventDefault()
      add(draft)
    } else if (event.key === 'Backspace' && !draft && tags.length > 0) {
      onChange(tags.slice(0, -1))
    }
  }

  return (
    <div className="tag-editor">
      {tags.map((tag) => (
        <span className="tag-pill" key={tag}>
          {tag}
          <button type="button" onClick={() => onChange(tags.filter((item) => item !== tag))} title={`移除 ${tag}`}>
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        list={listId}
        value={draft}
        placeholder={tags.length === 0 ? '添加标签，回车确认' : '继续添加…'}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => add(draft)}
        aria-label="添加标签"
      />
      <datalist id={listId}>
        {suggestions
          .filter((tag) => !tags.includes(tag))
          .slice(0, 40)
          .map((tag) => (
            <option key={tag} value={tag} />
          ))}
      </datalist>
    </div>
  )
}
