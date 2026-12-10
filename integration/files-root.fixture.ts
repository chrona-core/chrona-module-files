import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export async function withFilesRoot(run: (paths: { root: string; content: string; data: string }) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "chrona-files-test-"));
  const content = join(root, "content"), data = join(root, "data");
  try {
    await Promise.all([mkdir(content), mkdir(data)]);
    await run({ root, content, data });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
