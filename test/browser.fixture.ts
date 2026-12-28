import { chronaPageVendorJavascript } from '../package.json';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { endpoint, previewFixture, providerId, root, webRoot } from './preview.fixture';

export async function startBrowser() {
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, 'mount-preview.fixture.tsx')], target: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'fixture-web-runtime', setup(build) {
      build.onResolve({ filter: /^@chrona\/web-ui$/ }, () => ({ path: join(webRoot, 'sdk', 'index.ts') }));
      // Load the actual split viewer chunks, not a second inline build of the plugins.
      build.onResolve({ filter: /^@open-file-viewer\/core(?:\/lite)?$/ }, ({path}) => ({
        path: './vendor-'+Object.keys(chronaPageVendorJavascript).sort().indexOf(path)+'.js', external:true,
      }));
      // The fixture provider and the SDK hook must use the same React context.
      build.onResolve({ filter: /^chrona-file-viewer-test-host$|\/module-host$/ }, () => ({ path: join(webRoot, 'src', 'module-host.tsx') }));
      build.onResolve({ filter: /^(?:react|react-dom|@tanstack\/react-query)(?:\/.*)?$/ }, ({ path }) => ({ path: Bun.resolveSync(path, webRoot) }));
    } }],
  });
  const javascript = build.outputs.find(output => output.kind === 'entry-point');
  if (!javascript) throw new Error('The browser fixture did not build an entry point.');
  const css = [Bun.file(join(webRoot, 'style.css')), Bun.file(join(root, 'page.css')), Bun.file(join(root, 'preview.css')),
    Bun.file(Bun.resolveSync('@open-file-viewer/core/style.css', root))];
  const stylesheet = await Promise.all(css.map(file => file.text()));
  const {buildChronaVendorJavascript} = await import(join(webRoot,'sdk/build-page.js'));
  const vendors = await buildChronaVendorJavascript(root,chronaPageVendorJavascript);
  const {webAssets} = await import(join(webRoot,'web-assets.ts'));
  const shell = await webAssets(webRoot)(new Request('http://localhost/'));
  const csp = shell.headers.get('content-security-policy');
  if (!csp) throw new Error('Missing Web shell CSP');
  const browser = await chromium.launch({ executablePath: process.env.CHRONA_TEST_CHROME });
  return { browser, javascript, vendors, csp, stylesheet: stylesheet.join('\n') };
}

type BrowserFixture = Awaited<ReturnType<typeof startBrowser>>;
type PreviewFixture = Awaited<ReturnType<typeof previewFixture>>;
type PreviewProps = { main?:Record<string,string>; chat?:boolean; library?:boolean; scope?: string; path: string; providerId?: string; baseDir?: string; startLine?: number; endLine?: number };

export async function withPreviewPage(
  { browser, javascript, vendors, csp, stylesheet }: BrowserFixture,
  fixture: PreviewFixture,
  check: (page: Page, open: (props: PreviewProps) => Promise<void>) => Promise<void>,
) {
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, idleTimeout: 0, fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/') return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root" style="display:flex;flex-direction:column;height:100dvh"></div><script type="module" src="/fixture.js"></script></html>', { headers: { 'content-type': 'text/html', 'content-security-policy': csp } });
    if (/^\/vendor-\d+\.js$/.test(path) && vendors[path.slice(1)])
      return new Response(vendors[path.slice(1)], { headers: { 'content-type': 'text/javascript' } });
    if (path === '/fixture.js') return new Response(javascript, { headers: { 'content-type': 'text/javascript' } });
    if (path === '/fixture.css') return new Response(stylesheet, { headers: { 'content-type': 'text/css' } });
    if (path === endpoint || path.startsWith(`${endpoint}/`)) return fixture.handle(request);
    return new Response(null, { status: 404 });
  } });
  try {
    const context = await browser.newContext({ locale: 'zh-CN', serviceWorkers: 'block' });
    try {
      await context.route(/^https?:\/\//, route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(3500);
      const pageErrors: Error[] = [];
      page.on('pageerror', error => pageErrors.push(error));
      await check(page, async (props) => {
        const url = new URL(server.url);
        url.searchParams.set('selection', JSON.stringify({ providerId, ...props }));
        await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      }).catch(error => {
        if (pageErrors.length) throw new AggregateError(pageErrors, 'Uncaught preview page errors', { cause: error });
        throw error;
      });
      if (pageErrors.length) throw new AggregateError(pageErrors, 'Uncaught preview page errors');
    } finally {
      await context.close();
    }
  } finally {
    await server.stop(true);
  }
}
