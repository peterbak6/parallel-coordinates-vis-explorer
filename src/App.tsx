import {useCallback, useLayoutEffect, useMemo, useRef, useState, useEffect} from 'react';
import {loadDataset, loadManifest} from './core/data/load.ts';
import type {DatasetEntry} from './core/data/manifest.ts';
import type {Table} from './core/data/types.ts';
import {formatCount} from './core/encoding/format.ts';
import {CategoryLegend, RampLegend} from './core/ui/Legend.tsx';
import {asHighlight, EMPTY, type Selection} from './core/encoding/selection.ts';
import {formatterFor} from './core/encoding/format.ts';
import {deriveTable} from './charts/parallel/derive.ts';
import {activeBrushes, describeBrush, selectedNames, selectRows, type Brush, type Brushes} from './charts/parallel/brush.ts';
import {ParallelControls} from './charts/parallel/ParallelControls.tsx';
import {ParallelView} from './charts/parallel/ParallelView.tsx';
import {layout} from './charts/parallel/layout.ts';
import {autoOpacity, buildModel} from './charts/parallel/model.ts';
import {DEFAULT_SETTINGS, readDefaults, resolve, type AxisOptions, type ParallelSettings} from './charts/parallel/spec.ts';

export default function App() {
  const [manifest, setManifest] = useState<DatasetEntry[]>([]);
  const [datasetId, setDatasetId] = useState('');
  const [table, setTable] = useState<Table | null>(null);
  const [error, setError] = useState('');
  // Settings outlive datasets: colour and palette carry over when they still apply; axes are kept per dataset.
  const [settings, setSettings] = useState<ParallelSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    loadManifest().then(m => { setManifest(m); setDatasetId(m.find(x => x.status === 'ready')?.id ?? ''); }).catch(e => setError(String(e.message)));
  }, []);
  const entry = manifest.find(m => m.id === datasetId);
  useEffect(() => {
    if (!entry || entry.status !== 'ready') return;
    setTable(null);
    loadDataset(entry).then(setTable).catch(e => setError(`Could not load ${entry.title}: ${e.message}`));
  }, [entry]);

  return (
    <>
      <header>
        <div className="brand"><img src={`${import.meta.env.BASE_URL}parallel.svg`} alt="" width={27} height={27} /><h1>Parallel Coordinates Vis Explorer</h1></div>
        <label className="dataset-picker"><span>DATASET</span>
          <select value={datasetId} onChange={e => setDatasetId(e.target.value)}>
            {manifest.map(m => <option key={m.id} value={m.id} disabled={m.status !== 'ready'}>{m.title}{m.status !== 'ready' ? ' — data not prepared' : ''}</option>)}
          </select>
        </label>
      </header>
      {error ? <main><div className="status">{error}</div></main>
        : table && entry ? <Explorer key={entry.id} table={table} entry={entry} s={settings} setS={setSettings} />
        : <main><div className="status">Loading…</div></main>}
    </>
  );
}

