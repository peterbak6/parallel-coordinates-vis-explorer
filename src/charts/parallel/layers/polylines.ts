import type {Layer} from '../../../core/render/layers.ts';
import {runs} from '../model.ts';
import {yOf, type Frame} from './frame.ts';

/** Length of the stub drawn next to a missing value. */
const STUB = 6;

/**
 * One path per colour batch: every row is a polyline through its axis positions,
 * broken at missing values (with short stubs), never routed through zero.
 */
export const polylinesLayer: Layer<Frame> = {
  id: 'polylines',
  draw(ctx, f) {
    const {axes} = f.model;
    const k = axes.length;
    const vals = new Float32Array(k);
    ctx.globalAlpha = f.opacity;
    ctx.lineWidth = f.lineWidth;
    ctx.lineJoin = 'round';
    for (const batch of f.model.batches) {
      ctx.strokeStyle = batch.color;
      ctx.beginPath();
      for (const row of batch.rows) {
        for (let a = 0; a < k; a++) vals[a] = axes[a].u[row];
        for (const run of runs(vals)) {
          const y0 = yOf(f, vals[run.from]);
          if (run.stubLeft) { ctx.moveTo(f.x[run.from] - STUB, y0); ctx.lineTo(f.x[run.from], y0); } else ctx.moveTo(f.x[run.from], y0);
          for (let a = run.from + 1; a <= run.to; a++) ctx.lineTo(f.x[a], yOf(f, vals[a]));
          if (run.stubRight) { const y1 = yOf(f, vals[run.to]); ctx.moveTo(f.x[run.to], y1); ctx.lineTo(f.x[run.to] + STUB, y1); }
        }
      }
      ctx.stroke();
    }
  },
};
