import { join } from "node:path";
import { buildChronaPage } from "@chrona/web-ui/build-page";

const { javascript, css } = await buildChronaPage({ entry: join(import.meta.dir, "page-ui.tsx"), module: "files", css: `
.files-directory { min-block-size: 0; overflow-y: auto; gap: 8px; align-content: start; }
.files-directory .ui-control { min-inline-size: 0; max-inline-size: 100%; }
.files-directory .ui-item-list { min-inline-size: 0; }
.files-directory .ui-item-row { min-block-size: 38px; padding: 5px 8px; }
.files-directory [aria-current="page"] { background: var(--surface-tint); box-shadow: inset 3px 0 var(--accent); }
.files-directory .ui-item-title { font-size: 13.5px; }
.files-content { inline-size: min(100%, 60rem); margin-inline: auto; padding: 12px clamp(12px, 2vw, 24px); }
.files-content img { max-inline-size: 100%; block-size: auto; }
@media (pointer: coarse) { .files-directory .ui-item-row { min-block-size: 44px; } }
` });
await Bun.write(join(import.meta.dir, "page-bundle.js"), `export const javascript = ${JSON.stringify(javascript)};
export const css = ${JSON.stringify(css ?? "")};
`);
