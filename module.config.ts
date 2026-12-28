import { defineModule } from "chrona";
import { z } from "zod";

const references = z.array(z.string().regex(/^[a-z][a-z0-9-]{0,40}\/[a-z][a-z0-9-]{0,40}$/)).max(100);
const associations = z.array(z.string().regex(/^\.[a-z0-9_+-]{1,64}=(builtin|[a-z][a-z0-9-]{0,40}\/[a-z][a-z0-9-]{0,40})$/)).max(256);

const metadata = {
  schema: 1,
  title: "Files",
  titleZh: "文件",
  description: "浏览授权工作区和项目文件，预览并下载文件。",
  descriptionEn: "Browse authorized workspaces and projects, preview files and download originals.",
  category: "Productivity",
  categoryZh: "效率工具",
  icon: "folder-open"
} as const;

export default defineModule({
  name: "files",
  skills: [
    { name: "chrona-files", description: "浏览文档、编辑与历史恢复", entry: "skills/chrona-files/SKILL.md" },
  ],
  version: "0.2.0",
  description: "Browse, read, write and organize documents; inspect and restore file history.",

  provides: { documents: "1.0.0" },

  dependencies: { "web.pages": { version: "^1.3.0" } },

  data: {
    schema: 1,
    storage: { documents: { kind: "tree", area: "content" }, versions: { kind: "tree", area: "data" } },
  },

  settings: {
    openWith: {
      title: "打开方式 / Open with",
      description: "每行一项，排序和停用使用 app/page，关联使用 .csv=app/page 或 .csv=builtin。One entry per line.",
      apply: "reload",
      schema: z.strictObject({
        order: references.describe("优先顺序 / Order").optional(),
        disabled: references.describe("停用 / Disabled").optional(),
        preview: associations.describe("预览 / Preview").optional(),
        edit: associations.describe("编辑 / Edit").optional(),
      }).meta({ "x-chrona-disjoint-lists": ["order", "disabled"] }).default({}),
    },
  },

  tools: {
    "file-transfer": {
      contract: "documents",
      description: "Grant Web one authenticated upload or download for an application file reference.",
      visibility: ["modules"],
      idempotent: true,
      readOnly: true,
      agent: "never",
      input: z.strictObject({
        action: z.enum(["read", "write"]),
        ref: z.string(),
        name: z.string().optional(),
        mime: z.string().optional(),
      }),
      output: z.strictObject({ port: z.int(), token: z.string() }),
    },
    list: {
      description: "List a document directory.",
      examples: [
        { args: { dir: "reports" }, result: { dir: "reports", parent: "", entries: [], truncated: false } },
      ],
      sideEffects: [],
      errors: [
        {
          code: "error",
          description: "The directory is missing or unsafe.",
          recovery: "Check the directory path and use a path inside the documents area.",
        },
      ],
      input: z.strictObject({
        offset: z.int().nonnegative().describe("Resume with nextOffset using the same dir and filter.").optional(),
        filter: z.string().describe("Case-insensitive name substring applied before pagination.").optional(),
        dir: z.string().describe("Directory relative to the content root. Omit or use an empty string for the root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed.").optional(),
      }),
      output: z.union([
        z.strictObject({
          dir: z.string().describe("Directory path relative to the content root. The root is returned as an empty string."),
          parent: z.string().nullable(),
          entries: z.array(z.strictObject({
              name: z.string(),
              kind: z.enum(["directory", "file"]),
              path: z.string().describe("Safe file or directory path relative to the content root."),
            })),
          truncated: z.boolean(),
          nextOffset: z.int().optional(),
        }),
        z.strictObject({ error: z.string() }),
      ]),
    },
    read: {
      contract: "documents",
      description: "Read a UTF-8 text page; concatenate content in order using nextOffset until truncated is false. Binary files return metadata only.",
      examples: [{ args: { path: "reports/summary.txt" } }],
      sideEffects: [],
      errors: [
        {
          code: "error",
          description: "The file is missing or unsafe.",
          recovery: "Check the file path with files.list.",
        },
      ],
      visibility: ["modules", "owner"],
      input: z.strictObject({
        offset: z.int().nonnegative().describe("Byte position from nextOffset.").optional(),
        path: z.string().describe("File path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
      }),
      output: z.union([
        z.strictObject({
          size: z.int(),
          mime: z.string(),
          content: z.string().optional(),
          truncated: z.boolean().optional(),
          nextOffset: z.int().optional(),
        }),
        z.strictObject({ error: z.string() }),
      ]),
    },
    write: {
      description: "Write a text document, keeping its history.",
      examples: [{ args: { path: "reports/summary.txt", content: "Updated summary" }, result: { ok: true } }],
      sideEffects: ["Writes or replaces a document and records its prior and current version in history."],
      errors: [
        {
          code: "error",
          description: "The path is invalid or cannot be written safely.",
          recovery: "Use a relative path inside the documents area and correct the content.",
        },
      ],
      input: z.strictObject({
        path: z.string().describe("File path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
        content: z.string(),
        expectedContent: z.string().describe("Only save if the complete original text still matches.").optional(),
      }),
      output: z.union([z.strictObject({ ok: z.literal(true) }), z.strictObject({ error: z.string() })]),
    },
    copy: {
      agent: "explicit",
      description: "Copy a regular file (not a directory) to a new library path without overwriting.",
      examples: [{ args: { from: "notes.txt", to: "copy.txt" }, result: { ok: true } }],
      sideEffects: ["Copy a document to a new library path without overwriting."],
      errors: [
        {
          code: "error",
          description: "The source is missing, a path is unsafe, or the destination already exists.",
          recovery: "List both directories, then choose an existing source and unused destination.",
        },
      ],
      input: z.strictObject({
        from: z.string().describe("Source file path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
        to: z.string().describe("Destination path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
      }),
      output: z.union([z.strictObject({ ok: z.literal(true) }), z.strictObject({ error: z.string() })]),
    },
    mkdir: {
      agent: "explicit",
      description: "Create a new document folder without overwriting.",
      examples: [{ args: { path: "reports" }, result: { ok: true } }],
      sideEffects: ["Create a new document folder without overwriting."],
      errors: [
        {
          code: "error",
          description: "The source is missing, a path is unsafe, or the destination already exists.",
          recovery: "List both directories, then choose an existing source and unused destination.",
        },
      ],
      input: z.strictObject({ path: z.string().describe("New relative folder path under the document library.") }),
      output: z.union([z.strictObject({ ok: z.literal(true) }), z.strictObject({ error: z.string() })]),
    },
    move: {
      description: "Move a file or directory without overwriting an existing item.",
      examples: [{ args: { from: "drafts/summary.txt", to: "reports/summary.txt" }, result: { ok: true } }],
      sideEffects: ["Moves the file or directory and records affected file versions in history."],
      errors: [
        {
          code: "error",
          description: "The source is missing, a path is unsafe, or the destination already exists.",
          recovery: "List both directories, then choose an existing source and unused destination.",
        },
      ],
      input: z.strictObject({
        from: z.string().describe("Source file or directory path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
        to: z.string().describe("Destination path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
      }),
      output: z.union([
        z.strictObject({ ok: z.literal(true) }),
        z.strictObject({ ok: z.literal(true), path: z.string(), historyIncomplete: z.literal(true).describe("Already moved. Inspect history at both paths; do not repeat the move.") }),
        z.strictObject({ error: z.string() }),
      ]),
    },
    delete: {
      description: "Move a file or directory into .trash, preserving its history.",
      examples: [
        {
          args: { path: "drafts/old.txt" },
          result: { ok: true, path: ".trash/<generated-id>/drafts/old.txt" },
        },
      ],
      sideEffects: ["Moves the file or directory under .trash; it does not permanently erase it."],
      errors: [
        {
          code: "error",
          description: "The path is missing or unsafe.",
          recovery: "Check the path with files.list; the item is not removed when this call fails.",
        },
      ],
      input: z.strictObject({
        path: z.string().describe("File or directory path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
      }),
      output: z.union([
        z.strictObject({
          ok: z.literal(true),
          historyIncomplete: z.literal(true).describe("Already moved to trash. Inspect history at both paths; do not repeat deletion.").optional(),
          path: z.string().describe("Safe path to the moved file or directory under .trash, relative to the content root."),
        }),
        z.strictObject({ error: z.string() }),
      ]),
    },
    history: {
      description: "List versions oldest first, including deletions. Continue with nextOffset when present.",
      examples: [{ args: { path: "reports/summary.txt" }, result: { versions: [] } }],
      sideEffects: [],
      input: z.strictObject({
        path: z.string().describe("File path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
        offset: z.int().nonnegative().optional(),
      }),
      output: z.union([
        z.strictObject({
          truncated: z.boolean().optional(),
          nextOffset: z.int().optional(),
          versions: z.array(z.strictObject({
              version: z.string(),
              at: z.string(),
              size: z.int(),
              deleted: z.boolean(),
              hash: z.string().nullable(),
            })),
        }),
        z.strictObject({ error: z.string() }),
      ]),
    },
    restore: {
      description: "Restore a file from a version returned by history.",
      examples: [
        {
          args: { path: "reports/summary.txt", version: "<version-id-from-history>" },
          result: { ok: true },
        },
      ],
      sideEffects: ["Replaces the current file content with a selected historical version and records history."],
      errors: [
        {
          code: "error",
          description: "The requested version is missing or was a deletion record.",
          recovery: "Call files.history and select a listed non-deleted version.",
        },
      ],
      input: z.strictObject({
        path: z.string().describe("File path relative to the content root. Use forward slashes and omit a leading slash. Empty, ., .. and .git segments and backslashes are disallowed."),
        version: z.string().describe("Exact version identifier for an existing revision returned by files.history for this path. Choose a revision with deleted set to false."),
      }),
      output: z.union([z.strictObject({ ok: z.literal(true) }), z.strictObject({ error: z.string() })]),
    },
  },

  page: {
    entry: "page-ui.tsx",
    styles: ["page.css", "preview.css"],
    title: metadata.title,
    localizations: { "zh-CN": { title: metadata.titleZh, description: metadata.description } },
    registrations: {
      main: {
        description: metadata.descriptionEn,
        icon: metadata.icon,
        layout: "workspace",
        tools: ["read"],
        transfer: { tool: "file-transfer" },
      },
      workspace: { surface: "inline", match: { slot: "files.workspace" }, tools: [] },
    },
  },

  build: { tests: ["test.ts"] },

  metadata,
});
