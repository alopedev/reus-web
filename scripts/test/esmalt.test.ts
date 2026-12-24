// the light on the cream boards and the tickets' holders (src/esmalt.ts), from the window's frame as it is painted
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enamel, tones } from '../../src/esmalt.ts';

const DAY = [[220, 202, 166]], DUSK = [[162, 118, 100]], NIGHT = [[70, 60, 50]];
const rgb = (s: string) => s.match(/\d+/g)!.map(Number);
const cream = (px: number[][]) => rgb(tones(enamel(px))['--crema']);

test('by day the cream is the frame\'s own', () => cream(DAY).forEach((c, i) => assert.ok(Math.abs(c - DAY[0][i]) < 8, `${cream(DAY)}`)));

test('at dusk it turns to rose with the wall', () => {
  const [r, g] = cream(DUSK), [dr, dg] = cream(DAY);
  assert.ok(r/g > dr/dg + .1, `${r/g} against ${dr/dg}`);
});

test('however dark the night, the cream stays light enough for words in ink, and dimmer than by day', () => {
  const n = cream(NIGHT), d = cream(DAY), light = (c: number[]) => .3*c[0] + .55*c[1] + .15*c[2];
  assert.ok(light(n) > 160 && light(n) < .9*light(d), `${light(n)} of ${light(d)}`);
});

test('the cards dim too, less than the wall', () => {
  const card = (px: number[][]) => rgb(tones(enamel(px))['--pap'])[1];
  assert.ok(card(NIGHT) < card(DAY) - 10 && card(NIGHT) > cream(NIGHT)[1]);
});
