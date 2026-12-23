// how big the window's two landscape passes are painted (src/pases.ts, used by world.ts): the colour at the window's
// grain, the brush's direction at half of it (22-12: the landscape is one long shader; its second pass only steers
// the brush, which needs no fine detail). `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grain, passes, sizes } from '../../src/pases.ts';

test('the colour at the window grain, the brush direction at half', () => {
  assert.deepEqual(passes(800, 500), { colour: [800, 500], dir: [400, 250] });
  assert.deepEqual(passes(801, 3), { colour: [801, 3], dir: [401, 2] });
});

test('the still wall is painted at the screen\'s own fineness, the live window coarser', () => {
  // an ordinary desktop screen: one size for both, nothing scaled
  assert.deepEqual(sizes(1440, 900, 1), { live: [1440, 900], wall: [1440, 900] });
  // a phone at 3 pixels to a point: the wall at 2, the window at 1.25 (its cost is every frame's)
  assert.deepEqual(sizes(390, 844, 3), { live: [488, 1055], wall: [780, 1688] });
});
test('neither grows without end on a large screen, and both keep the screen\'s shape', () => {
  for(const [w, h, d] of [[2560, 1440, 2], [1920, 1080, 2], [1440, 900, 2], [1024, 1366, 2]]){
    const { live, wall } = sizes(w, h, d);
    assert.ok(live[0]*live[1] <= 1.51e6 && wall[0]*wall[1] <= 4.02e6, `${w}x${h}@${d}: ${live} ${wall}`);
    assert.ok(wall[0] >= live[0] && Math.abs(wall[0]/wall[1] - w/h) < .005);
  }
});

test('a phone\'s small window is painted twice as fine; a tablet\'s big one no further than a frame can cost', () => {
  assert.equal(grain(700, 400, 1, false), .8);          // a desktop
  assert.equal(grain(353, 304, 1.25, true), 2);         // a phone: twice as fine
  // a tablet upright has the phone's hero with a window seven times as big: 1.9 million points a frame, ten times a
  // desktop's (23-12: on a slow machine a tap waited over a minute)
  const k = grain(956, 780, 1, true);
  assert.ok(k >= .8 && 956*780*k*k <= .75e6, `${k}`);
});
