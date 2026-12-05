import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inferTable} from '../../core/data/infer.ts';
import {autoOpacity, buildModel, categoryPosition, groupCentres, runs, LINE_COLOR, MISSING_COLOR} from './model.ts';
import {DEFAULT_SETTINGS, MIN_AXES, moveAxis, readDefaults, resolve, resolveAxes, toggleAxis, type ParallelSettings} from './spec.ts';
import {layout, wrapTitle} from './layout.ts';
import {attract, bezierSegments, knots} from './geometry.ts';
import {asCategoryReason, deriveTable} from './derive.ts';

const S = (patch: Partial<ParallelSettings> = {}): ParallelSettings => ({...DEFAULT_SETTINGS, ...patch});
const many = Array.from({length: 40}, (_, i) => `c${i}`);
const table = inferTable([
  {id: 'a', x: '1', y: '10', z: '', g: 'p', big: many[0], w: '0'},
  {id: 'b', x: '2', y: '', z: '5', g: 'q', big: many[1], w: '4'},
  {id: 'c', x: '3', y: '30', z: '7', g: 'p', big: many[2], w: '8'},
  ...many.slice(3).map((b, i) => ({id: `r${i}`, x: '', y: '', z: '', g: '', big: b, w: ''})),
], {x: {unit: 'cm'}, y: {unit: 'cm'}, z: {unit: 'kg'}}, 'id');
const ids = (r: ReturnType<typeof resolve>) => r.e.axes.map(a => a.id);

test('axes: requested order kept, unknown and duplicate columns dropped, too-many-category columns refused', () => {
  assert.deepEqual(resolveAxes(table, ['z', 'x', 'z', 'nope'], ['x', 'y']), ['z', 'x']);
  assert.deepEqual(resolveAxes(table, ['nope', 'x'], ['x', 'y', 'g']), ['x', 'y', 'g']);
  assert.deepEqual(resolveAxes(table, undefined, ['big', 'x']), ['x', 'y', 'z', 'w', 'g']);
  assert.deepEqual(moveAxis(['a', 'b', 'c'], 'c', 0), ['c', 'a', 'b']);
  assert.deepEqual(moveAxis(['a', 'b', 'c'], 'a', 9), ['b', 'c', 'a']);
});

test('resolve: defaults, colour, minimum axes locked with a reason', () => {
  const r = resolve(table, S(), 'demo', readDefaults({axes: ['x', 'y'], color: 'g'}));
  assert.deepEqual(ids(r), ['x', 'y']);
  assert.equal(r.e.color, 'g');
  assert.equal(r.e.scheme, 'categorical');
  assert.match(r.why.get('axis:x')!, /at least 2/);
  assert.match(r.why.get('axis:big')!, /at most 30 categories/);
  assert.deepEqual(toggleAxis(['x', 'y'], 'x'), ['x', 'y']);
  assert.deepEqual(toggleAxis(['x', 'y', 'z'], 'x'), ['y', 'z']);
  assert.equal(MIN_AXES, 2);
});

test('readDefaults ignores malformed manifest values', () => {
  assert.deepEqual(readDefaults({axes: ['a', 3, 'b'], color: 7, domains: {a: [0, 1], b: [2, 1], c: 'x'}}), {axes: ['a', 'b'], domains: {a: [0, 1]}});
  assert.deepEqual(readDefaults(undefined), {});
});

test('log: per axis, refused with a reason when the range reaches zero', () => {
  const r = resolve(table, S({axisOptions: {demo: {x: {scale: 'log'}, w: {scale: 'log'}}}}), 'demo', {axes: ['x', 'w']});
  assert.equal(r.e.axes[0].scale, 'log');
  assert.equal(r.e.axes[1].scale, 'linear');
  assert.match(r.why.get('log:w')!, /above zero/);
  const fixed = resolve(table, S({range: 'fixed', axisOptions: {demo: {x: {scale: 'log'}}}}), 'demo', {axes: ['x', 'y'], domains: {x: [0, 4]}});
  assert.equal(fixed.e.axes[0].domain.mode, 'fixed');
  assert.match(fixed.why.get('log:x')!, /fixed range/);
});

