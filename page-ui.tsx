import { useState } from "react";
import {
  Alert, Button, CodeBlock, ItemRow, Markdown, PageShell, RowActionMenu, ScrollArea, SectionPanel,
  SplitWorkspace, Stack, StatusBanner, StickyFormBar, Textarea, WorkspaceHeader,
  defineChronaPage, useConfirmation, useLocale, useModuleMutation, useModuleQuery, useUnsavedChanges,
} from "@chrona/web-ui";
import { Folder, FileText } from "lucide-react";

type Entry = { path: string; name: string; kind: string };
type Listing = { parent: string | null; entries: Entry[]; truncated?: boolean };
type Document = { content?: string; truncated?: boolean };

export default defineChronaPage(function FilesPage() {
  const zh = useLocale() === "zh-CN";
  const t = (cn: string, en: string) => zh ? cn : en;
  const [dir, setDir] = useState("");
  const [file, setFile] = useState("");
  const [draft, setDraft] = useState<string>();
  const [baseline, setBaseline] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [view, setView] = useState<"preview" | "source">("preview");
  const confirm = useConfirmation();
  const listing = useModuleQuery<Listing>("list", { dir }, { placeholderData: undefined });
  const document = useModuleQuery<Document>("read", { path: file }, { enabled: !!file, placeholderData: undefined });
  const write = useModuleMutation("write");
  const trash = useModuleMutation("delete");
  const [checking, setChecking] = useState(false);
  const pending = checking || write.isPending || trash.isPending;
  const editing = draft !== undefined;
  const dirty = editing && draft !== baseline;
  useUnsavedChanges(dirty || pending);

  const discard = () => !dirty || confirm({
    title: t("放弃未保存的修改？", "Discard unsaved changes?"),
    message: t("对当前文件的修改将丢失。", "Your edits to this file will be lost."),
    action: t("放弃修改", "Discard changes"), danger: true,
  });
  const open = async (path: string, directory: boolean) => {
    if (pending || !await discard()) return;
    setDraft(undefined);
    setConflict(false);
    setView("preview");
    write.reset();
    trash.reset();
    if (directory) setDir(path);
    setFile(directory ? "" : path);
  };
  const crumbs = dir ? dir.split("/") : [];
  const directory = t("目录", "Directory");
  const name = file.split("/").at(-1) ?? file;
  const content = document.data?.content;
  const markdown = /\.(md|markdown|mdx)$/i.test(file);
  const entries = (listing.data?.entries ?? []).filter(item => item.name !== ".trash");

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
    write.mutate({ path: file, content: draft }, { onSuccess: async () => {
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
    const action = t("移到回收站", "Move to trash");
    if (!await confirm({ title: action, action, danger: true, message: t(
      `“${name}”及其历史将移到回收站，可以恢复。`,
      `“${name}” and its history will move to the trash, where they can be restored.`,
    ) })) return;
    trash.mutate({ path: file }, { onSuccess: async () => {
      setFile("");
      await listing.refetch();
    } });
  };

  return <SplitWorkspace key={file} sidebarLabel={directory} mainLabel={t("正文", "Content")} mobileSidebarOpen={!file}
    breadcrumb={dir || undefined} sidebar={<Stack>
      {dir && <nav aria-label={t("目录路径", "Directory path")} className="row">
        <Button size="xs" variant="ghost" disabled={pending} onClick={() => void open("", true)}>{t("根目录", "Root")}</Button>
        {crumbs.map((part, index) => <Button key={index} size="xs" variant="ghost" disabled={index === crumbs.length - 1 || pending}
          onClick={() => void open(crumbs.slice(0, index + 1).join("/"), true)}>{part}</Button>)}
      </nav>}
      {listing.data?.parent != null && <Button size="sm" variant="outline" disabled={pending} onClick={() => void open(listing.data!.parent!, true)}>{t("上一级", "Parent directory")}</Button>}
      {listing.isPending && <StatusBanner title={t("正在读取目录…", "Loading directory…")} />}
      {listing.isError && <Alert>{t("读取目录失败。", "Could not load directory.")} <Button size="xs" onClick={() => void listing.refetch()}>{t("重试", "Retry")}</Button></Alert>}
      {listing.data && (entries.length ? <SectionPanel title={directory} count={entries.length} flush>
        <ul className="ui-item-list">
          {entries.map(item => {
            const isDirectory = item.kind === "directory";
            const Icon = isDirectory ? Folder : FileText;
            return <li key={item.path}>
              <ItemRow
                icon={<Icon size={15} aria-hidden="true" />}
                title={item.name}
                expanded={item.path === file ? true : undefined}
                onClick={() => { if (!pending) void open(item.path, isDirectory); }}
              />
            </li>;
          })}
        </ul>
      </SectionPanel> : <StatusBanner title={t("目录为空。", "This directory is empty.")} />)}
      {listing.data?.truncated && <StatusBanner tone="warning" title={t("目录较大，只显示部分条目。", "Only part of this directory is shown.")} />}
    </Stack>}>
    {file && <WorkspaceHeader title={name} subtitle={dir ? file : undefined}>
      <Stack row>
        {content !== undefined && markdown && !editing && <Button size="sm" variant="outline" onClick={() => setView(view === "preview" ? "source" : "preview")}>
          {view === "preview" ? t("查看源码", "View source") : t("查看预览", "View preview")}
        </Button>}
        {content !== undefined && !document.data?.truncated && !editing && <Button size="sm" variant="primary" onClick={() => { setBaseline(content); setDraft(content); setConflict(false); }}>{t("编辑", "Edit")}</Button>}
        {editing && <Button size="sm" variant="outline" disabled={pending} onClick={() => void cancelEditing()}>{t("取消编辑", "Cancel editing")}</Button>}
        {!editing && document.data && <RowActionMenu
          label={t(`更多文件操作：${name}`, `More file actions for ${name}`)}
          items={[{ label: t("移到回收站", "Move to trash"), danger: true, disabled: pending, onClick: () => void moveToTrash() }]}
        />}
      </Stack>
    </WorkspaceHeader>}
    <ScrollArea label={t("文件正文", "File content")}><PageShell width="full"><Stack>
      {!file ? <StatusBanner title={t("选择左侧文件查看内容。", "Select a file from the sidebar to view its content.")} /> : <>
        {document.isPending && <StatusBanner title={t("正在读取文件…", "Loading file…")} />}
        {document.isError && <Alert>{t("读取文件失败。", "Could not load file.")} <Button size="xs" onClick={() => void document.refetch()}>{t("重试", "Retry")}</Button></Alert>}
        {(write.isError || trash.isError) && <Alert>{t("操作失败，请重试。", "The operation failed. Try again.")}</Alert>}
        {document.data && content === undefined && <StatusBanner tone="warning" title={t("此文件没有文本预览。", "No text preview is available for this file.")} />}
        {document.data?.truncated && <StatusBanner tone="warning" title={t("只显示文件开头，无法编辑。", "Only the beginning is shown. Editing is unavailable.")} />}
        {conflict && <Alert>{t("文件已更新。请复制草稿后取消编辑，重新打开文件核对。", "This file changed. Copy your draft, cancel editing, and review the current file.")}</Alert>}
        {editing ? <form className="ui-stack" onSubmit={event => { event.preventDefault(); void save(); }}>
          <Textarea label={t("内容", "Content")} rows={16} value={draft} onChange={event => setDraft(event.target.value)} readOnly={pending} />
          <StickyFormBar
            dirty={dirty && !conflict}
            saving={write.isPending}
            message={!dirty ? t("尚未修改内容", "No unsaved edits") : undefined}
            saveLabel={t("保存", "Save")}
            discardLabel={t("取消", "Cancel")}
            onDiscard={() => void cancelEditing()}
          />
        </form> : content !== undefined && (markdown && view === "preview" ? <Markdown content={content} /> : <CodeBlock code={content} />)}
      </>}
    </Stack></PageShell></ScrollArea>
  </SplitWorkspace>;
});
