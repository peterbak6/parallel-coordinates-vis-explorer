import {categoricalColumn} from '../../core/data/infer.ts';
import type {Column, ColumnMeta, QuantitativeColumn, Table} from '../../core/data/types.ts';
import {MAX_AXIS_CATEGORIES} from './spec.ts';

/** Why a numeric column cannot be treated as categories ('' when it can). */
export function asCategoryReason(col: Column): string {
  if (col.kind !== 'quantitative') return 'Only numeric columns can be switched to categories.';
  return col.distinct > MAX_AXIS_CATEGORIES
    ? `${col.label} has ${col.distinct > 1000 ? 'over 1,000' : col.distinct} distinct values; a column can be shown as categories when it has at most ${MAX_AXIS_CATEGORIES}.`
    : '';
}

/** Each distinct value becomes a category, kept in numeric order (declared, so "default order" = value order). */
export function numericAsCategories(col: QuantitativeColumn): {col: Column; order: string[]} {
  const distinct = [...new Set(Array.from(col.values).filter(v => !Number.isNaN(v)))].sort((a, b) => a - b);
  const order = distinct.map(String);
  const raw = Array.from(col.values, v => (Number.isNaN(v) ? null : String(v)));
  return {col: categoricalColumn(col.id, raw, {label: col.label, unit: col.unit, description: col.description, order}), order};
}

/**
 * The table the chart works with: the listed numeric columns replaced by categorical versions.
 * Values are unchanged; only how the column is treated. Returns metadata for the switched columns.
 */
export function deriveTable(table: Table, asCategories: string[] | undefined, meta: Record<string, ColumnMeta> = {}): {table: Table; meta: Record<string, ColumnMeta>; switched: Set<string>} {
  const switched = new Set<string>();
  const nextMeta = {...meta};
  if (!asCategories?.length) return {table, meta: nextMeta, switched};
  const columns = table.columns.map(c => {
    if (!asCategories.includes(c.id) || c.kind !== 'quantitative' || asCategoryReason(c)) return c;
    const {col, order} = numericAsCategories(c);
    switched.add(c.id);
    nextMeta[c.id] = {...meta[c.id], order};
    return col;
  });
  if (!switched.size) return {table, meta: nextMeta, switched};
  return {table: {...table, columns, byId: new Map(columns.map(c => [c.id, c]))}, meta: nextMeta, switched};
}
