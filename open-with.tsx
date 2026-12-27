import { useState, type ReactNode } from 'react';
import { Alert, Button, Dialog, ItemRow, Select, Stack, useLocale, useModuleHost } from '@chrona/web-ui';
import { association, directory, ref } from './associations';

export function HandlerDirectory() {
  const { fileOpening, fileHandlers = [], openSettings } = useModuleHost();
  const zh = useLocale() === 'zh-CN';
  const [open, show] = useState(false);
  if (!fileOpening) return null;
  const title = zh ? '文件处理器' : 'File handlers';
  const rows = directory(fileHandlers, fileOpening.catalog);
  const known = new Set(rows.map(row => row.ref));
  const { preview = [], edit = [] } = fileOpening.preferences;
  const missing = new Set([...preview, ...edit].map(item => item.split('=')[1])
    .filter(id => id !== 'builtin' && !known.has(id)));
  if (!rows.length && !missing.size) return null;
  return <>
    <Button type="button" size="sm" variant="ghost" onClick={() => show(true)}>{title}</Button>
    {open && <Dialog open title={title} onClose={() => show(false)}>
      <Stack>
        {rows.map(({ ref, handler, status }) => <ItemRow key={ref} title={handler?.title ?? ref}
          subtitle={handler && `${ref} · ${handler.extensions.join(', ')} · ${handler.modes.map(mode =>
            zh ? mode === 'edit' ? '编辑' : '预览' : mode).join(' / ')}`}
          badge={status === 'available' ? undefined : status === 'disabled' ? (zh ? '已停用' : 'Disabled') : (zh ? '不可用' : 'Unavailable')} />)}
        {[...missing].map(id => <ItemRow key={id} title={id} badge={zh ? '不可用' : 'Unavailable'} />)}
        {openSettings && <Button type="button" onClick={() => { show(false); openSettings(); }}>
          {zh ? '排序与停用' : 'Order and disable'}</Button>}
      </Stack>
    </Dialog>}
  </>;
}

function legacyDefault(key: string) {
  try { return localStorage.getItem(key) ?? ''; }
  catch (error) { console.warn('files.open.read', error); return ''; }
}

export function OpenWith({ name, mime, url, text, onChange, loading, children }: {
  name: string; mime: string; loading?: boolean; url?: string; text?: string; onChange?: (value: string) => void; children: ReactNode;
}) {
  const { fileOpening, fileHandlers = [], renderInline } = useModuleHost();
  const zh = useLocale() === 'zh-CN';
  const mode = onChange ? 'edit' : 'preview';
  const ext = name.toLowerCase().match(/\.[^.]+$/)?.[0];
  const key = `files.open.${mode}.${ext}`;
  const [legacy, setLegacy] = useState(() => ext ? legacyDefault(key) : '');
  const [choice, choose] = useState<string>();
  if (loading || !ext || !fileOpening) return children;
  const { saved, configured, change, conflict } = association(fileOpening.preferences, mode, ext, legacy);
  const handlers = directory(fileHandlers, fileOpening.catalog).flatMap(({ handler, status }) =>
    status === 'available' && handler?.extensions.includes(ext) && handler.modes.includes(mode) ? [handler] : []);
  const active = handlers.find(handler => ref(handler) === (choice ?? saved));
  const resettable = conflict || (!!saved && saved !== 'builtin');
  if (!handlers.length && !resettable) return children;
  const save = (target: string) => fileOpening.save(change(target), () => {
    try { localStorage.removeItem(key); } catch (error) { console.warn('files.open.clear', error); }
    setLegacy('');
    choose(undefined);
  });
  return <>
    <Stack row>
      <Select label={zh ? '打开方式' : 'Open with'} value={active ? ref(active) : 'builtin'} onChange={choose}
        options={[{ value: 'builtin', label: zh ? '内置' : 'Built-in' },
          ...handlers.map(handler => ({ value: ref(handler), label: `${handler.title} · ${handler.module}` }))]} />
      {active && ref(active) !== configured && <Button type="button" variant="outline" disabled={fileOpening.pending}
        onClick={() => void save(ref(active))}>{zh ? '设为默认' : 'Set default'}</Button>}
      {resettable && <Button type="button" variant="ghost" disabled={fileOpening.pending}
        onClick={() => void save('builtin')}>{zh ? '重置关联' : 'Reset default'}</Button>}
    </Stack>
    {fileOpening.error && <Alert>{fileOpening.error}</Alert>}
    {active && renderInline ? renderInline({ slot: 'files.open', module: active.module, id: active.id, name, mime, mode,
      ...(text !== undefined ? { text } : { url }), ...(onChange && { onChange }) }, children) : children}
  </>;
}
