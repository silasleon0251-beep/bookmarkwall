import { useEffect } from 'react'
import type { SettingsView } from '@shared/types'

export function applyDocumentTheme(settings: SettingsView['settings'] | null): void {
  if (!settings) return
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.dataset.accent = settings.accentColor
}

export function useDocumentTheme(settings: SettingsView['settings'] | null): void {
  useEffect(() => {
    if (!settings) return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = (): void => applyDocumentTheme(settings)
    apply()
    if (settings.theme === 'system') {
      media.addEventListener('change', apply)
      return () => media.removeEventListener('change', apply)
    }
    return undefined
  }, [settings])
}
