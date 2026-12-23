// the day's strip under the ruler (src/tira.ts, 23-12): the light of each hour of that day, by the real sun (light.ts),
// as a band of washes from the ruler's first minute to its last, bleeding past both ends. `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { washes } from '../../src/tira.ts';
import { sunTimes } from '../../src/light.ts';

const lum = (c: number[]) => .3*c[0] + .55*c[1] + .15*c[2];
const at = (ws: ReturnType<typeof washes>, m: number) => ws.reduce((b, w) => Math.abs(w.min - m) < Math.abs(b.min - m) ? w : b);

test('the strip goes from night to day and back to night, on that day’s sun', () => {
  for(const iso of ['2026-06-21', '2026-12-21']){
    const ws = washes(iso, 300, 1439), [rise, set] = sunTimes(iso);
    assert.ok(ws[0].min <= 300 && ws[ws.length - 1].min >= 1439);
    assert.ok(lum(at(ws, 780).low) > .8, 'noon is light');
    assert.ok(lum(at(ws, 1435).low) < .55, 'midnight is dark');
    const half = (a: number, b: number) => (a + b)/2;
    assert.ok(lum(at(ws, half(rise + 120, set - 90)).low) > lum(at(ws, set + 80).low) + .3);
  }
});
test('winter’s day is shorter than summer’s on the strip', () => {
  const light = (iso: string) => washes(iso, 300, 1439).filter(w => lum(w.low) > .7).length;
  assert.ok(light('2026-06-21') > light('2026-12-21')*1.3);
});
