// the seat's drawing (src/seat.ts): its cushions, its plastic shell, the cloth over the headrest and the armrest as
// outlines in profile, in metres, u forwards and v up from the floor, after the seats of a Renfe regional of today
// (class 449); room.ts gives them their width. `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARMREST } from '../../src/carriage.ts';
import { arm, back, cloth, cushion, outline, shell, type P2 } from '../../src/seat.ts';

const us = (p: P2[]) => p.map(q => q[0]), vs = (p: P2[]) => p.map(q => q[1]);
const max = (n: number[]) => Math.max(...n), min = (n: number[]) => Math.min(...n);
// the furthest forward an outline reaches at a height
const front = (p: P2[], v: number) => max(p.filter(q => Math.abs(q[1] - v) < .02).map(q => q[0]));
const rear = (p: P2[], v: number) => min(p.filter(q => Math.abs(q[1] - v) < .02).map(q => q[0]));

test('the backrest is a seat\'s and not a post: it leans back, holds the lower back and brings the head forward', () => {
  const b = outline(back);
  assert.ok(front(b, 1.0) < front(b, .6) - .05, 'it leans back');
  assert.ok(front(b, .58) - (front(b, .48) + front(b, .82))/2 > .004, 'a bulge at the lower back');
  assert.ok(front(b, 1.12) > front(b, .98), 'the headrest comes forward of the shoulders');
  assert.ok(max(vs(b)) > 1.2 && max(vs(b)) < 1.32, 'as tall as a regional\'s');
});

test('the shell wraps the back of the backrest from the seat to under the headrest, and shows behind it', () => {
  const b = outline(back), s = outline(shell);
  for(const v of [.6, .8, 1.0]) assert.ok(rear(s, v) < rear(b, v), `behind the cushion at ${v}`);
  assert.ok(max(vs(s)) < max(vs(b)) - .06, 'the headrest rises over it');
});

test('the cloth hangs over the headrest: a thin strip on its front, over the top and a little down the back', () => {
  const c = cloth(.03), b = outline(back);
  assert.ok(max(vs(c)) > max(vs(b)), 'over the top');
  assert.ok(min(vs(c)) > .95, 'on the headrest only');
  assert.ok(max(us(c)) > front(b, 1.12), 'in front of it');
});

test('the seat cushion is level with its front edge rounded, and the armrest lies at its height over it', () => {
  const c = outline(cushion), a = outline(arm);
  assert.ok(max(vs(c)) > .43 && max(vs(c)) < .5); assert.ok(max(us(c)) > .5 && max(us(c)) < .6);
  assert.ok(Math.abs((max(vs(a)) + min(vs(a)))/2 - ARMREST) < .05);
  assert.ok(max(us(a)) < max(us(c)), 'shorter than the cushion');
});
