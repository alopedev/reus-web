// where the carriage built in 3D puts its seats, its camera and its light (src/carriage.ts, used by src/room.ts):
// on a wide screen a bay of two seats either side of the window; on a phone our seat alone, close up, in profile at
// the window's lower-left corner, cut by the screen's bottom edge below its armrest (Àlex, 07-11). `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan, shade, ARMREST } from '../../src/carriage.ts';

// a desktop's window (1440 × 900) and a phone's (390 × 844), as world.ts measures them: fractions of the screen, y up
const A = 1440/900, desk = { x: .32, y: .40, z: .68, w: .78 };
const a = 390/844, phone = { x: .091, y: .346, z: .909, w: .706 };
const near = (x: number, y: number) => Math.abs(x - y) < 1e-9;

test('on a wide screen, two seats either side of the window, face to face, standing on the floor', () => {
  const p = plan(A, desk, true);
  const m = (desk.w - desk.y)/.75, cx = (desk.x + desk.z)/2*A;
  assert.equal(p.seats.length, 4);
  // a hair under the floor line and close to the window (Àlex placed them on the canvas, 08-11)
  for(const s of p.seats){ assert.ok(near(s.scale, m)); assert.ok(near(s.y0, desk.y - .908*m)); }
  const xs = p.seats.map(s => s.x - cx).sort((u, v) => u - v);
  assert.ok(near(xs[0], -xs[3]) && near(xs[1], -xs[2]), 'symmetric about the window');
  assert.ok(near(xs[2], .81*m) && near(xs[3], .98*m), 'the bay\'s backs .81 and .98 of a metre from the window\'s centre');
  // the two in front of the window face it: the left one faces right, the right one left; each has a grab handle
  const front = p.seats.filter(s => s.handle);
  assert.deepEqual(front.map(s => [Math.sign(s.x - cx), s.dir]).sort(), [[-1, 1], [1, -1]]);
  assert.deepEqual(p.eye, [A/2, .5, 1.7]);
});

test('on a phone, our seat alone, close up at the left edge, its armrest at a quarter of the screen', () => {
  const p = plan(a, phone, false);
  const ours = p.seats.filter(s => s.handle);
  assert.equal(ours.length, 1);
  const s = ours[0];
  assert.equal(s.dir, 1, 'facing the window, seen in profile');
  assert.ok(near(s.x, phone.x*a - .002), 'its back at the window\'s left edge, so that its headrest comes over the glass as far as where Àlex placed it (08-11; the new back is slimmer)');
  assert.ok(near(s.scale, .6), 'a fixed size on the screen, whatever the window measures');
  assert.ok(near(s.y0 + ARMREST*s.scale, .204), 'the armrest a fifth up the screen: the bottom edge cuts below it');
  assert.ok(s.y0 < 0, 'its base off the screen');
  // only the back of the next bay's seat behind it, back to back, partly off the left edge
  const back = p.seats.filter(t => !t.handle);
  assert.equal(back.length, 1);
  assert.equal(back[0].dir, -1);
  assert.ok(back[0].x < s.x);
  assert.deepEqual(p.eye, [a/2, .5, 1.7], 'the same straight-on view as a desktop');
});

test('the light under the rack: over the window and off the wall, on a phone and on a desktop', () => {
  for(const [AA, win, wide] of [[A, desk, true], [a, phone, false]] as const){
    const p = plan(AA, win, wide);
    assert.ok(p.strip[0] > win.w && p.strip[0] <= p.rack!, 'over the window, under the rack');
    assert.ok(p.strip[1] > .05*p.m && p.strip[1] < .36*p.m, 'under the shelf, not beyond it');
  }
});

test('on a screen with no room at the sides but a window away from its edge, our seat stands at the window\'s corner', () => {
  // 900 × 900: a desktop's window in the middle, too close to the edges for a bay of seats
  const win = { x: .2, y: .388, z: .8, w: .758 }, p = plan(1, win, false), s = p.seats.find(t => t.handle)!;
  assert.ok(near(s.x - win.x*1, -.002), 'as far from the window\'s left edge as on a phone');
  assert.ok(s.y0 + 1.19*s.scale > win.y, 'its backrest rises over the window\'s bottom edge');
});

test('a phone\'s seat stays where it is when the window grows (taller at night with fewer rows)', () => {
  const tall = { ...phone, y: .40 };
  const s0 = plan(a, phone, false).seats.find(s => s.handle)!, s1 = plan(a, tall, false).seats.find(s => s.handle)!;
  assert.deepEqual([s1.x, s1.y0, s1.scale], [s0.x, s0.y0, s0.scale]);
});

// the luggage rack over the window, seen from the camera (eye at height .5, 1.7 in front): it and its luggage are
// either whole on the screen or left out, never cut by the top edge (a phone held sideways has no room for it)
const seen = (y: number, z: number) => .5 + (y - .5)*1.7/(1.7 - z);
test('the rack and its luggage are drawn only where they fit whole under the screen\'s top edge', () => {
  const sideways = { x: .03, y: .035, z: .5, w: .965 };
  const cases: [number, typeof desk, boolean][] = [[A, desk, true], [a, phone, false], [667/375, sideways, false], [1000/1300, { x: .04, y: .45, z: .96, w: .85 }, false], [768/1024, { x: .05, y: .47, z: .95, w: .82 }, false]];
  for(const [AA, win, wide] of cases){
    const p = plan(AA, win, wide);
    if(p.rack === null) continue;
    assert.ok(p.rack > win.w, 'over the window');
    assert.ok(seen(p.rack, .36*p.m) < .99, 'its front rail on the screen');
    if(p.luggage) assert.ok(seen(p.rack + .19*p.m, .31*p.m) < .99, 'the case\'s top on the screen');
  }
  assert.ok(plan(A, desk, true).rack !== null && plan(A, desk, true).luggage, 'a desktop has both');
  assert.equal(plan(667/375, sideways, false).rack, null, 'a phone held sideways has none');
});

