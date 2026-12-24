export const buildConfig = {
  "steps": [
    {
      "type": "bun",
      "target": "linux-x64",
      "toolchain": "1.4.5",
      "entry": "index.ts",
      "inputs": [
        "bun.lock",
        "files.ts",
        "index.ts",
        "package.json",
        "page.ts"
      ],
      "outputs": ["index.ts"]
    },
    {
      "type": "bun",
      "target": "linux-x64",
      "toolchain": "1.4.5",
      "entry": "test.ts",
      "inputs": [
        "bun.lock",
        "package.json",
        "test.ts"
      ],
      "outputs": ["test.ts"]
    },
    {
      "type": "page",
      "target": "browser",
      "toolchain": "1.4.5",
      "entry": "page-ui.tsx",
      "inputs": [
        "bun.lock",
        "editor.tsx",
        "open-with.tsx",
        "package.json",
        "page-ui.tsx",
        "page.css",
        "preview.css",
        "preview.tsx",
        "workspace-tree.tsx"
      ],
      "outputs": [
        "dist/page.js",
        "dist/page.css",
        "dist/page.vendor.css",
        "dist/vendor-0.js",
        "dist/vendor-1.js",
        "dist/vendor-10.js",
        "dist/vendor-11.js",
        "dist/vendor-12.js",
        "dist/vendor-13.js",
        "dist/vendor-14.js",
        "dist/vendor-15.js",
        "dist/vendor-16.js",
        "dist/vendor-17.js",
        "dist/vendor-18.js",
        "dist/vendor-19.js",
        "dist/vendor-2.js",
        "dist/vendor-20.js",
        "dist/vendor-21.js",
        "dist/vendor-3.js",
        "dist/vendor-4.js",
        "dist/vendor-5.js",
        "dist/vendor-6.js",
        "dist/vendor-7.js",
        "dist/vendor-8.js",
        "dist/vendor-9.js"
      ],
      "styles": [
        "page.css",
        "preview.css"
      ],
      "sha256": "39f8f76b7eeb6e0237117c8af563b48ed3dab648546980a467b249186416d5a8"
    }
  ]
};
