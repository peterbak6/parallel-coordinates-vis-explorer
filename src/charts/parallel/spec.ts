import {channelChoices, columnReason, resolveChannel, type ChannelChoice, type ChannelDef} from '../../core/encoding/channels.ts';
import {categoryView} from '../../core/encoding/categories.ts';
import {formatNumber} from '../../core/encoding/format.ts';
import {logReason} from '../../core/encoding/scales.ts';
import type {ColumnMeta, Table} from '../../core/data/types.ts';

/** Most categories a categorical axis shows (beyond that, labels and positions become unreadable). */
export const MAX_AXIS_CATEGORIES = 30;
/** Parallel coordinates need at least two axes to draw a line. */
export const MIN_AXES = 2;
/** Axes chosen automatically when a dataset suggests none. */
const AUTO_AXES = 8;
/** Integer columns with at most this many distinct values are coloured one shade per value. */
export const MAX_VALUE_CLASSES = 12;

/** Channels: an ordered list of axes (numeric or categorical) and one colour column. */
export const CHANNELS = {
  axis: {id: 'axis', label: 'Axis', accepts: ['quantitative', 'categorical'],
    check: c => (c.kind === 'categorical' && c.categories.length > MAX_AXIS_CATEGORIES
      ? `An axis shows at most ${MAX_AXIS_CATEGORIES} categories; ${c.label} has ${c.categories.length}` : '')},
  color: {id: 'color', label: 'Color', accepts: ['categorical', 'quantitative'], optional: true, noneLabel: 'None'},
} satisfies Record<string, ChannelDef>;

export type ScaleType = 'linear' | 'log';
/** Independent: each axis its own data range. Fixed: ranges declared by the dataset. Shared: one range per unit. */
export type RangeMode = 'independent' | 'fixed' | 'shared';
export type PathMode = 'straight' | 'smooth' | 'bundled';
export type MissingMode = 'break' | 'complete';
export type ColorMode = 'binned' | 'continuous';
/** Category order on a categorical axis: as declared (ordinal) or by frequency, or alphabetical. */
export type CategoryOrder = 'default' | 'alpha';
export type OpacityMode = 'auto' | 'manual';

/** What the user changed on one axis; unset fields fall back to the dataset's suggestion. */
export interface AxisOptions { invert?: boolean; scale?: ScaleType; order?: CategoryOrder }

export interface ParallelSettings {
  /** Axis order per dataset id (axis lists rarely make sense across datasets). Missing = dataset default. */
  axesByDataset: Record<string, string[]>;
  /** Per dataset, per column. */
  axisOptions: Record<string, Record<string, AxisOptions>>;
  /** Per dataset: numeric columns the user switched to categories. */
  asCategories: Record<string, string[]>;
  /** Column id; `undefined` = not chosen yet (use dataset default), `null` = explicitly none. */
  color?: string | null;
  palette: string;
  seqPalette: string;
  colorMode: ColorMode;
  bins: number;
  range: RangeMode;
  path: PathMode;
  /** Bundling strength: 0 = smooth curves, 1 = each group through one shared point between axes. */
  beta: number;
  opacityMode: OpacityMode;
  opacity: number;
  lineWidth: number;
  missing: MissingMode;
}

export const DEFAULT_SETTINGS: ParallelSettings = {
  axesByDataset: {}, axisOptions: {}, asCategories: {}, palette: 'dark2', seqPalette: 'oranges', colorMode: 'binned', bins: 5,
  range: 'independent', path: 'straight', beta: 0.4, opacityMode: 'auto', opacity: 0.3, lineWidth: 1.2, missing: 'break',
};

/** What a dataset may suggest under `defaults.parallel` in the manifest. */
export interface ParallelDefaults {
  axes?: string[];
  color?: string | null;
  log?: string[];
  invert?: string[];
  /** Fixed ranges in data units, e.g. the slides' Iris ranges in cm. */
  domains?: Record<string, [number, number]>;
}

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((a): a is string => typeof a === 'string') : undefined);

/** Reads `defaults.parallel` defensively: the manifest is hand-written JSON. */
export function readDefaults(raw: Record<string, unknown> | undefined): ParallelDefaults {
  if (!raw) return {};
  const color = typeof raw.color === 'string' || raw.color === null ? raw.color : undefined;
  let domains: Record<string, [number, number]> | undefined;
  if (raw.domains && typeof raw.domains === 'object') {
    domains = {};
    for (const [k, v] of Object.entries(raw.domains as Record<string, unknown>)) {
      if (Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && Number.isFinite(n)) && v[0] < v[1]) domains[k] = [v[0], v[1]];
    }
  }
  const out: ParallelDefaults = {axes: strings(raw.axes), color, log: strings(raw.log), invert: strings(raw.invert), domains};
  for (const k of Object.keys(out) as (keyof ParallelDefaults)[]) if (out[k] === undefined) delete out[k];
  return out;
}

