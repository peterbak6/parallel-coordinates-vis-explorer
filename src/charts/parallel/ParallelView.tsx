import {useEffect, useRef, useState, type KeyboardEvent, type PointerEvent} from 'react';
import {fitCanvas, frameScheduler} from '../../core/render/canvas.ts';
import {drawLayers} from '../../core/render/layers.ts';
import {formatCount, formatNumber, formatterFor} from '../../core/encoding/format.ts';
import {wrapTitle, type Layout} from './layout.ts';
import type {Axis, ParallelModel} from './model.ts';
import {polylinesLayer} from './layers/polylines.ts';
import type {Frame} from './layers/frame.ts';
import {moveAxis, type PathMode} from './spec.ts';
import {brushFromPixels, brushPixels, type Brush} from './brush.ts';

const LAYERS = [polylinesLayer];

interface Props {
  lay: Layout;
  model: ParallelModel;
  opacity: number;
  lineWidth: number;
  path: PathMode;
  beta: number;
  highlight: Set<number> | null;
  selected: Uint8Array | null;
  /** Active brushes by axis id. */
  brushes: Map<string, Brush>;
  /** Reason the log scale is unavailable on an axis ('' = available). */
  logReason: (id: string) => string;
  onReorder: (axes: string[]) => void;
  onInvert: (id: string) => void;
  onScale: (id: string) => void;
  onOrder: (id: string) => void;
  onBrush: (id: string, brush: Brush | null) => void;
}

type BrushDrag = {id: string; mode: 'new' | 'move' | 'top' | 'bottom'; anchor: number; span: [number, number] | null; moved: boolean};

/**
 * Canvas for the lines; SVG for axes, titles and brushes; small HTML buttons under each title.
 * Titles: drag sideways to reorder (← / → when focused). Under the title: unit · linear/log · direction arrow.
 * On an axis: drag to brush, drag inside a brush to move it, drag its edge to resize, click outside it to remove it.
 */
export function ParallelView(p: Props) {
  const {lay, model, opacity, lineWidth, path, beta, highlight, selected, brushes, onReorder, onBrush} = p;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{id: string; x: number} | null>(null);
  const [brushDrag, setBrushDrag] = useState<BrushDrag | null>(null);
  const ids = model.axes.map(a => a.col.id);
  const xs = lay.x.slice();
  if (drag) { const i = ids.indexOf(drag.id); if (i >= 0) xs[i] = drag.x; }
  const xKey = xs.join(',');
  const busy = !!drag || !!brushDrag;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const frame: Frame = {model, x: xKey.split(',').map(Number), top: lay.top, bottom: lay.bottom, opacity, lineWidth, path, beta, highlight, selected, preview: busy};
    const scheduler = frameScheduler(() => {
      const ctx = fitCanvas(canvas, lay.width, lay.height);
      ctx.clearRect(0, 0, lay.width, lay.height);
      drawLayers(ctx, LAYERS, frame);
    });
    scheduler.request();
    return scheduler.cancel;
  }, [model, lay, xKey, opacity, lineWidth, path, beta, highlight, selected, busy]);

  const local = (e: PointerEvent) => { const r = svgRef.current!.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };

  // ---- Axis reordering (titles)
  const onTitleDown = (id: string) => (e: PointerEvent<SVGElement>) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDrag({id, x: lay.x[ids.indexOf(id)]});
  };
  const onTitleMove = (e: PointerEvent<SVGElement>) => {
    if (!drag) return;
    const x = Math.max(lay.x[0], Math.min(lay.x[lay.x.length - 1], local(e).x));
    setDrag({id: drag.id, x});
    let slot = 0;
    for (let i = 1; i < lay.x.length; i++) if (Math.abs(lay.x[i] - x) < Math.abs(lay.x[slot] - x)) slot = i;
    if (slot !== ids.indexOf(drag.id)) onReorder(moveAxis(ids, drag.id, slot));
  };
  const onTitleKey = (id: string) => (e: KeyboardEvent) => {
    const i = ids.indexOf(id);
    if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); onReorder(moveAxis(ids, id, i - 1)); }
    if (e.key === 'ArrowRight' && i < ids.length - 1) { e.preventDefault(); onReorder(moveAxis(ids, id, i + 1)); }
  };

  // ---- Brushing (axis bands)
  const axisOf = (id: string) => model.axes[ids.indexOf(id)];
  const onBandDown = (id: string) => (e: PointerEvent<SVGElement>) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const y = local(e).y;
    const b = brushes.get(id);
    const span = b ? brushPixels(axisOf(id), b, lay.top, lay.bottom) : null;
    let mode: BrushDrag['mode'] = 'new';
    if (span && y >= span[0] - 5 && y <= span[1] + 5) mode = Math.abs(y - span[0]) < 6 ? 'top' : Math.abs(y - span[1]) < 6 ? 'bottom' : 'move';
    setBrushDrag({id, mode, anchor: y, span, moved: false});
  };
  const onBandMove = (e: PointerEvent<SVGElement>) => {
    if (!brushDrag) return;
    const y = Math.max(lay.top, Math.min(lay.bottom, local(e).y));
    const {id, mode, anchor, span} = brushDrag;
    let y0 = anchor, y1 = y;
    if (span && mode === 'move') {
      const h = span[1] - span[0];
      y0 = Math.max(lay.top, Math.min(lay.bottom - h, span[0] + y - anchor)); y1 = y0 + h;
    } else if (span && mode === 'top') { y0 = y; y1 = span[1]; } else if (span && mode === 'bottom') { y0 = span[0]; y1 = y; }
    if (!brushDrag.moved && Math.abs(y - anchor) < 3) return;
    if (!brushDrag.moved) setBrushDrag({...brushDrag, moved: true});
    const next = brushFromPixels(axisOf(id), y0, y1, lay.top, lay.bottom);
    if (next || mode === 'new') onBrush(id, next);
  };
  const onBandUp = () => {
    if (brushDrag && !brushDrag.moved && brushDrag.mode === 'new') onBrush(brushDrag.id, null); // click outside a brush removes it
    setBrushDrag(null);
  };

  const maxChars = Math.max(6, Math.floor(lay.labelWidth / 6.6));
  // Stable DOM order (by id) so focus is kept while axes move.
  const stable = model.axes.map((a, i) => ({a, i})).sort((x, y) => (x.a.col.id < y.a.col.id ? -1 : 1));
  return (
    <>
      <canvas ref={canvasRef} className="plot-canvas" aria-hidden="true" />
      <svg ref={svgRef} className={`plot-overlay pc-axes${drag ? ' dragging' : ''}`} width={lay.width} height={lay.height} role="img"
        aria-label={`Parallel coordinates with ${model.axes.length} axes: ${model.axes.map(a => a.col.label).join(', ')}. ${formatCount(model.drawnRows)} lines.`}>
        {stable.map(({a, i}) => {
          const b = brushes.get(a.col.id);
          return (
            <AxisView key={a.col.id} axis={a} x={xs[i]} lay={lay} maxChars={maxChars} dragging={drag?.id === a.col.id}
              brush={b ? brushPixels(a, b, lay.top, lay.bottom) : null} brushValue={b}
              onTitleDown={onTitleDown(a.col.id)} onTitleMove={onTitleMove} onTitleUp={() => setDrag(null)} onTitleKey={onTitleKey(a.col.id)}
              onBandDown={onBandDown(a.col.id)} onBandMove={onBandMove} onBandUp={onBandUp} />
          );
        })}
      </svg>
      <div className="pc-heads">
        {stable.map(({a, i}) => <AxisHead key={a.col.id} axis={a} x={xs[i]} top={lay.top} logReason={p.logReason(a.col.id)}
          onInvert={() => p.onInvert(a.col.id)} onScale={() => p.onScale(a.col.id)} onOrder={() => p.onOrder(a.col.id)} />)}
      </div>
    </>
  );
}

