import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert, FileTypeIcon, AttachmentChip, Button, CodeBlock, Input, ItemRow, Markdown, PageShell, RowActionMenu, ScrollArea, SectionPanel,
  SplitWorkspace, Stack, StatusBanner, StickyFormBar, Dialog, useLocale, WorkspaceHeader,
  defineChronaPage, useConfirmation, useModuleHost, useModuleMutation, useModuleQuery, useModuleRoute, useModuleTranslation, useUnsavedChanges,
} from "@chrona/web-ui";
import { WorkspaceExplorer } from './workspace-tree';
import type { WorkspaceInput } from '@chrona/web-ui';
import { Editor } from './editor';
import { HandlerDirectory, OpenWith } from './open-with';
import { DocumentReader, officeFile, PdfName } from './pdf';
import PreviewPage, { ImagePreview, StructuredText } from './preview';
import { RefreshCw, X } from "lucide-react";

type Entry = { path: string; name: string; kind: string };
type Listing = { parent: string | null; entries: Entry[]; truncated?: boolean };
type Document = { content?: string; truncated?: boolean; mime?: string };
const raster = /^image\/(?:png|jpeg|gif|webp)(?:;|$)/i;

const dictionary = {
  en: {
    discardTitle: "Discard unsaved changes?",
    discardMessage: "Your edits to this file will be lost.",
    discard: "Discard changes",
    directory: "Directory",
    filter: "Filter this directory",
    noMatches: "No matching entries.",
    trash: "Move to trash",
    content: "Content",
    directoryPath: "Directory path",
    root: "Root",
    library: "Chrona documents",
    refresh: "Refresh directory",
    emptyLibrary: "No documents yet",
    libraryHint: "Upload a file to this library. To reference project files, type @ in a chat with a working directory.",
    openFiles: "Open Files to upload",
    parent: "Parent directory",
    loadingDirectory: "Loading directory…",
    directoryError: "Could not load directory.",
    retry: "Retry",
    emptyDirectory: "This directory is empty.",
    partialDirectory: "Only part of this directory is shown.",
    source: "View source",
    preview: "View preview",
    edit: "Edit",
    cancelEdit: "Cancel editing",
    fileContent: "File content",
    selectFile: "Select a file from the sidebar to view its content.",
    loadingFile: "Loading file…",
    fileError: "Could not load file.",
    operationError: "The operation failed. Try again.",
    noTextPreview: "No text preview is available for this file.",
    partialFile: "Preview only. Edit loads the full text.",
    changedFile: "This file changed. Copy your draft, cancel editing, and review the current file.",
    editor: "Content",
    clean: "No unsaved edits",
    save: "Save",
    cancel: "Cancel",
    trashMessage: "“{{name}}” and its history will move to the trash, where they can be restored.",
    fileActions: "More file actions for {{name}}",
    upload: "Upload file",
    uploading: "Uploading file…",
    uploadError: "Could not upload the file.",
    download: "Download file",
    openText: "Open full text",
  },
  "zh-CN": {
    discardTitle: "放弃未保存的修改？",
    discardMessage: "对当前文件的修改将丢失。",
    discard: "放弃修改",
    directory: "目录",
    filter: "筛选当前目录",
    noMatches: "没有匹配的条目。",
    trash: "移到回收站",
    content: "正文",
    directoryPath: "目录路径",
    root: "根目录",
    library: "Chrona 文档库",
    refresh: "刷新目录",
    emptyLibrary: "文档库暂无文件",
    libraryHint: "上传文件后会显示在这里。要引用项目文件，请在对话中输入 @ 浏览已绑定的工作目录。",
    openFiles: "打开文件应用上传",
    parent: "上一级",
    loadingDirectory: "正在读取目录…",
    directoryError: "读取目录失败。",
    retry: "重试",
    emptyDirectory: "目录为空。",
    partialDirectory: "目录较大，只显示部分条目。",
    source: "查看源码",
    preview: "查看预览",
    edit: "编辑",
    cancelEdit: "取消编辑",
    fileContent: "文件正文",
    selectFile: "选择左侧文件查看内容。",
    loadingFile: "正在读取文件…",
    fileError: "读取文件失败。",
    operationError: "操作失败，请重试。",
    noTextPreview: "此文件没有文本预览。",
    partialFile: "仅预览文件开头，编辑时将加载全文。",
    changedFile: "文件已更新。请复制草稿后取消编辑，重新打开文件核对。",
    editor: "内容",
    clean: "尚未修改内容",
    save: "保存",
    cancel: "取消",
    trashMessage: "“{{name}}”及其历史将移到回收站，可以恢复。",
    fileActions: "更多文件操作：{{name}}",
    upload: "上传文件",
    uploading: "正在上传文件…",
    uploadError: "上传文件失败。",
    download: "下载文件",
    openText: "打开完整文本",
  },
};

