import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type Ref } from 'react';
import { asyncDataLoaderFeature, hotkeysCoreFeature, type ItemInstance } from '@headless-tree/core';
import { useTree } from '@headless-tree/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, RefreshCw, Search } from 'lucide-react';
import { Button, FileTypeIcon, Input, RowActionMenu, useLocale, type WorkspaceInput } from '@chrona/web-ui';

type TreeInput = Extract<WorkspaceInput, {view:'tree'}>;
type ExplorerProps = Omit<TreeInput,'review'|'insert'> & Partial<Pick<TreeInput,'review'|'insert'>>;
type Entry = { name: string; kind: 'directory' | 'file' | 'error' | 'notice'; status?: string; ignored?: boolean };
type Position = { expanded: string[]; top: number };
type BrowserProps = { actions: { current: ExplorerProps }; activePath?: string; mode?: TreeInput['mode']; canSearch: boolean };

export function WorkspaceExplorer(props: ExplorerProps) {
  const actions = useRef(props);
  useLayoutEffect(() => { actions.current = props; });
  // The workbench keys this view by conversation, provider, host and root.
  return <Explorer actions={actions} activePath={props.activePath} mode={props.mode} canSearch={!!props.search} />;
}

const Explorer = memo(function Explorer({ actions, activePath, mode = 'tree', canSearch }: BrowserProps) {
  const zh = useLocale() === 'zh-CN';
  const client = useQueryClient();
  const [hidden, setHidden] = useState(false);
  const [ignored, setIgnored] = useState(false);
  const [quick, setQuick] = useState(false);
  const [filter, setFilter] = useState('');
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const collapse = useRef<() => void>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const project = mode === 'search';
  const showSearch = project || quick;
  const content = project && canSearch;
  const query = showSearch ? filter.trim() : '';
  const { scope, root } = actions.current;
  useLayoutEffect(() => { setQuick(false); setFilter(''); }, [mode]);
  const position = useRef(client.getQueryData<Position>(['files-workspace', scope]) ?? { expanded: ['/'], top: 0 });
  useLayoutEffect(() => () => { client.setQueryData(['files-workspace', scope], position.current); }, [client, scope]);
  const list = useCallback<TreeInput['list']>(async relative => {
    const { entries, truncated } = await client.fetchQuery({
      queryKey: ['files-workspace', scope, relative], staleTime: 30_000, gcTime: 300_000, retry: false,
      queryFn: () => actions.current.list(relative),
    });
    return { truncated, entries: entries.filter(entry => (hidden || !entry.name.startsWith('.')) && (ignored || !entry.ignored)) };
  }, [actions, client, scope, hidden, ignored]);
  function refresh() {
    void client.invalidateQueries({ queryKey: ['files-workspace', scope], refetchType: 'none' });
    setRevision(value => value + 1);
  }
  async function copy(path: string) {
    try { await navigator.clipboard.writeText(path); setFailed(false); } catch { setFailed(true); }
  }
  const absolute = (path: string) => path ? root.replace(/[\\/]$/, '') + '/' + path : root;
  function row(path: string, { name, kind, ignored, status }: Entry, item?: ItemInstance<Entry>, style?: CSSProperties) {
    const file = kind === 'file';
    const current = file && (path === activePath || absolute(path) === activePath);
    const title = kind === 'error' ? name : path || actions.current.label;
    return <div key={item?.getId() ?? path} className="files-tree-row" style={style}
      data-current={current || undefined}
      onContextMenu={event => {
        const menu = event.currentTarget.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
        if (menu) { event.preventDefault(); menu.click(); }
      }}>
      <Button {...(item ? { ...item.getProps(), 'aria-selected': current } : { onClick: () => actions.current.preview(path, name) })}
        draggable={file && !!actions.current.insert} onDragStart={event => { event.dataTransfer.setData('text/plain', path); event.dataTransfer.effectAllowed='copy'; }}
        onAuxClick={event => { if (file && event.button === 1) { event.preventDefault(); actions.current.preview(path, name, 'keep'); } }}
        onDoubleClick={() => { if (file) actions.current.preview(path, name, 'keep'); }} size="sm" variant="ghost" title={title}>
        {kind === 'directory' ? <ChevronRight className="files-tree-arrow" /> : file ? <FileTypeIcon name={name} /> : null}
        <span>{kind === 'error' ? (zh ? '重试' : 'Retry') + ' · ' + name : name}
          {!item && path !== name && <small>{path.slice(0, -name.length - 1)}</small>}
        </span>
        {status && <small title="Git">{status}</small>}
        {ignored && <small title={zh ? 'Git 忽略项' : 'Git ignored'}>{zh ? '忽略' : 'Ignored'}</small>}
      </Button>
      {(file || kind === 'directory') && <RowActionMenu label={zh ? '文件操作' : 'File actions'} items={[
        ...(file && actions.current.insert ? [
          {label:zh?'在侧边打开':'Open to side',onClick:()=>actions.current.preview(path,name,'side')},
          {label:zh?'引用到草稿':'Insert into draft',onClick:()=>actions.current.insert?.(path)},
          {label:zh?'保留标签':'Keep open',onClick:()=>actions.current.preview(path,name,'keep')},
        ] : []),
        {label:zh?'复制相对路径':'Copy relative path',onClick:()=>void copy(path || '.')},
        {label:zh?'复制完整路径':'Copy full path',onClick:()=>void copy(absolute(path))},
      ]}/>}
    </div>;
  }
  const search = useCallback((query: string) => actions.current.search!(query), [actions]);
  const searchLabel = content ? (zh ? '搜索项目内容' : 'Search project contents') : (zh ? '按文件名搜索' : 'Search by file name');
  const refreshLabel = zh ? '刷新文件树' : 'Refresh file tree';
  const key = `${revision}:${hidden}:${ignored}`;
  return <div className="files-explorer">
    <div className="files-explorer-root">
      <strong>{project ? (zh ? '项目搜索' : 'Project search') : (zh ? '文件' : 'Files')}</strong>
      {!project && <Button ref={toggle} variant="ghost" size="icon-sm" aria-expanded={quick} aria-label={searchLabel} title={searchLabel}
        onClick={() => { setQuick(!quick); setFilter(''); }}><Search /></Button>}
      <Button variant="ghost" size="icon-sm" aria-label={refreshLabel} title={refreshLabel} onClick={refresh}><RefreshCw /></Button>
      {!content && <RowActionMenu label={zh ? '更多操作' : 'More actions'} items={[
        ...(!project && !query ? [{label:zh?'折叠全部':'Collapse all',onClick:()=>collapse.current?.()}] : []),
        { label: hidden ? (zh?'隐藏点文件和目录':'Hide dotfiles and hidden folders') : (zh?'显示点文件和目录':'Show dotfiles and hidden folders'), onClick:()=>setHidden(!hidden) },
        { label: ignored ? (zh?'隐藏 Git 忽略项':'Hide Git-ignored entries') : (zh?'显示 Git 忽略项':'Show Git-ignored entries'), onClick:()=>setIgnored(!ignored) },
        ...(actions.current.review ? [{label:zh?'查看差异':'View diff',onClick:()=>actions.current.review?.()}] : []),
      ]}/>}
    </div>
    {showSearch && <Input key={mode} type="search" maxLength={content ? 256 : undefined} autoFocus value={filter} onChange={event => setFilter(event.target.value)}
      aria-label={searchLabel} placeholder={searchLabel} onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        setFilter('');
        if (!project) { setQuick(false); toggle.current?.focus(); }
      }}/>}
    {failed && <div role="alert">{zh?'复制失败':'Copy failed'}</div>}
    {query ? <SearchResults key={`${key}:${content}:${query}`} query={query} list={list} row={row} search={content ? search : undefined}/> : project
      ? <div className="files-tree-status">{content ? (zh?'输入文本查找 Git 项目中的匹配文件。':'Find files containing text in this Git project.')
        : (zh?'此项目仅支持按文件名查找。':'Only file name search is available for this project.')}</div>
      : <FileTree key={key} actions={actions} list={list} row={row} collapse={collapse} position={position}/>}
  </div>;
});

