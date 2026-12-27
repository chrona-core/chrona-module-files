import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ModuleHostProvider } from 'chrona-file-viewer-test-host';
import Preview from '../preview';
import FilesPage from '../page-ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const client = new QueryClient();

const props = JSON.parse(new URLSearchParams(location.search).get('selection') ?? '{}');
const unexpectedHostCall = () => { throw new Error('The preview must use the Web file-preview endpoint.'); };

function Fixture() {
  const [open, setOpen] = useState(true);
  const [draft, changeDraft] = useState<React.ComponentProps<typeof Preview>['initialDraft']>();
  const [result, setResult] = useState('');
  const closeModal = () => setOpen(false);
  if (props.library) return <QueryClientProvider client={client}>
    <ModuleHostProvider value={{module:'files',moduleId:'fixture-files',id:'main',props:{},
      route:{segments:[],query:new URLSearchParams({file:props.path}),navigate:unexpectedHostCall},
      call:async (tool:string)=>tool==='list'?{entries:[]} : tool==='read'?{mime:/\.pdf$/i.test(props.path)?'application/pdf':'application/octet-stream'}:unexpectedHostCall(),
      fileUrl:()=>'/library.pdf'}}><FilesPage/></ModuleHostProvider>
  </QueryClientProvider>;
  return <>
    <button onClick={closeModal}>Close fixture preview</button>
    <button onClick={() => setOpen(true)}>Open fixture preview</button>
    <output>{result}</output>
    {open && <ModuleHostProvider value={{ module: 'files', moduleId: 'fixture-file-viewer', id: 'preview',
      hash: 'fixture-hash', revision: 'fixture-revision', props, closeModal,
      call: unexpectedHostCall, contentUrl: unexpectedHostCall, navigate: unexpectedHostCall }}><Preview initialDraft={draft} changeDraft={changeDraft} quote={setResult}
        saveText={props.scope ? async (text, revision) => setResult(JSON.stringify({text, revision})) : undefined} scope={props.scope} source={props.scope ? props : undefined} /></ModuleHostProvider>}
  </>;
}

createRoot(document.getElementById('root')!).render(<Fixture />);
