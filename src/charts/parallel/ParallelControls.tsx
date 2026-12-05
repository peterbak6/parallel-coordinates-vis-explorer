import {channelChoices} from '../../core/encoding/channels.ts';
import {ColumnSelect, Palettes} from '../../core/ui/Controls.tsx';
import type {Table} from '../../core/data/types.ts';
import {axisChoices, CHANNELS, toggleAxis, type Resolved} from './spec.ts';

interface Props {
  table: Table;
  r: Resolved;
  setAxes: (axes: string[] | undefined) => void;
  setColor: (id: string | null) => void;
  setPalette: (id: string) => void;
}

/** Left panel. Unusable columns stay listed, disabled, with the reason (hover or focus). */
export function ParallelControls({table, r, setAxes, setColor, setPalette}: Props) {
  const {e, why} = r;
  const choices = axisChoices(table);
  const byId = new Map(choices.map(c => [c.id, c]));
  const shown = e.axes.map(id => byId.get(id)!).filter(Boolean);
  const others = choices.filter(c => !e.axes.includes(c.id)).sort((a, b) => +!!a.reason - +!!b.reason);
  const kind = (id: string) => (table.byId.get(id)?.kind === 'categorical' ? 'categories' : 'numeric');

  return (
    <>
      <div className="eyebrow">AXES <span className="quiet">{shown.length} of {choices.filter(c => !c.reason).length} shown</span></div>
      <fieldset className="axis-list">
        <legend className="sr-only">Axes</legend>
        <ol className="axis-rows shown">
          {shown.map((c, i) => {
            const hint = why.get(`axis:${c.id}`) ?? '';
            return (
              <li key={c.id} className="choice" data-hint={hint || undefined}>
                <label className={hint ? 'locked' : ''}>
                  <input type="checkbox" checked disabled={!!hint} onChange={() => setAxes(toggleAxis(e.axes, c.id))} />
                  <b>{i + 1}</b><span>{c.label}</span><small>{kind(c.id)}</small>
                </label>
              </li>
            );
          })}
        </ol>
        <ul className="axis-rows">
          {others.map(c => (
            <li key={c.id} className="choice" data-hint={c.reason || undefined} tabIndex={c.reason ? 0 : undefined}>
              <label className={c.reason ? 'off' : ''}>
                <input type="checkbox" checked={false} disabled={!!c.reason} onChange={() => setAxes(toggleAxis(e.axes, c.id))} />
                <b /><span>{c.label}</span><small>{c.reason ? 'n/a' : kind(c.id)}</small>
              </label>
            </li>
          ))}
        </ul>
        <span className="reason">Axes are drawn left to right in the order you add them. A new axis is added on the right.</span>
        <button type="button" className="link-button" onClick={() => setAxes(undefined)}>Dataset default axes</button>
      </fieldset>

      <div className="eyebrow">COLOR</div>
      <ColumnSelect title="Color lines by" value={e.color} choices={channelChoices(table, CHANNELS.color)} noneLabel={CHANNELS.color.noneLabel} onChange={setColor}>
        {e.color
          ? <div className="sub-palette"><Palettes kind="categorical" value={e.palette} onChange={setPalette} /></div>
          : <span className="reason">All lines in one colour. Choose a categorical column to colour lines by group.</span>}
      </ColumnSelect>
    </>
  );
}
