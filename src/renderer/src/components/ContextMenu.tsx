import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'

export interface ContextMenuItem {
  label?: string
  separator?: boolean
  disabled?: boolean
  danger?: boolean
  hint?: string
  onClick?: () => void
  submenu?: ContextMenuItem[]
}

interface ContextMenuProps {
  x: number
  y: number
  items: ContextMenuItem[]
  onClose: () => void
}

function MenuList({
  items,
  onClose,
  depth = 0
}: {
  items: ContextMenuItem[]
  onClose: () => void
  depth?: number
}): JSX.Element {
  const [active, setActive] = useState<number | null>(null)
  return (
    <div className="context-menu-list" role="menu">
      {items.map((item, index) => {
        if (item.separator) return <div key={`sep-${index}`} className="context-menu-sep" />
        const hasSubmenu = Boolean(item.submenu && item.submenu.length > 0)
        return (
          <div
            key={`${item.label}-${index}`}
            className="context-menu-row-wrap"
            onMouseEnter={() => setActive(hasSubmenu ? index : null)}
          >
            <button
              type="button"
              role="menuitem"
              aria-haspopup={hasSubmenu ? 'menu' : undefined}
              aria-expanded={hasSubmenu ? active === index : undefined}
              disabled={item.disabled}
              className={`context-menu-item ${item.danger ? 'danger' : ''} ${hasSubmenu ? 'has-submenu' : ''}`}
              onClick={() => {
                if (item.disabled) return
                if (hasSubmenu) {
                  setActive(index)
                  return
                }
                item.onClick?.()
                onClose()
              }}
            >
              <span>{item.label}</span>
              {item.hint && <span className="context-menu-hint">{item.hint}</span>}
              {hasSubmenu && <span className="context-menu-arrow">›</span>}
            </button>
            {hasSubmenu && active === index && (
              <div className="context-menu-sub">
                <MenuList items={item.submenu ?? []} onClose={onClose} depth={depth + 1} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function ContextMenu({ x, y, items, onClose }: ContextMenuProps): JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ x, y })

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const rect = element.getBoundingClientRect()
    const left = Math.min(x || (document.activeElement?.getBoundingClientRect().left ?? 8), window.innerWidth - rect.width - 8)
    const top = Math.min(y || (document.activeElement?.getBoundingClientRect().bottom ?? 8), window.innerHeight - rect.height - 8)
    setPosition({ x: Math.max(8, left), y: Math.max(8, top) })
  }, [x, y, items])

  useEffect(() => {
    const close = (event: MouseEvent): void => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    const onScroll = (): void => onClose()
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onScroll)
    window.addEventListener('blur', onScroll)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onScroll)
      window.removeEventListener('blur', onScroll)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={ref}
      className="context-menu"
      style={{ left: position.x, top: position.y }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <MenuList items={items} onClose={onClose} />
    </div>,
    document.body
  )
}
