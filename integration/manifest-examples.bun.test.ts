import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { moduleManifestSchema } from "../../Chrona/packages/contracts/src/steward";
import { moduleToolExampleError } from "../../Chrona/packages/kernel/src/modules/module-tool-contract";

test("Files capability examples match its input and output contracts", async () => {
  const manifest = moduleManifestSchema.parse(JSON.parse(await readFile(new URL("../module.json", import.meta.url), "utf8")));
  expect(manifest.tools.map(moduleToolExampleError)).toEqual(manifest.tools.map(() => null));
});
