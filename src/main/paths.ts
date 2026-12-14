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
  widgetIndexFile: string
  widgetSourcesFile: string
  widgetCommandsFile: string
  widgetHostIndexFile: string
  backupDir: string
  cacheDir: string
  sourceCacheDir: string
  faviconDir: string
  shotDir: string
  coverDir: string
  iconDir: string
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
    widgetIndexFile: path.join(userData, 'widget-index.json'),
    widgetSourcesFile: path.join(userData, 'widget-sources.json'),
    widgetCommandsFile: path.join(userData, 'widget-commands.json'),
    widgetHostIndexFile: path.join(userData, 'widget-index.host.json'),
    backupDir: path.join(userData, 'backups'),
    cacheDir,
    sourceCacheDir: path.join(cacheDir, 'sources'),
    faviconDir: path.join(cacheDir, 'favicons'),
    shotDir: path.join(cacheDir, 'shots'),
    coverDir: path.join(cacheDir, 'covers'),
    iconDir: path.join(userData, 'icons'),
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
    paths.iconDir,
    paths.logDir
  ]) {
    ensureDir(dir)
  }
}
