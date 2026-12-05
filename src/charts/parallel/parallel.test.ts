import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inferTable} from '../../core/data/infer.ts';
import {autoOpacity, buildModel, categoryPosition, runs, LINE_COLOR, MISSING_COLOR} from './model.ts';
import {DEFAULT_SETTINGS, MIN_AXES, readDefaults, resolve, resolveAxes, toggleAxis} from './spec.ts';
import {layout, wrapTitle} from './layout.ts';

const many = Array.from({length: 40}, (_, i) => `c${i}`);
const table = inferTable([
  {id: 'a', x: '1', y: '10', z: '', g: 'p', big: many[0]},
  {id: 'b', x: '2', y: '', z: '5', g: 'q', big: many[1]},
  {id: 'c', x: '3', y: '30', z: '7', g: 'p', big: many[2]},
  ...many.slice(3).map((b, i) => ({id: `r${i}`, x: '', y: '', z: '', g: '', big: b})),
], {}, 'id');

test('axes: requested order kept, unknown and duplicate columns dropped, too-many-category columns refused', () => {
  assert.deepEqual(resolveAxes(table, ['z', 'x', 'z', 'nope'], ['x', 'y']), ['z', 'x']);
  assert.deepEqual(resolveAxes(table, ['nope', 'x'], ['x', 'y', 'g']), ['x', 'y', 'g']);
  assert.deepEqual(resolveAxes(table, undefined, ['big', 'x']), ['x', 'y', 'z', 'g']); // big: 40 categories, id never
});

test('resolve: dataset defaults, colour fallback, minimum axes locked with a reason', () => {
  const r = resolve(table, DEFAULT_SETTINGS, 'demo', readDefaults({axes: ['x', 'y'], color: 'g'}));
  assert.deepEqual(r.e.axes, ['x', 'y']);
  assert.equal(r.e.color, 'g');
  assert.match(r.why.get('axis:x')!, /at least 2/);
  assert.match(r.why.get('axis:big')!, /at most 30 categories/);
  const none = resolve(table, {...DEFAULT_SETTINGS, color: null}, 'demo', {axes: ['x', 'y', 'z']});
  assert.equal(none.e.color, null);
  assert.equal(none.why.get('axis:x'), undefined);
  assert.deepEqual(toggleAxis(['x', 'y'], 'x'), ['x', 'y']);
  assert.deepEqual(toggleAxis(['x', 'y', 'z'], 'x'), ['y', 'z']);
  assert.deepEqual(toggleAxis(['x', 'y'], 'g'), ['x', 'y', 'g']);
  assert.equal(MIN_AXES, 2);
});

test('readDefaults ignores malformed manifest values', () => {
  assert.deepEqual(readDefaults({axes: ['a', 3, 'b'], color: 7}), {axes: ['a', 'b'], color: undefined});
  assert.deepEqual(readDefaults(undefined), {});
});

test('model: unit positions, missing stays NaN, categories evenly spaced from the top', () => {
  const r = resolve(table, DEFAULT_SETTINGS, 'demo', {axes: ['x', 'y', 'g'], color: 'g'});
  const m = buildModel(table, r);
  const [ax, ay, ag] = m.axes;
  assert.equal(ax.kind, 'quantitative');
  assert.ok(ax.u[0] < ax.u[1] && ax.u[1] < ax.u[2]);
  assert.ok(ax.u.slice(0, 3).every(u => u >= 0 && u <= 1));
  assert.ok(Number.isNaN(ay.u[1]));
  assert.equal(ag.kind, 'categorical');
  assert.equal(ag.u[0], categoryPosition(0, 2)); // p (most frequent) on top
  assert.equal(categoryPosition(0, 2), 0.75);
  assert.equal(categoryPosition(1, 2), 0.25);
  assert.equal(m.emptyRows, 37);
  assert.equal(m.gapRows, 38);
});

test('model: batches by colour, missing colour first, larger groups drawn below smaller ones', () => {
  const r = resolve(table, DEFAULT_SETTINGS, 'demo', {axes: ['x', 'y'], color: 'g'});
  const m = buildModel(table, r);
  assert.equal(m.batches[0].color, MISSING_COLOR);
  assert.deepEqual([...m.batches[1].rows], [0, 2]); // p: 2 rows
  assert.deepEqual([...m.batches[2].rows], [1]);
  assert.equal(m.batches.reduce((s, b) => s + b.rows.length, 0), table.rowCount);
  const plain = buildModel(table, resolve(table, {...DEFAULT_SETTINGS, color: null}, 'demo', {axes: ['x', 'y']}));
  assert.equal(plain.batches.length, 1);
  assert.equal(plain.batches[0].color, LINE_COLOR);
});

test('runs break at missing values and mark stubs; missing is never bridged', () => {
  assert.deepEqual(runs([1, 2, 3]), [{from: 0, to: 2, stubLeft: false, stubRight: false}]);
  assert.deepEqual(runs([1, NaN, 3, 4]), [{from: 0, to: 0, stubLeft: false, stubRight: true}, {from: 2, to: 3, stubLeft: true, stubRight: false}]);
  assert.deepEqual(runs([NaN, 2, NaN]), [{from: 1, to: 1, stubLeft: true, stubRight: true}]);
  assert.deepEqual(runs([NaN, NaN]), []);
});

test('layout and labels', () => {
  const l = layout(1000, 5);
  assert.equal(l.x.length, 5);
  assert.ok(l.x[0] < l.x[4] && l.x[4] < 1000);
  assert.ok(l.top < l.bottom);
  assert.deepEqual(wrapTitle('Quality of education', 12), ['Quality of', 'education']);
  assert.deepEqual(wrapTitle('Age', 12), ['Age']);
  assert.equal(wrapTitle('Life expectancy estimate in years', 10)[1].endsWith('…'), true);
});

test('auto opacity decreases with the number of lines', () => {
  assert.ok(autoOpacity(30) > autoOpacity(2000));
  assert.ok(autoOpacity(10000) >= 0.04);
  assert.ok(autoOpacity(1) <= 0.85);
});
