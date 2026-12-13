import fs from 'node:fs'
import path from 'node:path'
import { ensureDir } from './store/atomic'

type Level = 'info' | 'warn' | 'error' | 'debug'

let logFile: string | null = null
let logDir: string | null = null
const MAX_BYTES = 5 * 1024 * 1024

export function initLogger(dir: string): void {
  logDir = dir
  ensureDir(dir)
  logFile = path.join(dir, 'main.log')
  rotateIfNeeded()
}

function rotateIfNeeded(): void {
  if (!logFile) return
  try {
    const stat = fs.statSync(logFile)
    if (stat.size < MAX_BYTES) return
  } catch {
    return
  }
  try {
    fs.renameSync(logFile, `${logFile}.1`)
    fs.rmSync(`${logFile}.2`, { force: true })
    fs.renameSync(`${logFile}.1`, `${logFile}.2`)
  } catch {
    /* ignore */
  }
}

export function log(level: Level, message: string, extra?: Record<string, unknown>): void {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${message}${
    extra ? ` ${JSON.stringify(extra)}` : ''
  }`
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
  if (!logFile) return
  try {
    fs.appendFileSync(logFile, `${line}\n`, 'utf8')
    rotateIfNeeded()
  } catch {
    /* ignore logging failures */
  }
}

export const logInfo = (message: string, extra?: Record<string, unknown>): void => log('info', message, extra)
export const logWarn = (message: string, extra?: Record<string, unknown>): void => log('warn', message, extra)
export const logError = (message: string, extra?: Record<string, unknown>): void => log('error', message, extra)
export const logDebug = (message: string, extra?: Record<string, unknown>): void => log('debug', message, extra)

export function getLogDir(): string {
  return logDir ?? ''
}
