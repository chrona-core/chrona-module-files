import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { Editor, extensions, ReadOnlySource } from './editor';
import { Copy, Download } from 'lucide-react';
import { OpenWith } from './open-with';
import { Alert, Button, ScrollArea, type WorkspaceInput, RowActionMenu, Table, FilterablePicker, Input, Markdown, StatusBanner, useLocale, useModuleHost } from '@chrona/web-ui';
import { DocumentReader, officeFile, PdfName } from './pdf';

function records(text: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i=0; i<text.length; i++) {
    const ch = text[i];
    if (ch === '"' && quoted && text[i+1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === separator) { row.push(cell); cell = ''; }
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i+1] === '\n') i++;
      rows.push([...row,cell]); row = []; cell = '';
    } else cell += ch;
  }
  if (quoted) return;
  if (row.length || cell) rows.push([...row,cell]);
  return rows;
}

// Only replace whitespace: parsing and serializing values would round identifiers and drop duplicate keys.
function formatJson(text:string) {
  try {JSON.parse(text);} catch {return;}
  let depth=0,output='',last='';
  for(const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[^\s{}[\]",:]+|\S/g)) {
    const close=token==='}' || token===']';
    if(close)depth--;
    const opened=last==='{' || last==='[';
    if((close && !opened) || (!close && opened) || last===',')output+='\n'+'  '.repeat(Math.min(32,depth));
    if(token==='{' || token==='[')depth++;
    output+=token===':'?': ':token;
    last=token;
  }
  return output;
}

export function StructuredText({ name, text, children }: {name:string; text:string; children:React.ReactNode}) {
  const zh = useLocale() === 'zh-CN';
  const [raw, setRaw] = useState(false);
  const [filter, setFilter] = useState('');
  const json = /\.json$/i.test(name);
  const [page,setPage]=useState(0);
  const formatted=useMemo(()=>json?formatJson(text):undefined,[json,text]);
  const rows=useMemo(()=>/\.[ct]sv$/i.test(name)?records(text,/\.tsv$/i.test(name)?'\t':','):undefined,[name,text]);
  const filtered=useMemo(()=>rows?.slice(1).filter(row=>!filter || row.some(cell=>cell.toLowerCase().includes(filter.toLowerCase())))??[],[rows,filter]);
  if (!formatted && !rows?.length) return children;
  return <>
    <Button size="sm" variant="outline" onClick={()=>setRaw(!raw)}>{raw ? (zh?'预览':'Preview') : (zh?'源码':'Source')}</Button>
    {raw ? children : rows ? <>
      <Input type="search" aria-label={zh?'筛选表格':'Filter rows'} value={filter} onChange={event=>{setFilter(event.target.value);setPage(0);}}/>
      {filtered.length>100 && <div className="preview-actions"><Button disabled={!page} onClick={()=>setPage(page-1)}>{zh?'上一页':'Previous'}</Button>
        {page+1} / {Math.ceil(filtered.length/100)}<Button disabled={(page+1)*100>=filtered.length} onClick={()=>setPage(page+1)}>{zh?'下一页':'Next'}</Button></div>}
      <div className="files-grid-scroll"><Table columns={rows[0]} rows={filtered.slice(page * 100, page * 100 + 100)} /></div></> : <ReadOnlySource name={name} text={formatted!} top={0}><pre className="preview-lines">{formatted}</pre></ReadOnlySource>}
  </>;
}

interface Selection { path: string; baseDir?: string; startLine?: number; endLine?: number; scrollTop?: number; search?: string }
interface FileEntry { text?: string; kind: 'text' | 'image' | 'binary'; path: string; name: string; size: number; mime: string; url?: string; revision?:string; expires?:number }
interface Directory { kind: 'directory'; path: string; name: string }
interface Listing { currentPath: string; parentPath: string | null; entries: { name: string; path: string; kind: 'file' | 'directory' }[]; truncated: boolean }
const errors: Record<string, string> = {
  not_found: '执行节点找不到该文件或目录。', forbidden: '执行节点拒绝读取，请检查目录限制或系统权限。',
  directory_restricted: '路径不在执行节点配置的允许目录内。请检查 --restrict-workspace 或 --allow-root。',
  permission_denied: '执行服务的系统账户没有读取权限。请检查文件和上级目录权限。',
  provider_offline: '无法连接执行节点，请检查远端服务状态和网络。',
  conflict: '文件已变化，请重试以读取最新版本。', configuration_changed: '执行节点配置已变化，请刷新工作区并确认节点后重试。', invalid: '文件路径或请求无效。',
  read_failed: '文件读取失败，请检查连接后重试。',
  unavailable: '无法读取文件，请检查执行节点和预览服务后重试。',
  provider_upgrade_required: '远端服务缺少新版文件预览接口，请更新执行节点。',
  provider_auth: '远端节点拒绝了服务凭据，请检查节点连接配置。', preview_expired: '预览地址已失效，请重试。',
  capacity: '预览请求过多，请稍后重试。',
};
const englishErrors:Record<string,string> = {
  not_found:'File or folder not found on this host.', forbidden:'Access denied.', directory_restricted:'Outside the allowed directories.',
  permission_denied:'Check the host account permissions.',provider_offline:'Host offline.',conflict:'File changed. Retry to load the latest version.',
  configuration_changed:'Host configuration changed. Refresh the workspace and check the host before retrying.',
  read_failed:'File read failed. Check the connection and retry.',
  invalid:'Invalid path or request.',unavailable:'Could not read the file. Check the host and preview service, then retry.',provider_upgrade_required:'This host needs an update.',
  provider_auth:'Host rejected the request.',preview_expired:'Preview expired. Retry.',capacity:'Too many previews. Retry later.',
};
async function responseError(response: Response, zh:boolean) {
  const result = await response.json().catch(() => ({})) as { code?: string; message?: string };
  // Web API errors include a message; the preview transfer only forwards public codes.
  const code = result.code === 'conflict' && (response.status === 412 || typeof result.message === 'string')
    ? 'configuration_changed' : result.code ?? '';
  if (!zh) return new Error(englishErrors[code] ?? 'Preview failed (HTTP '+response.status+').');
  return new Error(errors[code] ?? `无法读取预览（HTTP ${response.status}）。`);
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

// Chat retains the file object for the life of an open tab. Reopening creates a new one.
const recent = new Map<string, { tab?: object; file: FileEntry; text: string; top: number; source: boolean }>();
type WorkspaceFile = Extract<WorkspaceInput, {view:'file'}>;
export default function PreviewPage({project, source, scope, navigateFile, saveText, quote, initialDraft, changeDraft}: {
  project?: string; initialDraft?: WorkspaceFile['draft']; changeDraft?: WorkspaceFile['changeDraft']; source?:Record<string,unknown>;
} & Pick<WorkspaceFile, 'saveText'|'quote'|'navigateFile'|'scope'>) {
  const host = useModuleHost();
  const props = source ?? host.props;
  const zh = useLocale() === 'zh-CN';
  const [stack, setStack] = useState<Selection[]>([{ path: String(props.path ?? ''), baseDir: typeof props.baseDir === 'string' ? props.baseDir : undefined,
    startLine: typeof props.startLine === 'number' ? props.startLine : undefined, endLine: typeof props.endLine === 'number' ? props.endLine : undefined }]);
  const selection = stack.at(-1)!;
  const [result, setResult] = useState<{ key: string; entry: FileEntry | Directory; listing?: Listing; signal: AbortSignal }>();
  const [error, setError] = useState(''), [busy, setBusy] = useState(true), [attempt, retry] = useState(0);
  const [search, setSearch] = useState(''), [text, setText] = useState(''), [showSource, setShowSource] = useState(false), [copied, setCopied] = useState('');
  const marked = useRef<HTMLSpanElement>(null);
  const directory = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLElement>(null);
  const key = JSON.stringify([scope, props.providerId, props.run, selection.baseDir, selection.path]);
  const [mediaError,setMediaError]=useState(false);
  useEffect(() => {
    setMediaError(false);
    const controller = new AbortController();
    const readFailed = zh ? errors.read_failed : englishErrors.read_failed;
    const request = (url: string, init?: RequestInit) => fetch(url, { ...init, signal: controller.signal })
      .catch(() => { throw new Error(readFailed); });
    async function query<T>(action: 'stat' | 'list', path: string, baseDir?: string): Promise<T> {
      const response = await request('/api/web/file-preview', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ providerId: props.providerId, action, path, baseDir, run: props.run }) });
      if (!response.ok) throw await responseError(response,zh);
      return response.json();
    }
    async function load() {
      const prior = scope && source && stack.length === 1 && !attempt ? recent.get(key) : undefined;
      const opened = prior?.tab === source ? prior : undefined;
      setError(''); setBusy(true); setCopied(''); setSearch(selection.search ?? '');
      setResult(opened && { key, entry: opened.file, signal: controller.signal });
      setText(opened?.text ?? ''); setShowSource(!!source && !!selection.startLine || !!opened?.source);
      if (!props.providerId) throw new Error(zh?'这条消息没有可确认的执行节点。':'No host associated with this message.');
      const entry = await query<FileEntry | Directory>('stat', selection.path, selection.baseDir);
      if (controller.signal.aborted) return;
      if (opened && (entry.kind !== 'text' || entry.path !== opened.file.path || entry.revision !== opened.file.revision)) setText('');
      if (entry.kind === 'directory') {
        recent.delete(key);
        const listing = await query<Listing>('list', entry.path);
        if (!controller.signal.aborted) setResult({ key, entry, listing, signal: controller.signal });
        return;
      }
      setResult({ key, entry, signal: controller.signal });
      if (entry.kind !== 'text' || !entry.url || entry.mime === 'application/pdf' || officeFile.test(entry.name) || /\.(pdf|mp3|wav|ogg|m4a|mp4|webm|mov)$/i.test(entry.name)) return;
      const cached = scope && entry.revision ? recent.get(key) : undefined;
      if (cached && cached.file.path === entry.path && cached.file.revision === entry.revision) {
        setShowSource(!!selection.startLine || cached.source);
        setText(entry.text ?? cached.text);
        return;
      }
      recent.delete(key);
      if (entry.text !== undefined) { setText(entry.text); return; }
      const response = await request(entry.url);
      if (!response.ok) throw await responseError(response,zh);
      const reader = response.body?.getReader();
      if (!reader) throw new Error(readFailed);
      const decoder = new TextDecoder();
      const limit = 512 * 1024;
      let content = '', bytes = 0, frame = 0;
      function paint() {
        if (!controller.signal.aborted) setText(content.slice(0, limit).toWellFormed());
      }
      try {
        while (!controller.signal.aborted) {
          const chunk = await reader.read().catch(() => { throw new Error(readFailed); });
          if (chunk.done) {
            if (bytes !== entry.size) throw new Error(readFailed);
            content += decoder.decode();
            break;
          }
          bytes += chunk.value.byteLength;
          if (bytes > entry.size) throw new Error(readFailed);
          content += decoder.decode(chunk.value, { stream: true });
          if (content.length >= limit) break;
          if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(); });
        }
        paint();
      } finally {
        cancelAnimationFrame(frame);
        await reader.cancel().catch(() => undefined);
      }
    }
    void load().catch((cause: Error) => {
      if (controller.signal.aborted) return;
      recent.delete(key);
      setResult(undefined); setText(''); setError(cause.message);
    })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [selection, key, attempt]);
  const [find, setFind] = useState('');
  const [hit, setHit] = useState(0);
  const lines = useMemo(() => text.split(/\r?\n/), [text]);
  const matches = find ? lines.flatMap((line,index)=>line.toLowerCase().includes(find.toLowerCase()) ? [index+1] : []) : [];
  const currentLine = find ? matches[hit % matches.length] : selection.startLine;
  const hasTarget = !!currentLine && lines.length >= currentLine;
  const file = result?.key === key ? result.entry : undefined;
  const media = file && file.kind !== 'directory' && file.url ? officeFile.test(file.name) ? 'office' : file.mime === 'application/pdf' ? 'pdf' : file.name.toLowerCase().match(/\.(pdf|mp3|wav|ogg|m4a|mp4|webm|mov)$/)?.[1] : undefined;
  const markdown = file?.kind === 'text' && /\.(md|markdown)$/i.test(file.name);
  const rendered = markdown && !showSource;
  useEffect(() => { if (hasTarget && !rendered) marked.current?.scrollIntoView({ block: 'center' }); }, [selection, hasTarget, rendered, currentLine]);
  useLayoutEffect(() => {
    if (!scope || busy || error || file?.kind !== 'text' || !file.revision || media) return;
    const viewport = page.current?.querySelector<HTMLElement>('.preview-lines, .markdown, .cm-scroller');
    const old = recent.get(key);
    if (viewport && !currentLine && old && old.file.revision === file.revision && old.source === showSource) viewport.scrollTop = old.top;
    if (text.length >= 512 * 1024) return;
    const entry = { tab: source, file: { ...file, url: undefined, text: undefined }, text, source: showSource, top: viewport?.scrollTop ?? 0 };
    recent.delete(key);
    recent.set(key, entry);
    if (recent.size > 8) recent.delete(recent.keys().next().value!);
    const container = page.current;
    return () => {
      const scrolling = container?.querySelector<HTMLElement>('.cm-scroller') ?? viewport;
      if (scrolling) entry.top = scrolling.scrollTop;
    };
  }, [scope, key, busy, error, file, media, text, showSource]);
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
  const path = file?.path ?? selection.path;
  const [html, setHtml] = useState(false);
  const [cursor, setCursor] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [edit, setEdit] = useState(() => initialDraft && {name:String(props.name ?? selection.path), baseline:initialDraft.baseline, revision:initialDraft.revision});
  const [draft, setDraft] = useState(initialDraft?.text ?? '');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const isHtml = file?.kind === 'text' && /\.html?$/i.test(file.name);
  useEffect(() => {
    setHtml(false); setCursor(''); setExcerpt('');
    if (!quote) return;
    function selected() {
      const sel = document.getSelection();
      if (sel?.anchorNode?.parentElement?.closest('.cm-content')) return;
      if (!sel || sel.isCollapsed || !page.current?.contains(sel.anchorNode) || !page.current.contains(sel.focusNode)) return setExcerpt('');
      const range = sel.getRangeAt(0);
      const line = (node:Node) => node.parentElement?.closest('.preview-line')?.firstElementChild?.textContent;
      selectedCode(sel.toString(),Number(line(range.startContainer)),Number(line(range.endContainer)));
    }
    document.addEventListener('selectionchange', selected);
    return () => document.removeEventListener('selectionchange', selected);
  }, [key, !!quote]);
  function selectedCode(value:string, from:number, to:number) {
    const lines = from ? ':' + from + (to && from !== to ? '-' + to : '') : '';
    setExcerpt(value ? lines + '\n' + value.replace(/^/gm, '> ') : '');
  }
  async function save() {
    if (!edit || !saveText || saving) return;
    setSaving(true);
    try {
      await saveText(draft, edit.revision);
      recent.delete(key); changeDraft?.(); setEdit(undefined); setExcerpt(''); retry(n => n + 1);
    } catch (reason) { setFailure(reason instanceof Error ? reason.message : String(reason)); }
    finally { setSaving(false); }
  }
  const plain = !rendered && file?.kind === 'text' && !media && <pre className="preview-lines">{lines.map((line, index) => {
    const number = index + 1;
    return <span key={number} ref={number === currentLine ? marked : undefined} className={currentLine && number >= currentLine && number <= (find ? currentLine : selection.endLine ?? currentLine) ? 'preview-line marked' : 'preview-line'}><span aria-hidden="true">{number}</span><code>{line || ' '}</code></span>;
  })}</pre>;
  const breadcrumb = source && navigateFile ? path.split(/[/\\]/).filter(Boolean).slice(-3).join('  ›  ') : path;
  const quoteButton = quote && excerpt && <Button size="sm" variant="outline" onMouseDown={e=>e.preventDefault()} onClick={()=>quote(path + excerpt)}>{zh?'引用选中内容':'Quote selection'}</Button>;
  function updateDraft(value: string) {
    if (!edit || saving) return;
    setDraft(value);
    changeDraft?.(value === edit.baseline ? undefined : { text: value, baseline: edit.baseline, revision: edit.revision });
  }
  if (edit) return <section className="preview-page preview-edit" data-workspace ref={page} onKeyDown={event=>{
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==='s') {
      event.preventDefault(); if(draft!==edit.baseline) void save();
    }
  }}>
    <div className="preview-actions">
      <span className="preview-path" title={path}>{breadcrumb}</span>{quoteButton}
      <Button size="sm" variant="ghost" disabled={saving} onClick={()=>{
        if (draft!==edit.baseline && !confirm(zh?'放弃未保存的修改？':'Discard unsaved changes?')) return;
        changeDraft?.(); setEdit(undefined); setExcerpt('');
      }}>{zh?'取消':'Cancel'}</Button>
      <Button size="sm" disabled={!saveText || saving || draft===edit.baseline} onClick={()=>void save()}>{saving?(zh?'正在保存…':'Saving…'):(zh?'保存':'Save')}</Button>
    </div>
    {failure && <Alert>{failure}</Alert>}
    <OpenWith key={key} name={edit.name.split(/[/\\]/).at(-1)!} mime={file?.kind === 'text' ? file.mime : 'text/plain'} text={draft} onChange={updateDraft}>
      <Editor name={edit.name} label={edit.name} baseline={edit.baseline} value={draft} pending={saving} selected={selectedCode} change={updateDraft} renderImage={(_,alt)=>alt}/>
    </OpenWith>
  </section>;
  const reader = media === 'pdf' || media === 'office';
  const preview = <section className={reader?'preview-page pdf-page':'preview-page'} data-workspace={!!source || reader} ref={page}>
    <div className="preview-actions">
      {stack.length > 1 && <Button size="sm" variant="outline" onClick={() => setStack(previous => previous.slice(0, -1))}>{zh?'返回':'Back'}</Button>}
      <span className="preview-path" title={path} aria-label={path}>{reader && file ? <PdfName path={path} name={file.name}/> : breadcrumb}</span>
      {quoteButton}
      {saveText && stack.length === 1 && !props.run && !busy && !error && !media && file?.kind === 'text' && file.revision && new TextEncoder().encode(text).length === file.size &&
        <Button size="sm" variant="outline" onClick={()=>{setEdit({name:file.name, baseline:text, revision:file.revision!});setDraft(text);setExcerpt('');setFailure('');}}>{zh?'编辑':'Edit'}</Button>}
      {isHtml && <Button size="sm" variant="outline" onClick={()=>setHtml(!html)}>{html ? (zh?'源码':'Source') : (zh?'隔离预览':'Sandbox preview')}</Button>}
      <RowActionMenu label={zh?'文件操作':'File actions'} items={[{label:zh?'复制路径':'Copy path',icon:<Copy/>,onClick:()=>void copy()}]}/>
      {markdown && <Button size="sm" variant="outline" onClick={() => setShowSource(value => !value)}>{rendered ? (zh?'源码':'Source') : 'Markdown'}</Button>}
      {file && file.kind !== 'directory' && file.url && <a aria-label={zh?'下载':'Download'} title={zh?'下载':'Download'} href={file.url} download={file.name} onClick={async event=>{
        if(!file.expires || file.expires>Date.now()+2000)return;
        event.preventDefault();
        const signal=result!.signal;
        try {
          const response=await fetch('/api/web/file-preview',{method:'POST',signal,headers:{'content-type':'application/json'},body:JSON.stringify({providerId:props.providerId,run:props.run,action:'stat',path:file.path})});
          if(!response.ok)throw Error();
          const next=await response.json();
          if(signal.aborted)return;
          if(next.revision!==file.revision || !next.url?.startsWith('/api/web/file-preview/'))throw Error();
          const link=document.createElement('a');link.href=next.url;link.download=file.name;link.click();
        }catch{if(!signal.aborted)setError(zh?'文件已变化或不可用，请重新加载。':'File changed or unavailable. Reload the preview.');}
      }}><Download className="preview-compact" size={16}/><span className="preview-label">{zh?'下载':'Download'}</span></a>}
      {!source && !!props.baseDir && !!props.providerId && <Button variant="outline" size="sm" onClick={()=>{
        const query = new URLSearchParams({provider:String(props.providerId),folder:String(props.baseDir)});
        if (props.run) query.set('run',JSON.stringify(props.run));
        host.closeModal?.();host.navigate('/p/files/main?'+query);
      }}>{zh?'项目目录':'Project folder'}</Button>}
      <span role="status">{copied}</span>
    </div>
    {file?.kind === 'text' && !media && !rendered && !(html && isHtml) && !/\.(?:json|csv|tsv)$/i.test(file.name) && <div className="preview-actions">
      <Input type="search" aria-label={zh?'在文件中查找':'Find in file'} placeholder={zh?'在文件中查找':'Find in file'} value={find} onChange={event=>{setFind(event.target.value); setHit(0);}}/>
      {find && <><span role="status">{matches.length ? (hit % matches.length)+1 : 0}/{matches.length}</span>
        <Button size="sm" variant="outline" disabled={!matches.length} onClick={()=>setHit(hit+1)}>{zh?'下一个':'Next'}</Button></>}
    </div>}
    {error && <StatusBanner tone="danger" title={error} action={<Button size="sm" onClick={() => retry(value => value + 1)}>{zh?'重试':'Retry'}</Button>}/>}
    {busy && <StatusBanner title={zh?'正在读取执行节点…':'Reading from host…'}/>}
    {mediaError && <Alert>{zh?'无法播放':'Playback unavailable'} <Button onClick={()=>retry(value=>value+1)}>{zh?'重试':'Retry'}</Button></Alert>}
    {result?.listing && <div className="preview-directory" ref={directory}><FilterablePicker groups={[{ id: 'entries', items: result.listing.entries, notice: result.listing.truncated ? (zh?'目录内容已截断。':'Partial directory listing.') : undefined }]}
      getKey={entry => `${entry.name}:${entry.path}`} getSearchText={entry => entry.name} onSelect={entry => browse(entry.path)}
      searchValue={search} onSearchChange={setSearch} searchPlaceholder={zh?'筛选文件和目录':'Filter files and folders'} emptyText={zh?'没有匹配的文件或目录':'No matches'}
      toolbar={result.listing.parentPath ? <Button size="sm" variant="outline" onClick={() => browse(result.listing!.parentPath!)}>{zh?'上一级':'Up'}</Button> : undefined}
      renderItem={entry => ({ title: entry.name, subtitle: entry.kind === 'directory' ? (zh?'文件夹':'Folder') : undefined })} /></div>}
    {file && file.kind !== 'directory' && <OpenWith key={key} loading={busy} name={file.name} url={file.url} mime={file.mime} text={file.kind==='text' ? text : undefined}>
    {file.kind === 'image' && result && <ImagePreview key={file.url} file={file} signal={result.signal} />}
    {media && file.url && (reader ? <DocumentReader key={file.url} url={file.url} name={file.name} retry={()=>retry(n=>n+1)}/> : ['mp3','wav','ogg','m4a'].includes(media) ? <audio controls src={file.url} onError={()=>setMediaError(true)}/> : <video controls src={file.url} onError={()=>setMediaError(true)}/>)}
    {!media && file?.kind === 'binary' && <StatusBanner title={zh?'此文件类型暂不支持预览。':'Preview unavailable for this file type.'}>{file.mime} · {file.size.toLocaleString()} B</StatusBanner>}
    {isHtml && html && <iframe title={path} sandbox="" referrerPolicy="no-referrer" srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">` + text}/>}
    {!media && !(isHtml && html) && file?.kind === 'text' && <StructuredText key={file.path} name={selection.startLine ? '' : file.name} text={text}>{rendered ? <Markdown content={text} onLinkClick={href => {
      if (/^https?:\/\//i.test(href)) return false;
      if (/^[a-z][a-z\d+.-]*:|^[#?\\/]/i.test(href)) return true;
      try {
        const relative = decodeURIComponent(href.split(/[?#]/)[0]).replace(/^(?:\.\/)+/, '');
        if (relative && !/^[a-z][a-z\d+.-]*:|^[\\/]|[\p{Cc}\p{Cf}]/iu.test(relative)) (navigateFile ?? browse)(file.path.replace(/[^/\\]+$/, '') + relative);
      } catch { setError(zh?'链接无效':'Invalid link'); }
      return true;
    }} renderImage={(src,alt)=>{
      const path = /^(?:[A-Za-z]:)?[/\\]/.test(src) ? src : file.path.replace(/[^/\\]+$/, '') + src;
      return <RelatedImage props={props} key={path} path={path} alt={alt} open={browse}/>;
    }} /> : busy || currentLine || find ? plain : <ReadOnlySource selected={selectedCode} cursor={setCursor} name={file.name} text={text} top={recent.get(key)?.top ?? 0}>{plain}</ReadOnlySource>}</StructuredText>}
    {file?.kind === 'text' && text.length >= 512 * 1024 && <p>{zh?'已达到文本预览上限。':'Text preview limit reached.'}</p>}
    </OpenWith>}
    {!reader && file && file.kind !== 'directory' && <footer className="preview-status">
      <span>{zh?'只读':'Read only'}</span>
      {file.kind === 'text' && <><span>{extensions[file.name.split('.').pop()!.toLowerCase()] ?? (isHtml ? 'HTML' : 'Text')}</span><span>UTF-8</span>{!rendered && !html && <span>{currentLine ? currentLine+':1' : cursor}</span>}</>}
    </footer>}
  </section>;
  return project && !reader ? <ScrollArea label={project}>{preview}</ScrollArea> : preview;
}
