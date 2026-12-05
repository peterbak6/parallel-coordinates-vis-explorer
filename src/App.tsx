import {useCallback, useLayoutEffect, useMemo, useRef, useState, useEffect} from 'react';
import {loadDataset, loadManifest} from './core/data/load.ts';
import type {DatasetEntry} from './core/data/manifest.ts';
import type {Table} from './core/data/types.ts';
import {formatCount} from './core/encoding/format.ts';
import {CategoryLegend} from './core/ui/Legend.tsx';
import {ParallelControls} from './charts/parallel/ParallelControls.tsx';
import {ParallelView} from './charts/parallel/ParallelView.tsx';
import {layout} from './charts/parallel/layout.ts';
import {autoOpacity, buildModel} from './charts/parallel/model.ts';
import {DEFAULT_SETTINGS, readDefaults, resolve, type ParallelSettings} from './charts/parallel/spec.ts';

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

function Explorer({table, entry, s, setS}: {table: Table; entry: DatasetEntry; s: ParallelSettings; setS: (f: (s: ParallelSettings) => ParallelSettings) => void}) {
  const hints = readDefaults(entry.defaults?.parallel);
  const r = resolve(table, s, entry.id, hints);
  const {e} = r;
  const setAxes = useCallback((axes: string[] | undefined) => setS(p => {
    const next = {...p.axesByDataset};
    if (axes) next[entry.id] = axes; else delete next[entry.id];
    return {...p, axesByDataset: next};
  }), [setS, entry.id]);
  const setColor = useCallback((color: string | null) => setS(p => ({...p, color})), [setS]);
  const setPalette = useCallback((palette: string) => setS(p => ({...p, palette})), [setS]);

  const hostRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useLayoutEffect(() => {
    const el = hostRef.current!;
    const ro = new ResizeObserver(([en]) => setWidth(Math.round(en.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const axesKey = e.axes.join('|');
  const model = useMemo(() => buildModel(table, r), [table, axesKey, e.color, e.palette]);
  const lay = useMemo(() => layout(width, model.axes.length), [width, model.axes.length]);
  const drawn = model.rowCount - model.emptyRows;
  const opacity = autoOpacity(drawn);
  const lineWidth = drawn <= 200 ? 1.6 : 1;

  const colorLabel = model.color?.col.label;
  const title = `${model.axes.length} axes${colorLabel ? `, coloured by ${colorLabel.toLowerCase()}` : ''}`;
  const subtitle = [
    `${formatCount(drawn)} records, one line each`,
    model.gapRows ? `${formatCount(model.gapRows)} have a missing value on a shown axis: their lines break there` : 'no missing values on the shown axes',
    model.emptyRows ? `${formatCount(model.emptyRows)} have no value on any shown axis and are not drawn` : '',
    'each axis spans its own data range',
    `lines at ${Math.round(opacity * 100)} % opacity`,
  ].filter(Boolean).join(' · ');

  return (
    <div className="workspace">
      <aside>
        <ParallelControls table={table} r={r} setAxes={setAxes} setColor={setColor} setPalette={setPalette} />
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
            <ParallelView lay={lay} model={model} opacity={opacity} lineWidth={lineWidth} />
          </div>
          {model.color && (
            <div className="legends">
              <CategoryLegend title={model.color.col.label} entries={model.color.scale.entries} missing={model.color.scale.missingCount} />
            </div>
          )}
          <p className="chart-hint">Each line is one record. It crosses every axis at that record’s value; between axes the line only connects the values.</p>
        </section>
        <footer>
          <span>{entry.description}{entry.source && <> · {entry.sourceUrl ? <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">{entry.source}</a> : entry.source}</>}{entry.attribution && ` · ${entry.attribution}`}{entry.license && ` · ${entry.license}`}</span>
          {entry.note && <span>{entry.note}</span>}
        </footer>
      </main>
    </div>
  );
}
