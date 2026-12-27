import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { officeDocument } from './office.fixture';
import { startBrowser, withPreviewPage } from './browser.fixture';
import { endpoint, png, previewFixture, providerId } from './preview.fixture';

let browser: Awaited<ReturnType<typeof startBrowser>>;
beforeAll(async () => { browser = await startBrowser(); }, 20_000);
afterAll(async () => { await browser?.browser.close(); });

async function withFiles(check: (fixture: Awaited<ReturnType<typeof previewFixture>>) => Parameters<typeof withPreviewPage>[2], override?: Parameters<typeof previewFixture>[0]) {
  const fixture = await previewFixture(override);
  try { await withPreviewPage(browser, fixture, check(fixture)); }
  finally { await fixture.close(); }
}

test('directory preview lists canonical paths, retains search and scroll on return, and shows empty directories', async () => {
  await withFiles(fixture => async (page, open) => {
    const folder = join(fixture.directory, 'project');
    const empty = join(folder, 'item-199-empty');
    await mkdir(empty, { recursive: true });
    await Promise.all(Array.from({ length: 200 }, (_, i) => writeFile(join(folder, `item-${String(i < 199 ? i : 200).padStart(3, '0')}.txt`), '')));
    await open({ path: 'project', baseDir: fixture.directory });
    await page.getByText('目录内容已截断。').waitFor();
    expect(await page.getByRole('option', { name: 'item-200.txt' }).count()).toBe(0);
    expect(fixture.inspections.map(call => call.args)).toEqual([
      { action: 'stat', path: 'project', baseDir: fixture.directory }, { action: 'list', path: folder },
    ]);

    for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const search = page.getByRole('combobox', { name: '筛选文件和目录' });
    await search.fill('no such name');
    await page.getByText('没有匹配的文件或目录').waitFor();
    await search.fill('item');
    const target = page.getByRole('option', { name: /item-199-empty/ });
    await target.scrollIntoViewIfNeeded();
    const viewport = page.locator('.ui-picker-viewport');
    const scrollTop = await viewport.evaluate(node => node.scrollTop);
    expect(scrollTop).toBeGreaterThan(0);
    await target.click();
    await page.getByText(empty, { exact: true }).waitFor();
    await page.getByText('没有匹配的文件或目录').waitFor();
    expect(await search.inputValue()).toBe('');
    expect(fixture.inspections.slice(-2).map(call => call.args)).toEqual([
      { action: 'stat', path: empty }, { action: 'list', path: empty },
    ]);
    await page.getByRole('button', { name: '返回' }).click();
    await target.waitFor();
    expect(await search.inputValue()).toBe('item');
    expect(await viewport.evaluate(node => node.scrollTop)).toBe(scrollTop);
    await page.getByRole('button', { name: '上一级' }).click();
    await page.getByRole('option', { name: /project/ }).waitFor();
    expect(fixture.inspections.slice(-2).map(call => call.args)).toEqual([
      { action: 'stat', path: fixture.directory }, { action: 'list', path: fixture.directory },
    ]);
  });
});

