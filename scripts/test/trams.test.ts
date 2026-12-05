import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trams } from '../../src/trams.ts';
import { shown } from '../../src/shown.ts';
import { addPart, type Network } from '../../src/time.ts';
import { split } from '../../src/split.ts';
import type { ViewState } from '../../src/state.ts';

// the ruler with many trains (Àlex 03-12, option A of three, «tramo continuo»): one line per train turned the ruler of
// Mataró (95 trains a day) or L'Hospitalet (172) into a barcode. Where a train runs at least every 20 min for two hours
// or more, the ruler draws one band; elsewhere, a line per train as before
const m = (...deps: number[]) => deps.map(dep => ({ dep, ave: false, on: false }));

test('trains far apart: a line each, as before', () => {
  assert.deepEqual(trams(m(360, 420, 480)), [{ tick: m(360)[0] }, { tick: m(420)[0] }, { tick: m(480)[0] }]);
});

test('six trains or more, never more than 20 min apart over two hours or more, become one band from the first to the last', () => {
  const run = m(600, 620, 640, 660, 680, 700, 720);
  assert.deepEqual(trams([...m(360), ...run, ...m(900)]), [{ tick: m(360)[0] }, { band: { from: 600, to: 720, n: 7 } }, { tick: m(900)[0] }]);
});

test('the train shown inside a band keeps its own line on it, where the knob stands', () => {
  const run = m(600, 620, 640, 660, 680, 700, 720); run[2].on = true;
  assert.deepEqual(trams(run), [{ band: { from: 600, to: 720, n: 7, on: 640 } }]);
});

test('five trains, or a run shorter than two hours, or a gap of 21 min: lines, not a band', () => {
  const ticks = (deps: number[]) => trams(m(...deps)).every(p => 'tick' in p);
  assert.ok(ticks([600, 620, 640, 660, 680]), 'five trains');
  assert.ok(ticks([600, 615, 630, 645, 660, 675, 690, 705]), 'eight trains in 105 min');
  assert.deepEqual(trams(m(600, 620, 640, 661, 681, 701, 721)).filter(p => 'band' in p), [], 'a gap of 21 min splits the run');
});

const day = '2026-09-29', quiet = { line: () => undefined, read: () => null };
const ruler = (town: string) => {
  const v: ViewState = { dir: 'casa', useNow: true, minute: null, day: null, ave: false, town, station: '71801' };
  const s = shown({ date: day, min: 600 }, v, quiet);
  assert.equal(s.kind, 'train');
  return (s as Extract<typeof s, { kind: 'train' }>).ruler;
};

test('Reus keeps a line per train, as before; Mataró, with a train every few minutes, gets a band and few lines', () => {
  const reus = ruler('71400');
  assert.deepEqual(trams(reus), reus.map(tick => ({ tick })));
  const { towns } = split(JSON.parse(readFileSync('scripts/baseline/rodalies.json', 'utf8')) as Network);
  addPart(towns['79500'], '79500');
  const mataro = ruler('79500'), pieces = trams(mataro), bands = pieces.filter(p => 'band' in p);
  assert.ok(bands.length >= 1, 'a band');
  assert.ok(pieces.length < mataro.length / 4, `${pieces.length} pieces for ${mataro.length} trains`);
  assert.equal(pieces.reduce((n, p) => n + ('band' in p ? p.band.n : 1), 0), mataro.length, 'every train in a line or a band');
});
