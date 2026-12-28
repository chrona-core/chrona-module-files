import { useEffect, useRef, useState } from 'react';
import { Button, Select, Stack, Textarea, useLocale } from '@chrona/web-ui';
import { FileMarkdown, ReadingWidth } from './markdown';

async function highlighting() {
  const [{syntaxHighlighting}, {classHighlighter}] = await Promise.all([import('@codemirror/language'), import('@lezer/highlight')]);
  return syntaxHighlighting(classHighlighter);
}

const languages = {
  markdown: async () => (await import('@codemirror/lang-markdown')).markdown(),
  json: async () => (await import('@codemirror/lang-json')).json(),
  javascript: async () => (await import('@codemirror/lang-javascript')).javascript({jsx:true}),
  typescript: async () => (await import('@codemirror/lang-javascript')).javascript({typescript:true, jsx:true}),
};
export const extensions: Record<string, string> = {md:'markdown',markdown:'markdown',mdx:'markdown',jsx:'javascript',js:'javascript',ts:'typescript',tsx:'typescript',json:'json'};

type SelectionHandler = (text:string, from:number, to:number) => void;
function reportSelection(state:import('@codemirror/state').EditorState, selected?:SelectionHandler) {
  if (!selected) return;
  const {from,to} = state.selection.main;
  selected(state.sliceDoc(from,to), state.doc.lineAt(from).number, state.doc.lineAt(Math.max(from,to-1)).number);
}

export function ReadOnlySource({name, text, children, top, cursor, selected}: { selected?:SelectionHandler; cursor?(position:string):void; name:string; text:string; children:React.ReactNode | ((pending:boolean)=>React.ReactNode); top:number }) {
  const parent = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const language = extensions[name.toLowerCase().split('.').pop()!];
  const enhanced = !!language || text.includes('\n', 1024);
  useEffect(() => {
    if (!enhanced) return;
    let disposed = false;
    let view: import('codemirror').EditorView | undefined;
    async function load() {
      const [{ EditorView, basicSetup }, { EditorState }, syntax, colors] = await Promise.all([
        import('codemirror'), import('@codemirror/state'), language ? languages[language as keyof typeof languages]() : [], highlighting(),
      ]);
      if (disposed || !parent.current) return;
      view = new EditorView({ parent:parent.current, doc:text, extensions:[basicSetup, syntax, colors,
        EditorState.readOnly.of(true), EditorView.editable.of(false),
        EditorView.updateListener.of(({selectionSet,state}) => {
          if (!selectionSet) return;
          reportSelection(state, selected);
          if (!cursor) return;
          const offset = state.selection.main.head, line = state.doc.lineAt(offset);
          cursor(line.number + ':' + (offset - line.from + 1));
        }),
        EditorView.contentAttributes.of({ 'aria-label':name, 'aria-readonly':'true', tabindex:'0' }),
      ] });
      setReady(true);
      const current = view;
      requestAnimationFrame(() => { if (!disposed) current.scrollDOM.scrollTop = top; });
    }
    void load().catch(() => { if (!disposed) { setReady(false); setFailed(true); } });
    return () => { disposed = true; view?.destroy(); };
  }, [enhanced,language,name,text,cursor]);
  return <><div ref={parent} className="preview-source" hidden={!ready}/>{!ready && (typeof children === 'function' ? children(enhanced && !failed) : children)}</>;
}

export function Editor({ name, label, value, baseline, change, pending, renderImage, selected }: {
  selected?:SelectionHandler;
  name: string; label: string; value: string; baseline: string; change(text:string):void; pending:boolean;
  renderImage(path:string, alt:string):React.ReactNode;
}) {
  const zh = useLocale() === 'zh-CN';
  const parent = useRef<HTMLDivElement>(null);
  const onChange = useRef(change);
  onChange.current = change;
  const latest = useRef(value);
  latest.current = value;
  const suffix = name.toLowerCase().split('.').pop()!;
  const key = 'files.language.' + suffix;
  const [language, setLanguage] = useState(() => {
    const fallback = extensions[suffix] ?? 'text';
    try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
  });
  const [diff, setDiff] = useState(false);
  const [split, setSplit] = useState(false);
  const [wide, setWide] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let view: import('codemirror').EditorView | undefined;
    async function start() {
      const [{EditorView, basicSetup}, syntax, merge, colors] = await Promise.all([
        import('codemirror'), Object.hasOwn(languages, language) ? languages[language as keyof typeof languages]() : [],
        diff ? import('@codemirror/merge') : null, highlighting(),
      ]);
      if (disposed || !parent.current) return;
      view = new EditorView({parent:parent.current, doc:latest.current, extensions:[basicSetup, syntax, colors,
        EditorView.contentAttributes.of({'aria-label':label}), EditorView.lineWrapping,
        merge ? merge.unifiedMergeView({original:baseline, mergeControls:false}) : [],
        EditorView.updateListener.of(update => {
          if (update.selectionSet || update.docChanged) reportSelection(update.state, selected);
          if (update.docChanged) onChange.current(update.state.doc.sliceString(0, undefined, baseline.includes('\r\n') ? '\r\n' : '\n'));
        }),
      ]});
    }
    void start().catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; view?.destroy(); };
  }, [language, diff, label, baseline]);
  if (failed) return <Textarea label={label} value={value} readOnly={pending} rows={16} onChange={e=>change(e.target.value)}/>;
  const buffer = <div inert={pending} ref={parent}/>;
  if (selected) return <>
    <div className="files-edit" hidden={split}>{buffer}</div>
    {split && <FileMarkdown wide={wide} content={value} renderImage={renderImage}/>}
    <footer className="preview-status">
      {split && <ReadingWidth wide={wide} toggle={()=>setWide(!wide)}/>}
      <span>{value!==baseline ? (zh?'未保存':'Unsaved') : (zh?'未修改':'Unchanged')}</span>
      {language === 'markdown' && <Button type="button" size="xs" variant="ghost" onClick={()=>setSplit(!split)}>{split ? (zh?'源码':'Source') : (zh?'文档预览':'Preview')}</Button>}
      {!split && <Button type="button" size="xs" variant="ghost" aria-pressed={diff} onClick={()=>setDiff(!diff)}>{zh?'对比修改':'Diff'}</Button>}
      <span>{language}</span><span>UTF-8</span>
    </footer>
  </>;
  return <Stack>
    <Stack row>
      <Select label={zh?'语言':'Language'} value={language} options={['text', ...Object.keys(languages)].map(value=>({value,label:value}))}
        onChange={v=>{setLanguage(v); try { localStorage.setItem(key,v); } catch {}}} />
      <Button type="button" variant="outline" aria-pressed={diff} onClick={()=>setDiff(!diff)}>{zh?'对比修改':'Diff'}</Button>
      {language === 'markdown' && <Button type="button" variant="outline" aria-pressed={split} onClick={()=>setSplit(!split)}>{zh?'分屏预览':'Split preview'}</Button>}
    </Stack>
    <div className="files-edit">{buffer}{split && language === 'markdown' && <FileMarkdown content={value} renderImage={renderImage}/>}</div>
  </Stack>;
}