test('[VIEWER-004] Markdown opens rendered and source shows decoded text and line highlights', async () => {
  const release = Promise.withResolvers<void>();
  const beforeEmoji = Buffer.from('\uFEFF# 第一行\r\nnext ');
  const afterEmoji = Buffer.from('\r\ninvalid byte: ');
  const bytes = Buffer.concat([beforeEmoji, Buffer.from('🌿'), afterEmoji, Buffer.from([0xff])]);
  try {
    await withFiles(fixture => async (page, open) => {
      const path = join(fixture.directory, 'notes.md');
      await writeFile(path, bytes);
      await open({ path: 'notes.md', baseDir: fixture.directory, startLine: 2, endLine: 3 });
      await page.getByRole('heading', { name: '第一行' }).waitFor();
      await page.getByRole('button', { name: '源码' }).click();
      release.resolve();
      await page.getByText('invalid byte: �', { exact: true }).waitFor();
      expect(await page.locator('.preview-lines code').allTextContents()).toEqual(['# 第一行', 'next 🌿', 'invalid byte: �']);
      expect(await page.locator('.preview-line.marked code').allTextContents()).toEqual(['next 🌿', 'invalid byte: �']);
      expect(fixture.inspections.map(({ providerId: node, args }) => [node, args.action, args.path])).toEqual([
        [providerId, 'stat', 'notes.md'], [providerId, 'content', path],
      ]);
      await page.getByRole('button', { name: 'Markdown' }).click();
      await page.getByRole('heading', { name: '第一行' }).waitFor();
      await page.getByRole('button', { name: '源码' }).click();
      await page.locator('.preview-line.marked').first().waitFor();
    }, async input => {
      if (input.action !== 'content') return;
      const file = await readFile(input.path);
      const split = beforeEmoji.length + 2;
      return new Response(new ReadableStream({ async start(controller) {
        controller.enqueue(file.subarray(0, split));
        await release.promise;
        controller.enqueue(file.subarray(split));
        controller.close();
      } }), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    });
  } finally {
    release.resolve();
  }
});

test('empty text and the exact 512 KiB display boundary render through the content route', async () => {
  await withFiles(fixture => async (page, open) => {
    const limit = 512 * 1024;
    for (const size of [0, limit - 1, limit, limit + 1]) {
      const path = join(fixture.directory, `size-${size}.txt`);
      await writeFile(path, 'x'.repeat(size));
      await open({ path });
      const code = page.locator('.preview-lines code');
      await code.waitFor();
      await page.getByText('正在读取执行节点…', { exact: true }).waitFor({ state: 'hidden' });
      expect(await code.evaluate(node => node.textContent?.length)).toBe(Math.max(1, Math.min(size, limit)));
      expect(await page.getByText('已达到文本预览上限。').count()).toBe(size >= limit ? 1 : 0);
      expect(await page.getByRole('alert').count()).toBe(0);
    }
  });
});

test('text preview does not render half of an astral character at the display limit', async () => {
  await withFiles(fixture => async (page, open) => {
    const path = join(fixture.directory, 'unicode-boundary.txt');
    await writeFile(path, 'x'.repeat(512 * 1024 - 1) + '🌿tail');
    await open({ path });
    await page.getByText('已达到文本预览上限。').waitFor();
    const code = page.locator('.preview-lines code');
    expect(await code.evaluate(node => node.textContent!.isWellFormed())).toBe(true);
  });
});

test('unsupported binary content is not fetched and its canonical path can still be copied', async () => {
  await withFiles(fixture => async (page, open) => {
    const path = join(fixture.directory, 'archive.bin');
    await writeFile(path, Buffer.from([0, 1, 2]));
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await open({ path: 'archive.bin', baseDir: fixture.directory });
    await page.getByText('此文件类型暂不支持预览。').waitFor();
    expect(fixture.inspections.map(call => call.args.action)).toEqual(['stat']);
    const copy = async () => {
      await page.getByRole('button', { name: '文件操作' }).click();
      await page.getByRole('menuitem', { name: '复制路径' }).click();
    };
    await copy();
    await page.getByRole('status').getByText('已复制').waitFor();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(path);
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('clipboard denied by fixture'); }; });
    await copy();
    await page.getByText('复制失败', { exact: true }).waitFor();
  });
});

for (const ext of ['docx','xlsx','pptx'] as const) test('[FILES-102] Office '+ext+' renders local binary content', async () => {
  await withFiles(fixture => async (page,open) => {
    const path = join(fixture.directory, 'Example.'+ext.toUpperCase());
    await writeFile(path, await officeDocument(ext));
    await open({scope:'workspace',path});
    await page.locator('.ofv-office').getByText('Chrona '+ext,{exact:true}).first().waitFor();
    expect(await page.locator('a[download]').count()).toBe(1);
    await page.route('**/library.pdf',route=>route.fulfill({path,contentType:'application/octet-stream'}));
    await open({library:true,path:basename(path)});
    await page.locator('.ofv-office').getByText('Chrona '+ext,{exact:true}).first().waitFor();
  });
},15000);

