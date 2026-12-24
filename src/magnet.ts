// where the turn to the table settles when the scroll rests halfway through it (option 2, Àlex 20-10): on in the
// direction the gesture was going, as a turn once begun is meant to be finished, but a nudge at either end (less
// than NUDGE of the turn) is not a turn, and goes back. p: how far the gaze has dropped (dropped() in shelf.ts);
// dir: the last scroll's direction, 1 down, -1 up, 0 none yet. Returns 0 (the hero) or 1 (the table)
const NUDGE = .1;
export function settle(p: number, dir: number): 0 | 1 {
  if(dir > 0) return p > NUDGE ? 1 : 0;
  if(dir < 0) return p < 1 - NUDGE ? 0 : 1;
  return p < .5 ? 0 : 1;
}

// where the page is, ms after it let go: slow to leave and to land, and there on time however few frames are drawn
export function glide(from: number, to: number, ms: number): (t: number) => number {
  return t => { const k = Math.min(1, Math.max(0, t/ms)); return from + (to - from) * (k < .5 ? 2*k*k : 1 - 2*(1 - k)*(1 - k)); };
}

// whether a hand has just moved the page: up to ms after it, counted only while the page is free, as patience.ts does.
// By the clock, a slow device busy painting for longer than that forgot the hand, and left the wall half turned (CI
// 23-12). And only while it draws: with the graphics card behind, the page is free but no frame comes, and the end of
// the scroll comes with the frame (CI 24-12). One timer, however many moves a finger sends
const TICK = 250;
export function recentHand(ms: number, wait: (fn: () => void, ms: number) => void = (fn, d) => { setTimeout(() => requestAnimationFrame(fn), d); }): { moved(): void; recent(): boolean } {
  let left = 0, ticking = false;
  const tick = () => { if(--left > 0) wait(tick, TICK); else ticking = false; };
  return { moved(){ left = Math.ceil(ms/TICK); if(!ticking){ ticking = true; wait(tick, TICK); } }, recent: () => left > 0 };
}
