import { chrona } from 'chrona';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const read = (path: string) => readFileSync(join(chrona.paths.module, path), 'utf8');
const material: { artifacts: { path: string }[] } = JSON.parse(read('chrona-material.json'));
const javascript = read('dist/page.js'), css = read('dist/page.css');
const vendorCss = read('dist/page.vendor.css');
const vendorJavascript = Object.fromEntries(material.artifacts.filter(({path}) => path.startsWith('dist/vendor-'))
  .map(({path}) => [path.slice(5), read(path)]));
const meta = JSON.parse(read("meta.json"));

export const PAGE = {
  id: "main", title: meta.title, description: meta.descriptionEn, ...('icon' in meta ? { icon: meta.icon } : {}),
  localizations: { "zh-CN": { title: meta.titleZh, description: meta.description } },
  layout: "workspace",
  tools: ["list","read","write","delete","move","history","restore","mkdir","copy"], transfer: { tool: "file-transfer" }, javascript, css, vendorCss, vendorJavascript,
};
export const SIDEBAR = {
  id: "sidebar", title: PAGE.title, localizations: PAGE.localizations, surface: "inline",
  match: { slot: "workspace.sidebar" }, tools: ["list"], javascript, css, vendorCss, vendorJavascript,
};
export const WORKSPACE = { ...SIDEBAR, id: 'workspace', match: { slot: 'files.workspace' }, tools: [] };
export const PREVIEW = {
  id: 'preview', title: 'File preview', localizations: { 'zh-CN': {title:'文件预览'} }, surface: 'modal',
  match: { slot: 'chat.file-preview' }, tools: [], javascript, css, vendorCss, vendorJavascript,
};
