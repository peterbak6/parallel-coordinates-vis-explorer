import * as d3 from 'd3';
import {formatterFor} from '../../core/encoding/format.ts';
import {unitScale, type CategoryEntry} from '../../core/encoding/scales.ts';
import {categoricalPalette, cycle, sequentialPalette} from '../../core/encoding/palettes.ts';
import type {CategoricalColumn, Column, QuantitativeColumn, Table} from '../../core/data/types.ts';
import type {AxisSpec, ColorScheme, Resolved} from './spec.ts';

/** Line colour when no Color column is chosen (course blue-grey; orange stays reserved for selections). */
export const LINE_COLOR = '#527c91';
/** Colour of rows whose Color value is missing. */
export const MISSING_COLOR = '#a39d97';
/** Shades used to draw continuous colour (visually continuous, few enough canvas paths). */
export const CONTINUOUS_STEPS = 32;

export interface CategoryTick { label: string; u: number; count: number }

/**
 * One axis. `u[row]` is the row's position in [0, 1] (0 = bottom, 1 = top), NaN when missing.
 * Inversion is already applied: `scale` maps data → u, so ticks and lines always agree.
 */
export type Axis =
  | {kind: 'quantitative'; spec: AxisSpec; col: QuantitativeColumn; u: Float32Array; scale: d3.ScaleContinuousNumeric<number, number>}
  | {kind: 'categorical'; spec: AxisSpec; col: CategoricalColumn; u: Float32Array; categories: CategoryTick[]};

/** Rows drawn in one colour, in one canvas path. `code` is the legend class (-1 = missing colour). */
export interface Batch { color: string; code: number; rows: Uint32Array }

export interface ColorModel {
  col: Column;
  scheme: Exclude<ColorScheme, 'none'>;
  /** Legend classes (categories, values or bins); empty for continuous colour. */
  entries: CategoryEntry[];
  missing: number;
  /** Class per row (-1 = missing). For continuous colour: the shade step. */
  classOf: Int32Array;
  ramp?: {domain: [number, number]; color: (v: number) => string};
}

export interface ParallelModel {
  axes: Axis[];
  rowCount: number;
  color: ColorModel | null;
  /** Drawing order: missing colour first; categories larger groups first; ordered classes low to high. */
  batches: Batch[];
  /** Rows with a missing value on at least one shown axis. */
  gapRows: number;
  /** Rows with no value on any shown axis (nothing to draw). */
  emptyRows: number;
  /** Rows left out because "only complete records" is on. */
  droppedRows: number;
  /** Lines actually drawn. */
  drawnRows: number;
  /**
   * Bundling: per adjacent axis pair and supplied group, the mean midpoint (u_a + u_b) / 2 of the group's
   * records that have both values. Index pair * groupCount + group; NaN when the group has none.
   */
  centres: Float32Array | null;
  groupCount: number;
}

/** Category k of n, evenly spaced with half a step of padding; the first category is at the top. */
export const categoryPosition = (k: number, n: number) => 1 - (k + 0.5) / n;

/** Data → [0, 1] for a numeric axis, honouring range mode, log and inversion. */
export function numericScale(col: QuantitativeColumn, spec: AxisSpec): d3.ScaleContinuousNumeric<number, number> {
  let s: d3.ScaleContinuousNumeric<number, number>;
  if (spec.domain.mode === 'fixed') s = (spec.scale === 'log' ? d3.scaleLog() : d3.scaleLinear()).domain([spec.domain.lo, spec.domain.hi]);
  else s = unitScale(spec.domain.mode === 'shared' ? {...col, extent: [spec.domain.lo, spec.domain.hi]} : col, spec.scale);
  return s.copy().range(spec.invert ? [1, 0] : [0, 1]);
}

export function buildAxis(col: Column, spec: AxisSpec, rowCount: number): Axis {
  const u = new Float32Array(rowCount);
  if (col.kind === 'quantitative') {
    const scale = numericScale(col, spec);
    for (let r = 0; r < rowCount; r++) { const v = col.values[r]; u[r] = Number.isNaN(v) ? NaN : scale(v); }
    return {kind: 'quantitative', spec, col, u, scale};
  }
  const n = col.categories.length;
  // rank[code] = position from the top
  const codes = col.categories.map((_, k) => k);
  if (spec.order === 'alpha') codes.sort((a, b) => col.categories[a].localeCompare(col.categories[b], 'en', {numeric: true}));
  const rank = new Int32Array(n);
  codes.forEach((code, i) => (rank[code] = i));
  const pos = (code: number) => { const p = categoryPosition(rank[code], n); return spec.invert ? 1 - p : p; };
  for (let r = 0; r < rowCount; r++) { const c = col.codes[r]; u[r] = c < 0 ? NaN : pos(c); }
  return {kind: 'categorical', spec, col, u, categories: col.categories.map((label, k) => ({label, u: pos(k), count: col.counts[k]}))};
}

