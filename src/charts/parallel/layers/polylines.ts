import type {Layer} from '../../../core/render/layers.ts';
import {MUTED} from '../../../core/encoding/palettes.ts';
import {attract, bezierSegments, knots} from '../geometry.ts';
import {runs, type Batch} from '../model.ts';
import {PREVIEW_LINES, yOf, type Frame} from './frame.ts';

/** Length of the stub drawn next to a missing value. */
const STUB = 6;
/** Context lines (not selected / not highlighted) keep this share of the line opacity. */
const CONTEXT = 0.35;

/**
 * Strokes the given rows: straight, smooth or bundled, broken at missing values.
 * One stroke per row, so overlapping lines accumulate opacity (a single path would composite once
 * and hide where lines concentrate).
 */
function strokeRows(ctx: CanvasRenderingContext2D, f: Frame, rows: ArrayLike<number>) {
  const {axes, centres, groupCount, color} = f.model;
  const k = axes.length;
  const vals = new Float32Array(k);
  const curved = f.path !== 'straight';
  const beta = f.path === 'bundled' ? f.beta : 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    for (let a = 0; a < k; a++) vals[a] = axes[a].u[row];
    const g = centres && color ? color.classOf[row] : -1;
    ctx.beginPath();
    for (const run of runs(vals)) {
      const y0 = yOf(f, vals[run.from]);
      if (run.stubLeft) { ctx.moveTo(f.x[run.from] - STUB, y0); ctx.lineTo(f.x[run.from], y0); } else ctx.moveTo(f.x[run.from], y0);
      if (!curved || run.to === run.from) {
        for (let a = run.from + 1; a <= run.to; a++) ctx.lineTo(f.x[a], yOf(f, vals[a]));
      } else {
        const xs: number[] = [], ys: number[] = [], mids: number[] = [];
        for (let a = run.from; a <= run.to; a++) {
          xs.push(f.x[a]); ys.push(yOf(f, vals[a]));
          if (a < run.to) {
            const q = (vals[a] + vals[a + 1]) / 2;
            const c = g >= 0 && centres ? centres[a * groupCount + g] : NaN;
            mids.push(yOf(f, attract(q, c, beta)));
          }
        }
        for (const s of bezierSegments(knots(xs, ys, mids))) ctx.bezierCurveTo(s[0], s[1], s[2], s[3], s[4], s[5]);
      }
      if (run.stubRight) { const y1 = yOf(f, vals[run.to]); ctx.moveTo(f.x[run.to], y1); ctx.lineTo(f.x[run.to] + STUB, y1); }
    }
    ctx.stroke();
  }
}

/** Splits a batch into focus and context rows; in preview mode keeps every n-th row only. */
function split(f: Frame, batch: Batch, step: number): {focus: number[]; context: number[]} {
  const focus: number[] = [], context: number[] = [];
  const classOn = !f.highlight || f.highlight.has(batch.code);
  for (let i = 0; i < batch.rows.length; i += step) {
    const row = batch.rows[i];
    (classOn && (!f.selected || f.selected[row]) ? focus : context).push(row);
  }
  return {focus, context};
}

/**
 * Batches set the colour and drawing order. Rows outside the brushed selection or the legend highlight
 * are drawn first as faint grey context, then the rest in colour on top. Curves are clipped to the
 * plot area (a smooth curve may overshoot slightly between axes; that is constructed geometry).
 */
export const polylinesLayer: Layer<Frame> = {
  id: 'polylines',
  draw(ctx, f) {
    ctx.lineWidth = f.lineWidth;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.rect(0, f.top - 4, 1e5, f.bottom - f.top + 8);
    ctx.clip();
    const step = f.preview ? Math.max(1, Math.ceil(f.model.drawnRows / PREVIEW_LINES)) : 1;
    const parts = f.model.batches.map(b => ({b, ...split(f, b, step)}));
    if (f.highlight || f.selected) {
      ctx.globalAlpha = Math.max(0.015, f.opacity * CONTEXT);
      ctx.strokeStyle = MUTED;
      for (const p of parts) strokeRows(ctx, f, p.context);
    }
    ctx.globalAlpha = f.opacity;
    for (const p of parts) {
      ctx.strokeStyle = p.b.color;
      strokeRows(ctx, f, p.focus);
    }
  },
};
