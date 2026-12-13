import { z } from 'zod'
import type { AiMeta, HealthInfo, LocalItemMeta } from './types'

const dateString = z.string().catch('')

export const aiMetaSchema = z.object({
  category: z.string().catch(''),
  tags: z.array(z.string()).catch([]),
  summary: z.string().catch(''),
  model: z.string().catch(''),
  at: dateString,
  applied: z.boolean().catch(false)
})

export const localMetaSchema = z.object({
  tags: z.array(z.string()).catch([]),
  note: z.string().catch(''),
  pinned: z.boolean().catch(false),
  openCount: z.number().int().nonnegative().catch(0),
  lastOpenedAt: z.string().nullable().catch(null),
  cover: z.string().nullable().catch(null),
  ai: aiMetaSchema.nullable().catch(null)
})

export const librarySchema = z.object({
  version: z.number().catch(1),
  updatedAt: dateString,
  items: z.record(z.string(), localMetaSchema).catch({}),
  orders: z.record(z.string(), z.array(z.string())).catch({}),
  tagVocabulary: z.array(z.string()).catch([])
})

export const healthEntrySchema = z.object({
  status: z.enum(['ok', 'dead', 'unreachable', 'blocked', 'unknown']).catch('unknown'),
  httpStatus: z.number().optional(),
  checkedAt: dateString,
  finalUrl: z.string().optional(),
  message: z.string().optional()
})

export const healthStoreSchema = z.object({
  version: z.number().catch(1),
  updatedAt: dateString,
  items: z.record(z.string(), healthEntrySchema).catch({})
})

export const importedEntrySchema = z.object({
  title: z.string().default(''),
  url: z.string().default(''),
  folderPath: z.array(z.string()).default([]),
  addedAt: z.string().nullable().default(null)
})

export const importedStoreSchema = z.object({
  version: z.number().catch(1),
  updatedAt: dateString,
  items: z.array(importedEntrySchema).catch([])
})

export const aiSuggestionSchema = z.object({
  id: z.union([z.string(), z.number()]),
  category: z.string().catch('其他'),
  tags: z.array(z.string()).catch([]),
  summary: z.string().catch('')
})

export const aiResponseSchema = z.object({
  results: z.array(aiSuggestionSchema)
})

const EMPTY_LOCAL: LocalItemMeta = {
  tags: [],
  note: '',
  pinned: false,
  openCount: 0,
  lastOpenedAt: null,
  cover: null,
  ai: null
}

export function normalizeLocalMeta(raw: unknown): LocalItemMeta {
  const parsed = localMetaSchema.safeParse(raw)
  if (!parsed.success) return { ...EMPTY_LOCAL }
  const value = parsed.data
  return {
    tags: value.tags ?? [],
    note: value.note ?? '',
    pinned: value.pinned ?? false,
    openCount: value.openCount ?? 0,
    lastOpenedAt: value.lastOpenedAt ?? null,
    cover: value.cover ?? null,
    ai: (value.ai as AiMeta | null) ?? null
  }
}

export function normalizeHealth(raw: unknown): HealthInfo | null {
  const parsed = healthEntrySchema.safeParse(raw)
  return parsed.success ? (parsed.data as HealthInfo) : null
}

export function normalizeAiMeta(raw: unknown): AiMeta | null {
  const parsed = aiMetaSchema.safeParse(raw)
  return parsed.success ? (parsed.data as AiMeta) : null
}
