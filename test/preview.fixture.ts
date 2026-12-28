import { existsSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const root = resolve(import.meta.dir, '..');
const checkout = [process.env.CHRONA_TEST_WORKSPACE, resolve(root, '..'), resolve(root, '../../../..')]
  .find(path => path && existsSync(join(path, 'chrona-module-web', 'file-preview.ts')) && existsSync(join(path, 'chrona-module-providers', 'shared', 'transport', 'preview-bridge.ts')));
if (!checkout) throw new Error('Set CHRONA_TEST_WORKSPACE to the directory containing Web and Providers.');
export const webRoot = join(checkout, 'chrona-module-web');
const providerRoot = join(checkout, 'chrona-module-providers', 'shared', 'transport');
const [{ createFilePreview }, { createDirectoryBrowser }, { describePreviewPath, streamPreviewFile }, { createPreviewBridge }] = await Promise.all([
  import(join(webRoot, 'file-preview.ts')),
  import(join(providerRoot, 'directories.ts')),
  import(join(providerRoot, 'files.ts')),
  import(join(providerRoot, 'preview-bridge.ts')),
]);

export const providerId = 'fixture-node';
export const endpoint = '/api/web/file-preview';
export const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvXkAAAAASUVORK5CYII=', 'base64');

type Selection = { action: 'stat' | 'list' | 'content'; path: string; baseDir?: string; revision?: string; range?: string };
type Inspection = { providerId: string; query: string; version: number; args: Selection & { token: string } };
type ReadOverride = (input: Selection, signal: AbortSignal) => Response | Promise<Response> | undefined;

export async function previewFixture(override?: ReadOverride, inlineText = false) {
  const scratch = await mkdtemp(join(tmpdir(), 'chrona-file-viewer-preview-'));
  const bridge = createPreviewBridge();
  try {
    const directory = await realpath(scratch);
    const browser = await createDirectoryBrowser(directory, [directory]);
    const inspections: Inspection[] = [];
    const preview = createFilePreview(async (inspection: Inspection) => {
      inspections.push(inspection);
      if (inspection.providerId !== providerId) throw new Error(`Unexpected execution node: ${inspection.providerId}`);
      return { data: await bridge.inspect(inspection.version, inspection.args, async (input: Selection, signal: AbortSignal) => {
        const supplied = await override?.(input, signal);
        if (supplied) return supplied;
        if (input.action === 'list') return Response.json(await browser.list(input.path, false, true));
        if (input.action === 'stat') return Response.json(await describePreviewPath(browser, input, inlineText));
        if (!input.revision) throw new Error('Content requires the described revision');
        return streamPreviewFile(browser, input, input.revision, signal, input.range);
      }) };
    }, async () => ({ items: [{ id: providerId, inspections: [{ query: 'preview', scope: 'provider', version: inlineText ? 3 : 2 }] }] }));
    return {
      directory, inspections,
      async handle(request: Request): Promise<Response> {
        const path = new URL(request.url).pathname;
        if (path !== endpoint) return preview.content(request, path.slice(endpoint.length + 1));
        try { return await preview.open(request); }
        catch (error) {
          if (error instanceof SyntaxError || (error instanceof Error && error.name === 'ZodError')) {
            return Response.json({ code: 'invalid' }, { status: 400 });
          }
          throw error;
        }
      },
      async close() {
        bridge.stop();
        await rm(scratch, { force: true, recursive: true });
      },
    };
  } catch (error) {
    bridge.stop();
    await rm(scratch, { force: true, recursive: true });
    throw error;
  }
}
