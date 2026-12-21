import { memo, useLayoutEffect, useRef, useState } from 'react';
import { asyncDataLoaderFeature, hotkeysCoreFeature } from '@headless-tree/core';
import { useTree } from '@headless-tree/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useQueryClient } from '@tanstack/react-query';
import { AtSign, ChevronRight, Eye, GitBranch, RefreshCw } from 'lucide-react';
import { Button, FileTypeIcon, Input, RowActionMenu, useLocale, type WorkspaceInput } from '@chrona/web-ui';

type TreeInput = Extract<WorkspaceInput, {view:'tree'}>;
type ExplorerProps = Omit<TreeInput,'review'|'insert'> & Partial<Pick<TreeInput,'review'|'insert'>>;
type Entry = { name: string; kind: 'directory' | 'file' | 'error' | 'notice' };
type Position = { expanded: string[]; top: number };

export function WorkspaceExplorer(props: ExplorerProps) {
  const actions = useRef(props);
  useLayoutEffect(() => { actions.current = props; });
  // The workbench keys this view by conversation, provider, host and root.
  const [hidden, setHidden] = useState(false);
  const [ignored, setIgnored] = useState(false);
  return <FileTree key={Number(hidden) + 2 * Number(ignored)} activePath={props.activePath} actions={actions}
    hidden={hidden} ignored={ignored} setHidden={setHidden} setIgnored={setIgnored} />;
}

