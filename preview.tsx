import { useEffect, useRef, useState } from 'react';
import { OpenWith } from './open-with';
import { Button, FilterablePicker, Markdown, useLocale, useModuleHost } from '@chrona/web-ui';

interface Selection { path: string; baseDir?: string; startLine?: number; endLine?: number; scrollTop?: number; search?: string }
interface FileEntry { kind: 'text' | 'image' | 'binary'; path: string; name: string; size: number; mime: string; url?: string }
interface Directory { kind: 'directory'; path: string; name: string }
interface Listing { currentPath: string; parentPath: string | null; entries: { name: string; path: string; kind: 'file' | 'directory' }[]; truncated: boolean }
const errors: Record<string, string> = {
  not_found: '执行节点找不到该文件或目录。', forbidden: '执行节点拒绝读取，请检查目录限制或系统权限。',
  directory_restricted: '路径不在执行节点配置的允许目录内。请检查 --restrict-workspace 或 --allow-root。',
  permission_denied: '执行服务的系统账户没有读取权限。请检查文件和上级目录权限。',
  provider_offline: '无法连接执行节点，请检查远端服务状态和网络。',
  conflict: '文件或执行节点配置已变化，请重试。', invalid: '文件路径或请求无效。',
  unavailable: '执行节点离线、不支持新版预览，或预览服务尚未就绪。',
  provider_upgrade_required: '远端服务缺少新版文件预览接口，请更新执行节点。',
  provider_auth: '远端节点拒绝了服务凭据，请检查节点连接配置。', preview_expired: '预览地址已失效，请重试。',
  capacity: '预览请求过多，请稍后重试。',
};
const englishErrors:Record<string,string> = {
  not_found:'File or folder not found on this host.', forbidden:'Access denied.', directory_restricted:'Outside the allowed directories.',
  permission_denied:'Check the host account permissions.',provider_offline:'Host offline.',conflict:'The file or host configuration changed. Retry.',
  invalid:'Invalid path or request.',unavailable:'Preview unavailable.',provider_upgrade_required:'This host needs an update.',
  provider_auth:'Host rejected the request.',preview_expired:'Preview expired. Retry.',capacity:'Too many previews. Retry later.',
};
async function responseError(response: Response, zh:boolean) {
  const result = await response.json().catch(() => ({})) as { code?: string };
  if (!zh) return new Error(englishErrors[result.code ?? ''] ?? 'Preview failed (HTTP '+response.status+').');
  return new Error(errors[result.code ?? ''] ?? `无法读取预览（HTTP ${response.status}）。`);
}

export function ImagePreview({ file, signal }: { file: Pick<FileEntry,'name'|'url'>; signal?: AbortSignal }) {
  const locale = useLocale();
  const zh = locale === 'zh-CN';
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const node = container.current;
    if (!node || !file.url) return;
    const controller = new AbortController();
    const abort = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    let dispose: (() => void) | undefined;
    async function show(host: HTMLElement, url: string) {
      const library = import('@open-file-viewer/core/lite');
      const response = await fetch(url, { signal: abort });
      if (!response.ok) throw await responseError(response,zh);
      const [blob, { createViewer, imagePlugin }] = await Promise.all([response.blob(), library]);
      abort.throwIfAborted();
      const image = imagePlugin();
      const viewer = createViewer({ container: host, height: '100%', locale:locale==='en'?'en-US':'zh-CN',
        file: new File([blob], file.name, { type: blob.type }), plugins: [{ ...image, async render(context) {
          const preview = await image.render(context);
          function zoom(event: WheelEvent) {
            if (event.defaultPrevented || !event.deltaY || !(event.target instanceof Element) || !event.target.closest('.ofv-image-stage')) return;
            const command = event.deltaY < 0 ? 'zoom-in' : 'zoom-out';
            if (!preview.canCommand?.(command)) return;
            event.preventDefault();
            preview.command?.(command);
          }
          context.viewport.addEventListener('wheel', zoom, { passive: false, signal: context.signal });
          return { ...preview, destroy() {
            context.viewport.removeEventListener('wheel', zoom);
            preview.destroy();
          } };
        } }],
        onError: () => { if (!abort.aborted) setError(zh?'无法解码此图片。':'Cannot decode image.'); } });
      const observer = new ResizeObserver(() => viewer.resize());
      observer.observe(host);
      dispose = () => { observer.disconnect(); viewer.destroy(); };
    }
    void show(node, file.url).catch((cause: Error) => { if (!abort.aborted) setError(cause.message); })
      .finally(() => { if (!abort.aborted) setLoading(false); });
    return () => { controller.abort(); dispose?.(); };
  }, [file.url, file.name, signal, locale]);
  return <>{loading && <p role="status">{zh?'正在加载图片…':'Loading image…'}</p>}{error && <p role="alert">{error}</p>}<div ref={container} className="preview-image" /></>;
}