test('ranges: fixed only where declared and covering the data; shared per unit; reasons otherwise', () => {
  const none = resolve(table, S({range: 'fixed'}), 'demo', {axes: ['x', 'z']});
  assert.equal(none.e.range, 'independent');
  assert.match(none.why.get('range:fixed')!, /declares no fixed ranges/);
  const fixed = resolve(table, S({range: 'fixed'}), 'demo', {axes: ['x', 'y'], domains: {x: [0, 4], y: [20, 25]}});
  assert.deepEqual(fixed.e.axes.map(a => a.domain.mode), ['fixed', 'data']); // y's declared range does not cover 10–30
  assert.match(fixed.e.rangeNote, /own data range on Y/);
  const shared = resolve(table, S({range: 'shared'}), 'demo', {axes: ['x', 'y', 'z']});
  assert.deepEqual(shared.e.axes.map(a => a.domain.mode), ['shared', 'shared', 'data']);
  const m = buildModel(table, shared);
  const [ax, ay] = m.axes;
  if (ax.kind !== 'quantitative' || ay.kind !== 'quantitative') throw new Error('numeric');
  assert.deepEqual(ax.scale.domain(), ay.scale.domain()); // same cm range
  assert.match(resolve(table, S({range: 'shared'}), 'demo', {axes: ['x', 'z']}).why.get('range:shared')!, /same unit/);
});

test('inversion and category order change positions, not values', () => {
  const plain = buildModel(table, resolve(table, S(), 'demo', {axes: ['x', 'g']}));
  const inv = buildModel(table, resolve(table, S({axisOptions: {demo: {x: {invert: true}, g: {invert: true}}}}), 'demo', {axes: ['x', 'g']}));
  for (const row of [0, 1, 2]) assert.ok(Math.abs(plain.axes[0].u[row] + inv.axes[0].u[row] - 1) < 1e-6);
  assert.equal(plain.axes[1].u[0], categoryPosition(0, 2)); // p (most frequent) on top
  assert.ok(Math.abs(inv.axes[1].u[0] - (1 - categoryPosition(0, 2))) < 1e-6);
  const t2 = inferTable([{k: 'b'}, {k: 'b'}, {k: 'a'}, {v: '1'}]);
  const alpha = buildModel(t2, resolve(t2, S({axisOptions: {d: {k: {order: 'alpha'}}}}), 'd', {axes: ['k', 'v']}));
  if (alpha.axes[0].kind !== 'categorical') throw new Error('cat');
  assert.deepEqual(alpha.axes[0].categories.map(c => c.label), ['b', 'a']); // labels keep codes; positions follow A–Z
  assert.ok(alpha.axes[0].categories[1].u > alpha.axes[0].categories[0].u); // a above b
});

test('model: missing stays NaN; batches by colour; missing colour first; larger groups below', () => {
  const r = resolve(table, S(), 'demo', {axes: ['x', 'y'], color: 'g'});
  const m = buildModel(table, r);
  assert.ok(Number.isNaN(m.axes[1].u[1]));
  assert.equal(m.emptyRows, 37);
  assert.equal(m.gapRows, 38);
  // Rows with no value on any shown axis are not drawn, so they are in no batch (not even missing colour).
  assert.equal(m.batches.some(b => b.code === -1), false);
  assert.equal(m.batches[0].code, 0); // p: 2 rows, drawn first (below q)
  assert.deepEqual([...m.batches[0].rows], [0, 2]);
  const withMissing = buildModel(table, resolve(table, S({color: 'z'}), 'demo', {axes: ['x', 'y']}));
  assert.equal(withMissing.batches[0].color, MISSING_COLOR); // row a has x, y but no colour value
  const plain = buildModel(table, resolve(table, S({color: null}), 'demo', {axes: ['x', 'y']}));
  assert.equal(plain.batches.length, 1);
  assert.equal(plain.batches[0].color, LINE_COLOR);
  const complete = buildModel(table, resolve(table, S({missing: 'complete', color: null}), 'demo', {axes: ['x', 'y']}));
  assert.equal(complete.droppedRows, 1);
  assert.deepEqual([...complete.batches[0].rows], [0, 2]);
});

