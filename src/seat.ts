// The seat's drawing, in profile: closed outlines in metres, u forwards from the foot of its back and v up from the
// floor, after the seats of a Renfe regional of today (class 449): a tall navy back that holds the lower back and
// brings the headrest forward, in a cream plastic shell, a cloth over the headrest and a padded armrest.
// Pure, `npm test`; room.ts gives each outline its width
export type P2 = [u: number, v: number];

export const back: P2[] = [
  [.085, .43], [.112, .50], [.118, .59], [.092, .72], [.052, .86], [.024, .98], [.022, 1.06], [.034, 1.14], [.026, 1.22],
  [-.018, 1.262], [-.066, 1.244], [-.082, 1.16], [-.078, 1.06], [-.052, .92], [-.016, .72], [.010, .54], [.022, .44], [.05, .415],
];
export const shell: P2[] = [
  [.062, .37], [.075, .46], [.066, .60], [.036, .76], [.000, .92], [-.024, 1.04], [-.040, 1.125], [-.075, 1.15],
  [-.112, 1.12], [-.114, 1.04], [-.092, .90], [-.056, .70], [-.026, .50], [-.014, .37], [.02, .335],
];
export const cushion: P2[] = [
  [.04, .375], [.18, .352], [.36, .355], [.50, .362], [.552, .392], [.556, .432], [.522, .462], [.44, .468], [.30, .452], [.16, .444], [.06, .452], [.022, .42],
];
// the plastic pan under the cushion, tapering to its foot
export const pan: P2[] = [[.0, .375], [.03, .335], [.14, .30], [.34, .305], [.47, .33], [.505, .358], [.40, .375], [.20, .375]];
export const arm: P2[] = [
  [-.02, .672], [.06, .664], [.20, .660], [.31, .652], [.362, .648], [.384, .668], [.366, .692], [.30, .702], [.16, .708], [.03, .712], [-.03, .698],
];
// the arm's plastic bracket, from under its padding into the shell
export const bracket: P2[] = [[-.03, .70], [-.035, .60], [.0, .545], [.05, .56], [.085, .62], [.20, .652], [.30, .656], [.28, .68], [.10, .70]];

// a closed Catmull-Rom curve through the points
export function outline(p: P2[], steps = 8): P2[] {
  const n = p.length, out: P2[] = [];
  for(let i = 0; i < n; i++){
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
    for(let k = 0; k < steps; k++){
      const t = k/steps, t2 = t*t, t3 = t2*t;
      out.push([0, 1].map(j => .5*(2*b[j] + (c[j] - a[j])*t + (2*a[j] - 5*b[j] + 4*c[j] - d[j])*t2 + (3*b[j] - a[j] - 3*c[j] + d[j])*t3)) as P2);
    }
  }
  return out;
}
// each point of a closed outline (counter-clockwise or not) moved outwards by d
export function grow(o: P2[], d: number): P2[] {
  const n = o.length, area = o.reduce((s, q, i) => { const r = o[(i + 1) % n]; return s + q[0]*r[1] - r[0]*q[1]; }, 0), s = Math.sign(area);
  return o.map((q, i) => {
    const a = o[(i + n - 1) % n], b = o[(i + 1) % n], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1;
    return [q[0] + s*y/l*d, q[1] - s*x/l*d];
  });
}
// the cloth: a thin strip that lies d off the back's outline, from the front of the headrest over the top and a hand
// down behind it
export function cloth(d: number, thick = .006): P2[] {
  const o = outline(back), inner = grow(o, d), outer = grow(o, d + thick), i0 = 5.5*8, i1 = 11.6*8;
  return [...outer.slice(i0, i1), ...inner.slice(i0, i1).reverse()];
}
