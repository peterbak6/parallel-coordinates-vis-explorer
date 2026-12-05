import type {ParallelModel} from '../model.ts';

/** Everything a layer needs to paint one frame, in CSS pixels. */
export interface Frame {
  model: ParallelModel;
  /** Horizontal position of each axis, in axis order. */
  x: number[];
  /** Pixel y of the axis bottom (u = 0) and top (u = 1). */
  bottom: number;
  top: number;
  opacity: number;
  lineWidth: number;
}

export const yOf = (f: Frame, u: number) => f.bottom + (f.top - f.bottom) * u;
