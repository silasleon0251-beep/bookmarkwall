import { savedViewStateSchema } from '@shared/schema'
import type { ViewState } from '@shared/types'
import { EMPTY_VIEW } from './filter'

interface Workspace {
  view: ViewState
  sidebarOpen: boolean
}

const key = 'bookmarkwall.workspace'

export function loadWorkspace(): Workspace {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Workspace> | null
    const parsed = savedViewStateSchema.safeParse(saved?.view)
    return { view: parsed.success ? parsed.data : EMPTY_VIEW, sidebarOpen: saved?.sidebarOpen === true }
  } catch {
    return { view: EMPTY_VIEW, sidebarOpen: false }
  }
}

export function saveWorkspace(workspace: Workspace): void {
  try {
    localStorage.setItem(key, JSON.stringify(workspace))
  } catch {
    // The view remains usable if storage is unavailable.
  }
}
