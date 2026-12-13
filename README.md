# 书签墙（BookmarkWall）

把 Edge、Chrome、夸克、豆包等浏览器里散落的收藏，合并成一堵可以在桌面浏览、搜索、整理的卡片墙。点击卡片用默认浏览器打开，标签、备注、置顶和排序都保存在本机。

> 浏览器书签文件全程只读。应用不会写回、删除或移动任何浏览器数据。
>
> 新增/编辑/删除只作用于应用内“本地书签”，不会修改浏览器。

![书签墙界面](docs/screenshot.png)

| 快捷搜索 | 桌面小组件 |
|---|---|
| ![快捷面板](docs/quick.png) | ![桌面小组件](docs/widget.png) |

> 截图使用虚构示例数据生成，不包含任何真实书签或个人信息。

## 下载

已构建的 Windows 安装包和便携版见 [GitHub Releases](https://github.com/silasleon0251-beep/bookmarkwall/releases)。

## 功能

- **多来源合并**：自动识别 Edge、Chrome、Chrome 备份、夸克、豆包、千问的书签文件，按 URL 去重，卡片标注来源。
- **快捷面板**：`Ctrl+Alt+K` 全局呼出悬浮搜索，支持标题/域名/标签/文件夹/备注、多关键词、中文全拼与首字母；方向键选择、Enter 打开、Esc/失焦隐藏。
- **桌面小组件**：无边框悬浮面板，显示置顶/最近收藏，支持拖动、位置记忆、透明度、置顶开关。
- **全量卡片墙**：favicon + 域名色块 / 按需网页截图，支持紧凑/舒适密度、按文件夹分组。
- **搜索与筛选**：标题、网址、域名、文件夹、标签、备注全文搜索；来源、文件夹、标签、集合筛选。
- **智能视图**：最近添加、最近打开、常用、未分类、已置顶、AI 建议、可能重复、失效链接、已隐藏。
- **本地整理**：本地新增/编辑/删除、标签、备注、置顶、隐藏、拖拽自定义排序、多选批量操作、标签重命名/合并/删除、最近 20 步撤销。
- **集合与保存视图**：把书签加入自定义集合；保存当前搜索/筛选/排序为视图；全部保存在本地。
- **预览截图**：鼠标悬停或右键按需在后台截取网页封面，缓存后可离线查看。
- **失效检查**：404/410 判为失效，403/429/超时单独标记，不会误删书签。
- **备份与迁移**：自动每日备份 + 手动备份；导出 JSON、导出 Netscape HTML、导入 HTML。
- **AI 分类（可选）**：兼容 OpenAI Chat Completions 接口，支持 DeepSeek / OpenAI / Ollama / 自定义；结果需人工确认后应用。
- **桌面集成**：托盘、三个全局快捷键、关闭到托盘、单实例、窗口位置记忆、开机自启（安装版）。

## 环境要求

- Windows 10/11 x64
- Node.js ≥ 22（当前开发环境 Node 24）
- npm（项目使用 npm，不需要 pnpm）

## 开发

```powershell
npm install
npm run dev
```

如果 Electron 下载慢，项目 `.npmrc` 已配置 npmmirror 镜像；也可以手动：

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
node node_modules/electron/install.js
```

## 构建与打包

```powershell
npm run build          # 类型检查 + 打包渲染层/主进程到 out/
npm run dist           # 生成 NSIS 安装包 + portable exe（release/）
npm run dist:portable  # 只生成 portable exe
npm run dist:dir       # 只生成未打包目录，便于快速验证
```

打包产物：

- `release/书签墙-Setup-0.2.0.exe`：按用户安装，自动创建桌面/开始菜单快捷方式
- `release/书签墙-0.2.0-portable.exe`：免安装便携版
- `release/win-unpacked/书签墙.exe`：未压缩可执行文件

## 数据来源

| 来源 | 路径 |
|---|---|
| Edge | `%LOCALAPPDATA%\Microsoft\Edge\User Data\*\Bookmarks` |
| Chrome | `%LOCALAPPDATA%\Google\Chrome\User Data\*\Bookmarks` |
| Chrome 备份 | 同目录 `Bookmarks.bak`（当前 Bookmarks 为空时自动启用） |
| 夸克 | `%LOCALAPPDATA%\Quark\User Data\*\Bookmarks` |
| 豆包 | `%LOCALAPPDATA%\Doubao\User Data\*\Bookmarks` |
| 千问 | `%LOCALAPPDATA%\Qianwen\User Data\*\Bookmarks` |
| 本地书签 | 应用内“新建”创建，存于 `%APPDATA%\BookmarkWall\local.json` |
| 本地导入 | 应用内“设置 → 备份与数据 → 导入书签 HTML” |
| 自定义 | 设置 → 数据源 → 添加文件（任意 Chromium 格式 Bookmarks） |

应用会为每个成功解析的来源保留一份原始 JSON 快照到 `cache/sources/`。即使浏览器轮转或覆盖了 `.bak`，也可以继续用最近的快照展示并给出提示。

## 本地数据位置

默认：`%APPDATA%\BookmarkWall\`

```
settings.json       设置（AI Key 使用 Windows DPAPI 加密）
library.json        标签 / 备注 / 置顶 / 隐藏 / 打开记录 / 顺序 / 集合 / 保存视图
local.json          应用内新建的本地书签
imported.json       本地导入的书签
health.json         失效检查结果（90 天清理）
state.json          主窗口位置与大小
widget-state.json   桌面小组件位置与大小
backups/          自动备份（最近 20 份 + 每日 7 份）
cache/favicons/   favicon 缓存（30 天）
cache/shots/      网页截图缓存（30 天）
cache/sources/    原始书签快照
logs/             运行日志（5MB × 3，轮转；不记录完整 URL）
```

设置里可以打开数据目录/日志目录，也可以清除图片缓存。

## 快捷键

| 快捷键 | 作用 |
|---|---|
| `/` | 聚焦搜索 |
| 方向键 | 在卡片之间移动焦点 |
| `Enter` | 打开当前卡片 |
| `Esc` | 关闭抽屉/设置，或清空搜索/选择 |
| `Ctrl+A` | 全选当前结果 |
| `Ctrl+Z` | 撤销最近一次整理操作 |
| `Ctrl+,` | 打开设置 |
| `Ctrl+Alt+B`（默认） | 全局呼出/隐藏书签墙 |
| `Ctrl+Alt+K`（默认） | 全局呼出快捷搜索面板 |
| `Ctrl+Alt+Shift+W`（默认） | 全局显示/隐藏桌面小组件 |

三个全局快捷键都可以在“设置 → 快捷与小组件”中修改或禁用。

## 失效检查规则

- `2xx / 3xx`：正常
- `404 / 410`：失效
- `401 / 403 / 429`：被拦截（不判定为失效）
- 超时、DNS 失败、TLS 错误：无法访问
- 本地 `file://`：文件是否存在
- 检查使用独立请求，不带浏览器 Cookie；不会自动删除任何书签

## AI 配置

1. 设置 → AI，选择预设（DeepSeek / OpenAI / Ollama / 自定义）
2. 填写 Base URL、模型、API Key，点击“测试连接”
3. 回到主界面点击工具栏的 ✨，对当前筛选结果批量分类
4. 在审阅面板中确认后应用；默认不会自动写入

调用 AI 时只发送标题、域名、文件夹路径和已有标签，不发送网页正文、Cookie 或完整 URL 参数。API Key 使用 Electron `safeStorage`（Windows DPAPI）加密保存，日志、导出和备份都不包含明文 Key。

## 测试

```powershell
npm run typecheck
npm test                 # 单元测试（解析、去重、存储、HTML 导入导出、过滤排序）
npm run test:e2e         # Playwright + Electron 端到端（fixture 数据、截图、持久化、导出）
npm run readonly:record  # 记录真实浏览器书签文件哈希
npm run verify:readonly  # 校验应用运行后书签文件未被修改
```

E2E 会启动真实 Electron 窗口，使用临时 userData 目录，不会影响你的书签和本地数据。

## 只读承诺与技术说明

- 主进程对浏览器书签文件只调用 `fs.readFile`，不会写入。
- 设置页明确标注“只读”，代码中不存在对书签源路径的写调用。
- 标签、备注、排序、隐藏、集合、保存视图都在 `%APPDATA%\BookmarkWall\library.json`，采用临时文件 + 原子重命名写入，并保留轮转备份。
- 本地新增/编辑/删除只写入 `local.json`；浏览器来源始终只读。
- 不注入浏览器、不安装扩展、不修改系统书签数据库。

## 常见问题

**Chrome 显示 0 条，但“Chrome 备份”有 77 条？**
Chrome 当前 `Bookmarks` 文件为空，应用自动把 `Bookmarks.bak` 作为备份来源。可以同时启用两者，重复项会自动合并。若你后来在 Chrome 里新增了书签，应用会在刷新后自动读取新的 `Bookmarks`。

**favicon 是白色方块或首字母？**
部分网站图标本身是白色或透明。卡片会显示首字母色块 + 右下角小图标；加载失败时只显示首字母，不影响打开。

**截图失败/显示登录页？**
预览会在后台以未登录状态访问目标网页。登录墙、反爬、证书错误会导致截图失败或显示登录页；可以右键卡片重试，或在设置里关闭悬停自动生成。

**全局快捷键没反应？**
可能被其他程序占用。设置 → 快捷与小组件里修改三个快捷键，点“应用快捷键”，会显示每个快捷键是否注册成功。

**快捷面板没出现？**
确认设置里的快捷面板快捷键已生效；也可以从托盘菜单“快速搜索…”打开。面板失焦会自动隐藏，按 Esc 也可关闭。

**关闭窗口后进程还在？**
默认“关闭时最小化到托盘”。右键托盘图标可以退出；也可以在设置里关闭该选项。

## 目录结构

```
src/main/          Electron 主进程：来源扫描、合并、存储、媒体、健康检查、AI、IPC
src/preload/       contextBridge 窄 API
src/renderer/      React 渲染层（卡片墙、抽屉、设置、AI 审阅）
shared/            主进程与渲染层共享类型 / zod schema / 默认值
tests/unit/        Vitest 单元测试
tests/e2e/         Playwright Electron 测试
scripts/           图标生成、只读校验、截图工具
docs/dev/          开发记录、版本发布记录、任务存档
build/             应用图标
```

## 开发文档

开发记录、版本发布记录和阶段性存档统一放在 [docs/dev/](docs/dev/README.md)，文件命名规范为 `YYYY-MM-DD-vX.Y.Z-<type>.md`。

## 当前不做

- 写回浏览器书签（Chromium checksum/同步覆盖风险高；本地书签只导出 HTML）
- 云同步、账号、移动端
- 应用内嵌浏览器
- 真正的 Windows 壁纸层（WorkerW）；当前小组件是无边框悬浮面板，不是壁纸层
- Firefox / Brave 等更多浏览器来源（v2.1+）

## License

MIT