type ViewProps = { list: TreeInput['list']; row(path: string, entry: Entry, item?: ItemInstance<Entry>, style?: CSSProperties): React.ReactNode };

function SearchResults({ query, list, row, search }: ViewProps & { query: string; search?: TreeInput['search'] }) {
  const zh = useLocale() === 'zh-CN';
  const [results, setResults] = useState<{ path: string; entry: Entry }[]>([]);
  const [status, setStatus] = useState<'busy' | 'done' | 'partial' | 'error'>('busy');
  useEffect(() => {
    let cancelled = false;
    // Bound remote round trips and DOM size. list has no abort signal; stop scheduling on cleanup.
    const timer = setTimeout(async () => {
      if (search) {
        try {
          const { entries, truncated } = await search(query);
          if (cancelled) return;
          setResults(entries.map(({name:path}) => ({path, entry:{name:path.split('/').at(-1)!, kind:'file'}})));
          setStatus(truncated ? 'partial' : 'done');
        } catch { if (!cancelled) setStatus('error'); }
        return;
      }
      const needle = query.toLowerCase();
      const pending = [''];
      const matches: typeof results = [];
      let partial = false;
      let scanned = 0;
      while (pending.length && scanned < 100 && matches.length < 100) {
        const batch = pending.splice(0, Math.min(3, 100 - scanned));
        scanned += batch.length;
        const responses = await Promise.allSettled(batch.map(list));
        if (cancelled) return;
        for (const [index, result] of responses.entries()) {
          if (result.status === 'rejected') { partial = true; continue; }
          partial ||= result.value.truncated;
          const parent = batch[index];
          for (const entry of result.value.entries) {
            const path = parent ? parent + '/' + entry.name : entry.name;
            if (entry.kind === 'directory') pending.push(path);
            else if (entry.name.toLowerCase().includes(needle)) {
              if (matches.length === 100) { partial = true; break; }
              matches.push({ path, entry });
            }
          }
        }
        setResults([...matches]);
      }
      setStatus(partial || pending.length ? 'partial' : 'done');
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [list, query, search]);
  return <div className="files-tree-scroll">
    <div role="status" className="files-tree-status">{status === 'error' ? (zh?'无法搜索，请检查 Git 项目和节点版本。':'Cannot search. Check the Git project and node version.') : status === 'busy' ? (zh?'正在查找…':'Searching…')
      : status === 'partial' ? (zh?'仅部分结果：目录不可读、已截断或达到搜索上限。':'Partial results: unreadable folders, truncated listings or search limit reached.')
      : zh ? `找到 ${results.length} 个文件` : `${results.length} files found`}</div>
    {results.map(({ path, entry }) => row(path, entry))}
  </div>;
}

function FileTree({ actions, list, row, collapse, position }: ViewProps & Pick<BrowserProps, 'actions'> & { collapse: Ref<() => void>; position: { current: Position } }) {
  const zh = useLocale() === 'zh-CN';
  const { label, root } = actions.current;
  const view = useRef<HTMLDivElement>(null);
  const restore = useRef(position.current.top);
  const tree = useTree<Entry>({
    rootItemId: 'workspace', initialState: { expandedItems: position.current.expanded },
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
        if (id === 'workspace') return [{ id: '/', data: { name: root.split(/[\\/]/).filter(Boolean).at(-1) || root, kind: 'directory' as const } }];
        const prefix = id === '/' ? id : id + '/';
        try {
          const { entries, truncated } = await list(id.slice(1));
          const rows: { id: string; data: Entry }[] = entries
            .sort((a,b) => Number(b.kind === 'directory') - Number(a.kind === 'directory') || a.name.localeCompare(b.name))
            .map(data => ({ id: prefix + data.name, data }));
          if (truncated || !rows.length) rows.push({ id: prefix + '/', data: { kind: 'notice', name: truncated ? (zh ? '仅显示部分结果' : 'Results truncated') : (zh ? '此目录为空' : 'This folder is empty') } });
          return rows;
        } catch (error) {
          return [{ id: prefix + '/', data: { kind: 'error' as const, name: String(error) } }];
        }
      },
    },
  });
  const items = tree.getItems();
  const busy = tree.getState().loadingItemChildrens.length > 0;
  const virtual = useVirtualizer({ count: items.length, getScrollElement: () => view.current,
    estimateSize: () => matchMedia('(pointer: coarse)').matches ? 44 : 32, getItemKey: index => items[index].getId(), overscan: 5 });
  useImperativeHandle(collapse, () => () => {
    tree.applySubStateUpdate('expandedItems', ['/']);
    tree.rebuildTree();
    tree.getItemInstance('/').setFocused();
    virtual.scrollToOffset(0);
  }, [tree, virtual]);
  useLayoutEffect(() => {
    position.current = { expanded: tree.getState().expandedItems, top: restore.current || view.current!.scrollTop };
  });
  useLayoutEffect(() => {
    // Headless Tree schedules child loads after rendering each expanded level.
    if (!restore.current || busy || !items.length) return;
    if (items.some(item => item.isFolder() && item.isExpanded() && !tree.retrieveChildrenIds(item.getId(), true).length)) return;
    virtual.scrollToOffset(restore.current);
    restore.current = 0;
  }, [busy, items, tree, virtual]);
  return <>
    {busy && <div role="status" className="files-tree-status">{zh ? '正在读取目录…' : 'Loading directories…'}</div>}
    <div className="files-tree-scroll" ref={view} onScroll={event => { position.current.top = event.currentTarget.scrollTop; }}>
      <div {...tree.getContainerProps(label)} aria-busy={busy} style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map(virtualRow => {
          const item = items[virtualRow.index];
          return row(item.getId().slice(1), item.getItemData(), item, {
            transform: `translateY(${virtualRow.start}px)`, height: virtualRow.size,
            paddingInlineStart: Math.min(item.getItemMeta().level, 8) * 14,
          });
        })}
      </div>
    </div>
  </>;
}