/** Unit, scale and direction under the title: the scale word and the arrow are buttons. */
function AxisHead({axis, x, top, logReason, onInvert, onScale, onOrder}: {axis: Axis; x: number; top: number; logReason: string; onInvert: () => void; onScale: () => void; onOrder: () => void}) {
  const inv = axis.spec.invert;
  const label = axis.col.label;
  return (
    <div className={`pc-head${inv ? ' inverted' : ''}`} style={{left: x, top: top - 24}}>
      {axis.kind === 'quantitative' ? <>
        {axis.col.unit && <span>{axis.col.unit}</span>}
        <span className="choice" data-hint={logReason || undefined} tabIndex={logReason ? 0 : undefined}>
          <button type="button" className="pc-scale" disabled={!!logReason} onClick={onScale}
            title={logReason ? undefined : axis.spec.scale === 'log' ? `${label}: log scale. Click for linear.` : `${label}: linear scale. Click for log.`}>
            {axis.spec.scale === 'log' ? 'log' : 'linear'}
          </button>
        </span>
      </> : <>
        <span>categories</span>
        <button type="button" className="pc-scale" onClick={onOrder}
          title={axis.spec.order === 'alpha' ? `${label}: alphabetical. Click for ${axis.spec.declaredOrder ? 'the declared order' : 'order by frequency'}.` : `${label}: ${axis.spec.declaredOrder ? 'declared order' : 'by frequency'}. Click for alphabetical.`}>
          {axis.spec.order === 'alpha' ? 'A–Z' : axis.spec.declaredOrder ? 'order' : 'freq.'}
        </button>
      </>}
      <button type="button" className={`pc-dir${inv ? ' on' : ''}`} aria-pressed={inv} onClick={onInvert}
        title={inv ? `${label} is inverted${axis.kind === 'quantitative' ? ' (largest value at the bottom)' : ''}. Click to restore.` : `Invert ${label}`}>
        {inv ? '↓' : '↑'}
      </button>
    </div>
  );
}

