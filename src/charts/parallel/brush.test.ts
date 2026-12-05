import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inferTable} from '../../core/data/infer.ts';
import {parseRecords} from '../../core/data/load.ts';
import {activeBrushes, brushFromPixels, brushPixels, describeBrush, selectedNames, selectRows} from './brush.ts';
import {buildModel} from './model.ts';
import {DEFAULT_SETTINGS, resolve} from './spec.ts';

const iris = inferTable(parseRecords(readFileSync(new URL('../../../public/data/iris-course.csv', import.meta.url), 'utf8')),
  {id: {hidden: true}, row: {hidden: true}, sepalLength: {label: 'Sepal length', unit: 'cm'}, petalLength: {label: 'Petal length', unit: 'cm'}}, 'id');

test('slide 22: petal length ≥ 5 AND sepal length < 6.5 selects I101, I102, I104', () => {
  // < 6.5: the largest sepal length below 6.5 in the data is 6.4, so [min, 6.49] is the same predicate.
  const active = activeBrushes(iris, ['sepalLength', 'petalLength'], {petalLength: {kind: 'range', lo: 5, hi: 7}, sepalLength: {kind: 'range', lo: 4, hi: 6.49}});
  const sel = selectRows(iris, active)!;
  assert.equal(sel.count, 3);
  assert.deepEqual(selectedNames(iris, sel.mask), ['I101', 'I102', 'I104']);
  const one = selectRows(iris, activeBrushes(iris, ['petalLength'], {petalLength: {kind: 'range', lo: 5, hi: 7}}))!;
  assert.equal(one.count, 9); // slide 14: "9 selected"
  assert.equal(describeBrush(iris, 'petalLength', {kind: 'range', lo: 5, hi: 6.9}), 'Petal length 5–6.9 cm');
});

test('brushes: categories, missing values never selected, inactive when axis hidden or kind changed', () => {
  const t = inferTable([{v: '1', g: 'a'}, {v: '', g: 'b'}, {v: '3', g: 'a'}]);
  assert.equal(selectRows(t, activeBrushes(t, ['v'], {v: {kind: 'range', lo: 0, hi: 10}}))!.count, 2);
  assert.equal(selectRows(t, activeBrushes(t, ['g'], {g: {kind: 'categories', values: ['a']}}))!.count, 2);
  assert.deepEqual(activeBrushes(t, ['g'], {v: {kind: 'range', lo: 0, hi: 1}}), []); // v not shown
  assert.deepEqual(activeBrushes(t, ['v'], {v: {kind: 'categories', values: ['1']}}), []); // kind mismatch
  assert.equal(selectRows(t, []), null);
});

test('brush ↔ pixels round trip, with inversion', () => {
  const r = resolve(iris, {...DEFAULT_SETTINGS, axisOptions: {d: {petalLength: {invert: true}}}}, 'd', {axes: ['sepalLength', 'petalLength']});
  const m = buildModel(iris, r);
  const [a, inv] = m.axes;
  const b = brushFromPixels(a, 100, 200, 50, 450)!;
  assert.equal(b.kind, 'range');
  const px = brushPixels(a, b, 50, 450)!;
  assert.ok(Math.abs(px[0] - 100) < 1e-6 && Math.abs(px[1] - 200) < 1e-6);
  const bi = brushFromPixels(inv, 100, 200, 50, 450)!; // inverted: top of the axis = small values
  if (bi.kind !== 'range' || b.kind !== 'range') throw new Error('range');
  assert.ok(bi.hi < 4 && bi.lo < bi.hi);
  assert.equal(brushFromPixels(a, 100, 101, 50, 450), null);
});
