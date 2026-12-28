import { expect, test } from "bun:test";
import { join } from "node:path";
import { moduleManifestSchema } from "../../Chrona/packages/contracts/src/steward";
import { moduleToolExampleError } from "../../Chrona/packages/kernel/src/modules/module-tool-contract";

test("Files capability examples match its input and output contracts", async () => {
  const root = process.env.CHRONA_TEST_RELEASE_ROOT ?? join(import.meta.dir, "../../release");
  const { tools } = moduleManifestSchema.parse(await Bun.file(join(root, "files/module.json")).json());
  expect(tools.length).toBeGreaterThan(0);
  expect(tools.map(moduleToolExampleError)).toEqual(tools.map(() => null));
});
