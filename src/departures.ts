import { byId } from './dom';
import { reduce } from './state';
import { createDrums } from './drums';
import { baseline, drawFlap, type Cell, type Ground } from './flap';
import { FIGURES, UPM } from './xifres';

// a figure as the page sets it: lining, which a canvas cannot ask of the font, so its outline is drawn
const outlines = new Map<string, Path2D>();
function figure(ctx: CanvasRenderingContext2D, chr: string, x: number, base: number, fs: number){
  const f = FIGURES[chr]; if(!f) return;
  let o = outlines.get(chr); if(!o) outlines.set(chr, o = new Path2D(f[1]));
  const k = fs/UPM;
  ctx.save(); ctx.translate(x - f[0]*k/2, base); ctx.scale(k, -k); ctx.fill(o); ctx.restore();
}

// The departures turn their flaps (23-12) when the train shown changes: the page's text is already the new time, and a
// canvas laid over the cells draws the drums on their way to it (drums.ts), then goes. As the hero comes in the blank
// board spins up to the next train, after the name's. Every cell of the skeleton (.plafo, index.html) is a drum; its box is read
// from the layout, so the wall's tilt never moves it. Reduced motion: the text alone. The piece of wall behind the
// flaps is copied once for each painting of the wall (`walls` tells them apart), not at every train
export interface Departures { play(): void; turn(): void }
export function createDepartures(paint?: (r: DOMRect) => HTMLCanvasElement | null, walls: () => number = () => 0): Departures {
  const host = byId('sortides'), text = byId('board');
  const slots = [...host.querySelectorAll<HTMLElement>('.plafo .cells i')];
  const drums = createDrums(slots.length);
  let inn = false, raf = 0, cv: HTMLCanvasElement | null = null, bg: Ground | null = null, painted = -1;

  // the digits and their ink as the page has them now, one per slot (a phone's board has a single trip)
  const digits = () => [...text.querySelectorAll<HTMLElement>('.cells i')];
  const glyphs = () => { const d = digits(); return slots.map((_, i) => d[i]?.textContent ?? ' '); };

  function box(e: HTMLElement){
    let x = 0, y = 0;
    for(let n: HTMLElement | null = e; n && n !== host; n = n.offsetParent as HTMLElement | null){ x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: e.offsetWidth, h: e.offsetHeight };
  }
  function stop(){ cancelAnimationFrame(raf); raf = 0; cv?.remove(); cv = null; host.classList.remove('gira'); }

  function run(){
    if(raf) return;
    const c = cv = document.createElement('canvas'); c.className = 'pales'; c.setAttribute('aria-hidden', 'true'); host.append(c); host.classList.add('gira');
    const ctx = c.getContext('2d'); if(!ctx){ stop(); return; }
    const frame = (now: number) => {
      const W = host.clientWidth, H = host.clientHeight, dpr = devicePixelRatio || 1;
      if(!W || !drums.turning(now)){ stop(); return; }
      try {
        if(paint && painted !== walls()){
          const r = c.getBoundingClientRect(), cut = paint(r); bg = cut && { cv: cut, w: W, h: H }; painted = walls();
        }
        if(c.width !== Math.round(W*dpr) || c.height !== Math.round(H*dpr)){ c.width = Math.round(W*dpr); c.height = Math.round(H*dpr); }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
        ctx.textBaseline = 'alphabetic';
        const d = digits();
        slots.forEach((s, i) => {
          const f = drums.at(i, now), b = box(s); if(!b.w) return;
          // a cell at rest on the page's own digit is the page's
          if(f.p === 0 && f.cur === (d[i]?.textContent ?? ' ')) return;
          const cs = getComputedStyle(d[i] ?? s), fs = parseFloat(getComputedStyle(s).fontSize);
          ctx.font = `400 ${fs}px ${cs.fontFamily}`;
          const cell: Cell = { ...b, base: baseline(ctx, fs, b.y, b.h + fs*.07), radius: fs*.07, hinge: fs*.028, ink: cs.color, dim: f.p > 0 || f.cur !== (d[i]?.textContent ?? ' '), draw: (chr, x, base) => figure(ctx, chr, x, base, fs) };
          drawFlap(ctx, cell, f.cur, f.next, f.p, bg);
        });
      } catch { stop(); return; }   // a frame that cannot be drawn leaves the real digits, never a stuck canvas
      raf = requestAnimationFrame(frame);
    };
    // the first frame now, before the browser shows the page: a frame later the new time would flash before the old one
    frame(performance.now());
  }
  return {
    play(){
      inn = true;
      if(reduce){ drums.set(glyphs()); return; }
      document.fonts.ready.then(() => { drums.set([]); drums.aim(glyphs(), performance.now() + 700, { spin: true, stagger: 30, rows: 60, most: 99 }); run(); });
    },
    turn(){
      if(!inn) return;
      if(reduce || document.hidden){ drums.set(glyphs()); stop(); return; }
      drums.aim(glyphs(), performance.now(), { rows: 60 });
      if(drums.turning(performance.now())) run();
    },
  };
}
