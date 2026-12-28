import { useEffect, useState } from 'react';
import {
  Alert, Button, CodeBlock, Dialog, FileTypeIcon, ItemRow, PageHeader, PageShell, ScrollArea,
  SectionPanel, SplitWorkspace, Stack, StatusBanner, type WorkspaceInput,
  defineChronaPage, useLocale, useModuleHost, useModuleQuery, useModuleRoute,
} from '@chrona/web-ui';
import { X } from 'lucide-react';
import { FileMarkdown, ReadingWidth } from './markdown';
import { WorkspaceExplorer } from './workspace-tree';
import { HandlerDirectory, OpenWith } from './open-with';
import { DocumentReader, officeFile, PdfName } from './pdf';
import PreviewPage, { ImagePreview, StructuredText } from './preview';

export default defineChronaPage(function FilesPage() {
  const { id, props } = useModuleHost();
  if (id === 'main') return <div className="files-main"><Main/></div>;
  if (id !== 'workspace') return null;
  const input = props.input as WorkspaceInput;
  if (input.view === 'tree') return <WorkspaceExplorer key={input.scope} {...input}/>;
  const { file, scope } = input;
  return <PreviewPage key={JSON.stringify([scope, file.providerId, file.run, file.baseDir, file.path, file.startLine, file.endLine])}
    initialDraft={input.draft} changeDraft={input.changeDraft} saveText={input.saveText} quote={input.quote}
    navigateFile={input.navigateFile} scope={scope} source={file}/>;
});

type Root = { providerId:string; path:string; binding:string; host?:string; project?:string };
const rootKey = (item:Root) => JSON.stringify([item.providerId, item.binding, item.path]);

function Main() {
  const { query, segments } = useModuleRoute();
  const zh = useLocale() === 'zh-CN';
  const providerId = query.get('provider'), path = query.get('folder');
  const file = query.get('file');
  if (!['provider','folder','binding','run'].some(field => query.has(field)) && file && !/[/\\]/.test(file)) {
    const fullPath = [...segments, file].join('/');
    return <LegacyFile key={fullPath} path={fullPath} name={file}/>;
  }
  const scope = query.toString();
  if (query.has('run')) {
    let run;
    try { run = JSON.parse(query.get('run')!); } catch { /* Invalid run must not fall back to a provider read. */ }
    if (!providerId || !path || !run?.id || !run.runId) return <Stack><Back/><Alert>{zh?'无效的执行记录':'Invalid run'}</Alert></Stack>;
    return <Project key={scope} providerId={providerId} path={path} run={run}/>;
  }
  return <Sources key={scope}/>;
}

function Back() {
  const { navigate } = useModuleRoute();
  const zh = useLocale() === 'zh-CN';
  return <Button size="sm" variant="outline" onClick={()=>navigate([], {query:new URLSearchParams()})}>{zh?'返回工作区列表':'Back to workspaces'}</Button>;
}

