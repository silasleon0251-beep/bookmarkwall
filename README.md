# 书签墙（BookmarkWall）

把 Edge、Chrome、夸克、豆包等浏览器里散落的收藏，合并成一堵可以在桌面浏览、搜索、整理的卡片墙。点击卡片用默认浏览器打开，标签、备注、置顶和排序都保存在本机。

**v0.4.1** 修复了异常记录导致整批本地书签丢失、恢复整理信息时回退其他数据的问题。新增外部 JSON 备份恢复，并改进小组件操作同步和快捷键冲突反馈。详见[开发与验证记录](docs/dev/2026-12-16-v0.4.1-devlog.md)。

v0.3 起，常驻后台的是一个轻量原生宿主（托盘 / 快捷键 / 桌面小组件 / 快速搜索）；完整的 Electron 主窗口只在需要时启动，关闭后完全退出，不再占用后台内存。

v0.5 在主窗口顶部提供设置、快捷搜索和桌面小组件入口。侧栏可展开或收起，书签墙可切换小卡片、中卡片、大卡片和列表。重启恢复侧栏、页面、搜索、排序和筛选。设置支持松绿、湖蓝、浅紫和暖橘四种主题色，可以与浅色、深色或跟随系统一起使用。

> 浏览器书签文件全程只读。应用不会写回、删除或移动任何浏览器数据。
>
> 新增/编辑/删除只作用于应用内“本地书签”，不会修改浏览器。

![书签墙界面](docs/screenshot.png)

| 快捷搜索 | 桌面小组件 |
|---|---|
| ![快捷面板](docs/quick.png) | ![桌面小组件](docs/widget.png) |

> 截图使用虚构示例数据生成，不包含任何真实书签或个人信息。

## 下载