test('[FILES-102] inline PDF renders landscape pages locally with a single download and working controls', async () => {
  await withFiles(fixture => async (page, open) => {
    const path = join(fixture.directory, 'Slides.pdf');
    await page.setContent('<style>@page{size:960px 540px;margin:0}body{margin:0}section{background:#362648;height:540px;color:white;break-after:page}</style>' +
      Array.from({length:11}, (_,i)=>'<section>Slide '+(i+1)+'</section>').join(''));
    await page.pdf({ path, preferCSSPageSize:true, printBackground:true });
    await open({scope:'workspace',path});
    const canvas = page.locator('.ofv-pdf-page-wrapper').first().locator('canvas');
    await canvas.waitFor();
    await page.waitForFunction(()=>{
      const sheet=document.querySelector<HTMLCanvasElement>('.ofv-pdf-page-wrapper canvas');
      return sheet && sheet.clientHeight<=sheet.closest('.ofv-pdf-pages')!.clientHeight && sheet.getContext('2d')?.getImageData(sheet.width/2,sheet.height/2,1,1).data[0]===54;
    });
    expect(await canvas.evaluate(el=>{
      const area=el.closest('.ofv-pdf-pages')!;
      return el.clientWidth>el.clientHeight && el.clientHeight<=area.clientHeight && area.getBoundingClientRect().bottom>=innerHeight-2;
    })).toBe(true);
    expect(await page.locator('iframe').count()).toBe(0);
    const download=page.waitForEvent('download');
    await page.getByRole('link',{name:'下载',exact:true}).click();
    expect((await download).suggestedFilename()).toBe('Slides.pdf');
    expect(await page.locator('a[download="Slides.pdf"]').count()).toBe(1);
    expect(page.workers().some(worker => worker.url().startsWith(new URL(page.url()).origin+'/vendor-'))).toBe(true);
    const input=page.getByRole('textbox',{name:'页码'});
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
    await click('下一页');
    await page.locator('input[aria-label="页码"][value="2"]').waitFor();
    await click('上一页');
    await page.locator('input[aria-label="页码"][value="1"]').waitFor();
    await input.fill('6'); await input.press('Enter');
    await page.locator('[data-page-index="5"] canvas').waitFor();
    await page.locator('input[aria-label="页码"][value="6"]').waitFor();
    const toolbar=page.getByRole('toolbar',{name:'PDF 阅读工具'});
    const sixth=page.locator('[data-page-index="5"]');
    const width=await sixth.evaluate(el=>el.clientWidth);
    await click('放大'); await toolbar.getByText('115%').waitFor();
    expect(await sixth.evaluate(el=>el.clientWidth)).toBeGreaterThan(width);
    await click('缩小'); await toolbar.getByText('100%').waitFor();
    expect(await sixth.evaluate(el=>el.clientWidth)).toBe(width);
    await click('顺时针旋转');
    await page.waitForFunction(()=>{const el=document.querySelector('.ofv-pdf-page-wrapper')!;return el.clientWidth<el.clientHeight;});
    await click('适应整页');
    await page.waitForFunction(()=>{const el=document.querySelector('.ofv-pdf-page-wrapper')!;return el.clientWidth>el.clientHeight;});
    await page.setViewportSize({width:390,height:844});
    await page.route('**/library.pdf',route=>route.fulfill({path,contentType:'application/pdf'}));
    await open({library:true,path:'Slides.pdf'});
    await page.locator('[data-page-index="2"] canvas').waitFor();
    expect(await page.locator('a[download="Slides.pdf"]').count()).toBe(1);
    expect(await toolbar.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    expect(await page.getByRole('button',{name:'顺时针旋转'}).count()).toBe(0);
    await input.fill('11'); await input.press('Enter');
    await page.locator('[data-page-index="10"] canvas').waitFor();
    expect(await input.inputValue()).toBe('11');
    await page.locator('.ofv-pdf-pages').evaluate(el=>el.scrollTop=0);
    await page.locator('input[aria-label="页码"][value="1"]').waitFor();
    await page.route('**/library.pdf',route=>route.fulfill({body:'broken',contentType:'application/pdf'}),{times:1});
    await open({library:true,path:'Slides.pdf'});
    await page.getByText('无法预览 PDF',{exact:true}).waitFor();
    expect(await page.locator('a[download]').count()).toBe(1);
    await click('重试');
    await canvas.waitFor();
  });
}, 20000);

test('[VIEWER-005] image preview zooms with the wheel and releases its resources on close', async () => {
  await withFiles(fixture => async (page, open) => {
    const path = join(fixture.directory, 'image.png');
    await writeFile(path, png);
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => { document.body.dataset.previewResizesDisconnected = '0'; });
      const revoke = URL.revokeObjectURL;
      URL.revokeObjectURL = function (url) {
        document.body.dataset.previewRevokedUrl = url;
        return revoke.call(this, url);
      };
      const disconnect = ResizeObserver.prototype.disconnect;
      ResizeObserver.prototype.disconnect = function () {
        document.body.dataset.previewResizesDisconnected = String(Number(document.body.dataset.previewResizesDisconnected) + 1);
        return disconnect.call(this);
      };
    });
    await open({ path });
    await page.waitForFunction(() => document.querySelector<HTMLImageElement>('.preview-image img')?.naturalWidth === 1);
    await page.getByText('正在加载图片…').waitFor({ state: 'hidden' });
    const stage = page.locator('.ofv-image-stage');
    const image = page.locator('.preview-image img');
    const initialTransform = await image.evaluate(node => node.style.transform);
    await stage.dispatchEvent('wheel', { deltaY: -100, cancelable: true });
    expect(await image.evaluate(node => node.style.transform)).not.toBe(initialTransform);
    await stage.dispatchEvent('wheel', { deltaY: 100, cancelable: true });
    expect(await image.evaluate(node => node.style.transform)).toBe(initialTransform);
    expect(fixture.inspections.map(call => call.args.action)).toEqual(['stat', 'content']);
    const before = await page.locator('body').getAttribute('data-preview-resizes-disconnected');
    const imageUrl = await page.locator('.preview-image img').getAttribute('src');
    expect(imageUrl).toStartWith('blob:');
    await page.getByRole('button', { name: 'Close fixture preview' }).click();
    await page.locator('.preview-page').waitFor({ state: 'detached' });
    await page.waitForFunction(({ count, url }) => Number(document.body.dataset.previewResizesDisconnected) > Number(count)
      && document.body.dataset.previewRevokedUrl === url, { count: before, url: imageUrl });
  });
});

