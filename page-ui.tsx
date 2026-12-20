import { useEffect, useState } from "react";
import {
  Alert, AttachmentChip, Button, CodeBlock, Input, ItemRow, Markdown, PageShell, RowActionMenu, ScrollArea, SectionPanel,
  SplitWorkspace, Stack, StatusBanner, StickyFormBar, Dialog, useLocale, WorkspaceHeader,
  defineChronaPage, useConfirmation, useModuleHost, useModuleMutation, useModuleQuery, useModuleRoute, useModuleTranslation, useUnsavedChanges,
} from "@chrona/web-ui";
import { Editor } from './editor';
import { OpenWith } from './open-with';
import PreviewPage, { ImagePreview } from './preview';
import { Folder, FileText, RefreshCw } from "lucide-react";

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
    partialFile: "Only the beginning is shown. Editing is unavailable.",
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
    partialFile: "只显示文件开头，无法编辑。",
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
  const {id} = useModuleHost();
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
        <ItemRow icon={item.kind === "directory" ? <Folder size={15} /> : <FileText size={15} />} title={item.name} onClick={() => browse(item)} />
      </li>)}</ul> : dir ? <StatusBanner title={t("emptyDirectory")} /> : <Stack>
        <StatusBanner title={t("emptyLibrary")}>{t("libraryHint")}</StatusBanner>
        <Button size="sm" variant="outline" onClick={() => host.navigate("/p/files/main")}>{t("openFiles")}</Button>
      </Stack>}
      {listing.data.truncated && <StatusBanner tone="warning" title={t("partialDirectory")} />}
    </SectionPanel>}
  </Stack>;
}

function Pdf({url,name}:{url:string; name:string}) {
  const [src,setSrc] = useState('');
  const zh = useLocale()==='zh-CN';
  useEffect(()=>{
    const ctrl = new AbortController();
    let object = '';
    void fetch(url,{signal:ctrl.signal}).then(async response=>{
      if(!response.ok) throw new Error();
      const bytes = await response.blob();
      if(!ctrl.signal.aborted) setSrc(object=URL.createObjectURL(bytes.slice(0,bytes.size,'application/pdf')));
    }).catch(()=>{if(!ctrl.signal.aborted)setSrc('error');});
    return ()=>{ctrl.abort();if(object)URL.revokeObjectURL(object);};
  },[url]);
  if(src==='error')return <Alert>{zh?'无法预览 PDF':'Cannot preview PDF'}</Alert>;
  return src ? <iframe title={name} src={src}/> : <StatusBanner title={zh?'加载中…':'Loading…'}/>;
}

function Library() {
  const {query,navigate} = useModuleRoute();
  const zh = useLocale() === 'zh-CN';
  const providerId = query.get('provider'), path = query.get('folder');
  if (!providerId || !path) return <Documents/>;
  let run;
  try { run = JSON.parse(query.get('run') ?? 'null') ?? undefined; } catch { return <Alert>{zh?'无效的执行记录':'Invalid run'}</Alert>; }
  return <ScrollArea label={path}><PageShell><Stack>
    <Button variant="outline" onClick={()=>navigate([], {query:new URLSearchParams()})}>{zh?'返回文档库':'Back to library'}</Button>
    <PreviewPage key={query.toString()} source={{providerId,path,run}}/>
  </Stack></PageShell></ScrollArea>;
}

