import { useEffect, useState } from 'react';
import { identOf, type EdgeData, type NodeData } from '../engine/types';
import { useApp, type AlignMode, type FEdge, type FNode } from '../store';
import { Icon, type IconName } from './Icons';
import { useUi } from '../ui';

function Field({ label, hint, children, group }: { label: string; hint?: React.ReactNode; children: React.ReactNode; group?: boolean }) {
  // a group holds several controls: a <label> would forward clicks on its text to the first one
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className="field" role={group ? 'group' : undefined} aria-label={group ? label : undefined}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </Tag>
  );
}

/** Two or three mutually exclusive options, all visible at once. */
function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg fill">
      {options.map(([v, l]) => (
        <button key={v} type="button" className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Num({ value, onChange, min, max, step }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="number"
      value={text ?? String(value)}
      min={min}
      max={max}
      step={step}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) onChange(v);
      }}
      onBlur={() => setText(null)}
    />
  );
}

function Select<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

function ColorSelect({ value, onChange, allowAny }: { value: string; onChange: (v: string) => void; allowAny?: boolean }) {
  const colors = useApp((s) => s.colors);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {allowAny && <option value="">any</option>}
      {colors.map((c) => (
        <option key={c.name} value={c.name}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

const KIND_INFO: Record<string, string> = {
  pool: 'Stores resources.',
  source: 'Produces resources along its outputs.',
  drain: 'Destroys resources it pulls.',
  converter: 'Collects every input amount, then produces its outputs.',
  trader: 'Pulls all inputs at once and routes each unit to the output of the same color.',
  gate: 'Routes arriving resources to its outputs by weight (deterministic) or probability (random).',
  register: 'A computed value usable in formulas. Interactive: a value the player sets.',
  delay: 'Holds each arriving batch for N steps.',
  queue: 'Releases one unit at a time, every N steps.',
  end: 'Ends the run when all its activators are true, or when triggered.',
  note: 'Free text on the canvas.',
  group: 'A frame: moving it moves everything inside.',
};

function NodeInspector({ node }: { node: FNode }) {
  const update = useApp((s) => s.updateNode);
  const err = useApp((s) => s.errors[node.id]);
  const d = node.data;
  const set = (p: Partial<NodeData>) => update(node.id, p);
  const k = d.kind;
  const flowing = ['pool', 'source', 'drain', 'converter', 'trader', 'gate', 'delay', 'queue', 'end'].includes(k);
  const ident = identOf(d.label);
  const duplicate = useApp((s) => !!ident && node.type === 'mach' && s.nodes.some((n) => n.id !== node.id && n.type === 'mach' && identOf(n.data.label) === ident));
  return (
    <>
      <h3>{k === 'group' ? 'Group' : k[0].toUpperCase() + k.slice(1)}</h3>
      <p className="muted small">{KIND_INFO[k]}</p>
      {k === 'note' ? (
        <Field label="Text">
          <textarea rows={5} value={d.text ?? ''} onChange={(e) => set({ text: e.target.value })} />
        </Field>
      ) : (
        <Field label="Label" hint={
            duplicate ? (
              <span className="danger">Another node is also named <code>{ident}</code>: formulas use the first one.</span>
            ) : ident && k !== 'group' ? (
              <>Referenced in formulas as <code>{ident}</code></>
            ) : undefined
          }
        >
          <input value={d.label} onChange={(e) => set({ label: e.target.value })} />
        </Field>
      )}
      {(flowing || k === 'register') && k !== 'end' && (
        <Field label="Activation">
          <Select
            value={d.activation}
            onChange={(v) => set({ activation: v })}
            options={
              k === 'register'
                ? [
                    ['passive', 'Computed (formula)'],
                    ['interactive', 'Interactive (player-set)'],
                  ]
                : [
                    ['passive', 'Passive'],
                    ['automatic', 'Automatic (every step)'],
                    ['interactive', 'Interactive (click)'],
                    ['onstart', 'On start'],
                  ]
            }
          />
        </Field>
      )}
      {k === 'end' && (
        <Field label="Activation" hint="Ends when all activators are true, or when triggered / clicked.">
          <Select
            value={d.activation === 'interactive' ? 'interactive' : 'passive'}
            onChange={(v) => set({ activation: v })}
            options={[
              ['passive', 'By condition / trigger'],
              ['interactive', 'Interactive (click to end)'],
            ]}
          />
        </Field>
      )}
      {k === 'pool' && (
        <Field label="Mode" group hint={d.mode === 'push' ? 'Sends resources along its outputs.' : 'Takes resources from its inputs.'}>
          <Segmented value={d.mode} onChange={(v) => set({ mode: v })} options={[['pull', 'Pull'], ['push', 'Push']]} />
        </Field>
      )}
      {['pool', 'drain', 'converter', 'gate', 'source', 'delay', 'queue'].includes(k) && (
        <Field label="Distribution" group hint={d.distribution === 'all' ? 'Moves nothing unless every amount fits.' : 'Moves as much as possible.'}>
          <Segmented value={d.distribution} onChange={(v) => set({ distribution: v })} options={[['any', 'As much as possible'], ['all', 'All or nothing']]} />
        </Field>
      )}
      {['pool', 'source', 'converter', 'group'].includes(k) && (
        <Field label={k === 'pool' ? 'Color (starting resources)' : k === 'group' ? 'Color' : 'Produces color'}>
          <ColorSelect value={d.color} onChange={(v) => set({ color: v })} />
        </Field>
      )}
      {k === 'pool' && (
        <div className="row">
          <Field label="Start">
            <Num value={d.initial} min={0} onChange={(v) => set({ initial: Math.max(0, Math.floor(v)) })} />
          </Field>
          <Field label="Capacity" group>
            {d.capacity >= 0 ? (
              <div className="row tight">
                <Num value={d.capacity} min={0} onChange={(v) => set({ capacity: Math.max(0, Math.floor(v)) })} />
                <button className="icon" title="Remove the limit" aria-label="Remove the capacity limit" onClick={() => set({ capacity: -1 })}>
                  ×
                </button>
              </div>
            ) : (
              <button className="unlimited" onClick={() => set({ capacity: Math.max(10, d.initial) })} title="Set a maximum this pool can hold">
                Unlimited
              </button>
            )}
          </Field>
        </div>
      )}
      {k === 'gate' && (
        <Field label="Gate type" group hint={d.gateType === 'random' ? 'Output labels are probabilities (30%) or weights.' : 'Output labels are weights; distributes in proportion.'}>
          <Segmented value={d.gateType} onChange={(v) => set({ gateType: v })} options={[['deterministic', 'Deterministic'], ['random', 'Random']]} />
        </Field>
      )}
      {k === 'register' && d.activation !== 'interactive' && (
        <Field label="Formula" hint={err ? <span className="danger">{err}</span> : 'e.g. gold * 0.1 + lvl, D6, rand(1,4)'}>
          <input className="mono" value={d.formula} onChange={(e) => set({ formula: e.target.value })} />
        </Field>
      )}
      {k === 'register' && d.activation === 'interactive' && (
        <div className="row">
          <Field label="Start">
            <Num value={d.initial} onChange={(v) => set({ initial: v })} />
          </Field>
          <Field label="Min">
            <Num value={d.min} onChange={(v) => set({ min: v })} />
          </Field>
          <Field label="Max">
            <Num value={d.max} onChange={(v) => set({ max: v })} />
          </Field>
        </div>
      )}
      {(k === 'delay' || k === 'queue') && (
        <Field label="Delay (steps)" hint={err ? <span className="danger">{err}</span> : 'Number or expression, e.g. 3 or D4'}>
          <input className="mono" value={d.delay} onChange={(e) => set({ delay: e.target.value })} />
        </Field>
      )}
      {d.activation === 'interactive' && k !== 'register' && (
        <Field label={`Auto-play chance: ${d.autoChance}%`} hint="How often a simulated player clicks this node (auto-play and batch runs).">
          <input type="range" min={0} max={100} value={d.autoChance} onChange={(e) => set({ autoChance: +e.target.value })} />
        </Field>
      )}
      {['pool', 'register', 'delay', 'queue'].includes(k) && (
        <label className="check">
          <input type="checkbox" checked={d.chart} onChange={(e) => set({ chart: e.target.checked })} /> Show in charts
        </label>
      )}
    </>
  );
}

function EdgeInspector({ edge }: { edge: FEdge }) {
  const update = useApp((s) => s.updateEdge);
  const err = useApp((s) => s.errors[edge.id]);
  const nodes = useApp((s) => s.nodes);
  const d = edge.data as EdgeData;
  const set = (p: Partial<EdgeData>) => update(edge.id, p);
  const src = nodes.find((n) => n.id === edge.source)?.data.label;
  const tgt = nodes.find((n) => n.id === edge.target)?.data.label;
  const tgtKind = nodes.find((n) => n.id === edge.target)?.data.kind;
  if (d.kind === 'resource') {
    return (
      <>
        <h3>Resource connection</h3>
        <p className="muted small">
          {src} → {tgt}
        </p>
        <Field
          label={tgtKind === 'gate' || nodes.find((n) => n.id === edge.source)?.data.kind === 'gate' ? 'Amount / weight' : 'Amount per activation'}
          hint={err ? <span className="danger">{err}</span> : <>3 · D6 · 2D6+1 · 1..4 · 20% · all · gold*0.1</>}
        >
          <input className="mono" value={d.label} onChange={(e) => set({ label: e.target.value })} />
        </Field>
        <div className="row">
          <Field label="Color">
            <ColorSelect value={d.color} allowAny onChange={(v) => set({ color: v })} />
          </Field>
          <Field label="Every N steps">
            <Num value={d.interval} min={1} onChange={(v) => set({ interval: Math.max(1, Math.floor(v)) })} />
          </Field>
        </div>
      </>
    );
  }
  const roles: [EdgeData['role'], string][] = d.targetEdge
    ? [['modifier', 'Modifier']]
    : [
        ['modifier', 'Modifier'],
        ['trigger', 'Trigger'],
        ['activator', 'Activator'],
      ];
  return (
    <>
      <h3>State connection</h3>
      <p className="muted small">
        {src} → {d.targetEdge ? 'a resource connection' : tgt}
      </p>
      <Field label="Role">
        <Select
          value={d.role}
          options={roles}
          onChange={(role) => set({ role, label: role === 'activator' ? '>=1' : role === 'modifier' ? '+1' : '' })}
        />
      </Field>
      {d.role !== 'trigger' && (
        <Field
          label={d.role === 'modifier' ? 'Factor' : 'Condition'}
          hint={
            err ? (
              <span className="danger">{err}</span>
            ) : d.role === 'modifier' ? (
              d.targetEdge ? 'Adds factor × source value to the connection’s amount.' : tgtKind === 'register' ? 'Adds factor × source value to the register.' : 'Modifiers only affect registers and resource connections — drop one on a connection’s label.'
            ) : (
              '>=5 · <3 · ==0 · !=2 · 3..7'
            )
          }
        >
          <input className="mono" value={d.label} onChange={(e) => set({ label: e.target.value })} />
        </Field>
      )}
      {d.role === 'trigger' && <p className="muted small">Fires the target whenever the source fires successfully (same step).</p>}
      <Field label="Read color" hint="Which color of the source pool to read (any = total).">
        <ColorSelect value={d.color} allowAny onChange={(v) => set({ color: v })} />
      </Field>
    </>
  );
}

function DiagramSettings() {
  const settings = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const globals = useApp((s) => s.globals);
  const setGlobals = useApp((s) => s.setGlobals);
  const colors = useApp((s) => s.colors);
  const setColors = useApp((s) => s.setColors);
  return (
    <>
      <h3>Diagram</h3>
      <div className="row">
        <Field label="Max steps">
          <Num value={settings.maxSteps} min={1} onChange={(v) => setSettings({ maxSteps: Math.max(1, Math.floor(v)) })} />
        </Field>
        <Field label="Seed">
          <Num value={settings.seed} onChange={(v) => setSettings({ seed: Math.floor(v) })} />
        </Field>
      </div>
      <Field label="Time mode">
        <Select
          value={settings.timeMode}
          onChange={(v) => setSettings({ timeMode: v })}
          options={[
            ['sync', 'Synchronous (timed steps)'],
            ['turn', 'Turn-based (End turn)'],
          ]}
        />
      </Field>
      {settings.timeMode === 'turn' && (
        <Field label="Actions per turn" hint="0 = unlimited">
          <Num value={settings.actionsPerTurn} min={0} onChange={(v) => setSettings({ actionsPerTurn: Math.max(0, Math.floor(v)) })} />
        </Field>
      )}

      <h4>Variables</h4>
      <p className="muted small">Constants usable in any label or formula.</p>
      {globals.map((g, i) => (
        <div className="row tight" key={i}>
          <input
            className="mono"
            value={g.name}
            placeholder="name"
            onChange={(e) => setGlobals(globals.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
          />
          <Num value={g.value} onChange={(v) => setGlobals(globals.map((x, j) => (j === i ? { ...x, value: v } : x)))} />
          <button className="icon" title="Remove" onClick={() => setGlobals(globals.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      <button onClick={() => setGlobals([...globals, { name: `var${globals.length + 1}`, value: 1 }])}>+ Variable</button>

      <h4>Resource colors</h4>
      {colors.map((c, i) => (
        <div className="row tight" key={i}>
          <input
            value={c.name}
            disabled={c.name === 'default'}
            onChange={(e) => setColors(colors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
          />
          {c.name === 'default' ? (
            <span className="muted small swatch-default">theme</span>
          ) : (
            <input type="color" value={c.hex || '#888888'} onChange={(e) => setColors(colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))} />
          )}
          {c.name !== 'default' && (
            <button className="icon" title="Remove" onClick={() => setColors(colors.filter((_, j) => j !== i))}>
              ×
            </button>
          )}
        </div>
      ))}
      <button onClick={() => setColors([...colors, { name: `color${colors.length}`, hex: '#e07b39' }])}>+ Color</button>
    </>
  );
}

export const ALIGN: [AlignMode, IconName, string][] = [
  ['left', 'alignLeft', 'Align left edges'],
  ['center', 'alignCenter', 'Align centres horizontally'],
  ['right', 'alignRight', 'Align right edges'],
  ['top', 'alignTop', 'Align top edges'],
  ['middle', 'alignMiddle', 'Align centres vertically'],
  ['bottom', 'alignBottom', 'Align bottom edges'],
];
export const SPREAD: [AlignMode, IconName, string][] = [
  ['spread-h', 'spreadH', 'Space evenly, left to right'],
  ['spread-v', 'spreadV', 'Space evenly, top to bottom'],
];

export function Inspector() {
  const alignSelection = useApp((s) => s.alignSelection);
  const node = useApp((s) => {
    const sel = s.nodes.filter((n) => n.selected);
    return sel.length === 1 ? sel[0] : null;
  });
  const multi = useApp((s) => s.nodes.filter((n) => n.selected).length);
  const edge = useApp((s) => (multi ? null : s.edges.find((e) => e.selected) ?? null));
  const settingsOpen = useUi((s) => s.settingsOpen);
  const setSettingsOpen = useUi((s) => s.setSettingsOpen);
  // the settings button overrides the selection until the selection changes
  const selectionKey = useApp((s) => s.nodes.filter((n) => n.selected).map((n) => n.id).join() + '|' + (s.edges.find((e) => e.selected)?.id ?? ''));
  useEffect(() => setSettingsOpen(false), [selectionKey, setSettingsOpen]);
  const hasSelection = multi > 0 || !!edge;
  return (
    <aside className="inspector">
      {settingsOpen && hasSelection ? (
        <>
          <button className="back-link" onClick={() => setSettingsOpen(false)}>
            ← Back to selection
          </button>
          <DiagramSettings />
        </>
      ) : node ? (
        <NodeInspector key={node.id} node={node} />
      ) : edge ? (
        <EdgeInspector key={edge.id} edge={edge} />
      ) : multi > 1 ? (
        <>
          <h3>{multi} nodes selected</h3>
          <h4>Align</h4>
          <div className="align-grid">
            {ALIGN.map(([mode, icon, label]) => (
              <button key={mode} className="icon-btn" title={label} aria-label={label} onClick={() => alignSelection(mode)}>
                <Icon name={icon} />
              </button>
            ))}
          </div>
          <h4>Space evenly</h4>
          <div className="align-grid">
            {SPREAD.map(([mode, icon, label]) => (
              <button key={mode} className="icon-btn" title={multi < 3 ? 'Select at least three nodes' : label} aria-label={label} disabled={multi < 3} onClick={() => alignSelection(mode)}>
                <Icon name={icon} />
              </button>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 14 }}>
            Ctrl+C / Ctrl+V to copy, Delete to remove, or save them as a template from the palette.
          </p>
        </>
      ) : (
        <DiagramSettings />
      )}
    </aside>
  );
}
