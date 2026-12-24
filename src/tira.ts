// the day's strip (23-12): the ruler lies on a band painted with the light of that very day, hour by hour, as the
// window will show it (light.ts): the blue of the night, the dawn, the pale noon, the orange of the dusk. It says at a
// glance whether a train leaves by day or by night, and the day grows and shrinks with the year. Painted once per day
// and size, on a canvas under the ruler's trains (#llum)
import { daylight, type Rgb } from './light';

export interface Wash { min: number; high: Rgb; low: Rgb }   // the sky's top and its horizon at that minute

const EVERY = 10;
export function washes(iso: string, from: number, to: number): Wash[] {
  const out: Wash[] = [];
  for(let min = from; ; min += EVERY){
    const m = Math.min(min, to), d = daylight(m, iso);
    out.push({ min: m, high: d.top, low: d.hor });
    if(m === to) return out;
  }
}

const css = (c: Rgb, k = 1) => `rgb(${c.map(v => Math.round(Math.min(1, v*k)*255)).join(',')})`;
// the same grit every time, so the strip never changes from one painting to the next
function rnd(seed: number){ let s = seed; return () => (s = (s*16807) % 2147483647)/2147483647; }

// x0, x1: where the ruler's first and last minute fall on the canvas; it runs on past them in the light of each end
export function paintStrip(cv: HTMLCanvasElement, iso: string, from: number, to: number, x0: number, x1: number): void {
  const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, devicePixelRatio || 1);
  if(!w || !h) return;
  cv.width = Math.round(w*k); cv.height = Math.round(h*k);
  const c = cv.getContext('2d'); if(!c) return;
  c.scale(k, k);
  const ws = washes(iso, from, to), r = rnd(23);
  const along = (pick: (w: Wash) => Rgb, dark = 1) => { const g = c.createLinearGradient(x0, 0, x1, 0); for(const s of ws) g.addColorStop((s.min - from)/(to - from), css(pick(s), dark)); return g; };
  // its two edges drawn by hand, a hair uneven
  const edge = (y: number, d: number) => { const pts: [number, number][] = []; for(let px = -4; px <= w + 4; px += 9) pts.push([px, y + (r() - .5)*d]); return pts; };
  const up = edge(1.6, 1.5), down = edge(h - 1.6, 1.5);
  const shape = () => { c.beginPath(); up.forEach(([px, py], i) => i ? c.lineTo(px, py) : c.moveTo(px, py)); [...down].reverse().forEach(([px, py]) => c.lineTo(px, py)); c.closePath(); };
  shape(); c.save(); c.clip();
  c.fillStyle = along(s => s.low); c.fillRect(0, 0, w, h);
  // the sky's own blue, strong at the top and gone before the horizon
  const top = document.createElement('canvas'); top.width = cv.width; top.height = cv.height;
  const t = top.getContext('2d')!; t.scale(k, k);
  t.fillStyle = along(s => s.high); t.fillRect(0, 0, w, h);
  t.globalCompositeOperation = 'destination-in';
  const fade = t.createLinearGradient(0, 0, 0, h); fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(.35, 'rgba(0,0,0,.75)'); fade.addColorStop(1, 'rgba(0,0,0,.05)');
  t.fillStyle = fade; t.fillRect(0, 0, w, h);
  c.drawImage(top, 0, 0, w, h);
  // broad uneven washes laid side to side, and where one dried over another its darker rim
  for(let i = 0; i < w/26; i++){
    const px = r()*w, len = 40 + r()*150, py = r()*h, th = 2 + r()*h*.4;
    c.fillStyle = r() > .5 ? `rgba(255,252,244,${.03 + r()*.06})` : `rgba(40,34,60,${.02 + r()*.04})`;
    c.beginPath(); c.ellipse(px, py, len, th, (r() - .5)*.04, 0, 7); c.fill();
  }
  // the paper's grain
  for(let i = 0; i < w*h/9; i++){ c.fillStyle = r() > .5 ? 'rgba(255,255,255,.07)' : 'rgba(30,22,20,.07)'; c.fillRect(r()*w, r()*h, 1 + r(), .8); }
  c.restore();
  // pigment gathers at the edges
  shape(); c.lineWidth = 2.2; c.strokeStyle = 'rgba(32,24,22,.38)'; c.stroke();
  shape(); c.lineWidth = .9; c.strokeStyle = 'rgba(24,18,16,.75)'; c.stroke();
}
