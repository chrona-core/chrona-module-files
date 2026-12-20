import { useState, type ReactNode } from 'react';
import { Button, Select, Stack, useLocale, useModuleHost } from '@chrona/web-ui';

export function OpenWith({name,mime,url,text,onChange,children}: {
  name:string; mime:string; url?:string; text?:string; onChange?:(value:string)=>void; children:ReactNode;
}) {
  const host = useModuleHost();
  const zh = useLocale() === 'zh-CN';
  const mode = onChange ? 'edit' : 'preview';
  const ext = name.toLowerCase().match(/\.[^.]+$/)?.[0];
  const key = `files.open.${mode}.${ext}`;
  const handlers = host.fileHandlers?.filter(h=>ext && h.extensions.includes(ext) && h.modes.includes(mode)) ?? [];
  const id = (h:typeof handlers[number]) => `${h.module}/${h.id}`;
  const [saved,save] = useState(()=>localStorage.getItem(key) ?? '');
  const [choice,choose] = useState(saved);
  const active = handlers.find(h=>id(h) === choice);
  if (!ext || (!handlers.length && !saved)) return children;
  return <Stack>
    <Stack row>
      <Select label={zh?'打开方式':'Open with'} value={active ? choice : 'builtin'} onChange={choose}
        options={[{value:'builtin',label:zh?'内置':'Built-in'},...handlers.map(h=>({value:id(h),label:`${h.title} · ${h.module}`}))]}/>
      {active && choice !== saved && <Button type="button" variant="outline" onClick={()=>{localStorage.setItem(key,choice);save(choice);}}>{zh?'设为默认':'Set default'}</Button>}
      {saved && <Button type="button" variant="ghost" onClick={()=>{localStorage.removeItem(key);save('');choose('');}}>{zh?'重置关联':'Reset default'}</Button>}
    </Stack>
    {active && host.renderInline ? host.renderInline({slot:'files.open',module:active.module,id:active.id,name,mime,url,text,mode,onChange},children) : children}
  </Stack>;
}