function Sources() {
  const { moduleId } = useModuleHost();
  const { query, navigate } = useModuleRoute();
  const zh = useLocale() === 'zh-CN';
  const storage = 'files.sources.' + moduleId;
  const [roots, setRoots] = useState<Root[] | null>();
  const [attempt, retry] = useState(0);
  const [saved, setSaved] = useState<{recent:Root[]; favorites:Root[]}>(()=>{
    try {
      const value = JSON.parse(localStorage.getItem(storage) ?? 'null');
      if (Array.isArray(value?.recent) && Array.isArray(value?.favorites)) return value;
    } catch { /* Optional local history. */ }
    return { recent:[], favorites:[] };
  });
  useEffect(()=>{
    const controller = new AbortController();
    void fetch('/api/web/file-roots', {signal:controller.signal}).then(async response=>{
      if (!response.ok) throw Error();
      const items:Root[] = await response.json();
      if (!controller.signal.aborted) setRoots(items.filter(item=>item.providerId && item.binding && item.path));
    }).catch(()=>{ if (!controller.signal.aborted) setRoots(null); });
    return ()=>controller.abort();
  }, [attempt]);
  const current = roots?.find(item=>item.providerId===query.get('provider') && item.path===query.get('folder') && item.binding===query.get('binding'));
  useEffect(()=>{
    if (current) setSaved(previous=>({...previous, recent:[current, ...previous.recent.filter(item=>rootKey(item)!==rootKey(current))].slice(0,20)}));
  }, [current]);
  useEffect(()=>{ try { localStorage.setItem(storage, JSON.stringify(saved)); } catch { /* Keep session state. */ } }, [storage,saved]);
  if (current) {
    const favorite = saved.favorites.some(item=>rootKey(item)===rootKey(current));
    return <Project {...current} favorite={<Button size="sm" variant="ghost" aria-pressed={favorite}
      onClick={()=>setSaved({...saved, favorites:favorite?saved.favorites.filter(item=>rootKey(item)!==rootKey(current)):[current,...saved.favorites]})}>
      {favorite?(zh?'取消收藏':'Remove favorite'):(zh?'收藏':'Favorite')}</Button>}/>;
  }
  const selected = ['provider','folder','binding'].some(field=>query.has(field));
  const title = zh?'工作区':'Workspaces';
  const matched = (items:Root[]) => items.flatMap(item=>roots?.find(root=>rootKey(root)===rootKey(item)) ?? []);
  const go = ({providerId,path,binding}:Root)=>navigate([], {query:new URLSearchParams({provider:providerId,folder:path,binding})});
  return <ScrollArea label={title}><PageShell><PageHeader title={title} actions={<Stack row>
    <HandlerDirectory/><Button size="sm" variant="outline" disabled={roots===undefined} onClick={()=>{setRoots(undefined);retry(n=>n+1);}}>{zh?'刷新':'Refresh'}</Button>
  </Stack>}/><Stack>
    {selected && <Back/>}
    {roots===undefined ? <StatusBanner title={zh?'正在读取工作区…':'Loading workspaces…'}/> : roots===null ?
      <Alert>{zh?'无法读取工作区，请检查节点连接后刷新。':'Cannot load workspaces. Check the host connection and refresh.'}</Alert> :
      selected ? <Alert>{zh?'节点或目录已变更，请返回工作区列表重新选择。':'Host or folder changed. Go back and select a workspace.'}</Alert> :
      !roots.length ? <StatusBanner title={zh?'暂无可用工作区':'No available workspaces'}>{zh?'请连接节点并绑定项目或授权目录，然后刷新。':'Connect a host and bind a project or authorize a folder, then refresh.'}</StatusBanner> :
      ([[zh?'项目':'Projects',roots.filter(item=>item.project)], [zh?'授权目录':'Authorized folders',roots.filter(item=>!item.project)],
        [zh?'收藏':'Favorites',matched(saved.favorites)], [zh?'最近打开':'Recent',matched(saved.recent)]] as const).map(([label,items])=>items.length>0 &&
        <SectionPanel title={label} key={label}>{items.map(item=><ItemRow key={rootKey(item)} title={item.project||item.path}
          subtitle={[item.host,item.providerId,item.project && item.path].filter(Boolean).join(' · ')} onClick={()=>go(item)}/>)}</SectionPanel>)}
  </Stack></PageShell></ScrollArea>;
}

function Project({providerId,path,run,project,favorite}:{providerId:string;path:string;run?:unknown;project?:string;favorite?:React.ReactNode}) {
  const {query}=useModuleRoute();
  const zh=useLocale()==='zh-CN';
  const [mobile,setMobile]=useState(true);
  const [opened,setOpened]=useState<string[]>([]);
  const [active,select]=useState('');
  const scope=query.toString();
  const absolute=(relative:string)=>relative?path.replace(/[\\/]$/,'')+'/'+relative:path;
  return <SplitWorkspace sidebarLabel={path} mainLabel={zh?'预览':'Preview'} breadcrumb={path} mobileSidebarOpen={mobile} onMobileSidebarOpenChange={setMobile}
    sidebar={<div className="files-project"><Stack row><Back/>{favorite}</Stack>
      <WorkspaceExplorer slot="files.workspace" view="tree" activePath={active} root={path} scope={scope} label={project||path}
        list={async relative=>{
          const response=await fetch('/api/web/file-preview',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({providerId,run,action:'list',path:absolute(relative)})});
          if(!response.ok)throw Error(zh?'目录不可用':'Directory unavailable');
          return response.json();
        }} preview={relative=>{setOpened(old=>old.includes(relative)?old:[...old,relative]);select(relative);setMobile(false);}}/>
    </div>}>
    {!!opened.length && <div className="files-tabs">{opened.map(relative=><div key={relative}>
      <Button size="sm" variant="ghost" title={relative} aria-pressed={active===relative} onClick={()=>select(relative)}><FileTypeIcon name={relative}/>{relative.split('/').at(-1)}</Button>
      <Button size="icon-sm" variant="ghost" aria-label={(zh?'关闭 ':'Close ')+relative} onClick={()=>{const next=opened.filter(item=>item!==relative);setOpened(next);if(active===relative)select(next.at(-1)??'');}}><X/></Button>
    </div>)}</div>}
    {active ? <PreviewPage key={active} scope={scope} source={{providerId,path:absolute(active),run}}/> :
      <StatusBanner title={zh?'从工作区选择文件以预览。':'Select a workspace file to preview.'}/>}
  </SplitWorkspace>;
}

