import { expect, test } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import fc from 'fast-check';
import { endpoint, png, previewFixture, providerId } from './preview.fixture';

const origin = 'http://127.0.0.1';
const post = (body: unknown, headers: HeadersInit = {}) => new Request(origin + endpoint, {
  method: 'POST', headers, body: JSON.stringify(body),
});
const get = (path: string, headers: HeadersInit = {}) => new Request(origin + path, { headers });
const name = fc.array(fc.constantFrom('a', 'Z', '0', ' ', '%', '#', '文', '🌿'), { minLength: 1, maxLength: 16 }).map(chars => chars.join(''));
const text = fc.array(fc.constantFrom('a', ' ', '中文', '🌿', '\r\n', '\n', '\t'), { maxLength: 64 }).map(chars => chars.join(''));
const model = fc.oneof(
  text.map(value => ({ kind: 'text', suffix: '.txt', mime: 'text/plain', bytes: Buffer.from(value) } as const)),
  fc.constant({ kind: 'image', suffix: '.png', mime: 'image/png', bytes: png } as const),
  fc.uint8Array({ maxLength: 24 }).map(bytes => ({ kind: 'binary', suffix: '.dat', mime: 'application/octet-stream', bytes: Buffer.from([0, ...bytes]) } as const)),
  fc.constant({ kind: 'directory', suffix: '.dir' } as const),
);

test('valid preview selections round-trip through Web, local metadata and revision-pinned content', async () => {
  const fixture = await previewFixture();
  try {
    await fc.assert(fc.asyncProperty(name, model, fc.boolean(), async (stem, entry, relative) => {
      const filename = stem + entry.suffix;
      const path = join(fixture.directory, filename);
      if (entry.kind === 'directory') await mkdir(path, { recursive: true });
      else await writeFile(path, entry.bytes);
      const selection = { providerId, action: 'stat', path: relative ? filename : path, ...(relative ? { baseDir: fixture.directory } : {}) };
      const response = await fixture.handle(post(selection));
      expect(response.status).toBe(200);
      const metadata = await response.json();
      expect(fixture.inspections.at(-1)).toEqual({ providerId, query: 'preview', version: 2,
        args: { token: expect.stringMatching(/^[a-f0-9]{64}$/), action: 'stat', path: selection.path, ...(relative ? { baseDir: fixture.directory } : {}) } });
      if (entry.kind === 'directory') {
        expect(metadata).toEqual({ kind: 'directory', path, name: filename });
        const listing = await fixture.handle(post({ providerId, action: 'list', path: metadata.path }));
        expect(listing.status).toBe(200);
        expect(await listing.json()).toMatchObject({ currentPath: path, parentPath: fixture.directory, entries: [], truncated: false });
        return;
      }
      const expected = { kind: entry.kind, path, name: filename, mime: entry.mime, size: entry.bytes.byteLength, revision: expect.any(String) };
      expect(metadata).toEqual({ ...expected, expires:expect.any(Number), url: expect.stringMatching(/^\/api\/web\/file-preview\/[a-f0-9-]{36}$/) });
      const content = await fixture.handle(get(metadata.url));
      if(entry.kind==='binary')expect(content.headers.get('content-disposition')).toBe('attachment');
      expect(content.status).toBe(200);
      expect(Buffer.from(await content.arrayBuffer())).toEqual(entry.bytes);
      expect(fixture.inspections.at(-1)).toEqual({ providerId, query: 'preview', version: 2,
        args: { token: expect.stringMatching(/^[a-f0-9]{64}$/), action: 'content', path, revision: metadata.revision } });
    }), { numRuns: 40 });
  } finally {
    await fixture.close();
  }
});

const valid = { providerId, action: 'stat', path: 'file.txt' };
const invalidSelection = fc.oneof(
  fc.constantFrom(null, false, 3, '', 'x'.repeat(151)).map(provider => ({ ...valid, providerId: provider })),
  fc.constantFrom(null, [], '').map(path => ({ ...valid, path })),
  fc.constantFrom(null, [], '').map(baseDir => ({ ...valid, baseDir })),
  fc.constantFrom(null, false, 'content', 'read').map(action => ({ ...valid, action })),
  fc.string().map(revision => ({ ...valid, revision })),
);

test('long preview paths reach the node intact and are rejected before file access', async () => {
  let accessed = false;
  const fixture = await previewFixture(() => { accessed = true; return Response.json({}); });
  try {
    const long = 'x/'.repeat(2048) + 'y';
    for (const selection of [{ ...valid, path: long }, { ...valid, baseDir: long }]) {
      const response = await fixture.handle(post(selection));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ code: 'invalid' });
    }
    expect(fixture.inspections.map(({ args }) => [args.path, args.baseDir])).toEqual([[long, undefined], [valid.path, long]]);
    expect(accessed).toBe(false);
  } finally { await fixture.close(); }
});

test('invalid preview selections are rejected before contacting the execution node', async () => {
  const fixture = await previewFixture();
  try {
    await fc.assert(fc.asyncProperty(invalidSelection, async (selection) => {
      const response = await fixture.handle(post(selection));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ code: 'invalid' });
    }), { numRuns: 40 });
    expect(fixture.inspections).toEqual([]);
  } finally {
    await fixture.close();
  }
});

test('content links are bound to the browser identity, execution node and file revision', async () => {
  const fixture = await previewFixture();
  try {
    const path = join(fixture.directory, 'same-name.txt');
    const owner = { cookie: 'preview-fixture=browser-a', authorization: 'Bearer fixture-a' };
    await writeFile(path, 'version one');
    const response = await fixture.handle(post({ providerId, action: 'stat', path: basename(path), baseDir: fixture.directory }, owner));
    expect(response.status).toBe(200);
    const preview = await response.json();
    for (const headers of [{ ...owner, cookie: 'preview-fixture=browser-b' }, { ...owner, authorization: 'Bearer fixture-b' }]) {
      const expired = await fixture.handle(get(preview.url, headers));
      expect(expired.status).toBe(404);
      expect(await expired.json()).toEqual({ code: 'preview_expired' });
    }
    expect(fixture.inspections).toHaveLength(1);
    const original = await fixture.handle(get(preview.url, owner));
    expect(original.status).toBe(200);
    expect(await original.text()).toBe('version one');
    await writeFile(path, 'changed version with a different size');
    const conflict = await fixture.handle(get(preview.url, owner));
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ code: 'conflict' });
    expect(fixture.inspections.slice(1)).toEqual([1, 2].map(() => ({ providerId, query: 'preview', version: 2,
      args: { token: expect.stringMatching(/^[a-f0-9]{64}$/), action: 'content', path, revision: preview.revision } })));
  } finally {
    await fixture.close();
  }
});
