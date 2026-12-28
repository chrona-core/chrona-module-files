import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ModuleHostProvider } from 'chrona-file-viewer-test-host';
import Preview from '../preview';
import { Markdown } from '@chrona/web-ui';
import FilesPage from '../page-ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const client = new QueryClient();

const props = JSON.parse(new URLSearchParams(location.search).get('selection') ?? '{}');
const unexpectedHostCall = () => { throw new Error('The preview must use the Web file-preview endpoint.'); };

function Fixture() {
  const [file, setFile] = useState(props);
  const [draft, changeDraft] = useState<React.ComponentProps<typeof Preview>['initialDraft']>();
  const [result, setResult] = useState('');
  const closeModal = () => setFile(null);
  const [query, setQuery] = useState(()=>new URLSearchParams(props.main ?? {file:props.path}));
  if (props.chat) return <Markdown content="# Chat"/>;
  if (props.library || props.main) return <QueryClientProvider client={client}>
    <ModuleHostProvider value={{module:'files',moduleId:'fixture-files',id:'main',props:{},
      route:{segments:[],query,navigate:(_:string[],next:{query:URLSearchParams})=>setQuery(next.query)},
      call:async (tool:string)=>tool==='read' && props.library ? (/\.md$/i.test(props.path) ? {content:'# Archive',mime:'text/markdown'} : {mime:/\.pdf$/i.test(props.path)?'application/pdf':'application/octet-stream'}) : unexpectedHostCall(),
      fileUrl:()=>'/library.pdf'}}><FilesPage/></ModuleHostProvider>
  </QueryClientProvider>;
  return <>
    <button onClick={closeModal}>Close fixture preview</button>
    <button onClick={() => setFile({...props})}>Open fixture preview</button>
    <output>{result}</output>
    {file && <ModuleHostProvider value={{ module: 'files', moduleId: 'fixture-file-viewer', id: 'preview',
      hash: 'fixture-hash', revision: 'fixture-revision', props, closeModal,
      call: unexpectedHostCall, contentUrl: unexpectedHostCall, navigate: unexpectedHostCall }}><Preview initialDraft={draft} changeDraft={changeDraft} quote={setResult}
        saveText={props.scope ? async (text, revision) => setResult(JSON.stringify({text, revision})) : undefined} scope={props.scope} source={file} /></ModuleHostProvider>}
  </>;
}

createRoot(document.getElementById('root')!).render(<Fixture />);
