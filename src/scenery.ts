import { reduce, state } from './state';
import { byId } from './dom';
import type { World } from './world';
import { createPace } from './pace';

// still(): whoever changes what the window shows (the time, the weather, its size) asks for the still frame again;
// while the landscape moves, its own loop paints it and still() does nothing
export interface Scenery { repaint(): void; kick(): void; still(): void; isPlaying(): boolean; reveal(): number }

// the landscape's loop: it paints itself in, then the train sets off; it rests when the hero is out of view
// or the tab is hidden. R repaints and P pauses, for recording only: with ?grabar in the URL (one-key shortcuts
// would fire by accident for the public, WCAG 2.1.4)
// onIn: the hero has come in (its texts appear); the name's board turns its flaps then (flaps.ts)
// PAINT: the watercolour paints itself in this many seconds, and the texts come in at three quarters of it (3 s since
// 30-10, opción B: with 4.6 s the texts waited 3.45 s, more than half of a first visit on a phone with 4G)
export function createScenery(world: World | null, onIn: () => void = () => {}): Scenery {
  const PAINT = 3, SPEED = 22;
  // t0: when the painting began, on its first frame (-1: not yet). Counted from when the page asked, a phone whose
  // first frame comes a second late (the 3D carriage, the programs) opened on the wall already painted, and the pencil
  // sketch showed only in the window (Àlex 08-11)
  let t0 = -1, shown = 0, lastT = performance.now(), rafId = 0, acc = 0, v = 0, playing = !reduce;
  const pace = createPace();
  const stage = byId('stage');
  function show(){ if(stage.classList.contains('in')) return; stage.classList.add('in'); onIn(); }
  function repaint(){
    t0 = -1; v = 0; stage.classList.remove('in');
    if(reduce || !world){ show(); still(); return; }
    playing = true; kick();
  }
  function loop(t: number){
    const dt = Math.min(.05, (t-lastT)/1000); lastT = t;
    if(t0 < 0) t0 = t;
    const el = (t - t0)/1000, reveal = Math.min(1, el/PAINT); shown = reveal;
    const target = el > PAINT ? SPEED * (state.dir==='bcn' ? -1 : 1) : 0;
    v += (target - v) * Math.min(1, dt*.45);
    // on a device that cannot keep up it waits its turn (pace.ts), the train a little slower rather than in leaps; and
    // it stands still while the wall turns to the table, which follows the finger
    acc = Math.min(.1, acc + dt);
    if(acc >= 1/30 && pace.due(t, world!.done()) && !(pace.slow() && world!.turning())){
      const time = !pace.timing(); world!.frame(v*acc, Math.floor(el*8)/8, reveal, time); pace.painted(t); acc = 0;
      // by what this frame painted, not by the clock: the name's flaps copy the board off the wall as they start
      // (snap), and on a slow device the clock got here with the wall still the pencil sketch: white cells (23-12)
      if(reveal > .75) show();
    }
    if(playing && !document.hidden && !offstage) rafId = requestAnimationFrame(loop); else rafId = 0;
  }
  let offstage = false;
  addEventListener('scroll', ()=>{ const off = scrollY >= innerHeight - 1; if(off !== offstage){ offstage = off; if(!off && playing) kick(); } }, {passive:true});
  function kick(){ if(!rafId && world){ lastT = performance.now(); rafId = requestAnimationFrame(loop); } }
  document.addEventListener('visibilitychange', ()=>{ if(!document.hidden && playing) kick(); });
  function still(){ if(world && !playing) world.frame(0,0,1); }
  addEventListener('resize', still);
  // the painted window follows #win, which also moves without a resize: the board grows a line at night
  // («Hoy ya no quedan regionales»), another town, a trip of tomorrow. Read only on resize, the painting would
  // keep the old window and paint it under the text. Its cell too: #win is centred in it, so it can move
  // without changing size
  if(world){ const ro = new ResizeObserver(()=>{ world.resize(); still(); });
    ro.observe(byId('win')); ro.observe(byId('win').parentElement!); }
  if(new URLSearchParams(location.search).has('grabar')) addEventListener('keydown', e=>{
    if((e.target as Element).closest?.('input,button')) return;
    if(e.key==='r' || e.key==='R') repaint();
    if(e.key==='p' || e.key==='P'){ playing=!playing; if(playing) kick(); }   // space is left to scroll the page
  });
  return { repaint, kick, still, isPlaying: () => playing, reveal: () => world && !reduce ? shown : 1 };
}
