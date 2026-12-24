import { expect, test } from "bun:test";
import { inspectConfig } from "../../Chrona/apps/cli/src/config";
import { moduleToolExampleError } from "../../Chrona/packages/kernel/src/modules/module-tool-contract";

test("Files capability examples match its input and output contracts", async () => {
  const result = await inspectConfig("eval", new URL("..", import.meta.url).pathname, { module: true });
  if (!("declaration" in result)) throw new Error("Missing module declaration");
  const tools = result.declaration.manifest.tools;
  expect(tools.map(moduleToolExampleError)).toEqual(tools.map(() => null));
});