function RelatedImage({path, alt, open,props}: {path:string; alt:string; open(path:string):void;props:Record<string,unknown>}) {
  const [image, set] = useState<FileEntry | null>();
  useEffect(()=>{
    const controller = new AbortController();
    void fetch('/api/web/file-preview',{method:'POST',signal:controller.signal,headers:{'content-type':'application/json'},
      body:JSON.stringify({providerId:props.providerId,run:props.run,action:'stat',path})}).then(r=>r.json()).then(entry=>{
        if (!controller.signal.aborted) set(entry.kind === 'image' && entry.url?.startsWith('/api/web/file-preview/') ? entry : null);
      }).catch(()=>{ if (!controller.signal.aborted) set(null); });
    return ()=>controller.abort();
  },[path,props.providerId,props.run]);
  return <Button type="button" variant="ghost" className="files-related" onClick={()=>open(path)}>{image ? <img alt={alt || image.name} src={image.url} onError={()=>set(null)}/> : alt || path}</Button>;
}

export default function PreviewPage({source}: {source?:Record<string,unknown>}) {
  const host = useModuleHost();
  const props = source ?? host.props;
  const zh = useLocale() === 'zh-CN';
  const [stack, setStack] = useState<Selection[]>([{ path: String(props.path ?? ''), baseDir: typeof props.baseDir === 'string' ? props.baseDir : undefined,
    startLine: typeof props.startLine === 'number' ? props.startLine : undefined, endLine: typeof props.endLine === 'number' ? props.endLine : undefined }]);
  const selection = stack.at(-1)!;
  const [result, setResult] = useState<{ entry: FileEntry | Directory; listing?: Listing; signal: AbortSignal }>();
  const [error, setError] = useState(''), [busy, setBusy] = useState(true), [attempt, retry] = useState(0);
  const [search, setSearch] = useState(''), [text, setText] = useState(''), [showSource, setShowSource] = useState(false), [copied, setCopied] = useState('');
  const marked = useRef<HTMLSpanElement>(null);
  const directory = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function query<T>(action: 'stat' | 'list', path: string, baseDir?: string): Promise<T> {
      const response = await fetch('/api/web/file-preview', { method: 'POST', signal: controller.signal,
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ providerId: props.providerId, action, path, baseDir, run: props.run }) });
      if (!response.ok) throw await responseError(response,zh);
      return response.json();
    }
    async function load() {
      setError(''); setBusy(true); setResult(undefined); setText(''); setShowSource(false); setCopied(''); setSearch(selection.search ?? '');
      if (!props.providerId) throw new Error(zh?'这条消息没有可确认的执行节点。':'No host associated with this message.');
      const entry = await query<FileEntry | Directory>('stat', selection.path, selection.baseDir);
      if (entry.kind === 'directory') {
        const listing = await query<Listing>('list', entry.path);
        if (!controller.signal.aborted) setResult({ entry, listing, signal: controller.signal });
        return;
      }
      if (!controller.signal.aborted) setResult({ entry, signal: controller.signal });
      if (entry.kind !== 'text' || !entry.url) return;
      const response = await fetch(entry.url, { signal: controller.signal });
      if (!response.ok) throw await responseError(response,zh);
      const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
      if (!reader) return;
      let content = '';
      try {
        while (!controller.signal.aborted) {
          const chunk = await reader.read();
          if (chunk.done) break;
          content += chunk.value;
          setText(content.slice(0, 512 * 1024).toWellFormed());
          if (content.length >= 512 * 1024) break;
        }
      } finally { await reader.cancel().catch(() => undefined); }
    }
    void load().catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [selection, props.providerId, props.run, attempt]);
  const lines = text.split(/\r?\n/);
  const hasTarget = !!selection.startLine && lines.length >= selection.startLine;
  const file = result?.entry;
  const markdown = file?.kind === 'text' && /\.(md|markdown)$/i.test(file.name);
  const rendered = markdown && !showSource;
  useEffect(() => { if (hasTarget && !rendered) marked.current?.scrollIntoView({ block: 'center' }); }, [selection, hasTarget, rendered]);
  function directoryViewport() { return directory.current?.querySelector<HTMLElement>('.ui-picker-viewport'); }
  useEffect(() => {
    const viewport = directoryViewport();
    if (viewport && result?.listing) viewport.scrollTop = selection.scrollTop ?? 0;
  }, [result?.listing, selection.scrollTop]);
  function browse(path: string) {
    const scrollTop = directoryViewport()?.scrollTop;
    setStack(previous => [...previous.slice(0, -1), { ...selection, scrollTop, search }, { path }]);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(file?.path ?? selection.path); setCopied(zh?'已复制':'Copied'); }
    catch { setCopied(zh?'复制失败':'Copy failed'); }
  }
  return <section className="preview-page">
    <div className="preview-actions">
      {stack.length > 1 && <Button size="sm" variant="outline" onClick={() => setStack(previous => previous.slice(0, -1))}>{zh?'返回':'Back'}</Button>}
      <span className="preview-path">{file?.path ?? selection.path}</span>
      <Button size="sm" variant="outline" onClick={() => void copy()}>{zh?'复制路径':'Copy path'}</Button>
      {markdown && <Button size="sm" variant="outline" onClick={() => setShowSource(value => !value)}>{rendered ? (zh?'源码':'Source') : 'Markdown'}</Button>}
      {file && file.kind !== 'directory' && file.url && <a href={file.url} download={file.name}>{zh?'下载':'Download'}</a>}
      {!source && !!props.baseDir && !!props.providerId && <Button variant="outline" size="sm" onClick={()=>{
        const query = new URLSearchParams({provider:String(props.providerId),folder:String(props.baseDir)});
        if (props.run) query.set('run',JSON.stringify(props.run));
        host.closeModal?.();host.navigate('/p/files/main?'+query);
      }}>{zh?'项目目录':'Project folder'}</Button>}
      <span role="status">{copied}</span>
    </div>
    {error && <div role="alert">{error} <Button size="sm" onClick={() => retry(value => value + 1)}>{zh?'重试':'Retry'}</Button></div>}
    {busy && <p role="status">{zh?'正在读取执行节点…':'Reading from host…'}</p>}
    {result?.listing && <div className="preview-directory" ref={directory}><FilterablePicker groups={[{ id: 'entries', items: result.listing.entries, notice: result.listing.truncated ? (zh?'目录内容已截断。':'Partial directory listing.') : undefined }]}
      getKey={entry => `${entry.name}:${entry.path}`} getSearchText={entry => entry.name} onSelect={entry => browse(entry.path)}
      searchValue={search} onSearchChange={setSearch} searchPlaceholder={zh?'筛选文件和目录':'Filter files and folders'} emptyText={zh?'没有匹配的文件或目录':'No matches'}
      toolbar={result.listing.parentPath ? <Button size="sm" variant="outline" onClick={() => browse(result.listing!.parentPath!)}>{zh?'上一级':'Up'}</Button> : undefined}
      renderItem={entry => ({ title: entry.name, subtitle: entry.kind === 'directory' ? (zh?'文件夹':'Folder') : undefined })} /></div>}
    {file && file.kind !== 'directory' && <OpenWith key={file.path} name={file.name} url={file.url} mime={file.mime} text={file.kind==='text' ? text : undefined}>
    {file.kind === 'image' && result && <ImagePreview key={file.url} file={file} signal={result.signal} />}
    {file?.kind === 'binary' && <p>{zh?'此文件类型暂不支持预览。':'Preview unavailable for this file type.'}</p>}
    {file?.kind === 'text' && (rendered ? <Markdown content={text} renderImage={(src,alt)=>{
      const path = /^(?:[A-Za-z]:)?[/\\]/.test(src) ? src : file.path.replace(/[^/\\]+$/, '') + src;
      return <RelatedImage props={props} key={path} path={path} alt={alt} open={browse}/>;
    }} /> : <pre className="preview-lines">{lines.map((line, index) => {
      const number = index + 1;
      return <span key={number} ref={number === selection.startLine ? marked : undefined} className={selection.startLine && number >= selection.startLine && number <= (selection.endLine ?? selection.startLine) ? 'preview-line marked' : 'preview-line'}><span aria-hidden="true">{number}</span><code>{line || ' '}</code></span>;
    })}</pre>)}
    {file?.kind === 'text' && text.length >= 512 * 1024 && <p>{zh?'已达到文本预览上限。':'Text preview limit reached.'}</p>}
    </OpenWith>}
  </section>;
}
