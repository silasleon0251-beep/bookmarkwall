import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import type { SettingsView, Snapshot } from '@shared/types'
import { errorText, unwrap } from '../lib/api'

export interface SnapshotState {
  settings: SettingsView['settings'] | null
  snapshot: Snapshot | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  setSettings: (settings: SettingsView['settings']) => void
  setSnapshot: Dispatch<SetStateAction<Snapshot | null>>
}

export function useBookmarkSnapshot(): SnapshotState {
  const [settings, setSettings] = useState<SettingsView['settings'] | null>(null)
  const [snapshot, setSnapshotState] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async (): Promise<void> => {
    try {
      const [nextSettings, nextSnapshot] = await Promise.all([
        unwrap(window.api.settings.get()),
        unwrap(window.api.bookmarks.get())
      ])
      setSettings(nextSettings)
      setSnapshotState(nextSnapshot)
      setError(null)
    } catch (reason) {
      setError(errorText(reason))
    }
  }, [])

  useEffect(() => {
    let alive = true
    Promise.all([unwrap(window.api.settings.get()), unwrap(window.api.bookmarks.get())])
      .then(([nextSettings, nextSnapshot]) => {
        if (!alive) return
        setSettings(nextSettings)
        setSnapshotState(nextSnapshot)
      })
      .catch((reason) => {
        if (alive) setError(errorText(reason))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const offSnapshot = window.api.events.onBookmarksChanged((nextSnapshot) => {
      setSnapshotState(nextSnapshot)
    })
    const offSettings = window.api.events.onSettingsChanged((nextSettings) => {
      setSettings(nextSettings)
    })
    return () => {
      offSnapshot()
      offSettings()
    }
  }, [])

  return { settings, snapshot, loading, error, reload, setSettings, setSnapshot: setSnapshotState }
}
