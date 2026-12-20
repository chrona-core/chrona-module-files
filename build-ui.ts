import { join } from "node:path";
import { buildChronaPage } from "@chrona/web-ui/build-page";

import { createHash } from 'node:crypto';
import pkg from './package.json';
const root = import.meta.dir;
const { javascript, css, vendorCss, vendorJavascript } = await buildChronaPage({ vendorRoot: root, vendorStyles: pkg.chronaPageVendorStyles, entry: join(import.meta.dir, "page-ui.tsx"), module: "files", css: `
.files-directory { min-block-size: 0; overflow-y: auto; gap: 8px; align-content: start; }
.files-directory .ui-control { min-inline-size: 0; max-inline-size: 100%; }
.files-directory .ui-item-list { min-inline-size: 0; }
.files-directory .ui-item-row { min-block-size: 38px; padding: 5px 8px; }
.files-directory [aria-current="page"] { background: var(--surface-tint); box-shadow: inset 3px 0 var(--accent); }
.files-directory .ui-item-title { font-size: 13.5px; }
.files-content { inline-size: min(100%, 60rem); margin-inline: auto; padding: 12px clamp(12px, 2vw, 24px); }
.files-content img { max-inline-size: 100%; block-size: auto; }
@media (pointer: coarse) { .files-directory .ui-item-row { min-block-size: 44px; } }
.files-content :is(video,audio,iframe) { width:100%; max-width:100%; }
.files-content iframe { height:65dvh; border:none; }
.files-content .cm-editor { min-height:16rem; max-height:60dvh; border:1px solid var(--border); color:inherit }
.files-content .cm-gutters { background:var(--surface-tint); color:inherit }
.files-content .cm-scroller { overflow:auto; }
.files-edit {display:grid; gap:1rem; grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr));}
.files-edit > * {min-width:0; overflow-wrap:anywhere}
${await Bun.file(join(root,'preview.css')).text()}
` });
const material = await Bun.file(join(root, 'chrona-material.json')).json();
material.build.toolchain = 'bun ' + Bun.version;
material.artifacts = [];
for (const [name, source] of Object.entries({'page.js':javascript, 'page.css':css ?? '', 'page.vendor.css':vendorCss ?? '', ...vendorJavascript}).sort(([a],[b])=>a.localeCompare(b,'en'))) {
  const path = 'dist/' + name;
  await Bun.write(join(root,path),source);
  material.artifacts.push({path, sha256:createHash('sha256').update(source).digest('hex')});
}
await Bun.write(join(root,'chrona-material.json'),JSON.stringify(material,null,2)+'\n');
