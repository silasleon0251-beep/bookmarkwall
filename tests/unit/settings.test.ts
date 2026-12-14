import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import { normalizeSettings, sanitizeForRenderer } from '@main/store/settings'

describe('settings normalization', () => {
  it('falls back to defaults for missing or invalid values', () => {
    const settings = normalizeSettings({ theme: 'neon', preview: { ttlDays: -5 }, system: { hotkey: '' } })
    expect(settings.theme).toBe(DEFAULT_SETTINGS.theme)
    expect(settings.preview.ttlDays).toBe(1)
    expect(settings.system.hotkey).toBe(DEFAULT_SETTINGS.system.hotkey)
    expect(settings.system.quickHotkey).toBe('Control+Alt+K')
    expect(settings.system.widgetHotkey).toBe('Control+Alt+Shift+W')
    expect(settings.widget.enabled).toBe(false)
    expect(settings.widget.alwaysOnTop).toBe(true)
    expect(settings.widget.display).toBe('expanded')
    expect(settings.widget.collapsedStyle).toBe('capsule')
    expect(settings.widget.defaultView).toBe('pinned')
    expect(settings.ai.preset).toBe('deepseek')
  })

  it('clamps widget opacity and keeps arbitrary widget modes invalid-safe', () => {
    const settings = normalizeSettings({ widget: { opacity: 2, mode: 'nope' } })
    expect(settings.widget.opacity).toBe(1)
    expect(settings.widget.mode).toBe('pinned')
  })

  it('migrates v0.2 widget mode and keeps the new display options', () => {
    const settings = normalizeSettings({
      widget: { mode: 'recent', display: 'collapsed', collapsedStyle: 'icon', defaultView: 'all' }
    })
    expect(settings.widget.defaultView).toBe('all')
    expect(settings.widget.display).toBe('collapsed')
    expect(settings.widget.collapsedStyle).toBe('icon')
    const migrated = normalizeSettings({ widget: { mode: 'recent' } })
    expect(migrated.widget.defaultView).toBe('recent')
  })

  it('keeps valid custom values and source overrides', () => {
    const settings = normalizeSettings({
      theme: 'light',
      density: 'compact',
      sources: { overrides: { 'edge:Default': false, bad: 'yes' } },
      ai: { preset: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen', taxonomy: ['A', 'B'] }
    })
    expect(settings.theme).toBe('light')
    expect(settings.density).toBe('compact')
    expect(settings.sources.overrides).toEqual({ 'edge:Default': false })
    expect(settings.ai.preset).toBe('ollama')
    expect(settings.ai.taxonomy).toEqual(['A', 'B'])
  })

  it('never exposes the encrypted key to the renderer', () => {
    const settings = normalizeSettings({ ai: { apiKeyEncrypted: 'enc:secret' } })
    const view = sanitizeForRenderer(settings)
    expect(view.ai.hasKey).toBe(true)
    expect('apiKeyEncrypted' in view.ai).toBe(false)
  })
})
