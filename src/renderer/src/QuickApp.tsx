import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type { BookmarkItem } from '@shared/types'
import { Search, X, CornerDownLeft, ArrowUp, ArrowDown, Command } from 'lucide-react'
import { useBookmarkSnapshot } from './hooks/useBookmarkSnapshot'
import { useDocumentTheme } from './hooks/useDocumentTheme'
import { buildSearchIndex, rankItems } from './lib/search'
import { copyText, errorText, unwrap } from './lib/api'
import { initialOf, shortDomain } from './lib/format'

const RECENT_KEY = 'bookmarkwall.quick.recent'

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 6) : []
  } catch {
    return []
  }
}

function writeRecent(query: string): void {
  const value = query.trim()
  if (!value) return
  const next = [value, ...readRecent().filter((item) => item !== value)].slice(0, 6)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

function ResultIcon({ item }: { item: BookmarkItem }): JSX.Element {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="quick-letter">{initialOf(item.domain)}</span>
  return (
    <img
      className="quick-favicon"
      src={`media://favicon/${encodeURIComponent(item.domain)}`}
      alt=""
      onError={() => setFailed(true)}
    />
  )
}

export default function QuickApp(): JSX.Element {
  const { snapshot, settings, loading, error } = useBookmarkSnapshot()
  useDocumentTheme(settings)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(0)
  const [recent] = useState<string[]>(readRecent)
  const [message, setMessage] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const index = useMemo(() => buildSearchIndex(snapshot?.items ?? []), [snapshot])
  const results = useMemo(() => rankItems(index, query, 12), [index, query])
  const visibleResults = results

  useEffect(() => {
    setSelected(0)
  }, [query])

  useEffect(() => {
    const focus = (): void => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    focus()
    window.addEventListener('focus', focus)
    return () => window.removeEventListener('focus', focus)
  }, [])

  useEffect(() => {
    if (selected >= visibleResults.length) setSelected(Math.max(0, visibleResults.length - 1))
  }, [selected, visibleResults.length])

  const hide = (): void => {
    void unwrap(window.api.windows.hideQuick()).catch(() => undefined)
  }

  const openItem = async (item: BookmarkItem): Promise<void> => {
    try {
      writeRecent(query)
      await unwrap(window.api.open.url(item.url, item.key))
      hide()
    } catch (reason) {
      setMessage(errorText(reason))
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (query) {
          setQuery('')
          setMessage(null)
        } else {
          hide()
        }
        return
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setSelected((current) => Math.min(visibleResults.length - 1, current + 1))
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        setSelected((current) => Math.max(0, current - 1))
      } else if (event.key === 'Enter') {
        event.preventDefault()
        const item = visibleResults[selected]?.item
        if (item) void openItem(item)
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
        const item = visibleResults[selected]?.item
        if (item) {
          event.preventDefault()
          void copyText(item.url).then(() => setMessage('链接已复制'))
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <div className={`quick-app ${settings?.theme === 'light' ? 'light' : 'dark'}`}>
      <div className="quick-search">
        <Search size={20} />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setMessage(null)
          }}
          placeholder="搜索书签、标签、文件夹…"
          spellCheck={false}
          autoFocus
        />
        {query ? (
          <button type="button" className="quick-clear" onClick={() => setQuery('')} title="清空">
            <X size={15} />
          </button>
        ) : (
          <kbd>Esc</kbd>
        )}
      </div>

      <div className="quick-body">
        {loading && <div className="quick-hint">正在读取收藏…</div>}
        {error && <div className="quick-hint error">{error}</div>}
        {!loading && !error && (
          <>
            {query.length === 0 && recent.length > 0 && (
              <div className="quick-recent">
                <span>最近搜索</span>
                {recent.map((item) => (
                  <button key={item} type="button" onClick={() => setQuery(item)}>
                    {item}
                  </button>
                ))}
              </div>
            )}
            <div className="quick-results" role="listbox" aria-label="搜索结果">
              {visibleResults.map(({ item }, indexValue) => (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={indexValue === selected}
                  className={`quick-result ${indexValue === selected ? 'selected' : ''}`}
                  onMouseEnter={() => setSelected(indexValue)}
                  onClick={() => void openItem(item)}
                >
                  <ResultIcon item={item} />
                  <span className="quick-result-main">
                    <strong>{item.title}</strong>
                    <span>
                      {shortDomain(item.domain)}
                      {item.local.tags.length > 0 ? ` · ${item.local.tags.slice(0, 3).join(' / ')}` : ''}
                    </span>
                  </span>
                  <span className="quick-result-folder">
                    {item.entries[0]?.folderPath.slice(-1)[0] ?? ''}
                  </span>
                </button>
              ))}
              {visibleResults.length === 0 && (
                <div className="quick-hint">
                  {query ? '没有匹配的书签' : '输入关键词开始搜索，或按 Esc 关闭'}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <footer className="quick-footer">
        <span>
          <ArrowUp size={12} />
          <ArrowDown size={12} /> 选择
        </span>
        <span>
          <CornerDownLeft size={12} /> 打开
        </span>
        <span>
          <Command size={12} /> C 复制链接
        </span>
        <span className="quick-count">{query ? `${visibleResults.length} 个结果` : `${snapshot?.stats.unique ?? 0} 条收藏`}</span>
      </footer>
      {message && <div className="quick-toast">{message}</div>}
    </div>
  )
}