// Old bookmarks can still preview and export a single document, never browse the store.
function LegacyFile({path,name}:{path:string;name:string}) {
  const host = useModuleHost();
  const {query,navigate,segments} = useModuleRoute();
  const zh = useLocale()==='zh-CN';
  const [wide, setWide] = useState(false);
  const [zoom,setZoom] = useState<string>();
  const document = useModuleQuery<{content?:string;truncated?:boolean;mime?:string;error?:string}>('read',{path},{placeholderData:undefined});
  const {content,mime='',truncated} = document.data ?? {};
  const url = host.fileUrl('files/'+path);
  const reader = mime==='application/pdf' || /\.pdf$/i.test(name) || officeFile.test(name);
  const source = query.get('view')==='source';
  const renderImage = (src:string,alt:string) => {
    const parts = [...segments];
    for (const part of src.split('/')) {
      if (part === '..') { if (!parts.pop()) return alt; }
      else if (part && part !== '.') parts.push(part);
    }
    const target = parts.join('/');
    return <Button type="button" variant="ghost" className="files-related" onClick={()=>setZoom(target)}><img src={host.fileUrl('files/'+target)} alt={alt || target}/></Button>;
  };
  const markdown = content!==undefined && /\.(md|markdown|mdx)$/i.test(name);
  const valid = document.isSuccess && !document.data.error;
  return <section className={reader?'preview-page pdf-page':'preview-page'} data-workspace="true">
    <div className="preview-actions"><Back/><span className="preview-path" title={path}><PdfName path={path} name={name}/></span>
      {markdown && !source && <ReadingWidth wide={wide} toggle={()=>setWide(!wide)}/>}
      {markdown && <Button size="sm" variant="outline" onClick={()=>{
        const next = new URLSearchParams(query);
        if (source) next.delete('view'); else next.set('view','source');
        navigate(segments,{query:next});
      }}>{source?'Markdown':zh?'源码':'Source'}</Button>}
      {valid && <a href={host.fileUrl('files/'+path,true)} download={name}>{zh?'下载':'Download'}</a>}
    </div>
    {zoom && <Dialog open title={zoom} onClose={()=>setZoom(undefined)}><ImagePreview file={{name:zoom,url:host.fileUrl('files/'+zoom)}}/></Dialog>}
    {document.isPending ? <StatusBanner title={zh?'正在读取文件…':'Loading file…'}/> : !valid ?
      <Alert>{zh?'读取文件失败。':'Could not load file.'}<Button size="sm" onClick={()=>void document.refetch()}>{zh?'重试':'Retry'}</Button></Alert> : <>
      {truncated && <StatusBanner tone="warning" title={zh?'仅预览开头，请下载查看完整文件。':'Partial preview. Download the full file.'}/>}
      <OpenWith name={name} mime={mime} url={url} text={content}>
        {reader ? <DocumentReader name={name} url={url}/> : /^image\/(?:png|jpeg|gif|webp)(?:;|$)/i.test(mime) ? <ImagePreview file={{name,url}}/> :
          mime.startsWith('audio/') ? <audio controls src={url}/> : mime.startsWith('video/') ? <video controls src={url}/> :
          content===undefined ? <StatusBanner title={zh?'此文件类型暂不支持预览。':'Preview unavailable for this file type.'}/> :
          !source && markdown ? <FileMarkdown wide={wide} content={content} renderImage={renderImage}/> :
          <ScrollArea label={name}><StructuredText name={name} text={content}><CodeBlock code={content}/></StructuredText></ScrollArea>}
      </OpenWith>
    </>}
  </section>;
}
