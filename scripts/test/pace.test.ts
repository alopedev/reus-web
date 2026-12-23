import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPace } from '../../src/pace';

// a device whose graphics card takes `cost` ms a frame and whose screen asks every `tick` ms
function run(cost: number, tick = 16, ms = 6000){
  const pace = createPace(), at: number[] = []; let ends = -1;
  for(let t = 0; t < ms; t += tick) if(pace.due(t, t >= ends)){ pace.painted(t); at.push(t); ends = t + cost; }
  return { pace, at, gaps: at.slice(1).map((t, i) => t - at[i]!) };
}

test('a device that paints in time is never held back', () => {
  const { gaps, pace } = run(12);
  assert.ok(gaps.every(g => g === 16));
  assert.equal(pace.slow(), false);
});

test('a slow device rests as long as a frame takes: half its time is left for the rest of the page', () => {
  const { gaps, pace } = run(400);
  assert.ok(gaps.slice(4).every(g => g >= 800 && g <= 880), String(gaps));
  assert.equal(pace.slow(), true);
});

test('a device only a little late keeps nearly its own pace', () => {
  const { gaps } = run(80);
  assert.ok(gaps.slice(4).every(g => g >= 80 && g <= 112), String(gaps));
});

test('a single late frame (a program used for the first time) does not make a device slow', () => {
  const pace = createPace();
  pace.painted(0); assert.equal(pace.due(500, true), false);        // it rests this once
  assert.equal(pace.due(1000, true), true);
  pace.painted(1000); assert.equal(pace.due(1016, true), true);     // and is back to its pace
  assert.equal(pace.slow(), false);
});

test('a device that recovers goes back to its pace', () => {
  const pace = createPace(); let t = 0;
  for(let i = 0; i < 4; i++){ pace.painted(t); pace.due(t + 300, true); t += 600; }
  assert.equal(pace.slow(), true);
  pace.painted(t); assert.equal(pace.due(t + 16, true), true); assert.equal(pace.slow(), false);
});
