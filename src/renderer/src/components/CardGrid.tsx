import { useRef, type JSX, type KeyboardEvent, type MouseEvent } from 'react'
import type { BookmarkItem, Density, HealthInfo, SourceInfo } from '@shared/types'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates
} from '@dnd-kit/sortable'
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
  offline: boolean
  selectedKeys: Set<string>
  selectionMode: boolean
  onOpen: (item: BookmarkItem) => void
  onSelect: (item: BookmarkItem) => void
  onSelectToggle: (item: BookmarkItem, event: MouseEvent) => void
  onUpdate: (key: string, patch: Partial<BookmarkItem['local']>) => void
  onScreenshot: (item: BookmarkItem, force?: boolean) => void
  onReorder: (keys: string[]) => void
  onResetFilters: () => void
  onOpenSettings: () => void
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
  offline,
  selectedKeys,
  selectionMode,
  onOpen,
  onSelect,
  onSelectToggle,
  onUpdate,
  onScreenshot,
  onReorder,
  onResetFilters,
  onOpenSettings
}: CardGridProps): JSX.Element {
  const gridRef = useRef<HTMLDivElement>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const keyList = items.map((item) => item.key)

  const handleDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = keyList.indexOf(String(active.id))
    const newIndex = keyList.indexOf(String(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    onReorder(arrayMove(keyList, oldIndex, newIndex))
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement
    if (target.closest('button') || target.closest('input') || target.closest('textarea')) return
    const card = target.closest<HTMLElement>('[data-card-key]')
    if (!card) return
    const key = card.dataset.cardKey ?? ''
    const index = keyList.indexOf(key)
    if (index < 0) return
    const columns = Math.max(1, Math.floor((gridRef.current?.clientWidth ?? 1200) / 250))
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
      <div className="grid-scroll">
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
        />
      ))}
    </div>
  )

  return (
    <div className="grid-scroll" ref={gridRef} onKeyDown={handleKeyDown}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={keyList} strategy={rectSortingStrategy}>
          {groupByFolder ? (
            groups.map((group) => (
              <section className="card-group" key={group.key}>
                <header className="group-header">
                  <h2>{group.label}</h2>
                  <span>{formatNumber(group.items.length)} 条</span>
                </header>
                {renderGrid(group.items)}
              </section>
            ))
          ) : (
            renderGrid(items)
          )}
        </SortableContext>
      </DndContext>
    </div>
  )
}
