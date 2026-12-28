import { expect, spyOn, test } from 'bun:test';
import fc from 'fast-check';
import * as fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createFiles } from './files';
import { withFilesRoot } from './integration/files-root.fixture';

const at = '2026-11-16T00:00:00Z';
const segment = fc.array(fc.constantFrom('a', 'Z', '0', '文', 'é', '%', ' ', '.', '-'), { minLength: 1, maxLength: 8 })
  .map(parts => `p${parts.join('')}x`);

const historyDir = (data: string, path: string) => join(data, 'history', createHash('sha256').update(path).digest('hex'));

test('[FILES-004/005] post-rename failure reports the actual destination and continues other snapshots', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const files = createFiles(content, data);
    for (const id of ['move', 'delete']) {
      const path = `${id}/a`;
      await files.tool('write', { path, content: 'keep' }, at);
      await fs.mkdir(join(historyDir(data, path), 'index.tmp'));
      const result = await files.tool(id, { path: id, from: id, to: 'new' }, at) as { path: string };
      expect(result).toMatchObject({ ok: true, historyIncomplete: true });
      expect(result.path).toMatch(id === 'move' ? /^new$/ : /^\.trash\/[^/]+\/delete$/);
      expect(await files.tool('read', { path: result.path + '/a' }, at)).toMatchObject({ content: 'keep' });
      expect(await files.tool('history', { path: result.path + '/a' }, at)).toMatchObject({ versions: [{ size: 4 }] });
    }
  });
});

test('[FILES-004/005] preflight includes trash prefixes and empty descendants before creating parents', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const files = createFiles(content, data);
    const tail = Array(10).fill('a'.repeat(196)).join('/');
    await fs.mkdir(join(content, 'src', tail), { recursive: true });
    for (const [id, args] of [['delete', { path: 'src' }], ['delete', { path: 'src/' + tail }],
      ['move', { from: 'src', to: 'parent/' + 'b'.repeat(40) }]] as const) {
      expect(await files.tool(id, args, at)).toEqual({ error: 'Invalid content path' });
    }
    expect(await fs.readdir(content)).toEqual(['src']);
    expect(await fs.readdir(data)).toEqual([]);
  });
});

test('[FILES-004] a directory rename must not strand descendants beyond the filesystem byte limit', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const segment = '文'.repeat(80), tail = Array(15).fill(segment).join('/');
    const to = [segment, segment, segment].join('/');
    await fs.mkdir(join(content, 'src', tail), { recursive: true });
    try { await fs.lstat(join(content, to, tail)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; // No such limit on this filesystem.
      expect(error).toHaveProperty('code', 'ENAMETOOLONG');
    }
    try {
      expect(await createFiles(content, data).tool('move', { from: 'src', to }, at)).toHaveProperty('error');
      expect(await fs.readdir(join(content, 'src', tail))).toEqual([]);
    } finally {
      if (!(await fs.readdir(content)).includes('src')) await fs.rename(join(content, to), join(content, 'src'));
    }
  });
});

test('[FILES-006/007] old versions remain restorable; damaged bytes never replace current content', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const path = 'doc', files = createFiles(content, data);
    for (let i = 0; i < 100; i++) await files.tool('write', { path, content: String(i) }, at);
    const reopen = createFiles(content, data);
    const first = await reopen.tool('history', { path }, at) as { versions: { version: string }[]; nextOffset: number };
    expect(first.nextOffset).toBe(first.versions.length);
    const last = await reopen.tool('history', { path, offset: first.nextOffset }, at) as typeof first;
    expect(first.versions.length + last.versions.length).toBe(100);
    const version = first.versions[0]!.version;
    const snapshot = join(historyDir(data, path), version);
    for (const bytes of ['X', 'longer']) {
      await fs.writeFile(snapshot, bytes);
      expect(await reopen.tool('restore', { path, version }, at)).toHaveProperty('error');
      expect(await fs.readFile(join(content, path), 'utf8')).toBe('99');
    }
    await fs.unlink(snapshot);
    await fs.symlink(join(content, 'other'), snapshot);
    await fs.writeFile(join(content, 'other'), '0');
    expect(await reopen.tool('restore', { path, version }, at)).toHaveProperty('error');
    expect(await fs.readFile(join(content, path), 'utf8')).toBe('99');
    await fs.unlink(snapshot);
    await fs.writeFile(snapshot, '0');
    expect(await reopen.tool('restore', { path, version }, at)).toEqual({ ok: true });
    expect(await fs.readFile(join(content, path), 'utf8')).toBe('0');
  });
});

