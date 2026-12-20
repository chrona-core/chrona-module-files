import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ModuleHostProvider } from 'chrona-file-viewer-test-host';
import Preview from '../preview';

const props = JSON.parse(new URLSearchParams(location.search).get('selection') ?? '{}');
const unexpectedHostCall = () => { throw new Error('The preview must use the Web file-preview endpoint.'); };

function Fixture() {
  const [open, setOpen] = useState(true);
  const closeModal = () => setOpen(false);
  return <>
    <button onClick={closeModal}>Close fixture preview</button>
    {open && <ModuleHostProvider value={{ module: 'files', moduleId: 'fixture-file-viewer', id: 'preview',
      hash: 'fixture-hash', revision: 'fixture-revision', props, closeModal,
      call: unexpectedHostCall, contentUrl: unexpectedHostCall, navigate: unexpectedHostCall }}><Preview /></ModuleHostProvider>}
  </>;
}

createRoot(document.getElementById('root')!).render(<Fixture />);