test('colour: numeric columns get ordered classes, never a categorical palette', () => {
  const t = inferTable(Array.from({length: 20}, (_, i) => ({v: String(i * 1.5), n: String(i % 3), k: 'a'})));
  const bins = resolve(t, S({color: 'v', bins: 4}), 'd', {axes: ['v', 'n']});
  assert.equal(bins.e.scheme, 'bins');
  const mb = buildModel(t, bins);
  assert.equal(mb.color!.entries.length, 4);
  assert.equal(mb.color!.entries.reduce((s, e) => s + e.count, 0), 20);
  assert.match(mb.color!.entries[0].label, /^0–/);
  const values = resolve(t, S({color: 'n'}), 'd', {axes: ['v', 'n']});
  assert.equal(values.e.scheme, 'values');
  assert.ok(values.why.get('colorMode:'));
  assert.deepEqual(buildModel(t, values).color!.entries.map(e => e.label), ['0', '1', '2']);
  const cont = buildModel(t, resolve(t, S({color: 'v', colorMode: 'continuous'}), 'd', {axes: ['v', 'n']}));
  assert.equal(cont.color!.scheme, 'continuous');
  assert.deepEqual(cont.color!.ramp!.domain, [0, 28.5]);
  assert.match(resolve(t, S({color: 'v', path: 'bundled'}), 'd', {axes: ['v', 'n']}).why.get('path:bundled')!, /categorical/);
});

test('bundling centres: mean midpoint per pair and group, only records with both values', () => {
  const r = resolve(table, S({path: 'bundled'}), 'demo', {axes: ['x', 'y'], color: 'g'});
  const m = buildModel(table, r);
  assert.equal(r.e.path, 'bundled');
  assert.equal(m.groupCount, 2);
  const [ax, ay] = m.axes;
  const p = ((ax.u[0] + ay.u[0]) / 2 + (ax.u[2] + ay.u[2]) / 2) / 2;
  assert.ok(Math.abs(m.centres![0] - p) < 1e-6);
  assert.ok(Number.isNaN(m.centres![1])); // q's only record has no y
  assert.ok(Number.isNaN(groupCentres(m.axes, new Int32Array(table.rowCount).fill(-1), 1, [0, 1, 2])[0]));
});

test('geometry: curves keep axis values; β pulls the midpoint toward the group, never away', () => {
  const pts = knots([0, 100, 200], [10, 50, 20], [30, 35]);
  assert.deepEqual(pts.filter((_, i) => i % 2 === 0), [[0, 10], [100, 50], [200, 20]]);
  const segs = bezierSegments(pts);
  assert.equal(segs.length, 4);
  assert.deepEqual([segs[1][4], segs[1][5]], [100, 50]); // the curve ends exactly at the axis value
  assert.equal(attract(0.2, 0.6, 0), 0.2);
  assert.equal(attract(0.2, 0.6, 1), 0.6);
  assert.ok(Math.abs(attract(0.2, 0.6, 0.4) - 0.6) < Math.abs(0.2 - 0.6));
  assert.equal(attract(0.2, NaN, 0.5), 0.2);
});

test('numeric columns switch to categories (≤ 30 distinct values), in numeric order', () => {
  const t = inferTable([{n: '10'}, {n: '2'}, {n: '2'}, {n: ''}, {r: '1.5'}]);
  const {table: d, switched, meta} = deriveTable(t, ['n']);
  const c = d.byId.get('n')!;
  assert.equal(c.kind, 'categorical');
  if (c.kind !== 'categorical') return;
  assert.deepEqual(c.categories, ['2', '10']);
  assert.equal(c.missing, 2);
  assert.ok(switched.has('n'));
  assert.deepEqual(meta.n.order, ['2', '10']);
  assert.equal(t.byId.get('n')!.kind, 'quantitative'); // source untouched
  const wide = inferTable(Array.from({length: 40}, (_, i) => ({v: String(i)})));
  assert.match(asCategoryReason(wide.byId.get('v')!), /at most 30/);
  assert.equal(deriveTable(wide, ['v']).switched.size, 0);
});

test('runs break at missing values and mark stubs; missing is never bridged', () => {
  assert.deepEqual(runs([1, 2, 3]), [{from: 0, to: 2, stubLeft: false, stubRight: false}]);
  assert.deepEqual(runs([1, NaN, 3, 4]), [{from: 0, to: 0, stubLeft: false, stubRight: true}, {from: 2, to: 3, stubLeft: true, stubRight: false}]);
  assert.deepEqual(runs([NaN, 2, NaN]), [{from: 1, to: 1, stubLeft: true, stubRight: true}]);
});

test('layout, labels, opacity', () => {
  const l = layout(1000, 5);
  assert.equal(l.x.length, 5);
  assert.ok(l.x[0] < l.x[4] && l.x[4] < 1000);
  assert.deepEqual(wrapTitle('Quality of education', 12), ['Quality of', 'education']);
  assert.ok(autoOpacity(30) > autoOpacity(2000));
  assert.ok(autoOpacity(10000) >= 0.04);
});
