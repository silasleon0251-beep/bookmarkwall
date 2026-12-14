import { SortableContext, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { BookmarkItem, Page } from '@shared/types'
import { Plus } from 'lucide-react'
import type { JSX, MouseEvent } from 'react'

interface PageTabsProps {
  pages: Page[]
  pageOrder: string[]
  activeId: string
  allCount: number
  items: BookmarkItem[]
  onSelect: (id: string) => void
  onCreate: () => void
  onContextMenu: (page: Page | null, event: MouseEvent) => void
}

function PageTab({ page, active, count, onSelect, onContextMenu }: {
  page: Page
  active: boolean
  count: number
  onSelect: () => void
  onContextMenu: (event: MouseEvent) => void
}): JSX.Element {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `pagetab:${page.id}`
  })
  return (
    <button
      ref={setNodeRef}
      type="button"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`page-tab ${active ? 'active' : ''} ${isDragging ? 'dragging' : ''}`}
      onClick={onSelect}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onContextMenu(event)
      }}
      {...attributes}
      {...listeners}
    >
      <span className="page-tab-icon">{page.icon}</span>
      <span className="page-tab-name">{page.name}</span>
      <span className="page-tab-count">{count}</span>
    </button>
  )
}

export default function PageTabs({
  pages,
  pageOrder,
  activeId,
  allCount,
  items,
  onSelect,
  onCreate,
  onContextMenu
}: PageTabsProps): JSX.Element {
  const ordered = pageOrder
    .map((id) => pages.find((page) => page.id === id))
    .filter((page): page is Page => Boolean(page))
  for (const page of pages) if (!ordered.includes(page)) ordered.push(page)
  const itemKeys = new Set(items.map((item) => item.key))
  return (
    <div className="page-tabs" onContextMenu={(event) => {
      event.preventDefault()
      onContextMenu(null, event)
    }}>
      <div className="page-tabs-scroll">
        <button
          type="button"
          className={`page-tab all ${activeId === 'all' ? 'active' : ''}`}
          onClick={() => onSelect('all')}
          title="全部收藏"
        >
          <span className="page-tab-icon">▦</span>
          <span className="page-tab-name">全部</span>
          <span className="page-tab-count">{allCount}</span>
        </button>
        <SortableContext items={ordered.map((page) => `pagetab:${page.id}`)}>
          {ordered.map((page) => (
            <PageTab
              key={page.id}
              page={page}
              active={activeId === page.id}
              count={page.itemKeys.filter((key) => itemKeys.has(key)).length}
              onSelect={() => onSelect(page.id)}
              onContextMenu={(event) => onContextMenu(page, event)}
            />
          ))}
        </SortableContext>
      </div>
      <button type="button" className="page-add" onClick={onCreate} title="新建页面">
        <Plus size={15} />
      </button>
    </div>
  )
}