// 22-12: the luggage was cut by the phone's edge and, on a desktop, hid under the ticket. A bag is .36 m wide and stands
// .2 m off the wall; the case .44 with its handle
test('the luggage is seen whole: the case and the bag side by side on a desktop, on a phone the bag alone by the ticket', () => {
  const across = (AA: number, x: number, z: number) => (AA/2 + (x - AA/2)*1.7/(1.7 - z))/AA;
  const d = plan(A, desk, true), { suitcase, bag } = d.luggage!;
  assert.ok(across(A, suitcase! - .24*d.m, .32*d.m) > 627/1440, 'right of the name\'s board');
  assert.ok(across(A, bag + .18*d.m, .32*d.m) < 1090/1440, 'left of the ticket');
  assert.ok(suitcase! + .2*d.m < bag - .18*d.m, 'one beside the other');
  const p = plan(a, phone, false);
  assert.equal(p.luggage!.suitcase, null);
  assert.ok(across(a, p.luggage!.bag + .18*p.m, .32*p.m) < .995, 'inside the right edge');
  assert.ok(across(a, p.luggage!.bag - .18*p.m, .32*p.m) > 222/390, 'clear of the ticket');
});

// the small things a real carriage has on its wall (22-12: the wall read as rough stone with nothing on it): the
// moulded panels' joints, the emergency hammer, the bin under the window. Each whole and where it can be seen, or not
// drawn at all
test('the panels\' joints never cross the window, and stand level either side of it', () => {
  for(const p of [plan(A, desk, true), plan(a, phone, false)]){
    const w = p.cx - .84*p.m > 0 ? desk : phone, AA = w === desk ? A : a;
    for(const x of p.joints) assert.ok(x < w.x*AA - .03*p.m || x > w.z*AA + .03*p.m, `a joint at ${x}`);
    for(const x of p.joints) assert.ok(p.joints.some(y => near(y - p.cx, p.cx - x)), 'symmetric about the window');
  }
});
test('the hammer hangs between the window and the seat, and the bin under the window: only where there is a bay of seats', () => {
  const d = plan(A, desk, true);
  assert.ok(d.hammer && d.hammer[0] > desk.z*A + .09*d.m, 'clear of the window\'s frame');
  assert.ok(d.hammer![0] < d.cx + .81*d.m + .02*d.m, 'not behind the next seats');
  assert.ok(d.bin && near(d.bin[0], d.cx) && d.bin[1] < desk.y - .12*d.m);
  const p = plan(a, phone, false);
  assert.equal(p.hammer, null); assert.equal(p.bin, null);
});

// the shade behind the board's words: it falls to the floor and to the screen's edges, so that it reads as the foot of
// the wall in shadow and not as a box laid under the text
test('the shade behind the board runs to the floor and the sides', () => {
  const win = { x: .3, y: .4, z: .7, w: .8 };
  const s = shade({ x: .04, y: .2, z: .96, w: .33 }, win, false);
  assert.ok(s.x < 0 && s.z > 1 && s.y < 0);
  assert.equal(s.w, .33);
  // on a wide screen only to the sides: below the rows the seats keep their light
  assert.deepEqual(shade({ x: .04, y: .2, z: .96, w: .33 }, win, true), { ...s, y: .2 });
});
test('on a phone on its side it keeps to the board\'s column and never enters the glass', () => {
  const s = shade({ x: .54, y: .3, z: .98, w: .5 }, { x: .02, y: .03, z: .5, w: .97 }, false);
  assert.equal(s.x, .5); assert.ok(s.z > 1 && s.y < 0);
});

// the departures' board hangs under the window, between the seats (23-12): the seats step back so that no armrest
// runs into it, never closer to the window than where Àlex placed them, and never so far that our side's seat leaves the screen
test('the seats make room for the board that hangs between them', () => {
  const half = .36, d = plan(A, desk, true, half), before = plan(A, desk, true);
  const front = (p: typeof d) => p.seats.filter(s => s.handle).sort((a, b) => a.x - b.x);
  const [l, r] = front(d);
  assert.ok(Math.abs((l.x + r.x)/2 - d.cx) < 1e-9, 'level either side');
  assert.ok(r.x - .3*d.m >= d.cx + half - 1e-9, 'the armrest’s tip clear of the board');
  assert.ok(r.x >= front(before)[1].x, 'never closer than before');
  assert.ok(plan(A, desk, true, .7).seats.filter(s => s.handle).every(s => s.x > .1 && s.x < A - .1), 'still on the screen');
  const gap = (p: typeof d) => { const xs = p.seats.map(s => s.x).sort((a, b) => a - b); return xs[1] - xs[0]; };
  assert.ok(Math.abs(gap(d) - gap(before)) < 1e-9, 'the pair behind moves with it');
});

// with the departures' board a short phone's window ends higher (23-12, 320 x 568 and 375 x 548): our seat rises with
// it, so that its headrest still comes over the window's corner; on an ordinary phone it stays where Àlex placed it
test('on a short phone our seat still comes over the window\'s corner', () => {
  const top = (p: ReturnType<typeof plan>) => p.seats[0].y0 + 1.29*p.seats[0].scale;
  const low = plan(390/844, { x: .06, z: .94, y: .4, w: .75 }, false), high = plan(375/548, { x: .09, z: .91, y: .522, w: .71 }, false);
  assert.ok(Math.abs(low.seats[0].y0 - (.204 - .68*.6)) < 1e-9, 'where it was');
  assert.ok(top(high) >= .522 + .06, `${top(high)}`);
});
