// how long the watercolour takes to paint itself in (src/scenery.ts): 3 s, and the hero's texts come in at three
// quarters of it (Àlex 30-10, opción B «pintar más deprisa»; before, 4.6 s and the texts at 3.45 s, more than half of
// a first visit on a phone with 4G, rendimiento/carga.md). `npm test`, with the browser pieces scenery needs faked
// here and a clock of its own
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { World } from '../../src/world.ts';

const g = globalThis as Record<string, unknown>;
let now = 0, next: ((t: number) => void) | null = null, entered = false;
g.matchMedia = () => ({ matches: false });
g.addEventListener = () => {};
g.document = { getElementById: () => ({ classList: { contains: () => entered, add: () => { entered = true; }, remove: () => { entered = false; } }, parentElement: {} }),
  addEventListener() {}, hidden: false };
g.ResizeObserver = class { observe() {} };
g.location = { search: '' };
Object.defineProperty(g, 'performance', { value: { now: () => now }, configurable: true });
g.requestAnimationFrame = (fn: (t: number) => void) => { next = fn; return 1; };
g.scrollY = 0; g.innerHeight = 800;

const reveals: number[] = [];
const world = { frame: (_dx: number, _t: number, reveal: number) => { reveals.push(reveal); }, resize() {}, done: () => true, turning: () => false } as unknown as World;

// runs the landscape's loop at 60 frames a second up to the given second
function until(seconds: number){ while(now < seconds * 1000 && next){ now += 1000 / 60; const f = next; next = null; f(now); } }

test('the watercolour paints itself in 3 s, and the texts come in at three quarters of it', async () => {
  const { createScenery } = await import('../../src/scenery.ts');
  let ins = 0;
  createScenery(world, () => { ins++; }).repaint();
  until(2.2);
  assert.equal(entered, false, 'at 2.2 s the texts are still waiting');
  assert.ok(reveals.at(-1)! < .75);
  until(2.3);
  assert.equal(entered, true, 'at 2.3 s the texts are in');
  assert.equal(ins, 1);
  until(2.95);
  assert.ok(reveals.at(-1)! < 1, 'at 2.95 s the painting is not finished');
  until(3.1);
  assert.equal(reveals.at(-1), 1, 'at 3.1 s the painting is finished');
});

// the painting starts on its first frame, not when the page asked for it: on a phone the first frame can come a second
// or more later (the 3D carriage, the programs), and the clock had run on, so the wall came in already painted and
// the pencil sketch only showed in the window (Àlex 08-11: «el boceto debe ser de toda la portada»)
test('a first frame that comes late still starts the painting from nothing', async () => {
  const { createScenery } = await import('../../src/scenery.ts');
  reveals.length = 0; entered = false; next = null;
  createScenery(world).repaint();
  now += 1500;
  until(now/1000 + .05);
  assert.ok(reveals[0] < .03, `the first frame paints at reveal ${reveals[0]}`);
});

// a device with no graphics card to speak of: a frame takes half a second (23-12). The landscape leaves the page half
// of its time, and while the wall turns to the table, which follows the finger, it stands still
test('on a slow device the landscape rests between frames, and stands still while the wall turns', async () => {
  const { createScenery } = await import('../../src/scenery.ts');
  let ends = 0, turning = false; const at: number[] = [], moved: number[] = [];
  const slow = { frame: (dx: number, _t: number, _r: number, timed: boolean) => { at.push(now); moved.push(dx); if(timed) ends = now + 500; },
    resize() {}, done: () => now >= ends, turning: () => turning } as unknown as World;
  now = 0; next = null; entered = false;
  createScenery(slow).repaint();
  until(20);
  assert.ok(at.length > 12 && at.length < 24, `${at.length} frames in 20 s`);
  assert.ok(Math.max(...moved) < 2.3, 'the train does not leap to make up for the frames it lost');
  turning = true; const n = at.length;
  until(23); assert.equal(at.length, n, 'nothing painted while the wall turns');
  turning = false;
  until(26); assert.ok(at.length > n, 'and the landscape goes on after it');
});

// the name's flaps turn over a copy of the painted board (world.snap), taken as the texts come in. With frames that
// take a second, the clock reached three quarters while the wall on screen was still the pencil sketch: the cells
// turned white, with cream letters on them, and jumped to dark at the end (23-12)
test('the texts come in only once the wall on screen is painted, however slow the device', async () => {
  const { createScenery } = await import('../../src/scenery.ts');
  let ends = 0, drawn = 0, atEntry = -1;
  const slow = { frame: (_dx: number, _t: number, r: number, timed: boolean) => { drawn = r; if(timed) ends = now + 1100; },
    resize() {}, done: () => now >= ends, turning: () => false } as unknown as World;
  now = 0; next = null; entered = false;
  createScenery(slow, () => { atEntry = drawn; }).repaint();
  until(15);
  assert.ok(atEntry >= .75, `the texts came in over a wall painted to ${atEntry}`);
});