test('[FILES-001/002] pages concatenate without missing names, markers or split UTF-8', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const files = createFiles(content, data), path = 'text.txt', text = '😀"\\\n文'.repeat(5000);
    await fs.writeFile(join(content, path), text);
    for (let i = 0; i < 140; i++) await fs.writeFile(join(content, 'a'.repeat(120) + i), '');
    const names: string[] = [];
    let output = '';
    for (const id of ['list', 'read']) {
      let offset = 0;
      for (;;) {
        const page = await files.tool(id, { path, offset }, at) as { entries: { name: string }[]; content: string; truncated: boolean; nextOffset: number };
        if (id === 'list') names.push(...page.entries.map(entry => entry.name));
        else output += page.content;
        if (!page.truncated) break;
        expect(page.nextOffset).toBeGreaterThan(offset);
        offset = page.nextOffset;
      }
    }
    expect(names).toEqual((await fs.readdir(content)).sort());
    expect(output).toBe(text);
  });
});

test('[FILES-107] folders and copies are exclusive, relative and preserve source bytes', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const files = createFiles(content, data);
    expect(await files.tool('mkdir', { path:'docs' }, at)).toEqual({ok:true});
    await files.tool('write', {path:'docs/a',content:'original'},at);
    const copy = (to:string) => files.tool('copy',{from:'docs/a',to},at);
    expect(await copy('docs/b')).toEqual({ok:true});
    await files.tool('write',{path:'docs/a',content:'updated'},at);
    expect(await copy('docs/b')).toHaveProperty('error');
    expect(await copy('../outside')).toHaveProperty('error');
    expect(await files.tool('copy', { from: 'docs', to: 'folder-copy' }, at)).toHaveProperty('error');
    expect(await fs.readFile(join(content,'docs/b'),'utf8')).toBe('original');
    expect(await files.tool('history',{path:'docs/b'},at)).toMatchObject({versions:[{deleted:false}]});
  });
});

test('[FILES-107] directory moves, trash and restore preserve nested documents',async()=>{
  await withFilesRoot(async ({content,data})=>{
    const files=createFiles(content,data);
    await files.tool('write',{path:'docs/nested/a.txt',content:'sample'},at);
    const move=(from:string,to:string)=>files.tool('move',{from,to},at);
    expect(await move('docs','docs/sub/new')).toHaveProperty('error');
    expect(await fs.readdir(join(content,'docs'))).toEqual(['nested']);
    expect(await move('docs','notes')).toEqual({ok:true});
    const trash=await files.tool('delete',{path:'notes'},at) as {path:string};
    expect(await move('.trash','other')).toHaveProperty('error');
    expect(await move(trash.path,'notes')).toEqual({ok:true});
    expect(await files.tool('read',{path:'notes/nested/a.txt'},at)).toMatchObject({content:'sample'});
  });
});

test('[FILES-107] failed history publication leaves the previous baseline retryable', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const files = createFiles(content, data), path = 'doc.txt';
    await files.tool('write', { path, content: 'original' }, at);
    const dir = join(data, 'history', (await fs.readdir(join(data, 'history')))[0]!);
    const before = await fs.readdir(dir);
    const save = () => files.tool('write', { path, content: 'edited', expectedContent: 'original' }, at);
    await fs.mkdir(join(dir, 'index.tmp'));
    expect(await save()).toHaveProperty('error');
    await fs.rmdir(join(dir, 'index.tmp'));
    expect(await fs.readFile(join(content, path), 'utf8')).toBe('original');
    expect(await fs.readdir(dir)).toEqual(before);
    expect(await save()).toEqual({ ok: true });
    expect(await files.tool('history', { path }, at)).toMatchObject({ versions: [{ size: 8 }, { size: 6 }] });
  });
});

test('[FILES-107] filter before truncation and save against the full text', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const files = createFiles(content, data), path = 'z-target.txt', text = '文'.repeat(8000);
    for (let i = 0; i < 100; i++) await fs.writeFile(join(content, 'a'.repeat(100) + i), '');
    await files.tool('write', { path, content: text }, at);
    expect(await files.tool('list', {}, at)).toMatchObject({ truncated: true });
    expect(await files.tool('list', { filter: 'TARGET' }, at)).toMatchObject({ truncated: false, entries: [{ path }] });
    expect(await files.tool('read', { path }, at)).toMatchObject({ truncated: true });
    expect(await files.tool('write', { path, content: 'x', expectedContent: text + 'x' }, at)).toHaveProperty('error');
    expect(await files.tool('write', { path, content: 'x', expectedContent: text }, at)).toEqual({ ok: true });
  });
});

