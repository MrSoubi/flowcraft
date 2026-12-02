import { useEffect, useRef, useState, type ReactNode } from 'react';
import { exportImage, openDiagram, saveDiagram } from '../fileio';
import { useApp } from '../store';
import { confirmDiscard, useUi, type Theme } from '../ui';
import { Icon } from './Icons';

const SPEEDS = [1, 2, 4, 8, 12, 20];

/** A toolbar button that opens a panel below it; closes on outside click, Escape, or when `close()` is called. */
function Popover({
  label,
  title,
  className,
  align = 'left',
  children,
}: {
  label: ReactNode;
  title: string;
  className?: string;
  align?: 'left' | 'right';
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Escape closes the panel only: it must not also reset the run
      e.stopPropagation();
      setOpen(false);
      root.current?.querySelector<HTMLElement>('button')?.focus();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  return (
    <div className="popover" ref={root}>
      <button className={className} onClick={() => setOpen(!open)} title={title} aria-haspopup="true" aria-expanded={open}>
        {label}
      </button>
      {open && <div className={`popover-panel ${align}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

function MenuItem({ label, shortcut, onClick }: { label: string; shortcut?: string; onClick: () => void }) {
  return (
    <button className="menu-item" role="menuitem" onClick={onClick}>
      <span>{label}</span>
      {shortcut && <span className="shortcut">{shortcut}</span>}
    </button>
  );
}

const THEMES: [Theme, string][] = [
  ['system', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

function ThemeRow() {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  return (
    <div className="menu-row" role="group" aria-label="Theme">
      <span>Theme</span>
      <div className="seg small">
        {THEMES.map(([t, label]) => (
          <button key={t} className={t === theme ? 'on' : ''} aria-pressed={t === theme} onClick={() => setTheme(t)} title={t === 'system' ? 'Follow the system setting' : undefined}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function FileMenu() {
  const filePath = useApp((s) => s.filePath);
  const dirty = useApp((s) => s.dirty);
  const fileName = filePath ? filePath.split(/[\\/]/).pop() : 'Untitled';
  const newDoc = async () => {
    const s = useApp.getState();
    if (!s.dirty || (await confirmDiscard())) s.newDoc();
  };
  return (
    <Popover
      className="ghost file-button"
      title={filePath ? `${filePath}${dirty ? ' (unsaved changes)' : ''}` : 'File'}
      label={
        <>
          <Icon name="menu" />
          <span className="file-name">{fileName}</span>
          {dirty && <span className="dirty-dot" aria-label="Unsaved changes" />}
        </>
      }
    >
      {(close) => {
        const run = (fn: () => unknown) => () => {
          close();
          fn();
        };
        return (
          <div className="menu-list" role="menu">
            <MenuItem label="New" onClick={run(newDoc)} />
            <MenuItem label="Open…" shortcut="Ctrl+O" onClick={run(() => openDiagram())} />
            <MenuItem label="Save" shortcut="Ctrl+S" onClick={run(() => saveDiagram())} />
            <MenuItem label="Save as…" shortcut="Ctrl+Shift+S" onClick={run(() => saveDiagram(true))} />
            <div className="menu-sep" />
            <MenuItem label="Export as PNG" onClick={run(() => exportImage('png'))} />
            <MenuItem label="Export as SVG" onClick={run(() => exportImage('svg'))} />
            <div className="menu-sep" />
            <ThemeRow />
            <MenuItem label="Keyboard shortcuts" shortcut="?" onClick={run(() => useUi.getState().setShortcutsOpen(true))} />
          </div>
        );
      }}
    </Popover>
  );
}

function Transport() {
  const s = useApp();
  const turn = s.settings.timeMode === 'turn';
  const step = s.view?.step ?? 0;
  const ended = s.view?.ended;
  const sps = s.settings.stepsPerSecond;

  // play loop
  useEffect(() => {
    if (!s.playing) return;
    const id = setInterval(() => useApp.getState().stepSim(), 1000 / Math.max(0.5, sps));
    return () => clearInterval(id);
  }, [s.playing, sps]);

  const speeds = SPEEDS.includes(sps) ? SPEEDS : [...SPEEDS, sps].sort((a, b) => a - b);
  return (
    <div className="transport" role="group" aria-label="Simulation">
      <button className="ghost icon-btn" onClick={s.resetSim} disabled={!s.sim} title="Reset the run (Esc)" aria-label="Reset">
        <Icon name="reset" />
      </button>
      {turn ? (
        <button className="primary play" onClick={s.stepSim} disabled={!!ended} title="End turn (Enter)">
          End turn{s.settings.actionsPerTurn > 0 ? ` ${s.actionsUsed}/${s.settings.actionsPerTurn}` : ''}
        </button>
      ) : (
        <>
          <button className="primary play" onClick={() => s.setPlaying(!s.playing)} disabled={!!ended} title="Play / pause (Space)">
            <Icon name={s.playing ? 'pause' : 'play'} size={14} />
            {s.playing ? 'Pause' : 'Play'}
          </button>
          <button className="ghost icon-btn" onClick={s.stepSim} disabled={!!ended || s.playing} title="Advance one step (Enter)" aria-label="Step">
            <Icon name="step" />
          </button>
        </>
      )}
      <span className={`step-counter ${ended ? 'ended' : ''}`} title={ended ? `Run ended: ${ended.label}` : undefined}>
        {turn ? 'Turn' : 'Step'} {step}
      </span>
      {!turn && (
        <select className="speed" value={sps} onChange={(e) => s.setSettings({ stepsPerSecond: +e.target.value })} title="Speed: steps per second" aria-label="Steps per second">
          {speeds.map((v) => (
            <option key={v} value={v}>
              {v}/s
            </option>
          ))}
        </select>
      )}
      <button
        className={`ghost icon-btn ${s.autoPlay ? 'on' : ''}`}
        onClick={() => s.setAutoPlay(!s.autoPlay)}
        title={`Auto-play ${s.autoPlay ? 'on' : 'off'}: a simulated player clicks interactive nodes using their auto-play chance`}
        aria-label="Auto-play"
        aria-pressed={s.autoPlay}
      >
        <Icon name="auto" />
      </button>
    </div>
  );
}

function BatchButton() {
  const running = useApp((s) => s.batchRunning);
  const progress = useApp((s) => s.batchProgress);
  const runs = useApp((s) => s.batchRuns);
  const setRuns = useApp((s) => s.setBatchRuns);
  const startBatch = useApp((s) => s.startBatch);
  // keep what is being typed, so the field can be cleared and retyped
  const [text, setText] = useState<string | null>(null);

  if (running)
    return (
      <button onClick={startBatch} title="Stop the batch run">
        Stop {progress}/{runs}
      </button>
    );
  return (
    <Popover
      align="right"
      title="Simulate many runs with the simulated player"
      label={
        <>
          <Icon name="batch" />
          Batch run
          <Icon name="chevron" size={12} />
        </>
      }
    >
      {(close) => (
        <form
          className="batch-form"
          onSubmit={(e) => {
            e.preventDefault();
            close();
            startBatch();
          }}
        >
          <label>
            <span className="field-label">Runs</span>
            <input
              type="number"
              autoFocus
              value={text ?? runs}
              min={1}
              onChange={(e) => {
                setText(e.target.value);
                const v = parseInt(e.target.value, 10);
                if (v >= 1) setRuns(v);
              }}
              onBlur={() => setText(null)}
            />
          </label>
          <button type="submit" className="primary">
            Run {runs.toLocaleString()} simulation{runs > 1 ? 's' : ''}
          </button>
        </form>
      )}
    </Popover>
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

export function Toolbar() {
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);
  const canUndo = useApp((s) => s.past.length > 0);
  const canRedo = useApp((s) => s.future.length > 0);
  const errors = useApp((s) => s.errors);
  const errorCount = Object.keys(errors).length;
  const settingsOpen = useUi((s) => s.settingsOpen);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);

  return (
    <header className="toolbar">
      <div className="zone left">
        <FileMenu />
        <button className="ghost icon-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Icon name="undo" />
        </button>
        <button className="ghost icon-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)" aria-label="Redo">
          <Icon name="redo" />
        </button>
      </div>

      <Transport />

      <div className="zone right">
        <AgentBadge />
        {errorCount > 0 && (
          <span className="errors" title={Object.values(errors).join('\n')} aria-label={`${errorCount} label error${errorCount > 1 ? 's' : ''}`}>
            <Icon name="alert" /> {errorCount}
          </span>
        )}
        <BatchButton />
        <button
          className={`ghost icon-btn ${settingsOpen ? 'on' : ''}`}
          onClick={() => setSettingsOpen(!settingsOpen)}
          title="Diagram settings: steps, seed, time mode, variables, colors"
          aria-label="Diagram settings"
          aria-pressed={settingsOpen}
        >
          <Icon name="settings" />
        </button>
      </div>
    </header>
  );
}