const FileTree = memo(function FileTree({ actions, activePath, hidden, ignored, setHidden, setIgnored }: {
  activePath?: string; actions: { current: ExplorerProps }; hidden: boolean; ignored: boolean;
  setHidden(value: boolean): void; setIgnored(value: boolean): void;
}) {
  const zh = useLocale() === 'zh-CN';
  const [filter, setFilter] = useState('');
  const [failed, setFailed] = useState(false);
  async function copy(path: string) {
    try { await navigator.clipboard.writeText(path); setFailed(false); } catch { setFailed(true); }
  }
  const client = useQueryClient();
  const { label, root } = actions.current;
  const scope = ['files-workspace', actions.current.scope];
  const [saved] = useState(() => client.getQueryData<Position>(scope));
  const view = useRef<HTMLDivElement>(null);
  const restore = useRef(saved?.top ?? 0);
  const tree = useTree<Entry>({
    rootItemId: '/', initialState: { expandedItems: saved?.expanded ?? [] },
    features: [asyncDataLoaderFeature, hotkeysCoreFeature],
    getItemName: item => item.getItemData().name,
    isItemFolder: item => item.getItemData().kind === 'directory',
    scrollToItem: item => {const index=items.indexOf(item);if(index>=0)virtual.scrollToIndex(index, { align: 'auto' });},
    onPrimaryAction: item => {
      const entry = item.getItemData();
      if (entry.kind === 'file') actions.current.preview(item.getId().slice(1), entry.name);
      if (entry.kind === 'error') void item.getParent()?.invalidateChildrenIds();
    },
    dataLoader: {
      getItem: () => ({ name: label, kind: 'directory' }),
      async getChildrenWithData(id) {
        const relative = id.slice(1);
        const prefix = id === '/' ? id : id + '/';
        try {
          const { entries, truncated } = await client.fetchQuery({
            queryKey: [...scope, relative], staleTime: 30_000, gcTime: 300_000, retry: false,
            queryFn: () => actions.current.list(relative),
          });
          const rows: { id: string; data: Entry }[] = entries
            .filter(entry => (hidden || !entry.name.startsWith('.')) && (ignored || !entry.ignored))
            .map(data => ({ id: prefix + data.name, data }));
          if (truncated || !rows.length) rows.push({ id: prefix + '/', data: { kind: 'notice', name: truncated ? (zh ? '仅显示部分结果' : 'Results truncated') : (zh ? '此目录为空' : 'This folder is empty') } });
          return rows;
        } catch (error) {
          return [{ id: prefix + '/', data: { kind: 'error' as const, name: String(error) } }];
        }
      },
    },
  });
  const items = tree.getItems().filter(item => !filter || item.getId().toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
  const busy = tree.getState().loadingItemChildrens.length > 0;
  const virtual = useVirtualizer({ count: items.length, getScrollElement: () => view.current,
    estimateSize: () => matchMedia('(pointer: coarse)').matches ? 44 : 34, getItemKey: index => items[index].getId(), overscan: 5 });
  useLayoutEffect(() => {
    const element = view.current!;
    return () => { client.setQueryData(scope, { expanded: tree.getState().expandedItems, top: element.scrollTop }); };
  }, [tree, client]);
  useLayoutEffect(() => {
    if (restore.current && items.length && !busy) {
      virtual.scrollToOffset(restore.current);
      restore.current = 0;
    }
  }, [busy, items.length, virtual]);
  function refresh() {
    void client.invalidateQueries({ queryKey: scope, refetchType: 'none' });
    void tree.getRootItem().invalidateChildrenIds(true);
    for (const item of items) if (item.isFolder() && item.isExpanded()) void item.invalidateChildrenIds(true);
  }
  return <div className="files-explorer">
    <div className="files-explorer-root">
      <span className="files-workspace-path" title={label}>{label}</span>
      <Button variant="ghost" size="icon-sm" aria-pressed={hidden} aria-label={(zh ? '显示点文件和目录' : 'Show dotfiles and hidden folders')} title={(zh ? '显示点文件和目录' : 'Show dotfiles and hidden folders')} onClick={() => setHidden(!hidden)}><Eye /></Button>
      <Button variant="ghost" size="icon-sm" aria-pressed={ignored} aria-label={(zh ? '显示 Git 忽略项' : 'Show Git-ignored entries')} title={(zh ? '显示 Git 忽略项' : 'Show Git-ignored entries')} onClick={() => setIgnored(!ignored)}><GitBranch /></Button>
      {actions.current.review && <Button variant="ghost" size="sm" onClick={()=>actions.current.review?.()}>{zh?'差异':'Diff'}</Button>}
      <Button variant="ghost" size="icon-sm" disabled={busy} aria-label={(zh ? '刷新文件树' : 'Refresh file tree')} title={(zh ? '刷新文件树' : 'Refresh file tree')} onClick={refresh}><RefreshCw /></Button>
    </div>
    <Input type="search" value={filter} onChange={event => setFilter(event.target.value)} aria-label={zh?'筛选已展开的路径':'Filter expanded paths'} placeholder={zh?'筛选已展开的路径':'Filter expanded paths'} />
    {failed && <div role="alert">{zh?'复制失败':'Copy failed'}</div>}
    {busy && <div role="status" className="files-muted">{(zh ? '正在读取目录…' : 'Loading directories…')}</div>}
    <div className="files-tree-scroll" ref={view}>
      <div {...tree.getContainerProps(label)} aria-busy={busy} style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map(row => {
          const item = items[row.index];
          const { name, kind } = item.getItemData();
          const path = item.getId().slice(1);
          return <div key={item.getId()} className="files-tree-row" data-current={path === activePath || root + '/' + path === activePath || undefined} onContextMenu={event=>{
            const menu=event.currentTarget.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
            if(menu){event.preventDefault();menu.click();}
          }} style={{ transform: 'translateY(' + row.start + 'px)', height: row.size, paddingInlineStart: Math.min(item.getItemMeta().level, 8) * 14 }}>
            <Button {...item.getProps()} onAuxClick={event => { if (kind === 'file' && event.button === 1) { event.preventDefault(); actions.current.preview(path, name, 'keep'); } }} onDoubleClick={() => { if (kind === 'file') actions.current.preview(path, name, 'keep'); }} size="sm" variant="ghost" title={kind === 'error' ? name : path}>
              {kind === 'directory' ? <><ChevronRight className="files-tree-arrow" /><FileTypeIcon name={name} directory /></> : kind === 'file' ? <FileTypeIcon name={name} /> : null}
              <span>{kind === 'error' ? (zh ? '重试' : 'Retry') + ' · ' + name : name}</span>
            </Button>
            {kind === 'file' && actions.current.insert && <Button size="icon-sm" variant="ghost" title={(zh ? '引用 {0}' : 'Reference {0}').replace('{0}',path)} aria-label={(zh ? '引用 {0}' : 'Reference {0}').replace('{0}',path)} onClick={() => actions.current.insert?.(path)}><AtSign /></Button>}
            {(kind === 'file' || kind === 'directory') && <RowActionMenu label={zh?'文件操作':'File actions'} items={[
              ...(kind === 'file' && actions.current.insert ? [{label:zh?'在侧边打开':'Open to side',onClick:()=>actions.current.preview(path,name,'side')},
                {label:zh?'引用到草稿':'Insert into draft',onClick:()=>actions.current.insert?.(path)},
                {label:zh?'保留标签':'Keep open',onClick:()=>actions.current.preview(path,name,'keep')}] : []),
              {label:zh?'复制相对路径':'Copy relative path',onClick:()=>void copy(path)},
              {label:zh?'复制完整路径':'Copy full path',onClick:()=>void copy(root.replace(/[\\/]$/, '') + '/' + path)},
            ]}/>}
          </div>;
        })}
      </div>
    </div>
  </div>;
});
