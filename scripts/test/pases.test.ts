// how big the window's two landscape passes are painted (src/pases.ts, used by world.ts): the colour at the window's
// grain, the brush's direction at half of it (22-12: the landscape is one long shader; its second pass only steers
// the brush, which needs no fine detail). `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passes } from '../../src/pases.ts';

test('the colour at the window grain, the brush direction at half', () => {
  assert.deepEqual(passes(800, 500), { colour: [800, 500], dir: [400, 250] });
  assert.deepEqual(passes(801, 3), { colour: [801, 3], dir: [401, 2] });
});
