import { Button, Markdown, useLocale } from '@chrona/web-ui';

export function ReadingWidth({wide, toggle}:{wide:boolean; toggle():void}) {
  const zh = useLocale() === 'zh-CN';
  return <Button size="sm" variant="outline" aria-pressed={wide} onClick={toggle}>
    {wide ? (zh?'舒适版':'Comfortable') : (zh?'宽版':'Wide')}
  </Button>;
}

export function FileMarkdown({wide, onLinkClick, ...props}:React.ComponentProps<typeof Markdown> & {wide?:boolean}) {
  return <div className="preview-document" data-wide={wide}>
    <Markdown {...props} variant="file" onLinkClick={(href,event)=>{
      if (!href.startsWith('#')) return onLinkClick ? onLinkClick(href,event) : !/^https?:\/\//i.test(href);
      // Keep fragment navigation local, even with two copies of a file open.
      let target;
      try { target = decodeURIComponent(href.slice(1)).toLowerCase(); } catch { return true; }
      const headings = event.currentTarget.closest('.preview-document')!.querySelectorAll('h1,h2,h3,h4,h5,h6');
      const used = new Set<string>();
      for (const heading of headings) {
        const base = (heading.textContent ?? '').trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu,'').replace(/\s+/g,'-');
        let slug = base;
        for (let i=1; used.has(slug); i++) slug = base+'-'+i;
        used.add(slug);
        if (slug === target) { heading.scrollIntoView({block:'start'}); break; }
      }
      return true;
    }}/>
  </div>;
}
