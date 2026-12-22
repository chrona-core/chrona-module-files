import { useEffect, useRef, useState } from 'react';
import { Button, Markdown, Select, Stack, Textarea, useLocale } from '@chrona/web-ui';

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
const extensions: Record<string, string> = {md:'markdown',markdown:'markdown',mdx:'markdown',jsx:'javascript',js:'javascript',ts:'typescript',tsx:'typescript',json:'json'};

export function ReadOnlySource({name, text, children, top}: { name:string; text:string; children:React.ReactNode; top:number }) {
  const parent = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const language = extensions[name.toLowerCase().split('.').pop()!];
  useEffect(() => {
    if (!language && !text.includes('\n', 1024)) return;
    let disposed = false;
    let view: import('codemirror').EditorView | undefined;
    async function load() {
      const [{ EditorView, basicSetup }, { EditorState }, syntax, colors] = await Promise.all([
        import('codemirror'), import('@codemirror/state'), language ? languages[language as keyof typeof languages]() : [], highlighting(),
      ]);
      if (disposed || !parent.current) return;
      view = new EditorView({ parent:parent.current, doc:text, extensions:[basicSetup, syntax, colors,
        EditorState.readOnly.of(true), EditorView.editable.of(false),
        EditorView.contentAttributes.of({ 'aria-label':name, 'aria-readonly':'true', tabindex:'0' }),
      ] });
      setReady(true);
      const current = view;
      requestAnimationFrame(() => { if (!disposed) current.scrollDOM.scrollTop = top; });
    }
    void load().catch(() => { if (!disposed) setReady(false); });
    return () => { disposed = true; view?.destroy(); };
  }, [language,name,text]);
  return <><div ref={parent} className="preview-source" hidden={!ready}/>{!ready && children}</>;
}

export function Editor({ name, label, value, baseline, change, pending, renderImage }: {
  name: string; label: string; value: string; baseline: string; change(text:string):void; pending:boolean;
  renderImage(path:string, alt:string):React.ReactNode;
}) {
  const zh = useLocale() === 'zh-CN';
  const parent = useRef<HTMLDivElement>(null);
  const latest = useRef(value);
  latest.current = value;
  const suffix = name.toLowerCase().split('.').pop()!;
  const key = 'files.language.' + suffix;
  const [language, setLanguage] = useState(() => localStorage.getItem(key) ?? extensions[suffix] ?? 'text');
  const [diff, setDiff] = useState(false);
  const [split, setSplit] = useState(false);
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
          if (update.docChanged) change(update.state.doc.sliceString(0, undefined, baseline.includes('\r\n') ? '\r\n' : '\n'));
        }),
      ]});
    }
    void start().catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; view?.destroy(); };
  }, [language, diff, label, baseline, change]);
  if (failed) return <Textarea label={label} value={value} readOnly={pending} rows={16} onChange={e=>change(e.target.value)}/>;
  return <Stack>
    <Stack row>
      <Select label={zh?'语言':'Language'} value={language} options={['text', ...Object.keys(languages)].map(value=>({value,label:value}))}
        onChange={v=>{setLanguage(v); localStorage.setItem(key,v);}} />
      <Button type="button" variant="outline" aria-pressed={diff} onClick={()=>setDiff(!diff)}>{zh?'对比修改':'Diff'}</Button>
      {language === 'markdown' && <Button type="button" variant="outline" aria-pressed={split} onClick={()=>setSplit(!split)}>{zh?'分屏预览':'Split preview'}</Button>}
    </Stack>
    <div className="files-edit"><div inert={pending} ref={parent}/>{split && language === 'markdown' && <Markdown content={value} renderImage={renderImage}/>}</div>
  </Stack>;
}