test('image preview reports both content access and image decoding failures', async () => {
  await withFiles(fixture => async (page, open) => {
    const denied = join(fixture.directory, 'denied.png');
    const damaged = join(fixture.directory, 'damaged.png');
    await writeFile(denied, png);
    await writeFile(damaged, png.subarray(0, 8));
    await open({ path: denied });
    await page.getByRole('alert').getByText('执行节点拒绝读取，请检查目录限制或系统权限。').waitFor();
    await page.getByText('正在加载图片…').waitFor({ state: 'hidden' });
    await open({ path: damaged });
    await page.getByText('图片预览失败', { exact: true }).waitFor();
    await page.getByText('正在加载图片…').waitFor({ state: 'hidden' });
  }, input => input.action === 'content' && basename(input.path) === 'denied.png'
    ? Response.json({ code: 'forbidden' }, { status: 403 }) : undefined);
});

test('missing execution identity prevents requests and a missing file becomes readable after retry', async () => {
  await withFiles(fixture => async (page, open) => {
    const path = join(fixture.directory, 'created-after-failure.txt');
    await open({ path, providerId: undefined });
    await page.getByRole('alert').getByText('这条消息没有可确认的执行节点。').waitFor();
    expect(fixture.inspections).toEqual([]);
    await open({ path });
    await page.getByRole('alert').getByText('执行节点找不到该文件或目录。').waitFor();
    await writeFile(path, 'ready after retry');
    await page.getByRole('button', { name: '重试' }).click();
    await page.getByText('ready after retry', { exact: true }).waitFor();
    expect(await page.getByRole('alert').count()).toBe(0);
    expect(fixture.inspections.map(call => call.args.action)).toEqual(['stat', 'stat', 'content']);
  });
});