test('concurrent mutations preserve complete file bytes and history with one content write per success', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const files = createFiles(content, data), path = 'same.txt';
    const write = (value: string) => files.tool('write', { path, content: value }, at);
    const target = join(content, path), writes: string[] = [];
    const rename = fs.rename;
    const observed = spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      await rename(from, to);
      if (to === target) writes.push(await fs.readFile(target, 'utf8'));
    });
    try {
      expect(await Promise.all([write('ABCDEFGHIJ'), write('x')])).toEqual([{ ok: true }, { ok: true }]);
      expect(await fs.readFile(target, 'utf8')).toBe('x');
      const history = await files.tool('history', { path }, at) as { versions: { version: string }[] };
      expect(history.versions).toHaveLength(2);
      expect(await Promise.all([
        write('third'),
        files.tool('restore', { path, version: 'missing' }, at),
        files.tool('restore', { path, version: history.versions[0]!.version }, at),
      ])).toEqual([{ ok: true }, { error: 'Version not found' }, { ok: true }]);
      expect(await fs.readFile(target, 'utf8')).toBe('ABCDEFGHIJ');
      const final = await files.tool('history', { path }, at) as { versions: unknown[] };
      expect(final.versions).toHaveLength(4);
      expect(writes).toEqual(['ABCDEFGHIJ', 'x', 'third', 'ABCDEFGHIJ']);
    } finally {
      observed.mockRestore();
    }
  });
});

test('Files maps legal paths to disk and returns the same paths through list and read', async () => {
  await fc.assert(fc.asyncProperty(
    fc.array(segment, { minLength: 1, maxLength: 4 }), segment, fc.string(),
    async (dirs, stem, text) => withFilesRoot(async ({ content, data }) => {
      const files = createFiles(content, data), name = `${stem}.txt`;
      const dir = dirs.join('/'), path = `${dir}/${name}`;
      expect(await files.tool('write', { path, content: text }, at)).toEqual({ ok: true });
      expect(await fs.readFile(join(content, ...dirs, name), 'utf8')).toBe(text);
      expect(await files.tool('list', { dir }, at)).toEqual({
        dir, parent: dirs.slice(0, -1).join('/'), entries: [{ name, kind: 'file', path }], truncated: false,
      });
      expect(await files.tool('read', { path }, at)).toMatchObject({ content: text, size: Buffer.byteLength(text), truncated: false });
    }),
  ), { numRuns: 50 });
});

test('Files rejects generated noncanonical paths before writing to disk', async () => {
  await withFilesRoot(async ({ root, content, data }) => {
    const files = createFiles(content, data), outside = join(root, 'outside.txt');
    await fs.writeFile(outside, 'keep');
    const invalid = fc.oneof(
      fc.constantFrom('', null, 42, outside, '../outside.txt', 'a'.repeat(2001)),
      fc.tuple(segment, fc.constantFrom('', '.', '..', '.git', '\0'), segment)
        .map(parts => `${parts.join('/')}.txt`),
      segment.chain(part => fc.constantFrom(`${part}\\file.txt`, `${part}/`, `/${part}.txt`)),
    );
    await fc.assert(fc.asyncProperty(invalid, async path => {
      expect(await files.tool('write', { path, content: 'unwanted' }, at)).toEqual({ error: 'Invalid content path' });
    }), { numRuns: 50 });
    expect(await fs.readFile(outside, 'utf8')).toBe('keep');
    expect(await fs.readdir(content)).toEqual([]);
    expect(await fs.readdir(data)).toEqual([]);
  });
});

if (process.platform !== 'win32') {
  // An external POSIX filename can contain a literal backslash. Our paths cannot.
  test('Files only lists paths that read can address', async () => {
    await withFilesRoot(async ({ content, data }) => {
      const files = createFiles(content, data);
      await fs.writeFile(join(content, 'outside\\name.txt'), 'external');
      const result = await files.tool('list', {}, at) as { entries: { path: string }[] };
      expect(result.entries).toEqual([]);
    });
  });
}

test('[FILES-107] listing and opening agree on links and regular files', async () => {
  await withFilesRoot(async ({ content, data }) => {
    const files = createFiles(content, data);
    await fs.writeFile(join(content, 'a.txt'), 'original');
    await fs.link(join(content, 'a.txt'), join(content, 'alias.txt'));
    await fs.symlink('a.txt', join(content, 'link.txt'));
    expect(await files.tool('list', {}, at)).toMatchObject({ entries: [] });
    for (const path of ['a.txt', 'alias.txt', 'link.txt']) {
      expect(await files.tool('read', { path }, at)).toEqual({ error: 'Unsafe content path' });
    }
    await fs.unlink(join(content, 'alias.txt'));
    expect(await files.tool('list', {}, at)).toMatchObject({ entries: [{ name: 'a.txt' }] });
    expect(await files.tool('read', { path: 'a.txt' }, at)).toMatchObject({ content: 'original' });
  });
});
