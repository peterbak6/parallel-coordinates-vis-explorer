import type * as d3 from 'd3';
import {categoryView} from '../../core/encoding/categories.ts';
import {categoricalColor, unitScale, type CategoricalColorScale} from '../../core/encoding/scales.ts';
import {categoricalPalette} from '../../core/encoding/palettes.ts';
import type {CategoricalColumn, Column, QuantitativeColumn, Table} from '../../core/data/types.ts';
import type {Resolved} from './spec.ts';

/** Line colour when no Color column is chosen (course blue-grey; orange stays reserved for selections). */
export const LINE_COLOR = '#527c91';
/** Colour of rows whose Color value is missing. */
export const MISSING_COLOR = '#a39d97';

export interface CategoryTick { label: string; u: number; count: number }

/**
 * One axis. `u[row]` is the row's position on the axis in [0, 1] (0 = bottom, 1 = top), NaN when missing.
 * Numeric axes keep their unit scale for ticks; categorical axes list their category positions.
 */
export type Axis =
  | {kind: 'quantitative'; col: QuantitativeColumn; u: Float32Array; scale: d3.ScaleContinuousNumeric<number, number>}
  | {kind: 'categorical'; col: CategoricalColumn; u: Float32Array; categories: CategoryTick[]};

/** Rows drawn in one colour, in one canvas path. */
export interface Batch { color: string; rows: Uint32Array }

export interface ParallelModel {
  axes: Axis[];
  rowCount: number;
  color: {col: CategoricalColumn; scale: CategoricalColorScale} | null;
  /** Drawing order: missing colour first, then larger groups below smaller ones. */
  batches: Batch[];
  /** Rows with a missing value on at least one shown axis (their paths break there). */
  gapRows: number;
  /** Rows with no value on any shown axis (nothing to draw). */
  emptyRows: number;
}

/** Category k of n, evenly spaced with half a step of padding; the first category is at the top. */
export const categoryPosition = (k: number, n: number) => 1 - (k + 0.5) / n;

export function buildAxis(col: Column, rowCount: number): Axis {
  const u = new Float32Array(rowCount);
  if (col.kind === 'quantitative') {
    const scale = unitScale(col, 'linear');
    for (let r = 0; r < rowCount; r++) { const v = col.values[r]; u[r] = Number.isNaN(v) ? NaN : scale(v); }
    return {kind: 'quantitative', col, u, scale};
  }
  const n = col.categories.length;
  for (let r = 0; r < rowCount; r++) { const c = col.codes[r]; u[r] = c < 0 ? NaN : categoryPosition(c, n); }
  return {kind: 'categorical', col, u, categories: col.categories.map((label, k) => ({label, u: categoryPosition(k, n), count: col.counts[k]}))};
}

export function buildModel(table: Table, r: Resolved): ParallelModel {
  const n = table.rowCount;
  const axes = r.e.axes.map(id => buildAxis(table.byId.get(id)!, n));

  let gapRows = 0, emptyRows = 0;
  for (let row = 0; row < n; row++) {
    let present = 0;
    for (const a of axes) if (!Number.isNaN(a.u[row])) present++;
    if (present < axes.length) gapRows++;
    if (present === 0) emptyRows++;
  }

  const colorCol = r.e.color ? categoryView(table.byId.get(r.e.color)!) : null;
  if (!colorCol) return {axes, rowCount: n, color: null, batches: [{color: LINE_COLOR, rows: Uint32Array.from({length: n}, (_, i) => i)}], gapRows, emptyRows};

  const scale = categoricalColor(colorCol, categoricalPalette(r.e.palette).colors);
  const groups: number[][] = colorCol.categories.map(() => []);
  const missing: number[] = [];
  for (let row = 0; row < n; row++) { const c = colorCol.codes[row]; (c < 0 ? missing : groups[c]).push(row); }
  const order = groups.map((rows, code) => ({rows, code})).sort((a, b) => b.rows.length - a.rows.length);
  const batches: Batch[] = [];
  if (missing.length) batches.push({color: MISSING_COLOR, rows: Uint32Array.from(missing)});
  for (const g of order) if (g.rows.length) batches.push({color: scale.colorOfCode[g.code], rows: Uint32Array.from(g.rows)});
  return {axes, rowCount: n, color: {col: colorCol, scale}, batches, gapRows, emptyRows};
}

/**
 * A row's drawable pieces: runs of consecutive axes that have a value.
 * A run that ends next to a missing value gets a short stub on that side, so a value
 * between two gaps (a run of one axis) is still visible. Missing is never drawn as zero.
 */
export interface Run { from: number; to: number; stubLeft: boolean; stubRight: boolean }

export function runs(values: ArrayLike<number>): Run[] {
  const out: Run[] = [];
  const n = values.length;
  let i = 0;
  while (i < n) {
    if (Number.isNaN(values[i])) { i++; continue; }
    let j = i;
    while (j + 1 < n && !Number.isNaN(values[j + 1])) j++;
    out.push({from: i, to: j, stubLeft: i > 0, stubRight: j < n - 1});
    i = j + 1;
  }
  return out;
}

/** Line opacity fitted to the number of lines: ~85 % for 30 lines, ~13 % for 2,000, ~6 % for 10,000. */
export function autoOpacity(lines: number): number {
  return Math.max(0.04, Math.min(0.85, 6 / Math.sqrt(Math.max(1, lines))));
}
