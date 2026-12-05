import {channelChoices} from '../../core/encoding/channels.ts';
import {ColumnSelect, Group, Palettes, Slider} from '../../core/ui/Controls.tsx';
import type {Table} from '../../core/data/types.ts';
import {asCategoryReason} from './derive.ts';
import {axisChoices, CHANNELS, toggleAxis, type ParallelSettings, type Resolved} from './spec.ts';

type Set = <K extends keyof ParallelSettings>(k: K, v: ParallelSettings[K]) => void;

interface Props {
  /** The table as the chart sees it (switched columns are categorical). */
  table: Table;
  /** The table as loaded (to know which columns are numeric in the data). */
  source: Table;
  switched: ReadonlySet<string>;
  r: Resolved;
  set: Set;
  setAxes: (axes: string[]) => void;
  toggleCategories: (id: string) => void;
  resetDataset: () => void;
}

/** Left panel. Unusable options stay visible, disabled, with the reason (hover or focus). */
export function ParallelControls({table, source, switched, r, set, setAxes, toggleCategories, resetDataset}: Props) {
  const {e, why} = r;
  const choices = axisChoices(table);
  const byId = new Map(choices.map(c => [c.id, c]));
  const ids = e.axes.map(a => a.id);
  const others = choices.filter(c => !ids.includes(c.id)).sort((a, b) => +!!a.reason - +!!b.reason);
  const reason = (key: string) => (v: string) => why.get(`${key}:${v}`) ?? '';

  /** The kind tag: numeric columns from the data can be switched to categories and back. */
  const KindTag = ({id}: {id: string}) => {
    const src = source.byId.get(id)!;
    if (src.kind !== 'quantitative') return <small className="kind">categories</small>;
    const isCat = switched.has(id);
    const hint = isCat ? '' : asCategoryReason(src);
    return (
      <button type="button" className={`kind toggle${isCat ? ' on' : ''}`} disabled={!!hint} onClick={() => toggleCategories(id)}
        title={hint || (isCat ? `${src.label} is numeric in the data. Click to treat it as numbers again.` : `Click to treat each value of ${src.label} as a category.`)}>
        {isCat ? 'categories' : 'numeric'}
      </button>
    );
  };

  return (
    <>
      <div className="eyebrow">AXES <span className="quiet">{ids.length} of {choices.filter(c => !c.reason).length} shown</span></div>
      <fieldset className="axis-list">
        <legend className="sr-only">Axes</legend>
        <ul className="axis-rows">
          {[...e.axes.map(a => byId.get(a.id)!), ...others].map(c => {
            const i = ids.indexOf(c.id), on = i >= 0;
            const hint = (on ? why.get(`axis:${c.id}`) : c.reason) ?? '';
            return (
              <li key={c.id} className={`${on ? 'on' : ''}${!on && c.reason ? ' off' : ''}`}>
                <span className="choice" data-hint={hint || undefined} tabIndex={hint && !on ? 0 : undefined}>
                  <input type="checkbox" checked={on} disabled={!!hint} aria-label={`Show ${c.label}`} onChange={() => setAxes(toggleAxis(ids, c.id))} />
                </span>
                <b>{on ? i + 1 : ''}</b><span className="name" title={c.label}>{c.label}</span><KindTag id={c.id} />
              </li>
            );
          })}
        </ul>
        <span className="reason">Drag an axis title in the chart to reorder it. Under each title: click the scale word (linear / log) or the arrow (direction). Click a “numeric” tag to treat the column as categories.</span>
        <button type="button" className="link-button" onClick={resetDataset}>Reset axes to the dataset default</button>
      </fieldset>

      <div className="eyebrow">SCALE</div>
      <Group title="Axis range" items={[['independent', 'Independent'], ['fixed', 'Fixed'], ['shared', 'Shared unit']]} value={e.range} reason={reason('range')} onChange={v => set('range', v)} />

      <div className="eyebrow">LINES</div>
      <Group title="Path" schematics items={[['straight', 'Straight'], ['smooth', 'Smooth'], ['bundled', 'Bundled']]} value={e.path} reason={reason('path')} onChange={v => set('path', v)} />
      {e.path === 'bundled' && <>
        <Slider label="Bundling strength β" value={e.beta} min={0} max={1} step={0.05} format={v => v.toFixed(2)} onChange={v => set('beta', v)} />
        <span className="reason">Groups supplied by the Color column. Lines still cross each axis at their exact values; only the path between axes is pulled toward the group. β = 0 leaves smooth curves.</span>
      </>}
      {e.path === 'smooth' && <span className="reason">Curves only change how values are connected; positions between axes are not measurements.</span>}
      <Group title="Opacity" items={[['auto', 'Auto'], ['manual', 'Manual']]} value={e.opacity === 'auto' ? 'auto' : 'manual'} onChange={v => set('opacityMode', v)} />
      {e.opacity !== 'auto' && <Slider label="Opacity" value={e.opacity} min={0.02} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`} onChange={v => set('opacity', v)} />}
      <Slider label="Line width" value={e.lineWidth} min={0.5} max={4} step={0.1} format={v => `${v.toFixed(1)} px`} onChange={v => set('lineWidth', v)} />
      <Group title="Missing values" items={[['break', 'Break line'], ['complete', 'Complete only']]} value={e.missing} onChange={v => set('missing', v)} />

      <div className="eyebrow">COLOR</div>
      <ColumnSelect title="Color lines by" value={e.color} choices={channelChoices(table, CHANNELS.color)} noneLabel={CHANNELS.color.noneLabel} onChange={v => set('color', v)}>
        {e.scheme === 'none' && <span className="reason">All lines in one colour.</span>}
        {e.scheme === 'categorical' && <div className="sub-palette"><Palettes kind="categorical" value={e.palette} onChange={v => set('palette', v)} /></div>}
        {(e.scheme === 'bins' || e.scheme === 'continuous' || e.scheme === 'values') && <>
          <Group title="" items={[['binned', 'Classes'], ['continuous', 'Continuous']]} value={e.scheme === 'continuous' ? 'continuous' : 'binned'}
            reason={() => why.get('colorMode:') ?? ''} onChange={v => set('colorMode', v)} />
          {e.scheme === 'bins' && <Slider label="Classes (equal width)" value={e.bins} min={2} max={9} step={1} onChange={v => set('bins', v)} />}
          <div className="sub-palette"><Palettes kind="sequential" value={e.seqPalette} onChange={v => set('seqPalette', v)} /></div>
          <span className="reason">An ordered colour scale for a numeric column: darker = larger.</span>
        </>}
      </ColumnSelect>
    </>
  );
}
