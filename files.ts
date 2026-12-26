import { createHash, randomUUID } from "node:crypto";
import { constants, createReadStream, createWriteStream } from "node:fs";
import { copyFile, link, lstat, mkdir, open, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, posix, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

type Version = { version: string; at: string; size: number; deleted: boolean; hash: string | null };
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const fits = (value: unknown) => Buffer.byteLength(JSON.stringify(value)) <= 16_384;
function safeTarget(info: Awaited<ReturnType<typeof lstat>>) {
  return info.isDirectory() || (info.isFile() && info.nlink === 1);
}

type ToolArgs = Record<string, unknown>;

class FilesRuntime {
  private readonly root: string;
  private readonly historyRoot: string;
  private mutation: Promise<void> = Promise.resolve();
  constructor(content: string, data: string) {
    this.root = resolve(content);
    this.historyRoot = join(data, "history");
  }
  /** Roots are fixed by the sandbox. Tests supply isolated temporary roots. */
  private relative(value: unknown, allowRoot = false): string {
    if (typeof value !== "string" || (!value && !allowRoot) || value.length > 2000 || isAbsolute(value) || value.includes("\\") || value.includes("\0") || (value && value.split("/").some(part => !part || part === "." || part === ".." || part === ".git"))) throw new Error("Invalid content path");
    return value;
  }
  private async target(path: string, parents = false) {
    const base = await lstat(this.root);
    if (!base.isDirectory()) throw new Error("Unsafe content root");
    let current = this.root;
    const parts = path.split("/").filter(Boolean);
    for (const [index, part] of parts.entries()) {
      current = join(current, part);
      let info;
      try { info = await lstat(current); }
      catch (error) {
        if (!missing(error)) throw error;
        if (index === parts.length - 1) return current;
        if (!parents) throw error;
        await mkdir(current); info = await lstat(current);
      }
      if (!safeTarget(info)) throw new Error("Unsafe content path");
    }
    return current;
  }
  private async openFile(path: string) {
    const handle = await open(await this.target(path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.nlink !== 1) throw new Error("Not a safe file");
      return { handle, size: info.size };
    } catch (error) { await handle.close(); throw error; }
  }
  private versionDir(path: string) { return join(this.historyRoot, digest(path)); }
  private async versions(path: string): Promise<Version[]> {
    try { return JSON.parse(await readFile(join(this.versionDir(path), "index.json"), "utf8")); }
    catch (error) { if (missing(error)) return []; throw error; }
  }
  private async record(path: string, at: string) {
    const items = await this.versions(path), dir = this.versionDir(path), version = randomUUID();
    const snapshot = join(dir, version);
    let hash: string | null = null, size = 0;
    try {
      const source = await this.target(path);
      await mkdir(dir, { recursive: true });
      await copyFile(source, snapshot, constants.COPYFILE_EXCL);
      const content = createHash("sha256");
      for await (const chunk of createReadStream(snapshot)) { content.update(chunk); size += chunk.length; }
      hash = content.digest("hex");
    } catch (error) {
      await rm(snapshot, { force: true });
      if (!missing(error)) throw error;
    }
    if ((!items.length && hash === null) || items.at(-1)?.hash === hash) {
      if (hash !== null) await rm(snapshot);
      return;
    }
    items.push({ version, at, size, deleted: hash === null, hash });
    const removed = items.splice(0, Math.max(0, items.length - 20)), temporary = join(dir, "index.tmp");
    try {
      await writeFile(temporary, JSON.stringify(items));
      await rename(temporary, join(dir, "index.json"));
    } catch (error) {
      if (hash !== null) await rm(snapshot, { force: true });
      throw error;
    }
    // The new index is committed. A cleanup failure must not roll back the document.
    for (const item of removed) if (!item.deleted) await rm(join(dir, item.version), { force: true }).catch(error => {
      console.error(JSON.stringify({ component: 'files', event: 'snapshot_cleanup_failed', error: String(error) }));
    });
  }
  private async tree(path: string): Promise<string[]> {
    const full = await this.target(path), info = await lstat(full);
    if (info.isFile()) return [path];
    const result: string[] = [];
    for (const entry of await readdir(full)) result.push(...await this.tree(posix.join(path, this.relative(entry))));
    return result;
  }
  private async put(path: string, value: Uint8Array, at: string) {
    await this.record(path, at);
    const target = await this.target(path, true);
    const info = await lstat(target).catch(error => { if (!missing(error)) throw error; });
    const stage = join(dirname(target), '.chrona-save-' + randomUUID());
    const backup = stage + '.previous';
    try {
      await writeFile(stage, value, { flag: 'wx', mode: info ? info.mode & 0o777 : 0o644 });
      if (info) await copyFile(target, backup, constants.COPYFILE_EXCL);
      await rename(stage, target);
    } catch (error) {
      await rm(stage, { force: true });
      if (info) await rm(backup, { force: true });
      throw error;
    }
    try { await this.record(path, at); }
    catch (error) {
      if (info) await rename(backup, target);
      else await rm(target);
      throw error;
    }
    if (info) await rm(backup, { force: true }).catch(error => {
      console.error(JSON.stringify({ component: 'files', event: 'backup_cleanup_failed', error: String(error) }));
    });
    return { ok: true };
  }
  private async copy(from: string, to: string, at: string) {
    const source = await this.target(from);
    if (!(await lstat(source)).isFile()) throw new Error("Expected a file");
    const destination = await this.target(to, true);
    await copyFile(source, destination, constants.COPYFILE_EXCL);
    await this.recordCreated(to, destination, at);
  }
  private async recordCreated(path: string, destination: string, at: string) {
    try { await this.record(path, at); }
    catch (error) { await rm(destination, { force: true }); throw error; }
  }
  private async move(from: string, to: string, at: string) {
    if (from === '.trash' || to.startsWith(from + '/')) throw new Error('Invalid move');
    const paths = await this.tree(from);
    for (const path of paths) await this.record(path, at);
    const destination = await this.target(to, true);
    try { await lstat(destination); throw new Error("Destination already exists"); }
    catch (error) { if (!missing(error)) throw error; }
    await rename(await this.target(from), destination);
    for (const path of paths) {
      await this.record(path, at);
      await this.record(to + path.slice(from.length), at);
    }
  }
  // eslint-disable-next-line complexity -- Keep link rejection and response-size checks adjacent to directory enumeration.
  private async list(args: ToolArgs) {
    // path and parent let a page browse without joining paths itself.
    const dir = this.relative(args.dir ?? "", true), entries: { name: string; kind: string; path: string }[] = [];
    let truncated = false;
    const filter = String(args.filter ?? '').trim().toLowerCase();
    const names = await readdir(await this.target(dir));
    for (const name of (filter ? names.filter(name => name.toLowerCase().includes(filter)) : names).sort()) {
      // Never expose .git or follow links, including links to other content areas.
      if (name === ".git" || name.includes("\\") || (dir ? dir.length + 1 : 0) + name.length > 2000) continue;
      const info = await lstat(join(this.root, dir, name));
      if (!safeTarget(info)) continue;
      entries.push({ name, kind: info.isDirectory() ? "directory" : "file", path: dir ? `${dir}/${name}` : name });
      if (!fits({ dir, parent: dir, entries, truncated: false })) { entries.pop(); truncated = true; break; }
    }
    return { dir, parent: dir ? dir.split("/").slice(0, -1).join("/") : null, entries, truncated };
  }
  private async read(path: string) {
    const { handle, size } = await this.openFile(path);
    const mime = Bun.file(join(this.root, path)).type || "application/octet-stream";
    const metadata = { size, mime };
    let text: string, truncated = false;
    try {
      const textual = mime.startsWith("text/") || /(?:json|xml|javascript|yaml|toml)(?:;|$)/.test(mime);
      if (!textual && (mime !== "application/octet-stream" || /\.(?:bin|dat)$/i.test(path))) return metadata;
      const sample = Buffer.alloc(Math.min(size, 16_384));
      const { bytesRead } = await handle.read(sample, 0, sample.length, 0), bytes = sample.subarray(0, bytesRead);
      truncated = bytesRead < size;
      if (bytes.some(byte => byte < 9 || (byte > 13 && byte < 32))) return metadata;
      try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes, { stream: truncated }); }
      catch (error) { if (error instanceof TypeError) return metadata; throw error; }
    } finally { await handle.close(); }
    const result = { ...metadata, content: text, truncated };
    if (truncated || !fits(result)) {
      result.truncated = true;
      let end = Math.min(text.length, 16_384);
      do { result.content = text.slice(0, end) + "\n[truncated]"; end = Math.floor(end * 0.8); } while (!fits(result));
    }
    return result;
  }
  private async write(path: string, args: ToolArgs, at: string) {
    if (typeof args.content !== "string") throw new Error("content must be a string");
    if (args.expectedContent !== undefined) {
      const { handle, size } = await this.openFile(path);
      try {
        if (typeof args.expectedContent !== 'string' || size !== Buffer.byteLength(args.expectedContent) ||
            !(await handle.readFile()).equals(Buffer.from(args.expectedContent))) throw new Error('Document changed');
      } finally { await handle.close(); }
    }
    return this.put(path, Buffer.from(args.content), at);
  }
  private async restore(path: string, args: ToolArgs, at: string) {
    const version = (await this.versions(path)).find(item => item.version === args.version && !item.deleted);
    if (!version) throw new Error("Version not found");
    const value = await readFile(join(this.versionDir(path), version.version));
    return this.put(path, value, at);
  }
  private async remove(path: string, at: string) {
    const trash = `.trash/${randomUUID()}/${path}`;
    await this.move(path, trash, at); return { ok: true, path: trash };
  }
  private mutate<T>(work: () => Promise<T>) {
    const result = this.mutation.then(work);
    this.mutation = result.then(() => undefined, error => {
      console.error(JSON.stringify({ component: "files", event: "mutation_failed", error: String(error) }));
    });
    return result;
  }
  async download(ref: string) {
    const path = this.relative(ref);
    const { handle, size } = await this.openFile(path).catch(error => {
      if (missing(error)) throw Object.assign(new Error("File not found"), { code: "not_found" });
      throw error;
    });
    const mime = Bun.file(join(this.root, path)).type || "application/octet-stream";
    const body = Readable.toWeb(handle.createReadStream()) as unknown as ReadableStream<Uint8Array>;
    return new Response(body, { headers: {
      "content-type": mime.startsWith("text/") ? "text/plain; charset=utf-8" : mime,
      "content-length": String(size), "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(basename(path))}`,
    } });
  }
  async upload(dir: string, name: string, source: ReadableStream<Uint8Array>, at: string) {
    const folder = this.relative(dir, true);
    const path = this.relative(folder ? `${folder}/${name}` : name);
    if (basename(path) !== name) throw Object.assign(new Error("Invalid filename"), { code: "invalid" });
    const destination = await this.target(path), temporary = join(dirname(destination), `.chrona-upload-${randomUUID()}`);
    try {
      await pipeline(Readable.fromWeb(source as unknown as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(temporary, { flags: "wx", mode: 0o644 }));
      return await this.mutate(async () => {
        try { await link(temporary, destination); }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code === "EEXIST") throw Object.assign(new Error("A file with this name already exists"), { code: "conflict" });
          throw error;
        }
        await rm(temporary);
        await this.recordCreated(path, destination, at);
        return { path };
      });
    } finally { await rm(temporary, { force: true }); }
  }
  async tool(id: string, args: ToolArgs, at: string): Promise<unknown> {
    try {
      if (id === "list") return await this.list(args);
      if (id === "read") return await this.read(this.relative(args.path));
      if (id === "history") return { versions: await this.versions(this.relative(args.path)) };
      // A mutation owns both the file bytes and the shared history index until completion.
      return await this.mutate(async () => {
        if (id === "move" || id === "copy") {
          const from = this.relative(args.from), to = this.relative(args.to);
          if (id === "move") await this.move(from, to, at);
          else await this.copy(from, to, at);
          return { ok: true };
        }
        const path = this.relative(args.path);
        switch (id) {
          case "mkdir":
            await mkdir(await this.target(path, true));
            return { ok: true };
          case "write": return this.write(path, args, at);
          case "restore": return this.restore(path, args, at);
          case "delete": return this.remove(path, at);
          default: throw new Error("Unknown files tool");
        }
      });
    } catch (error) {
      console.error(JSON.stringify({ component: 'files', event: 'tool_failed', tool: id, error: String(error) }));
      return { error: (error instanceof Error ? error.message : String(error)).slice(0, 1000) };
    }
  }
}

export function createFiles(content: string, data: string) {
  const runtime = new FilesRuntime(content, data);
  return { tool: runtime.tool.bind(runtime), upload: runtime.upload.bind(runtime), download: runtime.download.bind(runtime) };
}
