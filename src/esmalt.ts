// the light on what is let into the carriage's wall (Àlex 23-12, option B of three): the name's board, the departures'
// and the holders of the tickets are cream like the window's frame, so they take the colour that frame is painted in at
// this hour: gold by day, rose at dusk, brown at night. Pure: the painted pixels in (world.ts), colours out
type RGB = [number, number, number];
const CREAM: RGB = [.85, .776, .64];     // the same as the shader's (watercolor.frag)
const PAPER: RGB = [.925, .882, .79];    // the cards'
const grey = (c: readonly number[]) => .3*c[0] + .55*c[1] + .15*c[2];
// never darker than this, as if lit a little: the words on it are in ink and must read (check_board_cream)
const LEAST = .67, HUE = .7;             // and some of its hue held back: lifted, the dusk's rose came out as salmon

// the light, as a factor on the cream; painted: a few pixels of the frame, 0–255
export function enamel(painted: number[][]): RGB {
  const w = [0, 1, 2].map(i => painted.reduce((n, p) => n + p[i], 0)/painted.length/255), v = Math.max(grey(w), .01);
  return CREAM.map((c, i) => (w[i]/c*HUE + v/grey(CREAM)*(1 - HUE))*Math.max(1, LEAST/v)) as RGB;
}

// the CSS colours of that light: the holders' cream, its lit and its shaded edge, and the cards, which take half of it
export function tones(light: RGB): Record<'--crema' | '--cant' | '--ombra' | '--pap', string> {
  const css = (c: number[]) => `rgb(${c.map(v => Math.round(Math.min(1, v)*255)).join(', ')})`;
  const cream = CREAM.map((c, i) => c*light[i]);
  return { '--crema': css(cream), '--cant': css(cream.map(c => c*1.16)), '--ombra': css(cream.map(c => c*.74)), '--pap': css(PAPER.map((c, i) => c*Math.min(1, .45 + .55*light[i]))) };
}
