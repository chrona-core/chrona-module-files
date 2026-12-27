import { useEffect, useRef, useState } from 'react';
import { Button, Input, StatusBanner, useLocale } from '@chrona/web-ui';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCw } from 'lucide-react';
import type { FileViewer, PreviewToolbarRenderContext } from '@open-file-viewer/core/lite';
import { chronaPageVendorJavascript } from './package.json';

// buildChronaPage numbers vendor entries by sorted specifier, alongside the page source.
const worker = Object.keys(chronaPageVendorJavascript).sort().indexOf('pdfjs-dist/build/pdf.worker.min.mjs');

export function PdfName({path,name}:{path:string;name:string}) {
  const dirs = path.split(/[/\\]/).filter(Boolean).slice(-3,-1);
  return <>{dirs.length>0 && <span className="pdf-dir">{dirs.join('　/　')}</span>}<span>{name}</span></>;
}

export const officeFile = /\.(?:docx|xlsx|pptx)$/i;

export function DocumentReader({url,name,retry}:{url:string;name:string;retry?:()=>void}) {
  const office = officeFile.test(name);
  const format = office ? name.split(".").pop()!.toUpperCase() : "PDF";
  const zh = useLocale() === 'zh-CN';
  const host = useRef<HTMLDivElement>(null);
  const tools = useRef<PreviewToolbarRenderContext>(undefined);
  const scroller = useRef<HTMLElement>(undefined);
  const target = useRef<number>(undefined);
  const [attempt, reload] = useState(0);
  const [failed, fail] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<string>();
  const [zoom, setZoom] = useState(100);
  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    const container = host.current!;
    let viewer: FileViewer | undefined;
    let responseStatus: number | undefined;
    const onError = (error?: unknown) => {
      if (signal.aborted) return;
      console.warn('Files preview failed', format, error instanceof Error ? error.name : 'Rendering failed', responseStatus);
      fail(true);
      viewer?.destroy();
      viewer = undefined;
    };
    async function load() {
      const [response, {createViewer, pdfPlugin}] = await Promise.all([fetch(url,{signal}), import('@open-file-viewer/core/lite')]);
      responseStatus = response.status;
      if (!response.ok) throw Error();
      const [blob, plugin] = await Promise.all([response.blob(), office
        ? import('@open-file-viewer/core').then(({officePlugin}) => officePlugin({docx:{renderAltChunks:false}}))
        : pdfPlugin({workerSrc:new URL(`./vendor-${worker}.js`,import.meta.url).href,
          cMapUrl:'',standardFontDataUrl:'',webFallbackScripts:'never'})]);
      signal.throwIfAborted();
      viewer = createViewer({container, height:'100%', fit:'contain', locale:zh?'zh-CN':'en-US',
        file:new File([blob],name,{type:office?'application/octet-stream':'application/pdf'}),
        plugins:[plugin],
        toolbar:office ? {download:false} : {render(context) {
          if (signal.aborted) return;
          tools.current = context;
          setZoom(Math.round((context.zoom ?? 1)*100));
        }}, onError, onLoad() {
          if (signal.aborted) return;
          if (office) {
            if (!container.querySelector('.ofv-office')) return onError();
            setTotal(1);
            return;
          }
          // The plugin also calls onLoad for its fallback. Never expose a second download.
          const pages = container.querySelector<HTMLElement>('.ofv-pdf-pages');
          if (!pages?.childElementCount) return onError();
          scroller.current = pages;
          setTotal(pages.childElementCount);
          // Wrappers are replaced on zoom/resize. Read the live collection, not recycled canvases.
          pages.addEventListener('scroll', () => {
            let low = 0, high = pages.childElementCount;
            const top = pages.scrollTop + (pages.children[0] as HTMLElement).offsetTop + 1;
            while (low < high) {
              const mid = (low + high) >>> 1;
              if ((pages.children[mid] as HTMLElement).offsetTop <= top) low = mid + 1;
              else high = mid;
            }
            // Several trailing slides can fit together on a phone. Keep the requested one at the end.
            const end = pages.scrollTop + pages.clientHeight >= pages.scrollHeight - 1;
            setPage(end ? target.current ?? pages.childElementCount : Math.max(1,low));
            target.current = undefined;
          }, {signal,passive:true});
        }});
    }
    target.current = undefined; fail(false); setTotal(0); setPage(1); setDraft(undefined);
    void load().catch(onError);
    return () => { controller.abort(); viewer?.destroy(); scroller.current = undefined; tools.current = undefined; };
  }, [url,name,zh,attempt,office,format]);
  function jump(value:number) {
    setDraft(undefined);
    if (!Number.isInteger(value) || value<1 || value>total) return;
    const pages = scroller.current;
    const wrapper = pages?.children[value-1] as HTMLElement | undefined;
    if (!pages || !wrapper) return;
    const previous = pages.scrollTop;
    pages.scrollTop = wrapper.offsetTop - (pages.children[0] as HTMLElement).offsetTop;
    target.current = previous === pages.scrollTop ? undefined : value;
    setPage(value);
  }
  return <div className="files-pdf">
    {failed ? <StatusBanner tone="danger" title={(zh?'无法预览 ':'Cannot preview ')+format} action={<Button size="sm" onClick={retry ?? (()=>reload(n=>n+1))}>{zh?'重试':'Retry'}</Button>}/> : !total && <div className="pdf-loading"><StatusBanner title={(zh?'正在加载 ':'Loading ')+format+'…'}/></div>}
    <div className="pdf-controls" role="toolbar" {...{focusgroup:'toolbar wrap'}} aria-label={zh?'PDF 阅读工具':'PDF controls'} hidden={failed || office} inert={!total}
      onKeyDown={event=>{
        if ('focusGroup' in HTMLElement.prototype || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
        if (event.target instanceof HTMLInputElement && (event.key==='ArrowLeft' ? event.target.selectionStart!==0 : event.target.selectionEnd!==event.target.value.length)) return;
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:enabled,input')).filter(el=>el.offsetWidth);
        const index = items.indexOf(event.target as HTMLElement);
        const next = items[(index+(event.key==='ArrowLeft'?-1:1)+items.length)%items.length];
        for (const item of items) item.tabIndex = item===next ? 0 : -1;
        next?.focus();
        event.preventDefault();
      }}>
      <Button size="icon-sm" variant="ghost" aria-label={zh?'上一页':'Previous page'} disabled={page<=1} onClick={()=>jump(page-1)}><ChevronLeft/></Button>
      <Input aria-label={zh?'页码':'Page number'} inputMode="numeric" value={draft ?? String(page)} onFocus={e=>e.target.select()}
        onChange={e=>setDraft(e.target.value)} onBlur={()=>setDraft(undefined)} onKeyDown={e=>{
          if (e.key==='Enter') jump(Number(e.currentTarget.value));
          if (e.key==='Escape') setDraft(undefined);
        }}/>
      <span>/ {total}</span>
      <Button size="icon-sm" variant="ghost" aria-label={zh?'下一页':'Next page'} disabled={page>=total} onClick={()=>jump(page+1)}><ChevronRight/></Button>
      <span role="separator" aria-orientation="vertical"/>
      <Button size="icon-sm" variant="ghost" aria-label={zh?'缩小':'Zoom out'} disabled={zoom<=25} onClick={()=>tools.current?.command('zoom-out')}><Minus/></Button>
      <span>{zoom}%</span>
      <Button size="icon-sm" variant="ghost" aria-label={zh?'放大':'Zoom in'} disabled={zoom>=400} onClick={()=>tools.current?.command('zoom-in')}><Plus/></Button>
      <span role="separator" aria-orientation="vertical"/>
      <Button className="pdf-fit" size="sm" variant="ghost" onClick={()=>tools.current?.command('zoom-reset')}>{zh?'适应整页':'Fit page'}</Button>
      <Button className="pdf-rotate" size="icon-sm" variant="ghost" aria-label={zh?'顺时针旋转':'Rotate clockwise'} onClick={()=>tools.current?.command('rotate-right')}><RotateCw/></Button>
    </div>
    <div className={office?"office-host":"pdf-host"} ref={host} hidden={failed}/>
  </div>;
}
