import { css, javascript } from "./page-bundle.js";

export const PAGE = {
  id: "main", title: "文档", description: "浏览、阅读和编辑文档。",
  localizations: { en: { title: "Documents", description: "Browse, read, and edit documents." } },
  layout: "workspace", icon: "folder",
  tools: ["list","read","write","delete"], javascript, css,
};