export default defineChronaPage(function FilesPage() {
  const {id, props} = useModuleHost();
  if (id === 'workspace') {
    const input = props.input as WorkspaceInput;
    return input.view === 'tree' ? <WorkspaceExplorer key={input.scope} {...input}/> : <PreviewPage initialDraft={input.draft} changeDraft={input.changeDraft} saveText={input.saveText} quote={input.quote} navigateFile={input.navigateFile} scope={input.scope} source={input.file}/>;
  }
  return id === 'preview' ? <PreviewPage/> : id === 'sidebar' ? <DirectoryPanel /> : <Library/>;
});

function DirectoryPanel() {
  const host = useModuleHost();
  const t = useModuleTranslation(dictionary);
  const [dir, setDir] = useState("");
  const listing = useModuleQuery<Listing>("list", { dir }, { placeholderData: undefined, staleTime: 0 });
  const entries = listing.data?.entries.filter(item => item.name !== ".trash") ?? [];
  const browse = (item: Entry) => {
    if (item.kind === "directory") return setDir(item.path);
    const path = dir ? "/" + dir.split("/").map(encodeURIComponent).join("/") : "";
    host.navigate(`/p/files/main${path}?${new URLSearchParams({ file: item.name })}`);
  };
  return <Stack>
    {dir && <Button size="sm" variant="outline" onClick={() => setDir(dir.split("/").slice(0, -1).join("/"))}>{t("parent")}</Button>}
    {listing.isPending && <StatusBanner title={t("loadingDirectory")} />}
    {listing.isError && <Alert>{t("directoryError")} <Button size="xs" onClick={() => void listing.refetch()}>{t("retry")}</Button></Alert>}
    {listing.data && <SectionPanel title={dir || t("library")} count={entries.length} flush
      action={<Button size="icon-sm" variant="ghost" aria-label={t("refresh")} title={t("refresh")} disabled={listing.isFetching} onClick={() => void listing.refetch()}><RefreshCw size={15} /></Button>}>
      {entries.length ? <ul className="ui-item-list">{entries.map(item => <li key={item.path}>
        <ItemRow icon={<FileTypeIcon name={item.name} directory={item.kind === "directory"} />} title={item.name} onClick={() => browse(item)} />
      </li>)}</ul> : dir ? <StatusBanner title={t("emptyDirectory")} /> : <Stack>
        <StatusBanner title={t("emptyLibrary")}>{t("libraryHint")}</StatusBanner>
        <Button size="sm" variant="outline" onClick={() => host.navigate("/p/files/main")}>{t("openFiles")}</Button>
      </Stack>}
      {listing.data.truncated && <StatusBanner tone="warning" title={t("partialDirectory")} />}
    </SectionPanel>}
  </Stack>;
}

