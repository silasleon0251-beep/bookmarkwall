import { useRef, type JSX, type KeyboardEvent, type MouseEvent } from 'react'
import type { BookmarkItem, Density, HealthInfo, SourceInfo } from '@shared/types'
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable'
import BookmarkCard from './BookmarkCard'
import EmptyState from './EmptyState'
import { formatNumber } from '../lib/format'

export interface ItemGroup {
  key: string
  label: string
  items: BookmarkItem[]
}

interface CardGridProps {
  items: BookmarkItem[]
  groups: ItemGroup[]
  groupByFolder: boolean
  shots: Record<string, string>
  shotStatus: Record<string, 'queued' | 'failed'>
  sourceMap: Map<string, SourceInfo>
  health: Record<string, HealthInfo>
  density: Density
  dragEnabled: boolean
  hoverPreview: boolean
  showPinnedGroup: boolean
  offline: boolean
  selectedKeys: Set<string>
  selectionMode: boolean
  onOpen: (item: BookmarkItem) => void
  onSelect: (item: BookmarkItem) => void
  onSelectToggle: (item: BookmarkItem, event: MouseEvent) => void
  onUpdate: (key: string, patch: Partial<BookmarkItem['local']>) => void
  onScreenshot: (item: BookmarkItem, force?: boolean) => void
  onResetFilters: () => void
  onOpenSettings: () => void
  onContextMenu: (item: BookmarkItem, event: MouseEvent) => void
  onTagContext: (tag: string, item: BookmarkItem, event: MouseEvent) => void
  onBlankContextMenu: (event: MouseEvent) => void
  onGroupContextMenu: (group: ItemGroup, event: MouseEvent) => void
  collapsedGroups: Set<string>
}

export default function CardGrid({
  items,
  groups,
  groupByFolder,
  shots,
  shotStatus,
  sourceMap,
  health,
  density,
  dragEnabled,
  hoverPreview,
  showPinnedGroup,
  offline,
  selectedKeys,
  selectionMode,
  onOpen,
  onSelect,
  onSelectToggle,
  onUpdate,
  onScreenshot,
  onResetFilters,
  onOpenSettings,
  onContextMenu,
  onTagContext,
  onBlankContextMenu,
  onGroupContextMenu,
  collapsedGroups
}: CardGridProps): JSX.Element {
  const gridRef = useRef<HTMLDivElement>(null)
  const keyList = items.map((item) => item.key)

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement
    if (target.closest('button') || target.closest('input') || target.closest('textarea')) return
    const card = target.closest<HTMLElement>('[data-card-key]')
    if (!card) return
    const key = card.dataset.cardKey ?? ''
    const index = keyList.indexOf(key)
    if (index < 0) return
    const grid = card.closest('.card-grid')
    const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1
    let next = -1
    switch (event.key) {
      case 'ArrowRight':
        next = index + 1
        break
      case 'ArrowLeft':
        next = index - 1
        break
      case 'ArrowDown':
        next = index + columns
        break
      case 'ArrowUp':
        next = index - columns
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = keyList.length - 1
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        onOpen(items[index])
        return
      default:
        return
    }
    if (next >= 0 && next < keyList.length) {
      event.preventDefault()
      const nextCard = gridRef.current?.querySelector<HTMLElement>(`[data-card-key="${keyList[next]}"]`)
      nextCard?.focus()
    }
  }

  if (items.length === 0) {
    return (
      <div
        className="grid-scroll"
        onContextMenu={(event) => {
          if ((event.target as HTMLElement).closest('button, input, textarea')) return
          event.preventDefault()
          onBlankContextMenu(event)
        }}
      >
        <EmptyState onResetFilters={onResetFilters} onOpenSettings={onOpenSettings} />
      </div>
    )
  }

  const renderGrid = (list: BookmarkItem[]): JSX.Element => (
    <div className="card-grid">
      {list.map((item) => (
        <BookmarkCard
          key={item.key}
          item={item}
          shot={shots[item.key]}
          shotStatus={shotStatus[item.key]}
          sourceMap={sourceMap}
          health={health[item.key]}
          density={density}
          dragEnabled={dragEnabled}
          hoverPreview={hoverPreview}
          offline={offline}
          selected={selectedKeys.has(item.key)}
          selectionMode={selectionMode}
          onOpen={onOpen}
          onSelect={onSelect}
          onSelectToggle={onSelectToggle}
          onUpdate={onUpdate}
          onScreenshot={onScreenshot}
          onContextMenu={onContextMenu}
          onTagContext={onTagContext}
        />
      ))}
    </div>
  )

  return (
    <div
      className="grid-scroll"
      ref={gridRef}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => {
        if ((event.target as HTMLElement).closest('.bookmark-card, button, input, textarea, a, .group-header')) return
        event.preventDefault()
        onBlankContextMenu(event)
      }}
    >
      <SortableContext items={keyList} strategy={rectSortingStrategy}>
        {groupByFolder ? (
          groups.map((group) => (
            <section className="card-group" key={group.key}>
              <header
                className="group-header"
                onContextMenu={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  onGroupContextMenu(group, event)
                }}
              >
                <h2>{group.label}</h2>
                <span>{formatNumber(group.items.length)} 条{collapsedGroups.has(group.key) ? ' · 已折叠' : ''}</span>
              </header>
              {!collapsedGroups.has(group.key) && renderGrid(group.items)}
            </section>
          ))
        ) : (
          showPinnedGroup && items.some((item) => item.local.pinned) ? (
            <>
              <section className="card-group">
                <header className="group-header"><h2>置顶</h2></header>
                {renderGrid(items.filter((item) => item.local.pinned))}
              </section>
              {items.some((item) => !item.local.pinned) && (
                <section className="card-group">
                  <header className="group-header"><h2>书签库</h2></header>
                  {renderGrid(items.filter((item) => !item.local.pinned))}
                </section>
              )}
            </>
          ) : renderGrid(items)
        )}
      </SortableContext>
    </div>
  )
}
