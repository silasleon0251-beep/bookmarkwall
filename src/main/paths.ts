import path from 'node:path'
import { ensureDir } from './store/atomic'

export interface AppPaths {
  userData: string
  settingsFile: string
  libraryFile: string
  healthFile: string
  importedFile: string
  localFile: string
  stateFile: string
  widgetStateFile: string
  backupDir: string
  cacheDir: string
  sourceCacheDir: string
  faviconDir: string
  shotDir: string
  coverDir: string
  logDir: string
}

export function resolveAppPaths(userData: string): AppPaths {
  const cacheDir = path.join(userData, 'cache')
  return {
    userData,
    settingsFile: path.join(userData, 'settings.json'),
    libraryFile: path.join(userData, 'library.json'),
    healthFile: path.join(userData, 'health.json'),
    importedFile: path.join(userData, 'imported.json'),
    localFile: path.join(userData, 'local.json'),
    stateFile: path.join(userData, 'state.json'),
    widgetStateFile: path.join(userData, 'widget-state.json'),
    backupDir: path.join(userData, 'backups'),
    cacheDir,
    sourceCacheDir: path.join(cacheDir, 'sources'),
    faviconDir: path.join(cacheDir, 'favicons'),
    shotDir: path.join(cacheDir, 'shots'),
    coverDir: path.join(cacheDir, 'covers'),
    logDir: path.join(userData, 'logs')
  }
}

export function ensureAppPaths(paths: AppPaths): void {
  for (const dir of [
    paths.userData,
    paths.backupDir,
    paths.cacheDir,
    paths.sourceCacheDir,
    paths.faviconDir,
    paths.shotDir,
    paths.coverDir,
    paths.logDir
  ]) {
    ensureDir(dir)
  }
}
