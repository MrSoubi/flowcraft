import { useApp } from '../store';

/** Says, on the canvas, that a run is in progress (or why it stopped) and how to get back to editing. */
export function RunBar() {
  const view = useApp((s) => s.view);
  const playing = useApp((s) => s.playing);
  const turn = useApp((s) => s.settings.timeMode === 'turn');
  const resetSim = useApp((s) => s.resetSim);
  if (!view) return null;
  const unit = turn ? 'turn' : 'step';
  const ended = view.ended;
  return (
    <div className={`run-bar ${ended ? 'ended' : ''}`} role="status">
      <span className={`run-dot ${playing ? 'playing' : ''}`} />
      {ended ? (
        <span>
          <strong>Run ended</strong> at {unit} {ended.step}
          {ended.nodeId ? <> · reached “{ended.label}”</> : <> · {unit} limit reached</>}
        </span>
      ) : (
        <span>
          <strong>{playing ? 'Running' : 'Paused'}</strong> · {unit} {view.step}
          <span className="muted"> · editing the diagram ends the run</span>
        </span>
      )}
      <button onClick={resetSim} title="Reset the run and go back to editing (Esc)">
        {ended ? 'Reset' : 'Stop and edit'}
      </button>
    </div>
  );
}
