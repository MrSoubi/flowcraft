import { ReactFlowProvider } from '@xyflow/react';
import { useEffect } from 'react';
import { startLiveBridge } from './api/live';
import { BottomPanel } from './components/Charts';
import { Canvas } from './components/Canvas';
import { DialogHost } from './components/Dialogs';
import { Inspector } from './components/Inspector';
import { Palette } from './components/Palette';
import { Toolbar } from './components/Toolbar';
import { isTauri, restoreAutosave, startAutosave } from './fileio';
import { useApp } from './store';
import { BUILTIN_TEMPLATES } from './templates';

let booted = false;

export function App() {
  useEffect(() => {
    if (booted) return;
    booted = true;
    if (!restoreAutosave()) {
      const t = BUILTIN_TEMPLATES[1];
      useApp.getState().insertFragment(t.nodes, t.edges, { x: 0, y: 0 });
      useApp.setState((s) => ({ dirty: false, past: [], nodes: s.nodes.map((n) => ({ ...n, selected: false })) }));
      setTimeout(() => useApp.setState({ dirty: false }), 300);
    }
    startAutosave();
    startLiveBridge().catch((e) => console.error('Agent bridge failed', e));
    const warn = (e: BeforeUnloadEvent) => {
      if (useApp.getState().dirty && !isTauri()) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
  }, []);

  const filePath = useApp((s) => s.filePath);
  const dirty = useApp((s) => s.dirty);
  useEffect(() => {
    const name = filePath ? filePath.split(/[\\/]/).pop() : 'Untitled';
    document.title = `${name}${dirty ? ' •' : ''} — Flowcraft`;
    if (isTauri())
      import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().setTitle(document.title)).catch(() => {});
  }, [filePath, dirty]);

  return (
    <ReactFlowProvider>
      <div className="app">
        <Toolbar />
        <div className="main">
          <Palette />
          <div className="center">
            <Canvas />
            <BottomPanel />
          </div>
          <Inspector />
        </div>
        <DialogHost />
      </div>
    </ReactFlowProvider>
  );
}