/** Where a numeric axis takes its range from. */
export type AxisDomain = {mode: 'data'} | {mode: 'fixed'; lo: number; hi: number} | {mode: 'shared'; lo: number; hi: number; unit: string};

export interface AxisSpec {
  id: string;
  kind: 'quantitative' | 'categorical';
  invert: boolean;
  scale: ScaleType;
  order: CategoryOrder;
  domain: AxisDomain;
  /** Categorical axis whose order was declared (ordinal levels), so "default" means "declared order". */
  declaredOrder: boolean;
}

/** How lines get their colour. */
export type ColorScheme = 'none' | 'categorical' | 'values' | 'bins' | 'continuous';

export interface Resolved {
  e: {
    axes: AxisSpec[];
    color: string | null;
    scheme: ColorScheme;
    palette: string; seqPalette: string; bins: number;
    range: RangeMode; path: PathMode; beta: number;
    opacity: number | 'auto'; lineWidth: number; missing: MissingMode;
    /** Plain-language statement of the axis ranges, for the subtitle. */
    rangeNote: string;
  };
  /** `key:value` → reason the choice is unavailable. */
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

const list = (names: string[]) => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`);

/** Applies every availability rule once; the UI only reads `e` and `why`. */
export function resolve(table: Table, s: ParallelSettings, datasetId: string, hints: ParallelDefaults = {}, meta: Record<string, ColumnMeta> = {}): Resolved {
  const why = new Map<string, string>();
  const ids = resolveAxes(table, s.axesByDataset[datasetId], hints.axes);
  for (const c of axisChoices(table)) if (c.reason) why.set(`axis:${c.id}`, c.reason);
  if (ids.length <= MIN_AXES) for (const id of ids) why.set(`axis:${id}`, `Parallel coordinates need at least ${MIN_AXES} axes. Add another axis before removing this one.`);

  // ---- Ranges
  const label = (id: string) => table.byId.get(id)!.label;
  const numeric = ids.filter(id => table.byId.get(id)!.kind === 'quantitative');
  const extentOf = (id: string) => { const c = table.byId.get(id)!; return c.kind === 'quantitative' ? c.extent : [NaN, NaN]; };
  const declared = hints.domains ?? {};
  const fixedFits = (id: string) => { const d = declared[id], [lo, hi] = extentOf(id); return !!d && d[0] <= lo && d[1] >= hi; };
  if (!Object.keys(declared).length) why.set('range:fixed', 'This dataset declares no fixed ranges.');
  else if (!numeric.some(fixedFits)) why.set('range:fixed', 'None of the shown axes has a declared fixed range that covers its data.');
  const byUnit = new Map<string, string[]>();
  for (const id of numeric) { const u = table.byId.get(id)!.unit; if (u) byUnit.set(u, [...(byUnit.get(u) ?? []), id]); }
  const sharedGroups = [...byUnit].filter(([, g]) => g.length >= 2);
  if (!sharedGroups.length) why.set('range:shared', 'Shared ranges need at least two shown numeric axes with the same unit.');
  const range: RangeMode = why.has(`range:${s.range}`) ? 'independent' : s.range;
  const sharedOf = new Map<string, {lo: number; hi: number; unit: string}>();
  for (const [unit, g] of sharedGroups) {
    const lo = Math.min(...g.map(id => extentOf(id)[0])), hi = Math.max(...g.map(id => extentOf(id)[1]));
    for (const id of g) sharedOf.set(id, {lo, hi, unit});
  }

  // ---- Axes
  const opts = s.axisOptions[datasetId] ?? {};
  const axes: AxisSpec[] = ids.map(id => {
    const col = table.byId.get(id)!;
    const o = opts[id] ?? {};
    const invert = o.invert ?? (hints.invert?.includes(id) ?? false);
    if (col.kind === 'categorical') {
      return {id, kind: 'categorical', invert, scale: 'linear', order: o.order ?? 'default', domain: {mode: 'data'}, declaredOrder: !!meta[id]?.order?.length};
    }
    let domain: AxisDomain = {mode: 'data'};
    if (range === 'fixed' && fixedFits(id)) domain = {mode: 'fixed', lo: declared[id][0], hi: declared[id][1]};
    if (range === 'shared' && sharedOf.has(id)) domain = {mode: 'shared', ...sharedOf.get(id)!};
    const lo = domain.mode === 'data' ? col.extent[0] : domain.lo;
    const logWhy = lo > 0 ? ''
      : domain.mode === 'fixed' ? `Log needs a range above zero; the fixed range of ${col.label} starts at ${formatNumber(lo)}`
      : domain.mode === 'shared' ? `Log needs values above zero; the shared ${domain.unit} range starts at ${formatNumber(lo)}`
      : logReason(col);
    if (logWhy) why.set(`log:${id}`, logWhy);
    const want: ScaleType = o.scale ?? (hints.log?.includes(id) ? 'log' : 'linear');
    return {id, kind: 'quantitative', invert, scale: want === 'log' && !logWhy ? 'log' : 'linear', order: 'default', domain, declaredOrder: false};
  });

  const notes: string[] = [];
  if (range === 'independent') notes.push('each axis spans its own data range');
  if (range === 'fixed') {
    const fixed = axes.filter(a => a.domain.mode === 'fixed').map(a => label(a.id));
    const rest = numeric.filter(id => !axes.find(a => a.id === id && a.domain.mode === 'fixed')).map(label);
    notes.push(`fixed ranges declared by the dataset on ${list(fixed)}`);
    if (rest.length) notes.push(`own data range on ${list(rest)}`);
  }
  if (range === 'shared') {
    notes.push(`shared range per unit: ${sharedGroups.map(([u, g]) => `${u} (${g.length} axes)`).join(', ')}`);
    const rest = numeric.filter(id => !sharedOf.has(id)).map(label);
    if (rest.length) notes.push(`own data range on ${list(rest)}`);
  }
  const logs = axes.filter(a => a.scale === 'log').map(a => label(a.id));
  if (logs.length) notes.push(`log scale on ${list(logs)}`);
  const inverted = axes.filter(a => a.invert).map(a => label(a.id));
  if (inverted.length) notes.push(`inverted: ${list(inverted)}`);

  // ---- Colour
  const colorHint = hints.color === undefined ? autoColor(table) : hints.color;
  const color = resolveChannel(table, CHANNELS.color, s.color, [colorHint]);
  const colorCol = color ? table.byId.get(color)! : null;
  let scheme: ColorScheme = 'none';
  if (colorCol?.kind === 'categorical') scheme = 'categorical';
  else if (colorCol?.kind === 'quantitative') {
    scheme = colorCol.integer && colorCol.distinct <= MAX_VALUE_CLASSES ? 'values' : s.colorMode === 'continuous' ? 'continuous' : 'bins';
    if (scheme === 'values') why.set('colorMode:', `${colorCol.label} has ${colorCol.distinct} distinct values; each value gets its own shade.`);
  }
  if (!color) why.set('palette:', 'Choose a Color column to use a palette.');
  if (scheme !== 'bins') why.set('bins:', scheme === 'continuous' ? 'Continuous colour has no classes.' : 'Classes apply to binned numeric colour.');

  // ---- Lines
  if (scheme !== 'categorical') {
    why.set('path:bundled', colorCol?.kind === 'quantitative'
      ? `Bundling needs supplied groups. ${colorCol.label} is numeric: colour lines by a categorical column.`
      : 'Bundling needs supplied groups: colour lines by a categorical column.');
  }
  const path: PathMode = why.has(`path:${s.path}`) ? 'smooth' : s.path;
  if (path !== 'bundled') why.set('beta:', 'Bundling strength applies to bundled lines.');

  return {
    e: {axes, color, scheme, palette: s.palette, seqPalette: s.seqPalette, bins: s.bins, range, path, beta: s.beta,
      opacity: s.opacityMode === 'auto' ? 'auto' : s.opacity, lineWidth: s.lineWidth, missing: s.missing, rangeNote: notes.join(' · ')},
    why,
  };
}

/** Adds an axis at the end, or removes it (never below the minimum). Returns the new order. */
export function toggleAxis(axes: string[], id: string): string[] {
  if (axes.includes(id)) return axes.length > MIN_AXES ? axes.filter(a => a !== id) : axes;
  return [...axes, id];
}

/** Moves an axis to position `to` (clamped). */
export function moveAxis(axes: string[], id: string, to: number): string[] {
  const from = axes.indexOf(id);
  if (from < 0) return axes;
  const next = axes.filter(a => a !== id);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, id);
  return next;
}
