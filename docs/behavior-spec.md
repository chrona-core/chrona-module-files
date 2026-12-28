# Files 预期表现表

> **规范依据**：本文件遵循 `Chrona/docs/specs/README.md` 中的预期表现表规范。只描述外部可观测行为，后续测试请在标题中引用 `[FILES-NNN]`。

- **模块 / 子系统**：`files`
- **仓库位置**：`chrona-module-files`
- **ID 前缀**：`FILES`
- **最近核对**：2026-12-28（工作区入口、旧文件链接和阅读器）

`tested` 表示已有对应自动化断言，不表示所有环境都已验证；`implemented` 表示已有代码但对应自动化断言不足；`planned` 表示明确目标尚未实现。路径相对本仓。

## 1. 职责范围与非目标

- **职责范围**：本应用文档区域的列表、文本读取和写入、移动、回收、历史和恢复工具，以及授权工作区浏览、内嵌编辑和旧文件链接兼容。
- **明确非目标（Out of Scope）**：执行节点写入、永久删除及第三方脚本隔离。

## 统一 Files 0.2

[FILES-101 至 105](../../chrona-design/files.md) 由 `page-ui.tsx`、`editor.tsx`、`open-with.tsx`、`preview.tsx` 实现。`test.ts` 核对页面注册及内容冲突。VIEWER-001 由注册测试覆盖，VIEWER-002 至 010 由 `test/page.bun.test.ts` 和 `test/preview-model.bun.test.ts` 覆盖目录、权限、定位、图片缩放和取消。Web 的 `integration/files-unified.browser-test.ts` 验证编辑与关联，`chat-viewport.browser-test.ts` 验证正文图片。节点编辑仅在宿主提供保存能力时开放，旧文件链接只读。[FILES-103](../../chrona-design/files.md#files-103-扩展) 的关联配置、旧浏览器兼容与回退由 `open-with.tsx`、`test/open-with.bun.test.ts` 及 Web `integration/files-unified.browser-test.ts` 核对。

[FILES-102] 在 Web 壳 CSP 下验证 PDF 与通用二进制类型的 DOCX、PPTX、XLSX 内容可读；Office 不依赖外部服务。旧文件链接与内嵌预览共用 `pdf.tsx`。由 `test/page.bun.test.ts` 以真实横版 PDF 验证本地 worker、单一下载、连续阅读、跳页、缩放、旋转、窄栏布局及失败重试；旧链接模拟宿主，内嵌入口走 Web 文件预览接口。缩放百分比相对于整页适配。未提供全文检索。

[FILES-106] Web 只向 Files 工作区页面交付本栏目录与文件输入。打开文件、固定、切换分屏和关闭不弹出预览框，千行目录保持虚拟列表。具备保存能力的完整文本在原位编辑，切换标签保留原版本和修改，源码引用带行号。见 Web 的 chat-viewport.browser-test.ts。

[FILES-107] 项目按节点匹配，Run 读取不放宽为节点读取；兼容工具保留排他创建目录和复制。项目导航见 `test/page.bun.test.ts`，来源与覆盖保护见 `file-preview.bun.test.ts` 和 `files.bun.test.ts`。未声明写入的节点只读。

## 2. 核心功能预期表现表

| ID | 场景 / 前置条件 (Given) | 触发动作 (When) | 预期表现 (Then) | 异常 / 边界表现 | 验证层级与用例 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| FILES-001 | 具名 `documents` 目录存在，历史版本单独保存在 `versions` 树 | `files.list`（省略 `dir` 为根） | 返回 `dir,parent,entries,truncated`；可选 `filter` 在截断前按名称忽略大小写匹配，条目按名称排序，含名称、类型及完整相对路径，根的 `parent` 为 `null` | 空目录为空数组；不安全条目跳过，目录本身缺失/不安全返回 `error`；JSON 接近预算时返回 `truncated:true,nextOffset`，原过滤条件配合 `offset` 续取 | `Unit` `files.bun.test.ts` — `Files maps legal paths to disk and returns the same paths through list and read`（基本路径映射） | `tested` |
| FILES-002 | 文件存在且可读 | `files.read` | 文本返回字节 `size`、`mime`、`content,truncated`；二进制返回大小及 MIME | 非 UTF-8 或包含不适合文本预览的控制字节仅返回元数据；超预算文本标 `truncated:true`，以 `nextOffset` 作为下页字节 `offset`，各页 `content` 可直接拼接，JSON 不超过 16 KiB；缺失或不安全文件返回 `error` | `Unit` `files.bun.test.ts` — `[FILES-001/002]`；`files.bun.test.ts` — `Files maps legal paths to disk and returns the same paths through list and read` | `tested` |
| FILES-003 | 目标为合法文档路径 | `files.write` | 创建父目录或替换 UTF-8 文件，返回 `{ok:true}`，保存变更前后版本；内容相同不增加历史版本 | 完整正文与 `expectedContent` 不符则拒绝，历史索引发布失败恢复原正文；非字符串正文、非法/不安全路径失败并返回 `error` | `Unit` `files.bun.test.ts` — `Files maps legal paths to disk and returns the same paths through list and read`、`Files rejects generated noncanonical paths before writing to disk`；`Integration` `integration/files-runtime.bun.test.ts` — `Files SDK preserves commit order, snapshots an external write once, and restores its bytes after restart` | `tested` |
| FILES-004 | 源文件/目录存在，目标尚未占用 | `files.move` | 移动文件或目录，返回 `{ok:true}`；源树文件记录删除标记，目标路径记录新版本 | 源缺失、目标占用或路径不安全返回 `error`；同一目标竞争仅一个移动成功，后续恢复仍可执行；移动前核对子树全部目标路径；移动后历史记录失败仍返回 `ok:true,path,historyIncomplete:true`，核对两侧历史，不重复移动 | `Integration` `integration/files-runtime.bun.test.ts` — `Files SDK allows one of two competing moves and accepts a restore after the conflict`；`integration/builtin-files.bun.test.ts` — `files fresh workspace: explicit external installation, owner tools, history and trash` | `tested` |
| FILES-005 | 文档或目录存在 | `files.delete` | 移至 `.trash/<id>/<原路径>`，返回 `{ok:true,path}`；保留原路径历史，回收路径可读 | 缺失、不安全或加回收前缀后子树路径不可寻址则拒绝；已回收但历史不全时仍返回回收路径及 `historyIncomplete:true` | `Integration` `integration/builtin-files.bun.test.ts` — `files fresh workspace: explicit external installation, owner tools, history and trash`；`integration/files-runtime.bun.test.ts` — `Files SDK preserves commit order, snapshots an external write once, and restores its bytes after restart` | `tested` |
| FILES-006 | 原路径有或没有已保存历史 | `files.history` | 按记录顺序分页返回版本，以 `nextOffset` 作为下页 `offset`，不按条数淘汰，含 `version,at,size,deleted,hash`；删除条目大小为 0、hash 为 null | 无历史返回空数组；同内容重复记录省略；已记录历史可在重启后查询；错误返回 `error` | `Integration` `integration/files-runtime.bun.test.ts` — `Files SDK preserves commit order, snapshots an external write once, and restores its bytes after restart`；`files.bun.test.ts` — `[FILES-006/007]` | `tested` |
| FILES-007 | 已获得非删除历史版本 ID | `files.restore` | 恢复选定版本原始字节到指定路径，返回 `{ok:true}`，记录恢复前后版本 | 恢复前核对普通文件、大小和 SHA-256，不符保留当前内容；无效或删除标记版本返回 `{error:"Version not found"}`；已删除文件可恢复，失败不会阻止后续有效调用 | `Unit` `files.bun.test.ts` — `concurrent mutations preserve complete file bytes and history with one content write per success`；`Integration` `integration/files-runtime.bun.test.ts` — `Files SDK preserves commit order, snapshots an external write once, and restores its bytes after restart` | `tested` |
| FILES-008 | 同一应用收到多个文档变更请求 | 并发写入、移动、删除或恢复 | 成功请求按执行顺序产生完整文档内容和历史；外部内容变更在下次修改时保存一次 | 失败请求后可继续接受变更；没有事务回滚所有 I/O 部分失败的证据，未知结果需核对内容和历史 | `Unit` `files.bun.test.ts` — `concurrent mutations preserve complete file bytes and history with one content write per success`；`Integration` `integration/files-runtime.bun.test.ts` — 两个 `Files SDK` 用例 | `tested` |
| FILES-009 | 应用已激活并绑定 Web | 通知 `register` | 只登记 `main`（只读工具和传输）与 `files.workspace` | 登记错误允许独立重试 | SDK `test.ts` | `tested` |
| FILES-010 | 进入 Files | 打开项目或授权目录 | 直接展示可用来源及匹配的收藏、最近打开；单一树，选文件后预览 | 空态、不可用与绑定失效可重试或返回，不自动换主机 | `Browser` `test/page.bun.test.ts` | `tested` |
| FILES-011 | 显式旧文件链接 | 读取文件 | 单文件只读预览、下载原件 | 不展示独立库、上传、新建、回收站，不将节点异常当旧链接 | `Browser` `test/page.bun.test.ts` | `tested` |
| FILES-012 | 打开 Markdown | 切换宽度或源码 | 标题保留原级别、正文统一对齐，支持锚点及局部横滚 | 分栏、手机不溢出，默认聊天模式不变 | `Browser` `test/page.bun.test.ts` | `tested` |
| FILES-013 | 调用公开文档工具 | 请求非法路径或遇文件系统错误 | 文档限定在应用区域，错误以 `error` 字段返回（最多 1000 字符），记录 `files/tool_failed` 及原因，变更失败另有 `mutation_failed` | 不安全路径/文件失败；未识别工具返回错误。日志内容尚缺专门断言 | `Unit` `files.bun.test.ts` — `Files rejects generated noncanonical paths before writing to disk`；`files.bun.test.ts` — `Files only lists paths that read can address` | `tested` |
| FILES-014 | 文档目录有由外部创建的文件名 | `files.list` 后按返回路径 `files.read` | 列表中的文件路径均可以通过读取工具定位 | 跳过非法名称及过长路径 | `Unit` `files.bun.test.ts` — `Files only lists paths that read can address` | `tested` |

## 3. 模块级不变量与状态转换

- `FILES-004` 至 `FILES-008`：移动/回收记录原路径及目标路径的版本；恢复只接受非删除记录。同应用文档修改按顺序完成，失败后仍可接受后续修改。
- `FILES-010` 至 `FILES-012`：节点绑定核对 → 目录 → 文件；按名称搜索遍历全部可见目录和匹配项，节点截断或目录不可读明确提示部分结果；旧链接单独处理，不作为默认来源。
- **关联全局不变量**：[系统不变量](../../Chrona/docs/specs/invariants.md)中的 `INV-003`、`INV-010`、`INV-022`。
- **验证缺口**：工具清单、安装和基础工具合同另见 `integration/manifest-examples.bun.test.ts` 的 `Files capability examples match its input and output contracts`、`integration/builtin-files.bun.test.ts` 的 `files fresh workspace: explicit external installation, owner tools, history and trash`。目录截断、过滤及历史索引发布失败见 `files.bun.test.ts` 的 `[FILES-107]`；部分 I/O 失败后的历史一致性及结构化日志缺验证。实时 SDK 测试 `files real SDK process registers and reads/writes content` 依赖运行环境，可能被跳过。独立页面使用模拟宿主，真实 Web 壳和远端重连待联调。

## 4. UI 与交互预期

[FILES-106] 关闭后重开先核验版本与授权，切换文件不串页。大文本首屏可读和完整渲染分开验收。

### 4.1 必需状态覆盖

| 状态 | 预期可见表现 | 主要操作 / 下一步 | 验证用例 |
| :--- | :--- | :--- | :--- |
| **空态 (Empty)** | 无可用工作区时提示连接并授权；未选文件时提示从树选择 | 刷新或选择文件 | `Browser` FILES-010 |
| **加载态 (Loading)** | 正在读取工作区、目录或文件 | 等待返回，不展示其他来源文件 | `Browser` FILES-010/106 |
| **错误态 (Error)** | 来源不可用、绑定已变更或读取失败 | 刷新、返回工作区列表或重试 | `Browser` FILES-010/106 |
| **等待态 (Waiting)** | 重开核验授权与版本，不提前显示上次正文 | 可切换文件或关闭 | `Browser` FILES-010/106 |
| **完成态 (Done)** | 工作区树与选中文件；旧链接只显示单文件 | 阅读、切换宽度或源码、下载 | `Browser` FILES-010/011/012 |

### 4.2 布局与文案检查

- [x] FILES-012：中英文、深浅色的 1800×900、1440×900、1024×768、390×844 全宽及模拟半宽阅读区。检查标题层级、正文左边线、代码与表格局部滚动、页面无横向溢出。
- [x] FILES-010：手机工作区先展示文件树，选中文件后切到预览。
- [ ] 真实 Web 壳内的分栏、工具栏和完整文案核对。
- FILES-103：Web 的 `integration/files-unified.browser-test.ts` 已在三种视口、双主题和中英文下验证文件打开与 CSV 表格，无页面横向溢出；不代表其余工作区项目均已验收。

## 5. 变更记录（仅记录行为级变更）

| 日期 | 涉及 ID | 变更说明 |
| :--- | :--- | :--- |
| 2026-12-29 | FILES-001、002、004 至 007、010 | 续页、移动与回收的部分结果、历史完整性和工作区名称搜索 |
| 2026-12-28 | FILES-009 至 FILES-012、FILES-106 | 下线文档库入口，保留旧文件读取；工作区选择、文件 Markdown 和大文本首屏回归 |
| 2026-12-05 | FILES-001 至 FILES-014 | 初版建立，静态核对源码及现有测试 |