function Explorer({table: source, entry, s, setS}: {table: Table; entry: DatasetEntry; s: ParallelSettings; setS: (f: (s: ParallelSettings) => ParallelSettings) => void}) {
  const id = entry.id;
  const hints = useMemo(() => readDefaults(entry.defaults?.parallel), [entry]);
  // Numeric columns switched to categories: same values, treated as categories everywhere (axes, colour).
  const catKey = (s.asCategories[id] ?? []).join('|');
    const derived = useMemo(() => deriveTable(source, s.asCategories[id], entry.columns), [source, catKey, entry]);
  const {table, meta, switched} = derived;
  const r = resolve(table, s, id, hints, meta);
  const {e} = r;

  const set = useCallback(<K extends keyof ParallelSettings>(k: K, v: ParallelSettings[K]) => setS(p => ({...p, [k]: v})), [setS]);
  // Brushes live with this dataset view (data units); a brush goes when its axis is removed or switched.
  const [brushes, setBrushes] = useState<Brushes>({});
  const dropBrush = useCallback((col: string) => setBrushes(b => { if (!(col in b)) return b; const n = {...b}; delete n[col]; return n; }), []);
  const setAxes = useCallback((axes: string[]) => {
    setS(p => ({...p, axesByDataset: {...p.axesByDataset, [id]: axes}}));
    setBrushes(b => Object.fromEntries(Object.entries(b).filter(([k]) => axes.includes(k))));
  }, [setS, id]);
  const setAxisOption = useCallback((col: string, patch: AxisOptions) => setS(p => {
    const forSet = p.axisOptions[id] ?? {};
    return {...p, axisOptions: {...p.axisOptions, [id]: {...forSet, [col]: {...forSet[col], ...patch}}}};
  }), [setS, id]);
  const toggleCategories = useCallback((col: string) => {
    dropBrush(col);
    setS(p => {
      const cur = p.asCategories[id] ?? [];
      return {...p, asCategories: {...p.asCategories, [id]: cur.includes(col) ? cur.filter(c => c !== col) : [...cur, col]}};
    });
  }, [setS, id, dropBrush]);
  const resetDataset = useCallback(() => setS(p => {
    const strip = <T,>(rec: Record<string, T>) => { const n = {...rec}; delete n[id]; return n; };
    return {...p, axesByDataset: strip(p.axesByDataset), axisOptions: strip(p.axisOptions), asCategories: strip(p.asCategories)};
  }), [setS, id]);
  const onBrush = useCallback((col: string, b: Brush | null) => setBrushes(prev => {
    const n = {...prev};
    if (b) n[col] = b; else delete n[col];
    return n;
  }), []);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setBrushes({}); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const invert = useCallback((col: string) => {
    const a = e.axes.find(x => x.id === col);
    if (a) setAxisOption(col, {invert: !a.invert});
  }, [e.axes, setAxisOption]);
  const toggleScale = useCallback((col: string) => {
    const a = e.axes.find(x => x.id === col);
    if (a) setAxisOption(col, {scale: a.scale === 'log' ? 'linear' : 'log'});
  }, [e.axes, setAxisOption]);
  const toggleOrder = useCallback((col: string) => {
    const a = e.axes.find(x => x.id === col);
    if (a) setAxisOption(col, {order: a.order === 'alpha' ? 'default' : 'alpha'});
  }, [e.axes, setAxisOption]);
  const logReason = useCallback((col: string) => r.why.get(`log:${col}`) ?? '', [r.why]);

  const hostRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useLayoutEffect(() => {
    const el = hostRef.current!;
    const ro = new ResizeObserver(([en]) => setWidth(Math.round(en.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The model depends only on what changes positions or colours, not on line opacity/width.
  const modelKey = JSON.stringify([e.axes, e.color, e.scheme, e.palette, e.seqPalette, e.bins, e.missing, e.path === 'bundled']);
    const model = useMemo(() => buildModel(table, r), [table, modelKey]);
  const lay = useMemo(() => layout(width, model.axes.length), [width, model.axes.length]);
  const opacity = e.opacity === 'auto' ? autoOpacity(model.drawnRows) : e.opacity;
  const lineWidth = e.lineWidth;

  // Legend highlight: cleared whenever the colour meaning changes.
  const [selected, setSelected] = useState<Selection>(EMPTY);
  const colorKey = `${e.color}|${e.scheme}|${e.bins}`;
  useEffect(() => setSelected(EMPTY), [colorKey]);
  const highlight = useMemo(() => asHighlight(selected), [selected]);

  const axisIds = e.axes.map(a => a.id);
  const active = activeBrushes(table, axisIds, brushes);
  const activeKey = JSON.stringify(active);
  const selection = useMemo(() => selectRows(table, active), [table, activeKey]);
  const brushMap = useMemo(() => new Map(active), [activeKey]);
  const selectedDrawn = useMemo(() => {
    if (!selection) return 0;
    let n = 0;
    for (const b of model.batches) for (const row of b.rows) n += selection.mask[row];
    return n;
  }, [selection, model]);

  const cm = model.color;
  const colorLabel = cm?.col.label;
  const title = `${model.axes.length} axes${colorLabel ? `, coloured by ${colorLabel.toLowerCase()}` : ''}`;
  const pathNote = e.path === 'smooth' ? 'smooth curves (between axes the curve is constructed, not measured)'
    : e.path === 'bundled' ? `bundled by ${colorLabel?.toLowerCase()}, β = ${e.beta.toFixed(2)} (axis values unchanged; paths between axes pulled toward their group)` : '';
  const missingNote = model.droppedRows
    ? `${formatCount(model.droppedRows)} records left out: missing a value on a shown axis`
    : model.gapRows - model.emptyRows > 0 ? `${formatCount(model.gapRows - model.emptyRows)} records have a missing value on a shown axis: their lines break there` : 'no missing values on the shown axes';
  const subtitle = [
    `${formatCount(model.drawnRows)} lines, one per record`,
    selection ? `${formatCount(selectedDrawn)} selected by ${active.length} brush${active.length > 1 ? 'es (AND)' : ''}` : '',
    missingNote,
    model.emptyRows ? `${formatCount(model.emptyRows)} records have no value on any shown axis and are not drawn` : '',
    e.rangeNote,
    pathNote,
    `lines at ${Math.round(opacity * 100)} % opacity${e.opacity === 'auto' ? ' (auto)' : ''}`,
  ].filter(Boolean).join(' · ');

  return (
    <div className="workspace">
      <aside>
        <ParallelControls table={table} source={source} switched={switched} r={r} set={set} setAxes={setAxes}
          toggleCategories={toggleCategories} resetDataset={resetDataset} />
        <p className="panel-foot">Each choice redraws the same data.</p>
        <p className="data-source-link">© 2026 Peter Bak · <a href="https://visualanalytics.co.il" target="_blank" rel="noopener noreferrer">VisualAnalytics</a></p>
      </aside>
      <main>
        <section className="chart-card">
          <div className="chart-heading">
            <div><h2>{title}</h2><p>{subtitle}</p></div>
            <span>{entry.title}</span>
          </div>
          <div className="chart-host" ref={hostRef} style={{height: lay.height}}>
            <ParallelView lay={lay} model={model} opacity={opacity} lineWidth={lineWidth} path={e.path} beta={e.beta} highlight={highlight}
              selected={selection?.mask ?? null} brushes={brushMap} logReason={logReason}
              onReorder={setAxes} onInvert={invert} onScale={toggleScale} onOrder={toggleOrder} onBrush={onBrush} />
          </div>
          <div className={`selection-bar${selection ? ' active' : ''}`} aria-live="polite">
            {selection ? <>
              <span className="label">Selection</span>
              {active.map(([col, b], i) => (
                <span key={col} className="chip-wrap">{i > 0 && <span className="op">AND</span>}
                  <span className="chip">{describeBrush(table, col, b)}<button type="button" aria-label={`Remove brush on ${table.byId.get(col)!.label}`} title="Remove this brush" onClick={() => onBrush(col, null)}>×</button></span>
                </span>
              ))}
              <span className="result">→ <b>{formatCount(selectedDrawn)}</b> of {formatCount(model.drawnRows)} selected{selectedDrawn > 0 && selectedDrawn <= 12 ? `: ${selectedNames(table, maskDrawn(selection.mask, model.batches), 12).join(', ')}` : ''}</span>
              <button type="button" className="legend-clear" onClick={() => setBrushes({})}>Clear all</button>
            </> : <span className="quiet-hint">Drag along an axis to brush a range. Brushes on several axes combine with AND.</span>}
          </div>
          {cm && (
            <div className="legends">
              {cm.scheme === 'continuous' && cm.ramp
                ? <RampLegend title={`${cm.col.label}${cm.col.unit ? ` (${cm.col.unit})` : ''}`} domain={cm.ramp.domain} color={cm.ramp.color} format={formatterFor(cm.col)} />
                : <CategoryLegend title={`${cm.col.label}${cm.scheme === 'bins' ? ` · ${cm.entries.length} equal-width classes` : ''}`} entries={cm.entries} missing={cm.missing}
                    note={cm.scheme === 'categorical' ? undefined : `${cm.entries.length} ${cm.scheme === 'values' ? 'values' : 'classes'}`} selected={selected} onChange={setSelected} />}
            </div>
          )}
          <p className="chart-hint">Each line is one record; it crosses every axis at that record’s value. Drag a title to reorder · under it, click linear/log or the arrow · drag along an axis to brush (Esc clears) · click legend entries to highlight.</p>
        </section>
        <footer>
          <span>{entry.description}{entry.source && <> · {entry.sourceUrl ? <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">{entry.source}</a> : entry.source}</>}{entry.attribution && ` · ${entry.attribution}`}{entry.license && ` · ${entry.license}`}</span>
          {entry.note && <span>{entry.note}</span>}
        </footer>
      </main>
    </div>
  );
}

/** Selection restricted to rows that are drawn (e.g. not left out by "complete only"). */
function maskDrawn(mask: Uint8Array, batches: {rows: Uint32Array}[]): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (const b of batches) for (const row of b.rows) out[row] = mask[row];
  return out;
}
