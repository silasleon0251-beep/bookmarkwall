import fs from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
}

export function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

export function readJsonUnknown(file: string): unknown | null {
  const text = readText(file)
  if (text == null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Never allow a later save to overwrite malformed data before preserving the original.
export function preserveOriginal(file: string): void {
  const source = fs.readFileSync(file)
  const copy = file + '.corrupt-' + createHash('sha256').update(source).digest('hex').slice(0, 16)
  if (fs.existsSync(copy) && fs.readFileSync(copy).equals(source)) return
  writeTextAtomic(copy, source)
}

export function writeTextAtomic(file: string, text: string | Buffer): void {
  ensureDir(path.dirname(file))
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    const fd = fs.openSync(tmp, 'wx')
    try {
      fs.writeFileSync(fd, text)
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(tmp, file)
  } catch (error) {
    try {
      fs.unlinkSync(tmp)
    } catch {
      /* ignore */
    }
    throw error
  }
}

export function writeJsonAtomic(file: string, value: unknown): void {
  writeTextAtomic(file, `${JSON.stringify(value, null, 2)}\n`)
}

export function statSafe(file: string): fs.Stats | null {
  try {
    return fs.statSync(file)
  } catch {
    return null
  }
}

export function fileExists(file: string): boolean {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

export function dirExists(dir: string): boolean {
  try {
    return fs.statSync(dir).isDirectory()
  } catch {
    return false
  }
}

export function removeFileSafe(file: string): void {
  try {
    fs.unlinkSync(file)
  } catch {
    /* ignore */
  }
}

export function listFiles(dir: string): string[] {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}
