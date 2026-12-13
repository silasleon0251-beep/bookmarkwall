import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const MODE = process.argv[2] === 'record' ? 'record' : 'verify'
const BASELINE = path.join('test-results', 'readonly-baseline.json')
const localAppData = process.env.LOCALAPPDATA ?? path.join(process.env.USERPROFILE ?? '', 'AppData', 'Local')

const BROWSERS = [
  { name: 'Edge', dir: path.join(localAppData, 'Microsoft', 'Edge', 'User Data'), backup: false },
  { name: 'Chrome', dir: path.join(localAppData, 'Google', 'Chrome', 'User Data'), backup: true },
  { name: '夸克', dir: path.join(localAppData, 'Quark', 'User Data'), backup: false },
  { name: '豆包', dir: path.join(localAppData, 'Doubao', 'User Data'), backup: false },
  { name: '千问', dir: path.join(localAppData, 'Qianwen', 'User Data'), backup: false }
]

function discover() {
  const files = []
  for (const browser of BROWSERS) {
    let profiles = []
    try {
      profiles = fs.readdirSync(browser.dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const profile of profiles) {
      if (!profile.isDirectory()) continue
      const base = path.join(browser.dir, profile.name)
      const bookmarks = path.join(base, 'Bookmarks')
      if (fs.existsSync(bookmarks)) {
        files.push({ browser: browser.name, label: `${browser.name} / ${profile.name}`, path: bookmarks })
      }
      if (browser.backup) {
        const backup = path.join(base, 'Bookmarks.bak')
        if (fs.existsSync(backup)) {
          files.push({ browser: browser.name, label: `${browser.name} 备份 / ${profile.name}`, path: backup })
        }
      }
    }
  }
  return files
}

function hash(file) {
  const buffer = fs.readFileSync(file)
  return {
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    size: buffer.length,
    mtime: fs.statSync(file).mtime.toISOString()
  }
}

function prefix(label, value) {
  return `${label.padEnd(26)} ${value}`
}

if (MODE === 'record') {
  const entries = discover().map((file) => ({ ...file, ...hash(file.path) }))
  fs.mkdirSync(path.dirname(BASELINE), { recursive: true })
  fs.writeFileSync(
    BASELINE,
    JSON.stringify({ recordedAt: new Date().toISOString(), entries }, null, 2),
    'utf8'
  )
  console.log(prefix('已记录', `${entries.length} 个书签文件`))
  for (const entry of entries) console.log(prefix(entry.label, entry.sha256.slice(0, 16)))
  process.exit(0)
}

if (!fs.existsSync(BASELINE)) {
  console.error('缺少基线文件，请先运行：node scripts/verify-readonly.mjs record')
  process.exit(2)
}

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'))
let changed = 0
let missing = 0
for (const entry of baseline.entries) {
  if (!fs.existsSync(entry.path)) {
    missing += 1
    console.error(prefix(entry.label, '文件已不存在'))
    continue
  }
  const current = hash(entry.path)
  if (current.sha256 !== entry.sha256) {
    changed += 1
    console.error(prefix(entry.label, `哈希变化 ${entry.sha256.slice(0, 12)} -> ${current.sha256.slice(0, 12)}`))
  } else {
    console.log(prefix(entry.label, '未改动'))
  }
}
console.log(`\n共 ${baseline.entries.length} 个文件，变化 ${changed} 个，缺失 ${missing} 个。`)
if (changed > 0 || missing > 0) {
  console.error('浏览器书签文件发生了变化！应用违反了只读承诺。')
  process.exit(1)
}
console.log('只读校验通过：所有浏览器书签文件均未被修改。')
