// let go halfway through the turn to the table and the page finishes it in the direction you were going (option 2,
// Àlex 20-10): a nudge at either end is not a turn, and the page goes back. `npm test`, no browser: check.py keeps
// the real gestures
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glide, settle, recentHand } from '../../src/magnet.ts';

test('going down past the first nudge: on to the table', () => {
  assert.equal(settle(.35, 1), 1);
  assert.equal(settle(.15, 1), 1);
  assert.equal(settle(.9, 1), 1);
});

test('going up past the first nudge: back to the hero', () => {
  assert.equal(settle(.65, -1), 0);
  assert.equal(settle(.85, -1), 0);
  assert.equal(settle(.1, -1), 0);
});

test('a nudge from the hero or from the table goes back where it was', () => {
  assert.equal(settle(.05, 1), 0);
  assert.equal(settle(.95, -1), 1);
});

test('at either end, it stays', () => {
  assert.equal(settle(0, 1), 0);
  assert.equal(settle(1, -1), 1);
  assert.equal(settle(0, -1), 0);
  assert.equal(settle(1, 1), 1);
});

test('with no direction yet, the nearer end', () => {
  assert.equal(settle(.4, 0), 0);
  assert.equal(settle(.6, 0), 1);
});

test('the page glides there by the clock: a slow device takes fewer steps, not longer', () => {
  // GSAP lets a slow frame count for 33 ms: with a frame every second the turn crawled, half done for many seconds (23-12)
  const at = glide(650, 0, 500);
  assert.equal(at(0), 650);
  assert.equal(Math.round(at(250)), 325);
  assert.ok(at(100) > at(200) && at(100) > 590, 'it leaves slowly');
  assert.equal(at(500), 0);
  assert.equal(at(3000), 0);
});

// a clock whose timers are late while the page is busy (as in patience.test.ts)
function page(){
  let now = 0, timers: { at: number; fn: () => void }[] = [];
  const wait = (fn: () => void, ms: number) => { timers.push({ at: now + ms, fn }); };
  const go = (ms: number) => { const end = now + ms;
    for(;;){ const next = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0]; if(!next) break;
      timers = timers.filter(t => t !== next); now = Math.max(now, next.at); next.fn(); }
    now = end; };
  return { wait, go, busy: (ms: number) => { now += ms; }, waiting: () => timers.length };
}

test('a scroll soon after a hand is the hand’s; one long after it is not', () => {
  const p = page(), h = recentHand(4000, p.wait);
  assert.equal(h.recent(), false);
  h.moved(); assert.equal(h.recent(), true);
  p.go(3500); assert.equal(h.recent(), true);
  h.moved(); p.go(3500); assert.equal(h.recent(), true);
  p.go(1000); assert.equal(h.recent(), false);
});

test('the page busy painting does not forget the hand: the turn it began is still finished (CI 23-12, a page held for over 4 s)', () => {
  const p = page(), h = recentHand(4000, p.wait);
  h.moved(); p.busy(9000); p.go(10);
  assert.equal(h.recent(), true);
  p.go(6000); assert.equal(h.recent(), false);
});

test('a finger sending sixty moves a second keeps one timer, not sixty', () => {
  const p = page(), h = recentHand(4000, p.wait);
  for(let i = 0; i < 60; i++){ h.moved(); p.go(16); }
  assert.equal(p.waiting(), 1);
  p.go(6000); assert.equal(p.waiting(), 0);
});
