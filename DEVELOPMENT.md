# files 源码与检查

本仓库维护应用源码及应用私有测试。Chrona 主仓只提供通用 kernel、宿主、CLI、SDK 与合同；不再保存应用源码、应用共享业务包或固定应用副本。应用间组合测试放在拥有者的 `integration/`，使用同级 `chrona-module-*` checkout；通用 kernel/宿主测试依赖使用同级 `Chrona/` checkout。这些路径用于开发组合，不是自动安装或运行应用的入口。

使用声明固定的 Web SDK 生成独立包，`bun run typecheck` 核对前后端。

```sh
chrona package prepare . --cache ../build-cache
chrona package build . ../release/files --cache ../build-cache --web-sdk ../web/sdk/build-page.js
```

CodeMirror 多入口依赖共享状态，要求启用支持 chronaPageSharedChunks 的 Web 构建器。预览工具继续使用 Provider 授权。

指定 CHRONA_TEST_CHROME 后运行 `bun test test/ files.bun.test.ts integration/manifest-examples.bun.test.ts`。在 Web 仓运行 `bun integration/files-unified.browser-test.ts` 及 `bun run test:browser integration/files-workspace.browser-test.ts`。运行 test.ts 时提供隔离的 CHRONA_CONTENT、CHRONA_DATA 和可执行的 CHRONA_PROCESS_HELPER。