function Documents() {
  const zh = useLocale()==='zh-CN';
  const [action,act] = useState<'new'|'move'|'history'>();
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
  const [draft, setDraft] = useState<string>();
  const [baseline, setBaseline] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const confirm = useConfirmation();
  const listing = useModuleQuery<Listing>("list", { dir }, { placeholderData: undefined });
  const document = useModuleQuery<Document>("read", { path: file }, { enabled: !!file, placeholderData: undefined });
  const write = useModuleMutation("write");
  const trash = useModuleMutation("delete");
  const [checking, setChecking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const history = useModuleQuery<{versions:{version:string;at:string;deleted:boolean;size:number}[]}>('history',{path:file},{enabled:!!file && action==='history',placeholderData:undefined});
  const move = useModuleMutation('move');
  const restore = useModuleMutation('restore');
  const pending = move.isPending || restore.isPending || checking || write.isPending || trash.isPending || uploading;
  const editing = draft !== undefined;
  const dirty = editing && draft !== baseline;
  useUnsavedChanges(dirty || pending);

  const discard = () => !dirty || confirm({
    title: t("discardTitle"),
    message: t("discardMessage"),
    action: t("discard"), danger: true,
  });
  useEffect(() => {
    setDraft(undefined);
    setConflict(false);
    setUploadError("");
    act(undefined); setZoom(undefined);
    setMobileSidebarOpen(!file);
    write.reset();
    trash.reset();
  }, [dir, file]);
  useEffect(() => {
    if (trash.isSuccess && trash.variables?.path === file) {
      route.navigate(route.segments, { query: new URLSearchParams(), replace: true });
    }
  }, [trash.isSuccess, file]);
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
  const term = filter.trim().toLocaleLowerCase();
  const entries = (listing.data?.entries ?? []).filter(item => item.name !== '.trash' && item.name.toLocaleLowerCase().includes(term));

  const save = async () => {
    if (draft === undefined || pending || conflict) return;
    setChecking(true);
    const current = await document.refetch();
    setChecking(false);
    if (!current.isSuccess) return;
    if (current.data.truncated || current.data.content !== baseline) {
      setConflict(true);
      return;
    }
    write.mutate({ path: file, content: draft, expectedContent:baseline }, { onSuccess: async () => {
      setDraft(undefined);
      await document.refetch();
    } });
  };

  const cancelEditing = async () => {
    if (pending) return;
    if (await discard()) {
      setDraft(undefined);
      setConflict(false);
      write.reset();
    }
  };

  const moveToTrash = async () => {
    const action = t("trash");
    if (!await confirm({ title: action, action, danger: true, message: t("trashMessage", { name }) })) return;
    trash.mutate({ path: file }, { onSuccess: async () => {
      await listing.refetch();
    } });
  };

  return <SplitWorkspace sidebarLabel={directory} mainLabel={t("content")} mobileSidebarOpen={mobileSidebarOpen}
    onMobileSidebarOpenChange={setMobileSidebarOpen}
    breadcrumb={dir || t("root")} sidebar={<Stack className="files-directory">
      {dir && <nav aria-label={t("directoryPath")} className="row">
        <Button size="xs" variant="ghost" disabled={pending} onClick={() => open("", true)}>{t("root")}</Button>
        {crumbs.map((part, index) => <Button key={index} size="xs" variant="ghost" disabled={index === crumbs.length - 1 || pending}
          onClick={() => open(crumbs.slice(0, index + 1).join("/"), true)}>{part}</Button>)}
      </nav>}
      {!dir && listing.data?.entries.some(item=>item.name==='.trash') && <Button size="sm" variant="ghost" disabled={pending} onClick={()=>open('.trash',true)}>{zh?'回收站':'Trash'}</Button>}
      <Button size="sm" variant="outline" disabled={pending || editing} onClick={()=>{act('new');setTarget('');}}>{zh?'新建文档':'New document'}</Button>
      <Input type="file" label={t("upload")} disabled={pending} onChange={event => {
        const selected = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (selected) void upload(selected);
      }} />
      {action && <Dialog open title={action==='new'?(zh?'新建文档':'New document'):action==='move'?(zh?'移动或重命名':'Move or rename'):(zh?'历史版本':'History')} onClose={()=>{if(!pending)act(undefined);}}>
        <Stack>
          {action==='history' ? <>
            {history.isPending && <StatusBanner title={t('loadingFile')}/>}
            {history.data?.versions.length===0 && <StatusBanner title={zh?'没有历史版本':'No history'}/>}
            {history.data?.versions.slice().reverse().map(v=><ItemRow key={v.version} title={v.at} subtitle={v.deleted?(zh?'已删除':'Deleted'):v.size+' B'}
              primaryAction={!v.deleted && <Button variant="outline" disabled={pending} onClick={async()=>{
                const label = zh?'恢复':'Restore';
                if(await confirm({title:label,message:name+' · '+v.at,action:label})) restore.mutate({path:file,version:v.version},{onSuccess:()=>{act(undefined);void document.refetch();}});
              }}>{zh?'恢复':'Restore'}</Button>}/>)}</> :
            <form className="ui-stack" aria-label={action==='new'?(zh?'新建文档':'New document'):(zh?'移动或重命名':'Move or rename')} onSubmit={async e=>{
              e.preventDefault();if(!target || pending)return;
              if(action==='new') {
                if (target.includes('/') || target.includes('\\')) return;
                await upload(new File([''],target,{type:'text/plain'}));
                act(undefined);
              } else move.mutate({from:file,to:target},{onSuccess:()=>{
                act(undefined);void listing.refetch(); const parts=target.split('/'); const next=parts.pop()!;
                route.navigate(parts,{query:new URLSearchParams({file:next})});
              }});
            }}>
              <Input label={action==='new'?(zh?'文件名':'File name'):(zh?'文档库相对路径':'Library path')} required value={target} onChange={e=>setTarget(e.target.value)}/>
              <Button type="submit" disabled={pending || !target || (action==='new' && /[\\/]/.test(target))}>{t('save')}</Button>
            </form>}
          {(move.isError || restore.isError || history.isError) && <Alert>{t('operationError')}</Alert>}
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
            const Icon = isDirectory ? Folder : FileText;
            return <li key={item.path} aria-current={item.path === file ? "page" : undefined}>
              <ItemRow
                icon={<Icon size={15} aria-hidden="true" />}
                title={item.name}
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
    {file && <WorkspaceHeader title={name} subtitle={dir ? file : undefined}>
      <Stack row>
        {content !== undefined && markdown && !editing && <Button size="sm" variant="outline" onClick={toggleView}>
          {view === "preview" ? t("source") : t("preview")}
        </Button>}
        {content !== undefined && !document.data?.truncated && !editing && <Button size="sm" variant="primary" onClick={() => { setBaseline(content); setDraft(content); setConflict(false); }}>{t("edit")}</Button>}
        {editing && <Button size="sm" variant="outline" disabled={pending} onClick={() => void cancelEditing()}>{t("cancelEdit")}</Button>}
        {!editing && document.data?.mime && <AttachmentChip href={host.fileUrl(`files/${file}`, true)} label={t("download")} />}
        {!editing && document.data?.truncated && document.data.mime?.startsWith("text/") && <a href={host.fileUrl(`files/${file}`)} target="_blank" rel="noopener">{t("openText")}</a>}
        {!editing && document.data && <RowActionMenu
          label={t("fileActions", { name })}
          items={[{label:zh?'移动或重命名':'Move or rename', disabled: pending, onClick:()=>{act('move');setTarget(file);}},
            {label:zh?'历史版本':'History',disabled:pending,onClick:()=>act('history')},
            { label: t("trash"), danger: true, disabled: pending, onClick: () => void moveToTrash() }]}
        />}
      </Stack>
    </WorkspaceHeader>}
    <ScrollArea label={t("fileContent")}><PageShell width="full"><Stack className="files-content">
      {zoom && <Dialog open title={zoom} onClose={()=>setZoom(undefined)}><ImagePreview file={{name:zoom,url:host.fileUrl('files/'+zoom)}}/></Dialog>}
      {!file ? <StatusBanner title={t("selectFile")} /> : <>
        {document.isPending && <StatusBanner title={t("loadingFile")} />}
        {document.isError && <Alert>{t("fileError")} <Button size="xs" onClick={() => void document.refetch()}>{t("retry")}</Button></Alert>}
        {(write.isError || trash.isError) && <Alert>{t("operationError")}</Alert>}

        {document.data?.truncated && <StatusBanner tone="warning" title={t("partialFile")} />}
        {conflict && <Alert>{t("changedFile")}</Alert>}
        {editing ? <form className="ui-stack" aria-label={t('editor')} onSubmit={event => { event.preventDefault(); void save(); }}>
          <OpenWith key={file+'-edit'} name={name} mime={mime} text={draft} onChange={setDraft}>
            <Editor name={name} label={t('editor')} value={draft} change={setDraft} baseline={baseline ?? ''} pending={pending} renderImage={renderImage}/>
          </OpenWith>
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
           mime === 'application/pdf' ? <Pdf key={file} url={url} name={name}/> : content !== undefined ?
           (markdown && view === 'preview' ? <Markdown content={content} renderImage={renderImage}/> : <CodeBlock code={content}/>) : <StatusBanner tone="warning" title={t('noTextPreview')}/>}
        </OpenWith>}
      </>}
    </Stack></PageShell></ScrollArea>
  </SplitWorkspace>;
}
