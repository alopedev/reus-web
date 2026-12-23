// the departures' board turns its flaps (src/drums.ts, 23-12): every digit walks its drum, one flap at a time, from
// what it shows to the new time; a new time while it turns is taken up from where the flap is. `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIGITS, drum, path, createDrums, STEP } from '../../src/drums.ts';
import { FIGURES, UPM } from '../../src/xifres.ts';

test('a drum only turns forwards, and passes through every digit', () => {
  assert.equal(path('3', '7'), '4567');
  assert.equal(path('8', '1'), '9 01');
  assert.equal(path('5', '5'), '');
});
// the critic's third (23-12): the entrance showed «87:65» and «98:26», hours that do not exist
test('a drum carries only the digits its place can show: an hour never starts with 8, nor its minutes with 7', () => {
  assert.equal(drum(0), ' 012'); assert.equal(drum(2), ' 012345'); assert.equal(drum(1), DIGITS); assert.equal(drum(7), DIGITS);
  assert.equal(path('2', '1', 9, drum(0)), ' 01');
  const d = createDrums(4);
  d.aim(['1', '0', '0', '3'], 0, { spin: true, most: 99 });
  for(let t = 0; t < STEP*30; t += STEP/2){ assert.ok(' 012'.includes(d.at(0, t).cur)); assert.ok(' 012345'.includes(d.at(2, t).cur)); }
});
test('a row turns as one: its two times together, the row under it a beat later', () => {
  const d = createDrums(16);
  d.set([...'1003113311031233']); d.aim([...'1103123312031333'], 0, { rows: 60 });
  assert.ok(d.at(1, 10).p > 0); assert.ok(d.at(5, 10).p > 0);
  assert.equal(d.at(9, 10).p, 0); assert.ok(d.at(9, 80).p > 0);
});
test('a far digit is reached in a few flaps, so a finger on the ruler reads the time at once', () => {
  assert.equal(path('0', '9', 3), '789');
  assert.equal(path('0', '1', 3), '1');
});
test('the board shows the old time, then turns, and rests on the new one', () => {
  const d = createDrums(2);
  d.set(['1', '0']); d.aim(['1', '3'], 1000);
  assert.deepEqual(d.at(0, 1000 + STEP/2), { cur: '1', next: '1', p: 0 }, 'the digit that stays does not move');
  const a = d.at(1, 1000 + STEP*1.5);
  assert.equal(a.cur, '1'); assert.equal(a.next, '2'); assert.ok(a.p > .4 && a.p < .6);
  assert.equal(d.turning(1000 + STEP*2.9), true);
  assert.equal(d.turning(1000 + STEP*3.1), false);
  assert.equal(d.at(1, 1000 + STEP*4).cur, '3');
});
test('a new time while it turns: the falling flap lands first, and nothing jumps', () => {
  const d = createDrums(2);
  d.set(['1', '0']); d.aim(['1', '4'], 0, { most: 9 });
  const t = STEP*1.4, before = d.at(1, t);
  d.aim(['1', '8'], t, { most: 9 });
  assert.deepEqual({ ...d.at(1, t), p: 0 }, { ...before, p: 0 });
  assert.ok(Math.abs(d.at(1, t).p - before.p) < 1e-6);
  assert.equal(d.at(1, t + STEP*20).cur, '8');
});
test('coming in, blank cells spin a whole turn before they land, one after another', () => {
  const d = createDrums(2);
  d.set([' ', ' ']); d.aim(['0', '0'], 0, { spin: true, stagger: 80, most: 99 });
  assert.equal(d.at(1, 40).p, 0);
  assert.equal(d.turning(STEP*11), true);
  assert.equal(d.at(0, STEP*13).cur, '0');
});

// a canvas cannot ask a font for its lining figures: the flaps drew old-style ones that jumped as they landed (23-12)
test('the figures the flaps carry are the page’s: lining, all standing on the line and as tall as a capital', () => {
  for(const d of DIGITS.trim()){
    const ys = [...FIGURES[d][1].matchAll(/[MLQT ]?-?\d+ (-?\d+)/g)].map(m => Number(m[1]));
    assert.ok(Math.min(...ys) > -UPM*.03, `${d} hangs under the line`);
    assert.ok(Math.max(...ys) > UPM*.7, `${d} is not as tall as the rest`);
  }
});
