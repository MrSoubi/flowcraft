import { useEffect, useRef, useState } from 'react';
import { exportImage, openDiagram, saveDiagram } from '../fileio';
import { useApp } from '../store';
import { confirmDiscard } from '../ui';

export function Toolbar() {
  const s = useApp();
  const turn = s.settings.timeMode === 'turn';
  const step = s.view?.step ?? 0;
  const ended = s.view?.ended;
  const errorCount = Object.keys(s.errors).length;

  // play loop
  useEffect(() => {
    if (!s.playing) return;
    const id = setInterval(() => useApp.getState().stepSim(), 1000 / Math.max(0.5, s.settings.stepsPerSecond));
    return () => clearInterval(id);
  }, [s.playing, s.settings.stepsPerSecond]);

  // batch runs: keep what is being typed, so the field can be cleared and retyped
  const [runsText, setRunsText] = useState<string | null>(null);

  // export menu: close on outside click or Escape
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const m = menu.current;
      if (!m?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !m.contains(e.target as Node)) m.open = false;
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close, true);
    };
  }, []);
  const exportAs = (kind: 'png' | 'svg') => {
    if (menu.current) menu.current.open = false;
    exportImage(kind);
  };

  const fileName = s.filePath ? s.filePath.split(/[\\/]/).pop() : 'Untitled';

  return (
    <header className="toolbar">
      <div className="brand">Flowcraft</div>
      <div className="group">
        <button onClick={async () => (!s.dirty || (await confirmDiscard())) && s.newDoc()} title="New">
          New
        </button>
        <button onClick={() => openDiagram()} title="Open (Ctrl+O)">
          Open
        </button>
        <button onClick={() => saveDiagram()} title="Save (Ctrl+S)">
          Save
        </button>
        <button onClick={() => saveDiagram(true)} title="Save as (Ctrl+Shift+S)">
          Save as
        </button>
        <details className="menu" ref={menu}>
          <summary>Export</summary>
          <div className="menu-items">
            <button onClick={() => exportAs('png')}>Diagram as PNG</button>
            <button onClick={() => exportAs('svg')}>Diagram as SVG</button>
          </div>
        </details>
      </div>
      <div className="group">
        <button onClick={s.undo} disabled={!s.past.length} title="Undo (Ctrl+Z)">
          ↶
        </button>
        <button onClick={s.redo} disabled={!s.future.length} title="Redo (Ctrl+Y)">
          ↷
        </button>
      </div>
      <div className="group seg" title="Connection type for new connections (R / S)">
        <button className={s.connectKind === 'resource' ? 'on' : ''} onClick={() => s.setConnectKind('resource')}>
          ⟶ Resource
        </button>
        <button className={s.connectKind === 'state' ? 'on' : ''} onClick={() => s.setConnectKind('state')}>
          ⇢ State
        </button>
      </div>

      <div className="group sim">
        {!turn ? (
          <>
            <button className="primary" onClick={() => s.setPlaying(!s.playing)} disabled={!!ended} title="Play / pause (Space)">
              {s.playing ? '❚❚ Pause' : '▶ Play'}
            </button>
            <button onClick={s.stepSim} disabled={!!ended || s.playing} title="Step (Enter)">
              Step
            </button>
          </>
        ) : (
          <button className="primary" onClick={s.stepSim} disabled={!!ended} title="End turn (Enter)">
            End turn{s.settings.actionsPerTurn > 0 ? ` (${s.actionsUsed}/${s.settings.actionsPerTurn})` : ''}
          </button>
        )}
        <button onClick={s.resetSim} disabled={!s.sim} title="Reset (Esc)">
          Reset
        </button>
        {!turn && (
          <label className="speed" title="Steps per second">
            <input
              type="range"
              min={1}
              max={20}
              value={s.settings.stepsPerSecond}
              onChange={(e) => s.setSettings({ stepsPerSecond: +e.target.value })}
            />
            <span>{s.settings.stepsPerSecond}/s</span>
          </label>
        )}
        <label className="check" title="A simulated player clicks interactive nodes using their auto-play chance">
          <input type="checkbox" checked={s.autoPlay} onChange={(e) => s.setAutoPlay(e.target.checked)} /> Auto-play
        </label>
        <span className={`step-counter ${ended ? 'ended' : ''}`} title={ended ? `Run ended: ${ended.label}` : undefined}>
          {turn ? 'Turn' : 'Step'} {step}
        </span>
      </div>

      <div className="group batch">
        <input
          type="number"
          className="runs"
          value={runsText ?? s.batchRuns}
          min={1}
          onChange={(e) => {
            setRunsText(e.target.value);
            const v = parseInt(e.target.value, 10);
            if (v >= 1) s.setBatchRuns(v);
          }}
          onBlur={() => setRunsText(null)}
          title="Number of runs"
        />
        <button onClick={s.startBatch} title="Simulate many runs with the simulated player">
          {s.batchRunning ? `Stop (${s.batchProgress}/${s.batchRuns})` : 'Batch run'}
        </button>
      </div>

      <div className="spacer" />
      <AgentBadge />
      {errorCount > 0 && (
        <span className="errors" title={Object.values(s.errors).join('\n')}>
          ⚠ {errorCount} label error{errorCount > 1 ? 's' : ''}
        </span>
      )}
      <span className="file" title={s.filePath ?? ''}>
        {fileName}
        {s.dirty ? ' •' : ''}
      </span>
    </header>
  );
}

function AgentBadge() {
  const a = useApp((s) => s.agentActivity);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!a) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [a]);
  if (!a) return null;
  const age = (now - a.at) / 1000;
  const active = age < 4;
  return (
    <span className={`agent-badge ${active ? 'active' : ''} ${a.error ? 'error' : ''}`} title={a.error ?? `Last agent action ${Math.round(age)}s ago`}>
      <span className="dot" /> Agent: {a.method.replace(/_/g, ' ')}
    </span>
  );
}
