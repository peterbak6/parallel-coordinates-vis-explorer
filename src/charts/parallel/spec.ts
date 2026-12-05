import {channelChoices, columnReason, resolveChannel, type ChannelChoice, type ChannelDef} from '../../core/encoding/channels.ts';
import {categoryView} from '../../core/encoding/categories.ts';
import type {Table} from '../../core/data/types.ts';

/** Most categories a categorical axis shows (beyond that, labels and positions become unreadable). */
export const MAX_AXIS_CATEGORIES = 30;
/** Parallel coordinates need at least two axes to draw a line. */
export const MIN_AXES = 2;
/** Axes chosen automatically when a dataset suggests none. */
const AUTO_AXES = 8;

/** Channels: an ordered list of axes (numeric or categorical) and one colour column. */
export const CHANNELS = {
  axis: {id: 'axis', label: 'Axis', accepts: ['quantitative', 'categorical'],
    check: c => (c.kind === 'categorical' && c.categories.length > MAX_AXIS_CATEGORIES
      ? `An axis shows at most ${MAX_AXIS_CATEGORIES} categories; ${c.label} has ${c.categories.length}` : '')},
  color: {id: 'color', label: 'Color', accepts: ['categorical'], allowLowCardinality: true, optional: true, noneLabel: 'None'},
} satisfies Record<string, ChannelDef>;

export interface ParallelSettings {
  /** Axis order per dataset id (axis lists rarely make sense across datasets). Missing = dataset default. */
  axesByDataset: Record<string, string[]>;
  /** Column id; `undefined` = not chosen yet (use dataset default), `null` = explicitly none. */
  color?: string | null;
  palette: string;
}

export const DEFAULT_SETTINGS: ParallelSettings = {axesByDataset: {}, palette: 'dark2'};

/** What a dataset may suggest under `defaults.parallel` in the manifest. */
export interface ParallelDefaults { axes?: string[]; color?: string | null }

/** Reads `defaults.parallel` defensively: the manifest is hand-written JSON. */
export function readDefaults(raw: Record<string, unknown> | undefined): ParallelDefaults {
  if (!raw) return {};
  const axes = Array.isArray(raw.axes) ? raw.axes.filter((a): a is string => typeof a === 'string') : undefined;
  const color = typeof raw.color === 'string' || raw.color === null ? raw.color : undefined;
  return {axes, color};
}

export interface Resolved {
  e: {axes: string[]; color: string | null; palette: string};
  /** `key:value` → reason the choice is unavailable (`axis:<id>` for axis checkboxes). */
  why: Map<string, string>;
}

const axisFits = (table: Table, id: string) => {
  const col = table.byId.get(id);
  return !!col && id !== table.idColumn && !columnReason(CHANNELS.axis, col);
};

/**
 * Effective axis order: the user's list if it still has two usable axes, else the dataset's suggestion,
 * else the first usable columns (numeric first). Duplicates and unknown columns are dropped.
 */
export function resolveAxes(table: Table, requested: string[] | undefined, suggested: string[] | undefined): string[] {
  const clean = (ids: string[] | undefined) => [...new Set((ids ?? []).filter(id => axisFits(table, id)))];
  for (const list of [clean(requested), clean(suggested)]) if (list.length >= MIN_AXES) return list;
  const usable = table.columns.filter(c => axisFits(table, c.id));
  return [...usable.filter(c => c.kind === 'quantitative'), ...usable.filter(c => c.kind === 'categorical')].slice(0, AUTO_AXES).map(c => c.id);
}

/** Every column with its reason ('' = usable as an axis). */
export function axisChoices(table: Table): ChannelChoice[] {
  return channelChoices(table, CHANNELS.axis);
}

/** First categorical column with a useful number of groups; low-cardinality numbers only as a last resort. */
function autoColor(table: Table): string | null {
  const fits = (c: Table['columns'][number]) => {
    if (c.id === table.idColumn) return false;
    const v = categoryView(c);
    return !!v && v.categories.length >= 2 && v.categories.length <= 12;
  };
  return (table.columns.find(c => c.kind === 'categorical' && fits(c)) ?? table.columns.find(fits))?.id ?? null;
}

/** Applies every availability rule once; the UI only reads `e` and `why`. */
export function resolve(table: Table, s: ParallelSettings, datasetId: string, hints: ParallelDefaults = {}): Resolved {
  const why = new Map<string, string>();
  const axes = resolveAxes(table, s.axesByDataset[datasetId], hints.axes);
  for (const c of axisChoices(table)) if (c.reason) why.set(`axis:${c.id}`, c.reason);
  if (axes.length <= MIN_AXES) for (const id of axes) why.set(`axis:${id}`, `Parallel coordinates need at least ${MIN_AXES} axes. Add another axis before removing this one.`);
  const colorHint = hints.color === undefined ? autoColor(table) : hints.color;
  const color = resolveChannel(table, CHANNELS.color, s.color, [colorHint]);
  if (!color) why.set('palette:', 'Choose a Color column to use a palette.');
  return {e: {axes, color, palette: s.palette}, why};
}

/** Adds an axis at the end, or removes it (never below the minimum). Returns the new order. */
export function toggleAxis(axes: string[], id: string): string[] {
  if (axes.includes(id)) return axes.length > MIN_AXES ? axes.filter(a => a !== id) : axes;
  return [...axes, id];
}