interface AxisProps {
  axis: Axis; x: number; lay: Layout; maxChars: number; dragging: boolean;
  brush: [number, number] | null; brushValue: Brush | undefined;
  onTitleDown: (e: PointerEvent<SVGElement>) => void; onTitleMove: (e: PointerEvent<SVGElement>) => void; onTitleUp: () => void; onTitleKey: (e: KeyboardEvent) => void;
  onBandDown: (e: PointerEvent<SVGElement>) => void; onBandMove: (e: PointerEvent<SVGElement>) => void; onBandUp: () => void;
}

function AxisView({axis, x, lay, maxChars, dragging, brush, brushValue, onTitleDown, onTitleMove, onTitleUp, onTitleKey, onBandDown, onBandMove, onBandUp}: AxisProps) {
  const y = (u: number) => lay.bottom + (lay.top - lay.bottom) * u;
  const title = wrapTitle(axis.col.label, maxChars);
  const help = `${axis.col.label}. Drag sideways to reorder (or ← / → when focused). Drag along the axis to brush.`;
  const fmt = axis.kind === 'quantitative' ? formatterFor(axis.col) : String;
  return (
    <g className={`pc-axis${axis.spec.invert ? ' inverted' : ''}${dragging ? ' dragging' : ''}`} transform={`translate(${x},0)`}>
      <text className="axis-title" textAnchor="middle" y={lay.top - 38 - (title.length - 1) * 14} tabIndex={0} role="button" aria-label={help}
        onPointerDown={onTitleDown} onPointerMove={onTitleMove} onPointerUp={onTitleUp} onPointerCancel={onTitleUp} onKeyDown={onTitleKey}>
        {title.map((t, i) => <tspan key={i} x={0} dy={i ? 14 : 0}>{t}</tspan>)}
        <title>{help}</title>
      </text>
      <line className="axis-line" y1={lay.top} y2={lay.bottom} />
      {axis.kind === 'quantitative'
        ? <NumericTicks axis={axis} y={y} lay={lay} />
        : axis.categories.map(c => (
          <g key={c.label} transform={`translate(0,${y(c.u)})`}>
            <circle r={2.5} className="category-dot" />
            <text className="tick-label category" x={7} dy="0.32em" textAnchor="start">{c.label}<title>{`${c.label}: ${formatCount(c.count)}`}</title></text>
          </g>
        ))}
      {brush && <g className="brush">
        <rect x={-8} width={16} y={brush[0]} height={Math.max(1, brush[1] - brush[0])} />
        {brushValue?.kind === 'range' && <>
          <text className="brush-value" x={11} y={brush[0] - 3}>{fmt(axis.spec.invert ? brushValue.lo : brushValue.hi)}</text>
          <text className="brush-value" x={11} y={brush[1] + 11}>{fmt(axis.spec.invert ? brushValue.hi : brushValue.lo)}</text>
        </>}
      </g>}
      <rect className="brush-band" x={-12} width={24} y={lay.top - 4} height={lay.bottom - lay.top + 8}
        onPointerDown={onBandDown} onPointerMove={onBandMove} onPointerUp={onBandUp} onPointerCancel={onBandUp}>
        <title>{`Drag along ${axis.col.label} to brush`}</title>
      </rect>
      {axis.col.missing > 0 && <text className="axis-missing" textAnchor="middle" y={lay.bottom + 22}>{formatCount(axis.col.missing)} missing</text>}
    </g>
  );
}

function NumericTicks({axis, y, lay}: {axis: Extract<Axis, {kind: 'quantitative'}>; y: (u: number) => number; lay: Layout}) {
  const count = Math.max(3, Math.floor((lay.bottom - lay.top) / 48));
  const fmt = formatterFor(axis.col);
  const log = axis.spec.scale === 'log';
  let ticks = axis.scale.ticks(count).filter(v => { const u = axis.scale(v); return u >= -1e-9 && u <= 1 + 1e-9; });
  // Log axes: label 1-2-5 only, so dense log ticks stay readable.
  const label = (v: number) => {
    if (!log) return fmt(v);
    const m = v / 10 ** Math.floor(Math.log10(v) + 1e-9);
    return [1, 2, 5].some(d => Math.abs(m - d) < 1e-6) ? formatNumber(v) : '';
  };
  if (log && ticks.length > 40) ticks = ticks.filter(v => label(v));
  // Fixed ranges label their end values (as on the slides), unless a tick is already close by.
  if (axis.spec.domain.mode === 'fixed') {
    const span = Math.abs(axis.scale(axis.spec.domain.hi) - axis.scale(axis.spec.domain.lo));
    for (const end of [axis.spec.domain.lo, axis.spec.domain.hi]) {
      if (!ticks.some(t => Math.abs(axis.scale(t) - axis.scale(end)) < 0.04 * span)) ticks.push(end);
    }
  }
  return <>{ticks.map(v => (
    <g key={v} transform={`translate(0,${y(axis.scale(v))})`}>
      <line className="tick" x1={label(v) ? -4 : -2} x2={0} />
      <text className="tick-label" x={-7} dy="0.32em" textAnchor="end">{label(v)}</text>
    </g>
  ))}</>;
}
