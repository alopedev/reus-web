// one cell of a split-flap board as it is drawn while it turns, for the name (flaps.ts) and the departures
// (departures.ts): behind, the next letter's top half and the present one's bottom half; over them the falling flap,
// first its front, then its back landing under the hinge. The cell behind is a piece of the painted wall (bg) or,
// without WebGL, the CSS board's colours
export const TOP = '#46607F', BOTTOM = '#37495F', HINGE = '#0E0C0B';

export interface Cell { x: number; y: number; w: number; h: number; base: number; radius: number; hinge: number; ink: string; dim?: boolean; draw?: (chr: string, x: number, base: number) => void }
export interface Ground { cv: HTMLCanvasElement; w: number; h: number }   // the wall's piece, and the size it covers

// CanvasRenderingContext2D.roundRect only exists from Safari 16: this one draws the same with arcTo
function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number){
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// a flap falls: slow to leave, fast to land
const fall = (p: number) => p*(.45 + .55*p);

export function drawFlap(ctx: CanvasRenderingContext2D, { x, y, w, h, base, radius, hinge, ink, dim, draw }: Cell, cur: string, next: string, at: number, bg: Ground | null): void {
  const hy = y + h/2, p = fall(at);
  const half = (chr: string, top: boolean, scale: number) => {
    ctx.save();
    ctx.translate(0, hy); ctx.scale(1, scale); ctx.translate(0, -hy);
    ctx.beginPath(); ctx.rect(x, top ? y : hy, w, h/2); ctx.clip();
    if(bg) ctx.drawImage(bg.cv, x*bg.cv.width/bg.w, y*bg.cv.height/bg.h, w*bg.cv.width/bg.w, h*bg.cv.height/bg.h, x, y, w, h);
    else { ctx.fillStyle = top ? TOP : BOTTOM; ctx.fillRect(x, y, w, h); }
    ctx.fillStyle = ink; if(dim) ctx.globalAlpha = .62;   // a figure on its way is not an hour yet
    if(draw) draw(chr, x + w/2, base); else ctx.fillText(chr, x + w/2, base);
    ctx.globalAlpha = 1;
    // the flap away from the light darkens, letter and all
    if(scale < .999){ ctx.fillStyle = `rgba(0,0,0,${((1 - scale)*.45).toFixed(3)})`; ctx.fillRect(x, y, w, h); }
    ctx.restore();
  };
  ctx.save();
  ctx.beginPath(); rounded(ctx, x, y, w, h, radius); ctx.clip();
  half(next, true, 1); half(cur, false, 1);
  if(p > 0){ if(p < .5) half(cur, true, 1 - p*2); else half(next, false, p*2 - 1); }
  ctx.restore();
  // the cut over the figure and the half under it in less light, as the page's own flaps have them (hero.css)
  if(cur !== ' ' || next !== ' '){ ctx.fillStyle = 'rgba(16,11,8,.13)'; ctx.fillRect(x, hy, w, h/2); }
  ctx.fillStyle = bg ? 'rgba(16,11,8,.88)' : HINGE; ctx.fillRect(x, hy - hinge/2, w, hinge);
}

// where the browser sets a line's baseline in a box as tall as its line: the font's own ascent and descent, centred
export function baseline(ctx: CanvasRenderingContext2D, fs: number, y: number, h: number): number {
  const m = ctx.measureText('H'), asc = m.fontBoundingBoxAscent ?? fs*.9, desc = m.fontBoundingBoxDescent ?? fs*.25;
  return y + (h - asc - desc)/2 + asc;
}
