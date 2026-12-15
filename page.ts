import { css, javascript } from "./page-bundle.js";
import meta from "./meta.json";

export const PAGE = {
  id: "main", title: meta.title, description: meta.descriptionEn, ...('icon' in meta ? { icon: meta.icon } : {}),
  localizations: { "zh-CN": { title: meta.titleZh, description: meta.description } },
  layout: "workspace",
  tools: ["list","read","write","delete"], transfer: { tool: "file-transfer" }, javascript, css,
};
export const SIDEBAR = {
  id: "sidebar", title: PAGE.title, localizations: PAGE.localizations, surface: "inline",
  match: { slot: "workspace.sidebar" }, tools: ["list"], javascript, css,
};
