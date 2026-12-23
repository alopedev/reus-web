// how long the page waits for a live source (src/patience.ts). On a slow device the first painting can hold the page for
// longer than the wait itself: the answer was already in, and was thrown away unread (23-12: «sense dades», no rain in
// the window). `npm test`, with a timer of its own
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patience } from '../../src/patience.ts';

// a clock whose timers are late while the page is busy
function page(){
  let now = 0, timers: { at: number; fn: () => void }[] = [];
  const wait = (fn: () => void, ms: number) => { timers.push({ at: now + ms, fn }); };
  const go = (ms: number) => { const end = now + ms;
    for(;;){ const next = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0]; if(!next) break;
      timers = timers.filter(t => t !== next); now = Math.max(now, next.at); next.fn(); }
    now = end; };
  const busy = (ms: number) => { now += ms; };
  return { wait, go, busy };
}

test('a source that does not answer is given up after its time', () => {
  const p = page(), s = patience(6000, p.wait);
  p.go(5700); assert.equal(s.aborted, false);
  p.go(600); assert.equal(s.aborted, true);
});

test('time the page spends painting does not count: the answer that came meanwhile can be read', () => {
  const p = page(), s = patience(6000, p.wait);
  p.go(700); p.busy(9000); p.go(10);
  assert.equal(s.aborted, false);
  p.busy(3500); p.go(1000); assert.equal(s.aborted, false);
  p.go(6000); assert.equal(s.aborted, true);
});
