import type {ParallelModel} from '../model.ts';
import type {PathMode} from '../spec.ts';

/** Everything a layer needs to paint one frame, in CSS pixels. */
export interface Frame {
  model: ParallelModel;
  /** Horizontal position of each axis, in axis order (a dragged axis follows the pointer). */
  x: number[];
  /** Pixel y of the axis bottom (u = 0) and top (u = 1). */
  bottom: number;
  top: number;
  opacity: number;
  lineWidth: number;
  path: PathMode;
  beta: number;
  /** While an axis is dragged: draw an evenly spaced sample of at most PREVIEW_LINES lines. Exact drawing on release. */
  preview: boolean;
  /** Legend classes highlighted; null = none (everything drawn normally). */
  highlight: Set<number> | null;
  /** Brushed selection: 1 = selected; null = no brush. */
  selected: Uint8Array | null;
}

export const yOf = (f: Frame, u: number) => f.bottom + (f.top - f.bottom) * u;

/** Most lines drawn while an axis is being dragged. */
export const PREVIEW_LINES = 2000;