type Shortcut = { providerId?:string; path:string; host?:string; project?:string; binding?:string };
function Sources({ current, disabled }: {current?:Shortcut; disabled:boolean}) {
  const {moduleId} = useModuleHost();
  const route = useModuleRoute();
  const zh = useLocale()==='zh-CN';
  const storage = 'files.sources.'+moduleId;
  const [roots,setRoots] = useState<Shortcut[]>([]);
  const [error,setError] = useState(false);
  const [visible,show] = useState(false);
  const [saved,setSaved] = useState<{recent:Shortcut[];favorites:Shortcut[]}>(()=>{
    try {
      const value=JSON.parse(localStorage.getItem(storage) ?? 'null');
      if(Array.isArray(value?.recent) && Array.isArray(value?.favorites)) return value;
    } catch { /* Optional local history. */ }
    return {recent:[],favorites:[]};
  });
  useEffect(()=>{
    if (!visible) return;
    const controller=new AbortController();
    setError(false);
    void fetch('/api/web/file-roots',{signal:controller.signal}).then(async response=>{
      if (!response.ok) throw Error();
      const items=await response.json();
      if (!controller.signal.aborted && Array.isArray(items)) setRoots(items);
    }).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[visible]);
  const key=(entry:Shortcut)=>JSON.stringify([entry.providerId,entry.binding,entry.path]);
  const selected=current && key(current);
  useEffect(()=>{
    if (current) setSaved(previous=>({...previous,recent:[current,...previous.recent.filter(item=>key(item)!==selected)].slice(0,20)}));
  },[selected]);
  useEffect(()=>{try{localStorage.setItem(storage,JSON.stringify(saved));}catch{/* Keep session state. */}},[storage,saved]);
  const favorite=saved.favorites.some(item=>key(item)===selected);
  const go=(item:Shortcut)=>{
    if(item.providerId) {
      if(!item.binding || !roots.some(root=>key(root)===key(item))){setError(true);return;}
      route.navigate([],{query:new URLSearchParams({provider:item.providerId,folder:item.path,binding:item.binding})});
    }
    else {const parts=item.path.split('/');const file=parts.pop()!;route.navigate(parts,{query:new URLSearchParams({file})});}
  };
  return <Stack>
    <Button size="sm" variant="outline" aria-expanded={visible} onClick={()=>show(!visible)}>{zh?'项目、工作区与最近打开':'Projects, workspaces and recent'}</Button>
    {current && <Button size="sm" variant="ghost" aria-pressed={favorite} onClick={()=>setSaved({...saved,favorites:favorite?saved.favorites.filter(item=>key(item)!==selected):[current,...saved.favorites]})}>
      {favorite?(zh?'取消收藏':'Remove favorite'):(zh?'收藏':'Favorite')}</Button>}
    {visible && <>
      {error && <Alert>{zh?'无法读取项目目录':'Cannot load project roots'}</Alert>}
      {([ [zh?'项目':'Projects',roots.filter(item=>item.project)], [zh?'工作区':'Workspaces',roots.filter(item=>!item.project)],
        [zh?'收藏':'Favorites',saved.favorites], [zh?'最近打开':'Recent',saved.recent] ] as const).map(([title,items])=>items.length>0 &&
        <SectionPanel title={title} key={title}>{items.map(item=><ItemRow key={key(item)} title={item.project||item.path} subtitle={[item.host,item.providerId,item.project && item.path].filter(Boolean).join(' · ')} onClick={disabled?undefined:()=>go(item)}/>)}</SectionPanel>)}
    </>}
  </Stack>;
}

function Library() {
  const {query,navigate} = useModuleRoute();
  const zh = useLocale() === 'zh-CN';
  const providerId = query.get('provider'), path = query.get('folder');
  if (!providerId || !path) return <Documents/>;
  let run;
  try { run = JSON.parse(query.get('run') ?? 'null') ?? undefined; } catch { return <Alert>{zh?'无效的执行记录':'Invalid run'}</Alert>; }
  return <Project key={query.toString()} providerId={providerId} path={path} run={run}/>;
}

function Project({providerId,path,run}:{providerId:string;path:string;run?:unknown}) {
  const {query,navigate}=useModuleRoute();
  const zh=useLocale()==='zh-CN';
  const [root,setRoot]=useState<Shortcut|null>();
  const [mobile,setMobile]=useState(false);
  const [opened,setOpened]=useState<string[]>([]);
  const [active,select]=useState('');
  const scope=query.toString();
  useEffect(()=>{
    if(run)return;
    const ctrl=new AbortController();
    void fetch('/api/web/file-roots',{signal:ctrl.signal}).then(async response=>{
      if(!response.ok)throw Error();
      const roots:Shortcut[]=await response.json();
      if(!ctrl.signal.aborted)setRoot(roots.find(item=>item.providerId===providerId && item.path===path && item.binding && item.binding===query.get('binding'))??null);
    }).catch(()=>{if(!ctrl.signal.aborted)setRoot(null);});
    return ()=>ctrl.abort();
  },[scope]);
  const back=<Button variant="outline" onClick={()=>navigate([], {query:new URLSearchParams()})}>{zh?'返回文档库':'Back to library'}</Button>;
  if(!run && !root)return <Stack>{back}{root===null?<Alert>{zh?'节点或目录已变更，请从项目列表重新打开。':'Host or folder changed. Reopen from Projects.'}</Alert>:<StatusBanner title={zh?'加载中…':'Loading…'}/>}</Stack>;
  const absolute=(relative:string)=>relative?path.replace(/[\\/]$/,'')+'/'+relative:path;
  return <SplitWorkspace sidebarLabel={path} mainLabel={zh?'预览':'Preview'} breadcrumb={path} mobileSidebarOpen={mobile} onMobileSidebarOpenChange={setMobile}
    sidebar={<div className="files-project">{back}{root && <Sources current={root} disabled={false}/>}
      <WorkspaceExplorer slot="files.workspace" view="tree" activePath={active} root={path} scope={scope} label={root?.project||path}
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
    <PreviewPage key={active} project={path} scope={scope} source={{providerId,path:absolute(active),run}}/>
  </SplitWorkspace>;
}

const keepsLibrary = (url:URL) => /^\/p\/files\/main(?:\/|$)/.test(url.pathname) && !url.searchParams.has('provider');
type Edit = { draft:string; baseline:string; conflict:boolean; fullRead?:boolean };

function Documents() {
  const zh = useLocale()==='zh-CN';
  const [action,act] = useState<'new'|'folder'|'copy'|'saveAs'|'move'|'history'>();
  const titles = {new:zh?'新建文档':'New document',folder:zh?'新建文件夹':'New folder',copy:zh?'复制文件':'Copy file',
    saveAs:zh?'另存为':'Save as',move:zh?'移动或重命名':'Move or rename',history:zh?'历史版本':'History'};
  const [target,setTarget] = useState('');
  const [zoom,setZoom] = useState<string>();
  const t = useModuleTranslation(dictionary);
  const route = useModuleRoute();
  const host = useModuleHost();
  const dir = route.segments.join("/");
  const filename = route.query.get("file") ?? "";
  const file = filename && !filename.includes("/") ? [...route.segments, filename].join("/") : "";
  const view = route.query.get("view") === "source" ? "source" : "preview";
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(!file);
  const [filter, setFilter] = useState("");
  useEffect(() => setFilter(""), [dir]);
  const [folder,setFolder] = useState('');
  const [afterMutation,setAfterMutation]=useState<string>();
  const [tabs,setTabs] = useState<string[]>([]);
  const [edits,setEdits] = useState(new Map<string,Edit>());
  const {draft,baseline,conflict} = edits.get(file) ?? {};
  const changeEdit = (value?:Edit,path=file) => setEdits(previous=>{
    const next=new Map(previous);
    if(value) next.set(path,value); else next.delete(path);
    return next;
  });
  const setDraft = useCallback((draft:string) => setEdits(previous=>{
    const current=previous.get(file);
    return current ? new Map(previous).set(file,{...current,draft}) : previous;
  }),[file]);
  const under = (path:string,root:string) => path===root || path.startsWith(root+'/');
  const hasEditor = (root:string) => [...edits.keys()].some(path=>under(path,root));
  const confirm = useConfirmation();
  const term = filter.trim();
  const listing = useModuleQuery<Listing>("list", term ? { dir, filter: term } : { dir }, { placeholderData: undefined });
  const document = useModuleQuery<Document>("read", { path: file }, { enabled: !!file, placeholderData: undefined });
  const write = useModuleMutation<{ ok: true } | { error: string }>("write");
  const [readFailed, setReadFailed] = useState(false);
  const trash = useModuleMutation("delete");
  const [checking, setChecking] = useState(false);
  const uploadInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const history = useModuleQuery<{versions:{version:string;at:string;deleted:boolean;size:number}[]}>('history',{path:file},{enabled:!!file && action==='history',placeholderData:undefined});
  const move = useModuleMutation('move');
  const mkdir = useModuleMutation('mkdir');
  const copy = useModuleMutation('copy');
  const restore = useModuleMutation('restore');
  const pending = mkdir.isPending || copy.isPending || move.isPending || restore.isPending || checking || write.isPending || trash.isPending || uploading;
  const editing = draft !== undefined;
  const dirty = editing && draft !== baseline;
  useUnsavedChanges([...edits.values()].some(edit=>edit.draft!==edit.baseline), keepsLibrary);
  useUnsavedChanges(pending);

  const discard = () => !dirty || confirm({
    title: t("discardTitle"),
    message: t("discardMessage"),
    action: t("discard"), danger: true,
  });
  useEffect(() => {
    if(file) setTabs(previous=>previous.includes(file)?previous:[...previous,file]);
    setReadFailed(false);
    setFolder('');
    setUploadError("");
    act(undefined); setZoom(undefined);
    setMobileSidebarOpen(!file);
    write.reset();
    trash.reset();
  }, [dir, file]);
  const selectTab = (path?:string) => {
    if(!path) return route.navigate(route.segments,{query:new URLSearchParams()});
    const parts=path.split('/'); const name=parts.pop()!;
    route.navigate(parts,{query:new URLSearchParams({file:name})});
    setMobileSidebarOpen(false);
  };
  useEffect(()=>{
    if(!pending && afterMutation!==undefined){setAfterMutation(undefined);selectTab(afterMutation);}
  },[pending,afterMutation]);
  const closeTab = async (path:string) => {
    const edit=edits.get(path);
    if(pending || (edit && edit.draft!==edit.baseline && !await confirm({title:t('discardTitle'),message:path,action:t('discard'),danger:true})))return;
    changeEdit(undefined,path);
    const next=tabs.filter(item=>item!==path);
    setTabs(next);
    if(path===file)selectTab(next[Math.min(tabs.indexOf(path),next.length-1)]);
  };
  const open = (path: string, directory: boolean) => {
    if (pending) return;
    if (directory) route.navigate(path ? path.split("/") : [], { query: new URLSearchParams() });
    else {
      if (path === file) setMobileSidebarOpen(false);
      else route.navigate(route.segments, { query: new URLSearchParams({ file: path.split("/").at(-1)! }) });
    }
  };
  const toggleView = () => {
    const query = new URLSearchParams(route.query);
    if (view === "preview") query.set("view", "source");
    else query.delete("view");
    route.navigate(route.segments, { query });
  };
  async function upload(selected: File) {
    setUploading(true);
    setUploadError("");
    try {
      await host.uploadFile(`files/root${dir ? `/${dir}` : ""}`, selected);
      await listing.refetch();
      return true;
    } catch (error) { setUploadError(error instanceof Error ? error.message : String(error)); }
    finally { setUploading(false); }
  }
  const crumbs = dir ? dir.split("/") : [];
  const directory = t("directory");
  const name = file.split("/").at(-1) ?? file;
  const content = document.data?.content;
  const image = !!document.data?.mime && raster.test(document.data.mime);
  const url = file ? host.fileUrl('files/'+file) : '';
  const mime = document.data?.mime ?? '';
  const renderImage = (src:string,alt:string) => {
    const parts = dir ? dir.split('/') : [];
    for (const part of src.split('/')) {
      if (part === '..') { if (!parts.pop()) return alt; }
      else if (part && part !== '.') parts.push(part);
    }
    const path = parts.join('/');
    return <Button type="button" variant="ghost" className="files-related" onClick={()=>setZoom(path)}><img src={host.fileUrl('files/'+path)} alt={alt || path}/></Button>;
  };
  const markdown = /\.(md|markdown|mdx)$/i.test(file);
  const entries = (listing.data?.entries ?? []).filter(item => item.name !== '.trash');

  const editDocument = async (text: string) => {
    if (document.data?.truncated) {
      setChecking(true);
      setReadFailed(false);
      try {
        const response = await fetch(url);
        if (!response.ok) throw Error(response.statusText);
        text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await response.arrayBuffer());
        if (/[\x00-\x08\x0e-\x1f]/.test(text)) throw Error('Not a text document');
      } catch (error) {
        console.error('Files: full text unavailable', error);
        setReadFailed(true);
        return;
      } finally { setChecking(false); }
    }
    changeEdit({ baseline: text, draft: text, conflict: false, fullRead: document.data?.truncated });
  };

  const save = async () => {
    if (draft === undefined || baseline === undefined || pending || conflict) return;
    setChecking(true);
    const current = await document.refetch();
    setChecking(false);
    if (!current.isSuccess || 'error' in current.data) return;
    // A partial preview cannot be compared to a full draft. The writer checks the full bytes.
    if (current.data.truncated ? !edits.get(file)?.fullRead : current.data.content !== baseline) {
      changeEdit({ draft, baseline, conflict: true });
      return;
    }
    write.mutate({ path: file, content: draft, expectedContent: baseline }, { onSuccess: async result => {
      if ('error' in result) {
        if (result.error === 'Document changed') changeEdit({ draft, baseline, conflict: true });
        return;
      }
      changeEdit();
      await document.refetch();
    } });
  };

  const cancelEditing = async () => {
    if (pending) return;
    if (await discard()) {
      changeEdit();
      write.reset();
    }
  };

  const moveToTrash = async (path=file) => {
    const action = t("trash");
    if (hasEditor(path) || !await confirm({ title: action, action, danger: true, message: t("trashMessage", { name:path }) })) return;
    trash.mutate({ path }, { onSuccess: async () => {
      setTabs(previous=>previous.filter(item=>!under(item,path)));
      if(under(file,path))setAfterMutation('');
      await listing.refetch();
    } });
  };

  const reader = !editing && !!document.data && (mime === 'application/pdf' || /\.pdf$/i.test(name) || officeFile.test(name));
  const actions = !editing && document.data && <RowActionMenu
          label={t("fileActions", { name })}
          items={[{label:titles.copy,disabled:pending,onClick:()=>{act('copy');setTarget(file);}},
            ...(file.startsWith('.trash/') ? [{label:zh?'还原到原位置':'Restore original location',disabled:pending,onClick:()=>{act('move');setTarget(file.split('/').slice(2).join('/'));}}] : []),
            {label:zh?'移动或重命名':'Move or rename', disabled: pending, onClick:()=>{act('move');setTarget(file);}},
            {label:zh?'历史版本':'History',disabled:pending,onClick:()=>act('history')},
            { label: t("trash"), danger: true, disabled: pending, onClick: () => void moveToTrash() }]}
        />;
  return <SplitWorkspace sidebarLabel={directory} mainLabel={t("content")} mobileSidebarOpen={mobileSidebarOpen}
    onMobileSidebarOpenChange={setMobileSidebarOpen}
    breadcrumb={dir || t("root")} sidebar={<Stack className="files-directory">
      <HandlerDirectory />
      <Sources disabled={pending || editing} current={file && document.data && !file.startsWith('.trash/') ? {path:file} : undefined}/>
      {dir && <nav aria-label={t("directoryPath")} className="row">
        <Button size="xs" variant="ghost" disabled={pending} onClick={() => open("", true)}>{t("root")}</Button>
        {crumbs.map((part, index) => <Button key={index} size="xs" variant="ghost" disabled={index === crumbs.length - 1 || pending}
          onClick={() => open(crumbs.slice(0, index + 1).join("/"), true)}>{part}</Button>)}
      </nav>}
      {!dir && listing.data?.entries.some(item=>item.name==='.trash') && <Button size="sm" variant="ghost" disabled={pending} onClick={()=>open('.trash',true)}>{zh?'回收站':'Trash'}</Button>}
      <Button size="sm" variant="outline" disabled={pending || editing} onClick={()=>{act('new');setTarget('');}}>{zh?'新建文档':'New document'}</Button>
      <Button size="sm" variant="outline" disabled={pending || editing} onClick={()=>{act('folder');setTarget('');}}>{titles.folder}</Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => uploadInput.current?.click()}>{t("upload")}</Button>
      <input hidden ref={uploadInput} type="file" disabled={pending} onChange={event => {
        const selected = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (selected) void upload(selected);
      }} />
      {trash.isError && trash.variables?.path!==file && <Alert>{t('operationError')}</Alert>}
      {action && <Dialog open title={titles[action]} onClose={()=>{if(!pending){act(undefined);setFolder('');}}}>
        <Stack>
          {action==='history' ? <>
            {history.isPending && <StatusBanner title={t('loadingFile')}/>}
            {history.data?.versions.length===0 && <StatusBanner title={zh?'没有历史版本':'No history'}/>}
            {history.data?.versions.slice().reverse().map(v=><ItemRow key={v.version} title={v.at} subtitle={v.deleted?(zh?'已删除':'Deleted'):v.size+' B'}
              primaryAction={!v.deleted && <Button variant="outline" disabled={pending} onClick={async()=>{
                const label = zh?'恢复':'Restore';
                if(await confirm({title:label,message:name+' · '+v.at,action:label})) restore.mutate({path:file,version:v.version},{onSuccess:()=>{act(undefined);void document.refetch();}});
              }}>{zh?'恢复':'Restore'}</Button>}/>)}</> :
            <form className="ui-stack" aria-label={titles[action]} onSubmit={async e=>{
              e.preventDefault();if(!target || pending)return;
              if(action==='new' || action==='saveAs' || action==='folder') {
                if (/[\\/]/.test(target) || ['.','..','.git'].includes(target)) return;
                if (action==='folder') {
                  mkdir.mutate({path:dir ? dir+'/'+target : target},{onSuccess:()=>{act(undefined); void listing.refetch();}});
                  return;
                }
                const ok = await upload(new File([action==='saveAs' ? draft ?? '' : ''],target,{type:'text/plain'}));
                if(ok) act(undefined);
              } else (action==='copy' ? copy : move).mutate({from:folder||file,to:target},{onSuccess:()=>{
                act(undefined);void listing.refetch();setFolder('');
                const from=folder||file;
                if(action==='move')setTabs(previous=>[...new Set(previous.map(path=>under(path,from)?target+path.slice(from.length):path))]);
                if(!folder)setAfterMutation(target);
              }});
            }}>
              <Input label={action!=='move' && action!=='copy'?(zh?'文件名':'File name'):(zh?'文档库相对路径':'Library path')} required value={target} onChange={e=>setTarget(e.target.value)}/>
              <Button type="submit" disabled={pending || !target || (action==='new' && /[\\/]/.test(target))}>{t('save')}</Button>
            </form>}
          {(mkdir.isError || copy.isError || move.isError || restore.isError || history.isError) && <Alert>{t('operationError')}</Alert>}
        </Stack>
      </Dialog>}
      {uploading && <StatusBanner title={t("uploading")} />}
      {uploadError && <Alert>{t("uploadError")} {uploadError}</Alert>}
      {listing.data?.parent != null && <Button size="sm" variant="outline" disabled={pending} onClick={() => open(listing.data!.parent!, true)}>{t("parent")}</Button>}
      <Input type="search" aria-label={t("filter")} placeholder={t("filter")} value={filter} onChange={event => setFilter(event.target.value)} />
      {listing.isPending && <StatusBanner title={t("loadingDirectory")} />}
      {listing.isError && <Alert>{t("directoryError")} <Button size="xs" onClick={() => void listing.refetch()}>{t("retry")}</Button></Alert>}
      {listing.data && (entries.length ? <SectionPanel title={directory} count={entries.length} flush>
        <ul className="ui-item-list">
          {entries.map(item => {
            const isDirectory = item.kind === "directory";
            return <li key={item.path} aria-current={item.path === file ? "page" : undefined}>
              <ItemRow
                icon={<FileTypeIcon name={item.name} directory={isDirectory} />}
                title={item.name}
                primaryAction={isDirectory && dir!=='.trash' && <RowActionMenu label={t('fileActions',{name:item.name})} items={[
                  {label:titles.move,disabled:pending||hasEditor(item.path),onClick:()=>{setFolder(item.path);setTarget(item.path);act('move');}},
                  ...(dir.startsWith('.trash/')?[{label:zh?'还原到原位置':'Restore original location',disabled:pending||hasEditor(item.path),onClick:()=>{setFolder(item.path);setTarget(item.path.split('/').slice(2).join('/'));act('move');}}]:
                  [{label:t('trash'),danger:true,disabled:pending||hasEditor(item.path),onClick:()=>void moveToTrash(item.path)}])
                ]}/>}
                expanded={item.path === file ? true : undefined}
                onClick={() => open(item.path, isDirectory)}
              />
            </li>;
          })}
        </ul>
      </SectionPanel> : term || dir ? <StatusBanner title={t(term ? "noMatches" : "emptyDirectory")} />
        : <StatusBanner title={t("emptyLibrary")}>{t("libraryHint")}</StatusBanner>)}
      {listing.data?.truncated && <StatusBanner tone="warning" title={t("partialDirectory")} />}
    </Stack>}>
    {!!tabs.length && <div className="files-tabs" role="group" aria-label={zh?'文档标签':'Document tabs'}>{tabs.map(path=>{
      const edit=edits.get(path);
      return <div key={path}><Button size="sm" variant="ghost" disabled={pending} title={path} aria-pressed={file===path} onClick={()=>selectTab(path)} onAuxClick={e=>{if(e.button===1)void closeTab(path);}}><FileTypeIcon name={path}/>{edit && edit.draft!==edit.baseline?'● ':''}{path.split('/').at(-1)}</Button>
        <Button size="icon-sm" variant="ghost" disabled={pending} aria-label={(zh?'关闭 ':'Close ')+path} onClick={()=>void closeTab(path)}><X/></Button></div>;
    })}</div>}
    {reader ? <section className="preview-page pdf-page" data-workspace="true">
      <div className="preview-actions">
        <span className="preview-path" title={file}><PdfName path={file} name={name}/></span>
        {actions}<a href={host.fileUrl('files/'+file,true)} download={name}>{t('download')}</a>
      </div>
      {trash.isError && trash.variables?.path===file && <Alert>{t('operationError')}</Alert>}
      <OpenWith key={file} name={name} mime={mime} url={url}>
        <DocumentReader key={file} name={name} url={url}/>
      </OpenWith>
    </section> : <>
    {file && <WorkspaceHeader title={name} subtitle={dir ? file : undefined}>
      <Stack row>
        {content !== undefined && markdown && !editing && <Button size="sm" variant="outline" onClick={toggleView}>
          {view === "preview" ? t("source") : t("preview")}
        </Button>}
        {content !== undefined && !editing && <Button size="sm" variant="primary" disabled={pending} onClick={() => void editDocument(content)}>{t("edit")}</Button>}
        {editing && <Button size="sm" variant="outline" disabled={pending} onClick={() => void cancelEditing()}>{t("cancelEdit")}</Button>}
        {!editing && document.data?.mime && <AttachmentChip href={host.fileUrl(`files/${file}`, true)} label={t("download")} />}
        {!editing && document.data?.truncated && document.data.mime?.startsWith("text/") && <a href={host.fileUrl(`files/${file}`)} target="_blank" rel="noopener">{t("openText")}</a>}
        {actions}
      </Stack>
    </WorkspaceHeader>}
    <ScrollArea label={t("fileContent")}><PageShell width="full"><Stack className="files-content">
      {zoom && <Dialog open title={zoom} onClose={()=>setZoom(undefined)}><ImagePreview file={{name:zoom,url:host.fileUrl('files/'+zoom)}}/></Dialog>}
      {!file ? <StatusBanner title={t("selectFile")} /> : <>
        {document.isPending && <StatusBanner title={t("loadingFile")} />}
        {(document.isError || (document.data && 'error' in document.data)) && <Alert>{t("fileError")} <Button size="xs" onClick={() => void document.refetch()}>{t("retry")}</Button></Alert>}
        {readFailed && <Alert>{t("fileError")} <Button size="xs" disabled={pending} onClick={() => void editDocument(content!)}>{t("retry")}</Button></Alert>}
        {(write.isError || (write.data && "error" in write.data && !conflict) || (trash.isError && trash.variables?.path===file)) && <Alert>{t("operationError")}</Alert>}

        {!editing && document.data?.truncated && <StatusBanner tone="warning" title={t("partialFile")} />}
        {conflict && <Alert>{t("changedFile")}</Alert>}
        {editing ? <form className="ui-stack" aria-label={t('editor')} onSubmit={event => { event.preventDefault(); void save(); }}>
          <OpenWith key={file+'-edit'} name={name} mime={mime} text={draft} onChange={setDraft}>
            <Editor name={name} label={t('editor')} value={draft} change={setDraft} baseline={baseline ?? ''} pending={pending} renderImage={renderImage}/>
          </OpenWith>
          <Button type="button" variant="outline" disabled={pending} onClick={()=>{act('saveAs');setTarget(name);setMobileSidebarOpen(true);}}>{titles.saveAs}</Button>
          <StickyFormBar
            dirty={dirty && !conflict}
            saving={write.isPending}
            message={!dirty ? t("clean") : undefined}
            saveLabel={t("save")}
            discardLabel={t("cancel")}
            onDiscard={() => void cancelEditing()}
          />
        </form> : document.data && <OpenWith key={file} name={name} mime={mime} url={url} text={content}>
          {image ? <ImagePreview key={file} file={{name,url}}/> : mime.startsWith('audio/') ? <audio controls src={url}/> : mime.startsWith('video/') ? <video controls src={url}/> :
           content !== undefined ?
           (markdown && view === 'preview' ? <Markdown content={content} renderImage={renderImage}/> : <StructuredText name={name} text={content}><CodeBlock code={content}/></StructuredText>) : <StatusBanner tone="warning" title={t('noTextPreview')}/>}
        </OpenWith>}
      </>}
    </Stack></PageShell></ScrollArea>
    </>}
  </SplitWorkspace>;
}
