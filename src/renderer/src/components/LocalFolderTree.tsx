import type { BookmarkItem, LocalFolder, ViewState } from '@shared/types'
import { useDroppable } from '@dnd-kit/core'
import { ChevronDown, ChevronRight, Folder, FolderOpen, Plus } from 'lucide-react'
import { useMemo, useState, type JSX, type MouseEvent } from 'react'
import { localFolderDescendants } from '../lib/filter'

interface LocalFolderTreeProps {
  folders: LocalFolder[]
  assignments: Record<string, string>
  items: BookmarkItem[]
  view: ViewState
  onSelect: (id: string | null) => void
  onCreate: (parentId: string | null) => void
  onContextMenu: (folder: LocalFolder, event: MouseEvent) => void
}

function FolderRow({
  folder,
  depth,
  folders,
  assignments,
  items,
  view,
  expanded,
  onToggle,
  onSelect,
  onCreate,
  onContextMenu
}: {
  folder: LocalFolder
  depth: number
  folders: LocalFolder[]
  assignments: Record<string, string>
  items: BookmarkItem[]
  view: ViewState
  expanded: Set<string>
  onToggle: (id: string) => void
  onSelect: (id: string | null) => void
  onCreate: (parentId: string | null) => void
  onContextMenu: (folder: LocalFolder, event: MouseEvent) => void
}): JSX.Element {
  const { setNodeRef, isOver } = useDroppable({ id: `folder:${folder.id}` })
  const children = folders.filter((item) => item.parentId === folder.id)
  const isExpanded = expanded.has(folder.id)
  const descendantIds = new Set(localFolderDescendants(folders, folder.id))
  const count = items.filter((item) => descendantIds.has(assignments[item.key] ?? '')).length
  return (
    <div className="local-folder-node">
      <div
        ref={setNodeRef}
        className={`side-row local-folder-row ${view.localFolderId === folder.id ? 'active' : ''} ${isOver ? 'drop-over' : ''}`}
        style={{ paddingLeft: `${10 + depth * 14}px` }}
        role="button"
        tabIndex={0}
        onClick={() => onSelect(view.localFolderId === folder.id ? null : folder.id)}
        onContextMenu={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onContextMenu(folder, event)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onSelect(view.localFolderId === folder.id ? null : folder.id)
        }}
      >
        {children.length > 0 ? (
          <button
            type="button"
            className="folder-expand"
            onClick={(event) => {
              event.stopPropagation()
              onToggle(folder.id)
            }}
            title={isExpanded ? '折叠' : '展开'}
          >
            {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        ) : (
          <span className="folder-expand placeholder" />
        )}
        {view.localFolderId === folder.id ? <FolderOpen size={15} className="side-icon" /> : <Folder size={15} className="side-icon" />}
        <span className="side-row-label">{folder.name}</span>
        <span className="side-row-count">{count}</span>
        <button
          type="button"
          className="row-action"
          title="新建子文件夹"
          onClick={(event) => {
            event.stopPropagation()
            onCreate(folder.id)
          }}
        >
          <Plus size={11} />
        </button>
      </div>
      {isExpanded &&
        children.map((child) => (
          <FolderRow
            key={child.id}
            folder={child}
            depth={depth + 1}
            folders={folders}
            assignments={assignments}
            items={items}
            view={view}
            expanded={expanded}
            onToggle={onToggle}
            onSelect={onSelect}
            onCreate={onCreate}
            onContextMenu={onContextMenu}
          />
        ))}
    </div>
  )
}

export default function LocalFolderTree({
  folders,
  assignments,
  items,
  view,
  onSelect,
  onCreate,
  onContextMenu
}: LocalFolderTreeProps): JSX.Element {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const roots = useMemo(() => folders.filter((folder) => !folder.parentId), [folders])
  const effectiveExpanded = useMemo(
    () => new Set(folders.map((folder) => folder.id).filter((id) => !collapsed.has(id))),
    [collapsed, folders]
  )
  return (
    <section className="side-section local-folder-section">
      <div className="side-title">
        我的文件夹
        <button type="button" className="link-button" onClick={() => onCreate(null)}>
          <Plus size={12} />
          新建
        </button>
      </div>
      {roots.length === 0 && <div className="side-empty">空白处右键即可新建文件夹</div>}
      {roots.map((folder) => (
        <FolderRow
          key={folder.id}
          folder={folder}
          depth={0}
          folders={folders}
          assignments={assignments}
          items={items}
          view={view}
          expanded={effectiveExpanded}
          onToggle={(id) => {
            const next = new Set(collapsed)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            setCollapsed(next)
          }}
          onSelect={onSelect}
          onCreate={onCreate}
          onContextMenu={onContextMenu}
        />
      ))}
    </section>
  )
}