/** Colour classes for the resolved scheme. Pure; the legend and the batches both use it. */
export function buildColor(col: Column, r: Resolved): ColorModel {
  const n = col.kind === 'quantitative' ? col.values.length : col.codes.length;
  const classOf = new Int32Array(n).fill(-1);
  const scheme = r.e.scheme as ColorModel['scheme'];
  if (col.kind === 'categorical') {
    const colors = categoricalPalette(r.e.palette).colors;
    classOf.set(col.codes);
    const entries = col.categories.map((label, code) => ({label, color: cycle(colors, code), count: col.counts[code], code}));
    return {col, scheme: 'categorical', entries, missing: col.missing, classOf};
  }
  // Lines are thin and often transparent: the lightest shade starts at 30 % of the ramp so it stays visible on white.
  const ramp = sequentialPalette(r.e.seqPalette).interpolate;
  const interp = (t: number) => ramp(0.3 + 0.7 * Math.max(0, Math.min(1, t)));
  const fmt = formatterFor(col);
  const [lo, hi] = col.extent;
  const counts: number[] = [];
  const tally = (row: number, k: number) => { classOf[row] = k; counts[k] = (counts[k] ?? 0) + 1; };
  if (scheme === 'values') {
    const values = [...new Set(Array.from(col.values).filter(v => !Number.isNaN(v)))].sort((a, b) => a - b);
    const index = new Map(values.map((v, i) => [v, i]));
    for (let row = 0; row < n; row++) { const v = col.values[row]; if (!Number.isNaN(v)) tally(row, index.get(v)!); }
    const shade = (i: number) => interp(values.length === 1 ? 1 : i / (values.length - 1));
    return {col, scheme, missing: col.missing, classOf, entries: values.map((v, i) => ({label: fmt(v), color: shade(i), count: counts[i] ?? 0, code: i}))};
  }
  if (scheme === 'continuous') {
    const span = hi - lo || 1;
    for (let row = 0; row < n; row++) { const v = col.values[row]; if (!Number.isNaN(v)) tally(row, Math.min(CONTINUOUS_STEPS - 1, Math.floor(((v - lo) / span) * CONTINUOUS_STEPS))); }
    return {col, scheme, missing: col.missing, classOf, entries: [], ramp: {domain: [lo, hi], color: v => interp((v - lo) / span)}};
  }
  // Equal-width bins over the data range; the last bin includes the maximum.
  const k = lo === hi ? 1 : Math.max(2, Math.round(r.e.bins));
  const w = (hi - lo) / k || 1;
  for (let row = 0; row < n; row++) { const v = col.values[row]; if (!Number.isNaN(v)) tally(row, Math.min(k - 1, Math.floor((v - lo) / w))); }
  const shade = (i: number) => interp(k === 1 ? 1 : i / (k - 1));
  const entries = Array.from({length: k}, (_, i) => ({label: k === 1 ? fmt(lo) : `${fmt(lo + i * w)}–${fmt(i === k - 1 ? hi : lo + (i + 1) * w)}`, color: shade(i), count: counts[i] ?? 0, code: i}));
  return {col, scheme: 'bins', missing: col.missing, classOf, entries};
}

/** Mean normalized midpoint per adjacent axis pair and group (records with both values only). */
export function groupCentres(axes: Axis[], groupOf: Int32Array, groupCount: number, rows: ArrayLike<number>): Float32Array {
  const pairs = Math.max(0, axes.length - 1);
  const sum = new Float64Array(pairs * groupCount), cnt = new Float64Array(pairs * groupCount);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], g = groupOf[row];
    if (g < 0) continue;
    for (let p = 0; p < pairs; p++) {
      const a = axes[p].u[row], b = axes[p + 1].u[row];
      if (Number.isNaN(a) || Number.isNaN(b)) continue;
      sum[p * groupCount + g] += (a + b) / 2; cnt[p * groupCount + g]++;
    }
  }
  return Float32Array.from(sum, (s, i) => (cnt[i] ? s / cnt[i] : NaN));
}

export function buildModel(table: Table, r: Resolved): ParallelModel {
  const n = table.rowCount;
  const axes = r.e.axes.map(spec => buildAxis(table.byId.get(spec.id)!, spec, n));

  let gapRows = 0, emptyRows = 0;
  const keep: number[] = [];
  for (let row = 0; row < n; row++) {
    let present = 0;
    for (const a of axes) if (!Number.isNaN(a.u[row])) present++;
    if (present < axes.length) gapRows++;
    if (present === 0) { emptyRows++; continue; }
    if (r.e.missing === 'complete' && present < axes.length) continue;
    keep.push(row);
  }
  const droppedRows = r.e.missing === 'complete' ? gapRows - emptyRows : 0;
  const base = {axes, rowCount: n, gapRows, emptyRows, droppedRows, drawnRows: keep.length};

  if (!r.e.color || r.e.scheme === 'none') {
    return {...base, color: null, batches: [{color: LINE_COLOR, code: 0, rows: Uint32Array.from(keep)}], centres: null, groupCount: 0};
  }
  const color = buildColor(table.byId.get(r.e.color)!, r);
  const classes = color.scheme === 'continuous' ? CONTINUOUS_STEPS : color.entries.length;
  const groups: number[][] = Array.from({length: classes}, () => []);
  const missing: number[] = [];
  for (const row of keep) { const c = color.classOf[row]; (c < 0 ? missing : groups[c]).push(row); }
  const order = groups.map((rows, code) => ({rows, code}));
  if (color.scheme === 'categorical') order.sort((a, b) => b.rows.length - a.rows.length);
  const shadeOf = (code: number) => (color.scheme === 'continuous' ? color.ramp!.color(color.ramp!.domain[0] + ((code + 0.5) / CONTINUOUS_STEPS) * (color.ramp!.domain[1] - color.ramp!.domain[0])) : color.entries[code].color);
  const batches: Batch[] = [];
  if (missing.length) batches.push({color: MISSING_COLOR, code: -1, rows: Uint32Array.from(missing)});
  for (const g of order) if (g.rows.length) batches.push({color: shadeOf(g.code), code: g.code, rows: Uint32Array.from(g.rows)});
  const bundled = r.e.path === 'bundled' && color.scheme === 'categorical';
  const centres = bundled ? groupCentres(axes, color.classOf, classes, keep) : null;
  return {...base, color, batches, centres, groupCount: bundled ? classes : 0};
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
