// the window's landscape is painted in two passes of one long shader (landscape.frag): the colour, at the window's
// grain, and the brush's direction, which only steers the watercolour and so goes at half the size (22-12: in
// software the second pass at full size cost as much as the first)
export function passes(w: number, h: number): { colour: [number, number]; dir: [number, number] } {
  const half = (n: number) => Math.max(2, Math.ceil(n/2));
  return { colour: [w, h], dir: [half(w), half(h)] };
}

// the sizes the hero is painted at, in pixels: what lives (the window, and the whole wall while it paints in) at 1.25
// to a point at most, since it is painted every frame; the wall at rest, painted once, at 2: at 1.25 a phone showed
// the carriage's edges blurred and stepped (22-12). Each with a ceiling for large screens
export function sizes(w: number, h: number, dpr: number): { live: [number, number]; wall: [number, number] } {
  const at = (most: number, cap: number): [number, number] => {
    const s = Math.min(dpr || 1, most, Math.max(Math.sqrt(cap/(w*h)), 0));
    return [Math.max(2, Math.round(w*s)), Math.max(2, Math.round(h*s))];
  };
  return { live: at(1.25, 1.5e6), wall: at(2, 4e6) };
}

// how fine the window's landscape is, in points painted per point of the page (s: the live painting's own scale). A
// phone's hero has a small window, painted twice as fine: the strokes are sized in painted points and would read as
// pixels. An upright tablet has that hero too, with a window as wide as the screen: there it stops at what a frame may cost
export function grain(w: number, h: number, s: number, stacked: boolean): number {
  const plain = s * .8;
  return stacked ? Math.max(plain, Math.min(plain * 2, Math.sqrt(.7e6 / Math.max(1, w*h)))) : plain;
}
