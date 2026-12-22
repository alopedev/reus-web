// the window's landscape is painted in two passes of one long shader (landscape.frag): the colour, at the window's
// grain, and the brush's direction, which only steers the watercolour and so goes at half the size (22-12: in
// software the second pass at full size cost as much as the first)
export function passes(w: number, h: number): { colour: [number, number]; dir: [number, number] } {
  const half = (n: number) => Math.max(2, Math.ceil(n/2));
  return { colour: [w, h], dir: [half(w), half(h)] };
}
