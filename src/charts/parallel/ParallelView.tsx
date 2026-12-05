import {useEffect, useRef} from 'react';
import {fitCanvas, frameScheduler} from '../../core/render/canvas.ts';
import {drawLayers} from '../../core/render/layers.ts';
import {formatCount, formatterFor} from '../../core/encoding/format.ts';
import {wrapTitle, type Layout} from './layout.ts';
import type {Axis, ParallelModel} from './model.ts';
import {polylinesLayer} from './layers/polylines.ts';
import type {Frame} from './layers/frame.ts';

const LAYERS = [polylinesLayer];

interface Props { lay: Layout; model: ParallelModel; opacity: number; lineWidth: number }

/** Canvas for the lines (thousands of rows), SVG on top for axes, ticks and labels. */
export function ParallelView({lay, model, opacity, lineWidth}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const frame: Frame = {model, x: lay.x, top: lay.top, bottom: lay.bottom, opacity, lineWidth};
    const scheduler = frameScheduler(() => {
      const ctx = fitCanvas(canvas, lay.width, lay.height);
      ctx.clearRect(0, 0, lay.width, lay.height);
      drawLayers(ctx, LAYERS, frame);
    });
    scheduler.request();
    return scheduler.cancel;
  }, [model, lay, opacity, lineWidth]);

  const maxChars = Math.max(6, Math.floor(lay.labelWidth / 6.6));
  return (
    <>
      <canvas ref={canvasRef} className="plot-canvas" aria-hidden="true" />
      <svg className="plot-overlay pc-axes" width={lay.width} height={lay.height} role="img"
        aria-label={`Parallel coordinates with ${model.axes.length} axes: ${model.axes.map(a => a.col.label).join(', ')}. ${formatCount(model.rowCount)} records.`}>
        {model.axes.map((a, i) => <AxisView key={a.col.id} axis={a} x={lay.x[i]} lay={lay} maxChars={maxChars} />)}
      </svg>
    </>
  );
}

function AxisView({axis, x, lay, maxChars}: {axis: Axis; x: number; lay: Layout; maxChars: number}) {
  const y = (u: number) => lay.bottom + (lay.top - lay.bottom) * u;
  const title = wrapTitle(axis.col.label, maxChars);
  const sub = axis.kind === 'categorical' ? 'categories' : axis.col.unit ?? '';
  // Category labels sit right of the axis (numeric tick labels sit left), with a white halo over the lines.
  return (
    <g className="pc-axis" transform={`translate(${x},0)`}>
      <text className="axis-title" textAnchor="middle" y={lay.top - 30 - (title.length - 1) * 14}>
        {title.map((t, i) => <tspan key={i} x={0} dy={i ? 14 : 0}>{t}</tspan>)}
        <title>{axis.col.label}{axis.col.description ? ` · ${axis.col.description}` : ''}</title>
      </text>
      <text className="axis-unit" textAnchor="middle" y={lay.top - 14}>{sub}</text>
      <line className="axis-line" y1={lay.top} y2={lay.bottom} />
      {axis.kind === 'quantitative'
        ? <NumericTicks axis={axis} y={y} lay={lay} />
        : axis.categories.map(c => (
          <g key={c.label} transform={`translate(0,${y(c.u)})`}>
            <circle r={2.5} className="category-dot" />
            <text className="tick-label category" x={7} dy="0.32em" textAnchor="start">{c.label}<title>{`${c.label}: ${formatCount(c.count)}`}</title></text>
          </g>
        ))}
      {axis.col.missing > 0 && <text className="axis-missing" textAnchor="middle" y={lay.bottom + 22}>{formatCount(axis.col.missing)} missing</text>}
    </g>
  );
}

function NumericTicks({axis, y, lay}: {axis: Extract<Axis, {kind: 'quantitative'}>; y: (u: number) => number; lay: Layout}) {
  const count = Math.max(3, Math.floor((lay.bottom - lay.top) / 48));
  const fmt = formatterFor(axis.col);
  const ticks = axis.scale.ticks(count).filter(v => { const u = axis.scale(v); return u >= -1e-9 && u <= 1 + 1e-9; });
  return <>{ticks.map(v => (
    <g key={v} transform={`translate(0,${y(axis.scale(v))})`}>
      <line className="tick" x1={-4} x2={0} />
      <text className="tick-label" x={-7} dy="0.32em" textAnchor="end">{fmt(v)}</text>
    </g>
  ))}</>;
}