已构建的 Windows 安装包和便携版见 [GitHub Releases](https://github.com/silasleon0251-beep/bookmarkwall/releases)，本地产物在 `release/`。v0.5.3 安装包包含原生宿主；桌面快捷方式会自动把启动转交给宿主。GitHub 上的 Release 是否已更新到 0.5.1，以发布页为准。

## 功能

- **多来源合并**：自动识别 Edge、Chrome、Chrome 备份、夸克、豆包、千问的书签文件，按 URL 去重，卡片标注来源。
- **低内存常驻**：原生 C# WinForms 宿主负责后台；关闭主窗口后无 Electron 进程。小组件保留窗口以便快速再次展开。
- **快捷面板**：`Ctrl+Alt+K` 全局呼出原生搜索窗口，支持标题/域名/标签/文件夹/备注、多关键词、中文全拼与首字母；方向键选择、Enter 打开、Esc/失焦隐藏。
- **主界面布局**：顶部提供搜索、新建、页面、设置和桌面工具。卡片样式、排序和分组可以直接切换。批量操作、检查和 AI 位于“更多”。
- **主界面页面**：内置“全部”页 + 多个自定义页面；页面可新建/重命名/删除/拖拽排序，支持 Emoji 图标、纯色或渐变背景；卡片可加入多个页面。
- **本地虚拟文件夹**：无限嵌套、空文件夹、重命名、删除时子项移父级；一张卡片最多归属一个本地文件夹；浏览器文件夹保持只读。
- **右键体系**：卡片、空白处、标签、文件夹、分组标题各有独立菜单；空白处可新建书签/文件夹/页面、粘贴链接、切换排序/分组/卡片大小。
- **拖拽**：卡片整卡拖动排序；拖到页面标签加入页面，拖到本地文件夹改变归属；页面标签可拖动排序。
- **本地图标**：本地书签可上传 PNG/ICO/WebP 图标；浏览器卡片不能改图标。
- **桌面小组件**：展开为自适应图标网格，默认 4×2，放大后增加行列，可翻页；支持置顶/最近/全部、搜索、标签/本地文件夹/集合筛选；主题有跟随系统/深色/浅色/暖色/冷色/纸感，图标大小可调。打开链接成功后自动收起。可以选择带文字的胶囊或仅显示图标。小组件默认收起，鼠标移入约 0.2 秒后展开，移出约 0.35 秒后收起。拖动结束时可吸附屏幕或其他窗口边缘，并在展开和收起时尽量保持边缘位置。置顶可在设置中调整。位置、尺寸、视图、筛选和页码会保存。展开窗口默认 400 × 420，可拖动边缘或右下角调整，右键窗口标题区域可恢复默认大小。搜索、筛选和翻页不会改变尺寸。拖动窗口边缘时，网格会自动调整行列并尽量保留当前书签位置。
- **小组件整理**：置顶、取消置顶、隐藏、取消隐藏；复杂编辑回主界面。
- **全量卡片墙**：favicon + 域名色块 / 按需网页截图；默认大卡片约 3 列，卡片大小、UI 缩放、图标缩放可调。
- **搜索与筛选**：标题、网址、域名、文件夹、标签、备注全文搜索；来源、文件夹、标签、集合筛选。
- **智能视图**：最近添加、最近打开、常用、未分类、已置顶、AI 建议、可能重复、失效链接、已隐藏。
- **本地整理**：本地新增/编辑/删除、标签、备注、置顶、隐藏、拖拽自定义排序、多选批量操作、标签重命名/合并/删除、最近 20 步撤销。
- **集合与保存视图**：把书签加入自定义集合；保存当前搜索/筛选/排序为视图；全部保存在本地。
- **预览截图**：鼠标悬停或右键按需在后台截取网页封面，缓存后可离线查看。
- **失效检查**：404/410 判为失效，403/429/超时单独标记，不会误删书签。
- **备份与迁移**：自动每日备份 + 手动备份；导出 JSON、导出 Netscape HTML、导入 HTML。
- **AI 分类（可选）**：兼容 OpenAI Chat Completions 接口，支持 DeepSeek / OpenAI / Ollama / 自定义；结果需人工确认后应用。
- **桌面集成**：原生托盘、三个全局快捷键、单实例、窗口/挂件位置记忆、开机自启（安装版）。

## 内存与进程

v0.3 的常驻后台是原生宿主，不再保留 Electron 进程：

| 场景 | 专用工作集（v0.5.3 历史实测） |
|---|---:|
| 关闭主窗口，仅宿主 | 约 5–15 MB |
| 小组件收起胶囊（20 条示例） | 约 5 MB（展开后主动 GC/回收工作集） |
| 小组件展开（4×2 图标网格，20 条示例） | 约 36 MB |
| 原生快捷面板打开 | 约 16–40 MB（测量时机有波动） |
| 主窗口打开 | 仍为 Electron 水平（约 250–300 MB，仅在主动使用时） |

小组件按页绘制当前可见网格，不创建数千个控件，也不加载网页内容。v0.5.5 保留隐藏窗口以减少重复创建，实际内存占用可能高于上表。

## 环境要求

- Windows 10/11 x64
- Node.js ≥ 22（当前开发环境 Node 24）
- npm（项目使用 npm，不需要 pnpm）
- 运行安装版需要 .NET Framework 4.8（Windows 10 1903+/Windows 11 已内置）
- 从源码构建原生宿主需要 .NET SDK 8+（当前开发环境 .NET 10）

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
npm run build          # 类型检查 + 打包 Electron 到 out/
npm run host:build     # 编译原生宿主到 native/dist/
npm run host:test      # 原生宿主单元测试（xUnit）
npm run dist           # build + host:build + 生成安装包/便携版
npm run dist:portable  # 只生成 portable exe
npm run dist:dir       # 只生成未打包目录，便于快速验证
```

打包产物：

- `release/书签墙-Setup-0.5.6.exe`：按用户安装，自动创建桌面/开始菜单快捷方式
- `release/书签墙-0.5.0-portable.exe`：免安装便携版
- `release/win-unpacked/书签墙.exe`：未压缩可执行文件
- `release/win-unpacked/resources/host/BookmarkWall.Host.exe`：原生宿主

桌面快捷方式启动 Electron 时会自动转交给宿主；宿主再按需启动完整主窗口。登录启动项直接运行宿主，不会打开主窗口。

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
library.json        标签 / 备注 / 图标 / 置顶 / 隐藏 / 顺序 / 集合 / 保存视图 / 本地文件夹 / 页面 / 图标引用
local.json          应用内新建的本地书签
icons/              本地书签自定义图标（PNG/ICO/WebP）
imported.json       本地导入的书签
health.json         失效检查结果（90 天清理）
state.json          主窗口位置与大小
widget-state.json   小组件收起/展开位置与形态（宿主管理）
widget-index.json   Electron 导出的紧凑索引
widget-index.host.json  宿主离线重建的索引缓存
widget-sources.json 来源清单（宿主离线刷新用）
widget-commands.json 小组件置顶/隐藏命令队列
backups/            自动备份（最近 20 份 + 每日 7 份）
cache/favicons/     favicon 缓存（30 天）
cache/shots/        网页截图缓存（30 天）
cache/sources/      原始书签快照
logs/               运行日志（5MB × 3，轮转；不记录完整 URL）
```

设置里可以打开数据目录/日志目录，也可以清除图片缓存。

## 备份、恢复与迁移

打开“设置 → 备份与数据”，可以从备份历史恢复，或点击“从 JSON 备份恢复”选择另一台电脑导出的书签墙 JSON。确认框会显示本地书签、导入书签和整理记录的条数变化。恢复会替换数据，请先核对范围。程序会先创建并回读当前备份，失败时停止恢复。

- JSON 包含本地新建和导入的书签、整理信息、检查记录和可读取的自定义图标。恢复保留当前应用设置。迁移浏览器中的网址还需要浏览器自身同步或另行导出 HTML。
- 如果个别书签异常，程序会尽量读取正常条目，并把原文件保存在数据目录下的 `.corrupt-*` 副本中。整份本地书签或整理信息无法解析时，只尝试恢复对应部分。没有有效备份时会提示，直接退出不会写空文件覆盖原件。
- 主窗口关闭时，小组件操作会排队。主窗口重连后自动同步，暂时找不到来源的操作会保留等待重试。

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
3. 回到主界面点击“更多 → AI 分类”，对当前筛选结果批量分类
4. 在审阅面板中确认后应用；默认不会自动写入

调用 AI 时只发送标题、域名、文件夹路径和已有标签，不发送网页正文、Cookie 或完整 URL 参数。API Key 使用 Electron `safeStorage`（Windows DPAPI）加密保存，日志、导出和备份都不包含明文 Key。

## 测试

```powershell
npm run typecheck
npm test                 # 单元测试（解析、去重、存储、HTML 导入导出、过滤排序）
npm run test:e2e         # Playwright + Electron 端到端（fixture 数据、截图、持久化、导出）
npm run host:test        # 原生宿主 xUnit 测试（解析、去重、命令队列、拼音）
npm run readonly:record  # 记录真实浏览器书签文件哈希
npm run verify:readonly  # 校验应用运行后书签文件未被修改
```

E2E 会启动真实 Electron 窗口，使用临时 userData 目录，不会影响你的书签和本地数据。宿主内存可单独测量：

```powershell
powershell -File scripts/measure-host-memory.ps1
```

## 只读承诺与技术说明

- 主进程对浏览器书签文件只调用 `fs.readFile`，不会写入。
- 设置页明确标注“只读”，代码中不存在对书签源路径的写调用。
- 标签、备注、图标、排序、隐藏、集合、保存视图、本地文件夹、页面都在 `%APPDATA%\BookmarkWall\library.json`，采用临时文件 + 原子重命名写入，并保留轮转备份。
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

**关闭主窗口后还有进程吗？**
v0.3 起关闭主窗口会完全退出 Electron，只保留 `BookmarkWall.Host.exe` 原生宿主。托盘、快捷键和小组件继续工作；要彻底退出，右键托盘图标选择“退出”。

## 目录结构

```
src/main/          Electron 主进程：来源扫描、合并、存储、媒体、健康检查、AI、IPC
src/preload/       contextBridge 窄 API
src/renderer/      React 渲染层（卡片墙、抽屉、设置、AI 审阅）
shared/            主进程与渲染层共享类型 / zod schema / 默认值
native/            原生宿主（C# WinForms）与 xUnit 测试
tests/unit/        Vitest 单元测试
tests/e2e/         Playwright Electron 测试
scripts/           图标生成、只读校验、截图工具
docs/dev/          开发记录、版本发布记录、任务存档
build/             应用图标、NSIS 安装脚本
```

## 开发文档

开发记录、版本发布记录和阶段性存档统一放在 [docs/dev/](docs/dev/README.md)，文件命名规范为 `YYYY-MM-DD-vX.Y.Z-<type>.md`。

## 当前不做

- 写回浏览器书签（Chromium checksum/同步覆盖风险高；本地书签只导出 HTML）
- 云同步、账号、移动端
- 应用内嵌浏览器
- 真正的 Windows 壁纸层（WorkerW）；当前小组件是无边框悬浮面板，不是壁纸层
- Firefox / Brave 等更多浏览器来源（后续版本）

## License

MIT
