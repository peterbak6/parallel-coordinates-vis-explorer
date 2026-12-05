import {cellText} from '../../core/data/infer.ts';
import {formatterFor} from '../../core/encoding/format.ts';
import type {Table} from '../../core/data/types.ts';
import type {Axis} from './model.ts';

/**
 * A brush is stored in data units (a value range, or a set of categories), never in pixels,
 * so it survives reordering, inversion and scale changes.
 */
export type Brush = {kind: 'range'; lo: number; hi: number} | {kind: 'categories'; values: string[]};
export type Brushes = Record<string, Brush>;

/** Brushes on shown axes whose kind still matches the column (e.g. not after switching it to categories). */
export function activeBrushes(table: Table, axisIds: string[], brushes: Brushes): [string, Brush][] {
  return axisIds.flatMap(id => {
    const b = brushes[id], col = table.byId.get(id);
    if (!b || !col) return [];
    const ok = (b.kind === 'range' && col.kind === 'quantitative') || (b.kind === 'categories' && col.kind === 'categorical' && b.values.length > 0);
    return ok ? [[id, b] as [string, Brush]] : [];
  });
}

/**
 * Rows satisfying every brush (AND). A row missing a value on a brushed axis is not selected.
 * Returns null when no brush is active.
 */
export function selectRows(table: Table, active: [string, Brush][]): {mask: Uint8Array; count: number} | null {
  if (!active.length) return null;
  const n = table.rowCount;
  const mask = new Uint8Array(n).fill(1);
  for (const [id, b] of active) {
    const col = table.byId.get(id)!;
    if (b.kind === 'range' && col.kind === 'quantitative') {
      for (let r = 0; r < n; r++) { const v = col.values[r]; if (!(v >= b.lo && v <= b.hi)) mask[r] = 0; }
    } else if (b.kind === 'categories' && col.kind === 'categorical') {
      const keep = new Set(b.values.map(v => col.categories.indexOf(v)).filter(k => k >= 0));
      for (let r = 0; r < n; r++) if (!keep.has(col.codes[r])) mask[r] = 0;
    }
  }
  let count = 0;
  for (let r = 0; r < n; r++) count += mask[r];
  return {mask, count};
}

/** u (0 = bottom, 1 = top) for a pixel y. */
const uOf = (y: number, top: number, bottom: number) => (bottom - y) / (bottom - top);

/** A brush from a pixel span on an axis; null when the span selects nothing. */
export function brushFromPixels(axis: Axis, y0: number, y1: number, top: number, bottom: number): Brush | null {
  const ya = Math.max(top, Math.min(y0, y1)), yb = Math.min(bottom, Math.max(y0, y1));
  if (yb - ya < 2) return null;
  const ua = uOf(yb, top, bottom), ub = uOf(ya, top, bottom); // ua < ub
  if (axis.kind === 'quantitative') {
    const a = axis.scale.invert(ua), b = axis.scale.invert(ub);
    return {kind: 'range', lo: Math.min(a, b), hi: Math.max(a, b)};
  }
  const values = axis.categories.filter(c => c.u >= ua && c.u <= ub).map(c => c.label);
  return values.length ? {kind: 'categories', values} : null;
}

/** Pixel span [yTop, yBottom] of a brush on an axis, or null if it shows nothing there. */
export function brushPixels(axis: Axis, b: Brush, top: number, bottom: number): [number, number] | null {
  const y = (u: number) => bottom + (top - bottom) * u;
  if (b.kind === 'range' && axis.kind === 'quantitative') {
    const ya = y(axis.scale(b.lo)), yb = y(axis.scale(b.hi));
    return [Math.max(top, Math.min(ya, yb)), Math.min(bottom, Math.max(ya, yb))];
  }
  if (b.kind === 'categories' && axis.kind === 'categorical') {
    const us = axis.categories.filter(c => b.values.includes(c.label)).map(c => c.u);
    if (!us.length) return null;
    const half = 0.5 / axis.categories.length;
    return [y(Math.min(1, Math.max(...us) + half)), y(Math.max(0, Math.min(...us) - half))];
  }
  return null;
}

/** Readable constraint, e.g. "Petal length 5–6.9 cm" or "Species: Setosa, Virginica". */
export function describeBrush(table: Table, id: string, b: Brush): string {
  const col = table.byId.get(id)!;
  if (b.kind === 'categories') return `${col.label}: ${b.values.join(', ')}`;
  const f = col.kind === 'quantitative' ? formatterFor(col) : String;
  return `${col.label} ${f(b.lo)}–${f(b.hi)}${col.unit ? ` ${col.unit}` : ''}`;
}

/** Names of the selected rows (id column), up to `max`. */
export function selectedNames(table: Table, mask: Uint8Array, max = 12): string[] {
  const col = table.idColumn ? table.byId.get(table.idColumn) : undefined;
  const out: string[] = [];
  for (let r = 0; r < mask.length && out.length < max; r++) if (mask[r]) out.push(col ? cellText(col, r, String) : `row ${r + 1}`);
  return out;
}