test('preview errors use the public code and fall back to HTTP status for an unreadable error body', async () => {
  await withFiles(() => async (page, open) => {
    await open({ path: 'denied' });
    await page.getByRole('alert').getByText('执行服务的系统账户没有读取权限。请检查文件和上级目录权限。').waitFor();
    await page.route(url => url.pathname === endpoint, route => route.fulfill({ status: 503, json:{code:'provider_offline'} }));
    await page.getByRole('button', { name: '重试' }).click();
    await page.getByRole('alert').getByText('无法连接执行节点，请检查远端服务状态和网络。').waitFor();
    await page.route(url => url.pathname === endpoint, route => route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Fixture error</h1>' }));
    await page.getByRole('button', { name: '重试' }).click();
    await page.getByRole('alert').getByText('无法读取预览（HTTP 502）。').waitFor();
  }, input => input.action === 'stat' ? Response.json({ code: 'permission_denied' }, { status: 403 }) : undefined);
});

test('[FILES-106] inline editing keeps a draft across remount, quotes lines and saves the original revision', async () => {
  await withFiles(fixture => async (page, open) => {
    const path = join(fixture.directory, 'edit.ts');
    await writeFile(path, 'const n = 1;');
    await open({ path, scope: 'workspace' });
    await page.getByRole('button', {name:'编辑', exact:true}).click();
    const editor = page.locator('.preview-edit .cm-content');
    await editor.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('one\ntwo');
    await page.getByText('Close fixture preview').click();
    await page.getByText('Open fixture preview').click();
    await editor.click();
    await page.keyboard.press('Control+a');
    await page.getByText('引用选中内容').click();
    expect(await page.locator('output').textContent()).toBe(path + ':1-2\n> one\n> two');
    await editor.press('Control+s');
    await editor.waitFor({state:'hidden'});
    expect(JSON.parse((await page.locator('output').textContent())!)).toEqual({text:'one\ntwo', revision:fixture.inspections.find(call=>call.args.revision)!.args.revision});
  });
});

test('[FILES-106] scoped reopens verify access before reusing text, invalidate changes and never cache a short read', async () => {
  let mode = 'short';
  const checking = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  try {
    await withFiles(fixture => async (page, open) => {
      const path = join(fixture.directory, 'index.html');
      await writeFile(path, 'original');
      await open({ path, scope: 'workspace' });
      await page.getByText('文件读取失败，请检查连接后重试。').waitFor();
      mode = 'ready';
      await page.getByRole('button', { name: '重试' }).click();
      await page.getByText('original', { exact: true }).waitFor();
      const reopen = async () => {
        await page.getByText('Close fixture preview').click();
        await page.getByText('Open fixture preview').click();
      };
      mode = 'checking';
      await reopen();
      await checking.promise;
      expect(await page.getByText('original', { exact: true }).count()).toBe(0);
      release.resolve();
      await page.getByText('original', { exact: true }).waitFor();
      expect(fixture.inspections.map(call => call.args.action)).toEqual(['stat', 'content', 'stat', 'content', 'stat']);
      mode = 'ready';
      await writeFile(path, 'changed file');
      await reopen();
      await page.getByText('changed file', { exact: true }).waitFor();
      expect(fixture.inspections.slice(-2).map(call => call.args.action)).toEqual(['stat', 'content']);
      mode = 'denied';
      await reopen();
      await page.getByRole('alert').waitFor();
      expect(await page.getByText('changed file', { exact: true }).count()).toBe(0);
    }, async input => {
      if (mode === 'short' && input.action === 'content') return new Response('cut', { headers: { 'content-type': 'text/plain' } });
      if (mode === 'checking') { checking.resolve(); await release.promise; }
      if (mode === 'denied') return Response.json({ code: 'permission_denied' }, { status: 403 });
    });
  } finally { release.resolve(); }
}, 10_000);

test('[FILES-106] file revision and host binding conflicts give distinct retry instructions', async () => {
  await withFiles(() => async (page, open) => {
    await open({ path: 'index.html' });
    await page.getByText('文件已变化，请重试以读取最新版本。').waitFor();
    for (const [status, json] of [[409, { code: 'conflict', message: 'internal' }], [412, { code: 'conflict' }]] as const) {
      await page.route(url => url.pathname === endpoint, route => route.fulfill({ status, json }));
      await page.getByRole('button', { name: '重试' }).click();
      await page.getByText('执行节点配置已变化，请刷新工作区并确认节点后重试。').waitFor();
    }
  }, () => Response.json({ code: 'conflict' }, { status: 409 }));
});

test('closing a preview aborts an in-flight text stream without showing an error', async () => {
  const cancelled = Promise.withResolvers<void>();
  await withFiles(fixture => async (page, open) => {
    const path = join(fixture.directory, 'pending.txt');
    await writeFile(path, 'first chunk');
    await open({ path });
    await page.getByText('first chunk', { exact: true }).waitFor();
    await page.getByText('正在读取执行节点…', { exact: true }).waitFor();
    const failed = page.waitForEvent('requestfailed', request => new URL(request.url()).pathname.startsWith(`${endpoint}/`));
    await page.getByRole('button', { name: 'Close fixture preview' }).click();
    expect((await failed).failure()?.errorText).toContain('ERR_ABORTED');
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([cancelled.promise, new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('The provider content stream was not cancelled.')), 3500);
      })]);
    } finally { clearTimeout(timeout); }
    expect(await page.locator('.preview-page').count()).toBe(0);
    expect(await page.getByRole('alert').count()).toBe(0);
  }, async (input, signal) => {
    if (input.action !== 'content') return;
    const first = await readFile(input.path);
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(first);
        signal.addEventListener('abort', () => cancelled.resolve(), { once: true });
      },
      cancel() { cancelled.resolve(); },
    }), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  });
}, 10_000);
