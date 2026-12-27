# Files 预期表现表

> **规范依据**：本文件遵循 `Chrona/docs/specs/README.md` 中的预期表现表规范。只描述外部可观测行为，后续测试请在标题中引用 `[FILES-NNN]`。

- **模块 / 子系统**：`files`
- **仓库位置**：`chrona-module-files`
- **ID 前缀**：`FILES`
- **最近核对**：2026-12-05（commit: `7f97286d770f13d766f6136dc61246c218fb51eb`）

静态核对 `module.config.ts`、`storage.config.ts`、`index.ts`、`files.ts`、`page.ts`、`page-ui.tsx` 与现有测试。`tested` 表示已有对应自动化断言，本次未运行测试，未确认通过；`implemented` 表示已有代码但对应自动化断言不足；`planned` 表示明确目标尚未实现。没有隔离验收证据。路径相对本仓。

## 1. 职责范围与非目标

- **职责范围**：本应用文档区域的列表、文本读取和写入、移动、回收、历史和恢复工具，以及 Web 文档浏览和编辑工作区。
- **明确非目标（Out of Scope）**：执行节点写入、永久删除及第三方脚本隔离。

## 统一 Files 0.2

[FILES-101 至 105](../../chrona-design/files.md) 由 `page-ui.tsx`、`editor.tsx`、`open-with.tsx`、`preview.tsx` 实现。`test.ts` 核对四入口注册及内容冲突。VIEWER-001 由注册测试覆盖，VIEWER-002 至 010 由 `test/page.bun.test.ts` 和 `test/preview-model.bun.test.ts` 覆盖目录、权限、定位、图片缩放和取消。Web 的 `integration/files-unified.browser-test.ts` 验证编辑与关联，`chat-viewport.browser-test.ts` 验证正文图片。节点编辑仅在宿主提供保存能力时开放，文档库编辑限完整文本。[FILES-103](../../chrona-design/files.md#files-103-扩展) 的关联配置、旧浏览器兼容与回退由 `open-with.tsx`、`test/open-with.bun.test.ts` 及 Web `integration/files-unified.browser-test.ts` 核对。

[FILES-102] 在 Web 壳 CSP 下验证 PDF 与通用二进制类型的 DOCX、PPTX、XLSX 内容可读；Office 不依赖外部服务。文档库与内嵌预览共用 `pdf.tsx`。由 `test/page.bun.test.ts` 以真实横版 PDF 验证本地 worker、单一下载、连续阅读、跳页、缩放、旋转、窄栏布局及失败重试；文档库模拟宿主，内嵌入口走 Web 文件预览接口。缩放百分比相对于整页适配。未提供全文检索。

[FILES-106] Web 只向 Files 工作区页面交付本栏目录与文件输入。打开文件、固定、切换分屏和关闭不弹出预览框，千行目录保持虚拟列表。具备保存能力的完整文本在原位编辑，切换标签保留原版本和修改，源码引用带行号。见 Web 的 chat-viewport.browser-test.ts。

[FILES-107] 项目按节点匹配，Run 读取不放宽为节点读取；文档目录和复制排他创建，用户可另存草稿。项目导航、CSV 引号与筛选、目录创建见 Web 的 integration/files-unified.browser-test.ts；来源与覆盖保护见 file-preview.bun.test.ts 和 files.bun.test.ts。未声明写入的节点只读，Office 未验收。

## 2. 核心功能预期表现表

| ID | 场景 / 前置条件 (Given) | 触发动作 (When) | 预期表现 (Then) | 异常 / 边界表现 | 验证层级与用例 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| FILES-001 | 具名 `documents` 目录存在，历史版本单独保存在 `versions` 树 | `files.list`（省略 `dir` 为根） | 返回 `dir,parent,entries,truncated`；可选 `filter` 在截断前按名称忽略大小写匹配，条目按名称排序，含名称、类型及完整相对路径，根的 `parent` 为 `null` | 空目录为空数组；不安全条目跳过，目录本身缺失/不安全返回 `error`；JSON 结果接近 16 KiB 时截断 | `Unit` `files.bun.test.ts` — `Files maps legal paths to disk and returns the same paths through list and read`（基本路径映射） | `tested` |
| FILES-002 | 文件存在且可读 | `files.read` | 文本返回字节 `size`、`mime`、`content,truncated`；二进制返回大小及 MIME | 非 UTF-8 或包含不适合文本预览的控制字节仅返回元数据；超预算文本标 `truncated:true` 和 `[truncated]`，JSON 不超过 16 KiB；缺失或不安全文件返回 `error` | `Unit` `integration/builtin-files.bun.test.ts` — `files rejects unsafe paths, links, oversized output; caps persisted versions and restores after restart`；`files.bun.test.ts` — `Files maps legal paths to disk and returns the same paths through list and read` | `tested` |
| FILES-003 | 目标为合法文档路径 | `files.write` | 创建父目录或替换 UTF-8 文件，返回 `{ok:true}`，保存变更前后版本；内容相同不增加历史版本 | 完整正文与 `expectedContent` 不符则拒绝，历史索引发布失败恢复原正文；非字符串正文、非法/不安全路径失败并返回 `error` | `Unit` `files.bun.test.ts` — `Files maps legal paths to disk and returns the same paths through list and read`、`Files rejects generated noncanonical paths before writing to disk`；`Integration` `integration/files-runtime.bun.test.ts` — `Files SDK preserves commit order, snapshots an external write once, and restores its bytes after restart` | `tested` |
| FILES-004 | 源文件/目录存在，目标尚未占用 | `files.move` | 移动文件或目录，返回 `{ok:true}`；源树文件记录删除标记，目标路径记录新版本 | 源缺失、目标占用或路径不安全返回 `error`；同一目标竞争仅一个移动成功，后续恢复仍可执行；失败时不能据错误推断所有历史均未写入 | `Integration` `integration/files-runtime.bun.test.ts` — `Files SDK allows one of two competing moves and accepts a restore after the conflict`；`integration/builtin-files.bun.test.ts` — `files fresh workspace: explicit external installation, owner tools, history and trash` | `tested` |
| FILES-005 | 文档或目录存在 | `files.delete` | 移至 `.trash/<id>/<原路径>`，返回 `{ok:true,path}`；保留原路径历史，回收路径可读 | 缺失/不安全路径返回 `error`；不执行永久删除 | `Integration` `integration/builtin-files.bun.test.ts` — `files fresh workspace: explicit external installation, owner tools, history and trash`；`integration/files-runtime.bun.test.ts` — `Files SDK preserves commit order, snapshots an external write once, and restores its bytes after restart` | `tested` |
| FILES-006 | 原路径有或没有已保存历史 | `files.history` | 返回最多最近 20 条版本，按记录顺序排列，含 `version,at,size,deleted,hash`；删除条目大小为 0、hash 为 null | 无历史返回空数组；同内容重复记录省略；已记录历史可在重启后查询；错误返回 `error` | `Integration` `integration/files-runtime.bun.test.ts` — `Files SDK preserves commit order, snapshots an external write once, and restores its bytes after restart`；`integration/builtin-files.bun.test.ts` — `files rejects unsafe paths, links, oversized output; caps persisted versions and restores after restart` | `tested` |
| FILES-007 | 已获得非删除历史版本 ID | `files.restore` | 恢复选定版本原始字节到指定路径，返回 `{ok:true}`，记录恢复前后版本 | 无效或删除标记版本返回 `{error:"Version not found"}`；已删除文件可恢复，失败不会阻止后续有效调用 | `Unit` `files.bun.test.ts` — `concurrent mutations preserve complete file bytes and history with one content write per success`；`Integration` `integration/files-runtime.bun.test.ts` — `Files SDK preserves commit order, snapshots an external write once, and restores its bytes after restart` | `tested` |
| FILES-008 | 同一应用收到多个文档变更请求 | 并发写入、移动、删除或恢复 | 成功请求按执行顺序产生完整文档内容和历史；外部内容变更在下次修改时保存一次 | 失败请求后可继续接受变更；没有事务回滚所有 I/O 部分失败的证据，未知结果需核对内容和历史 | `Unit` `files.bun.test.ts` — `concurrent mutations preserve complete file bytes and history with one content write per success`；`Integration` `integration/files-runtime.bun.test.ts` — 两个 `Files SDK` 用例 | `tested` |
| FILES-009 | 应用已激活并绑定 Web | 通知 `register` | 向 Web 注册 `main` 和 `sidebar`，主页面标题“文档”，工具为 list/read/write/delete | 登记错误传给内核，允许独立重试 | SDK `test.ts`，内核 `KERNEL-208` | `tested` |
| FILES-010 | 用户进入文档页 | 浏览目录或选择文件 | 根/上一级/面包屑导航，可进入 `.trash`，文件名及内容可见；Markdown 支持预览/源码切换 | 无选择显示引导，空目录提示，目录及文件加载失败均有重试；截断目录提示，二进制不可编辑；截断文本加载完整内容后才能编辑，失败显示重试 | `Browser` [Files workspace](../../chrona-module-web/integration/files-workspace.browser-test.ts)（`[FILES-010]`） | `tested` |
| FILES-011 | 选中完整可编辑文本 | 编辑、保存、取消或切换文件 | 按完整路径保留标签、草稿与基线，关闭脏标签、取消编辑或离开文档库先确认。保存时重读并提交 expectedContent | 保存期间只读且阻止切换；冲突保留草稿；目录操作不得移动编辑中的子项 | `Browser` `integration/files-workspace.browser-test.ts`、`integration/files-unified.browser-test.ts` | `tested` |
| FILES-012 | 文件已选中且不在编辑中 | 更多操作 → 移到回收站 | 用户确认后调用删除，成功清空选择并刷新目录 | 取消确认不删除；失败提示操作失败，等待时禁用对应操作 | `Browser` [Files workspace](../../chrona-module-web/integration/files-workspace.browser-test.ts)（`[FILES-012]`） | `tested` |
| FILES-013 | 调用公开文档工具 | 请求非法路径或遇文件系统错误 | 文档限定在应用区域，错误以 `error` 字段返回（最多 1000 字符），记录 `files/tool_failed` 及原因，变更失败另有 `mutation_failed` | 不安全路径/文件失败；未识别工具返回错误。日志内容尚缺专门断言 | `Unit` `files.bun.test.ts` — `Files rejects generated noncanonical paths before writing to disk`；`integration/builtin-files.bun.test.ts` — `files rejects unsafe paths, links, oversized output; caps persisted versions and restores after restart` | `tested` |
| FILES-014 | 文档目录有由外部创建的文件名 | `files.list` 后按返回路径 `files.read` | 列表中的文件路径均可以通过读取工具定位 | 跳过非法名称及过长路径 | `Unit` `files.bun.test.ts` — `Files only lists paths that read can address` | `tested` |

## 3. 模块级不变量与状态转换

- `FILES-004` 至 `FILES-008`：移动/回收记录原路径及目标路径的版本；恢复只接受非删除记录。同应用文档修改按顺序完成，失败后仍可接受后续修改。
- `FILES-010` 至 `FILES-012`：读取 → 查看 → 编辑 → 保存前核对 → 保存或冲突提示；未保存修改需确认放弃，回收操作需用户确认。当前工具调用没有独立审批状态。
- 阶段 5 浏览器用例验证 2 MiB 文件经 Files 页面流式上传、下载并逐字节一致，以及子目录深链接、刷新和浏览器返回。Web 宿主测试覆盖匿名、跨源、错误应用引用及过期页面 revision 的拒绝。[浏览器用例](../../chrona-module-web/integration/files-workspace.browser-test.ts) · [Web 行为表](../../chrona-module-web/docs/behavior-spec.md#23-应用页面登记资源隔离与文件预览)
- **关联全局不变量**：[系统不变量](../../Chrona/docs/specs/invariants.md)中的 `INV-003`、`INV-010`、`INV-022`。
- **验证缺口**：工具清单、安装和基础工具合同另见 `integration/manifest-examples.bun.test.ts` 的 `Files capability examples match its input and output contracts`、`integration/builtin-files.bun.test.ts` 的 `files fresh workspace: explicit external installation, owner tools, history and trash`。目录截断、过滤及历史索引发布失败见 `files.bun.test.ts` 的 `[FILES-107]`；部分 I/O 失败后的历史一致性及结构化日志缺验证。实时 SDK 测试 `files real SDK process registers and reads/writes content` 依赖运行环境，可能被跳过。所有文档 UI 和布局均待验证。

## 4. UI 与交互预期

[WEB-070] 非 Chat 的文档侧栏标明 Chrona 文档库，打开时重新读取目录，可手动刷新，空库可跳转到文件应用上传，仅使用 `list` 浏览目录，选择文件后跳转到独立页面。浏览器验证见 `../chrona-module-web/chat-viewport.browser-test.ts`。

### 4.1 必需状态覆盖

| 状态 | 预期可见表现 | 主要操作 / 下一步 | 验证用例 |
| :--- | :--- | :--- | :--- |
| **空态 (Empty)** | `This directory is empty.`；无文件选择时 `Select a file from the sidebar to view its content.` | 空库提示上传和项目文件引用方式，子目录可返回上一级 | `Manual` 待补（FILES-010） |
| **加载态 (Loading)** | `Loading directory…` / `Loading file…` | 等待列表或正文返回 | `Manual` 待补（FILES-010） |
| **错误态 (Error)** | `Could not load directory.` / `Could not load file.`；变更失败 `The operation failed. Try again.`；内容冲突明确告知 | Retry；保存冲突时复制草稿、取消编辑、重新核对 | `Manual` 待补（FILES-010/011/012） |
| **等待态 (Waiting)** | 回收及放弃草稿确认；保存待处理时正文只读、导航和相关操作受限，表单保存状态可见 | 确认或取消危险操作；等待变更返回 | `Manual` 待补（FILES-011/012） |
| **完成态 (Done)** | 展示正文或更新后的正文；移到回收站后返回选择文件引导并刷新列表 | 继续阅读、编辑其他文件 | `Manual` 待补（FILES-010/011/012） |

### 4.2 布局与文案检查

- [ ] 中英文按 locale 切换，使用共享 `SplitWorkspace`、`WorkspaceHeader`；完整文案核对待补。
- [ ] `1440×900` 主操作可见且控件对齐。
- [ ] `1024×768` 主操作可见且控件对齐。
- [ ] `390×844` 列表与正文可切换、主操作可达、无横向页面滚动。
- FILES-103：Web 的 `integration/files-unified.browser-test.ts` 已在三种视口、双主题和中英文下验证文件打开与 CSV 表格，无页面横向溢出；不代表其余工作区项目均已验收。

## 5. 变更记录（仅记录行为级变更）

| 日期 | 涉及 ID | 变更说明 |
| :--- | :--- | :--- |
| 2026-12-05 | FILES-001 至 FILES-014 | 初版建立，静态核对源码及现有测试 |
