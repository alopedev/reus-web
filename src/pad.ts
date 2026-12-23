// A padded thing cut to an outline (seat.ts): the outline given a width, its two edges rounded off by b, with smooth
// normals (three's ExtrudeGeometry shades each step of the outline as a facet). x and y are the outline's, z the width
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';
import { grow, type P2 } from './seat';

export function pad(o: P2[], z0: number, z1: number, b: number, steps = 4): BufferGeometry {
  const area = ShapeUtils.area(o.map(q => new Vector2(q[0], q[1])));
  if(area < 0) o = [...o].reverse();
  const n = o.length, pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const dir = grow(o, 1).map((q, i) => [q[0] - o[i][0], q[1] - o[i][1]]);
  // the rings: up over the far edge's rounding, along the width, down over the near edge's
  const rings: [off: number, z: number, nz: number][] = [];
  for(let k = 0; k <= steps; k++){ const a = Math.PI/2*k/steps; rings.push([-b*(1 - Math.sin(a)), z0 + b*(1 - Math.cos(a)), -Math.cos(a)]); }
  for(let k = 0; k <= steps; k++){ const a = Math.PI/2*k/steps; rings.push([-b*(1 - Math.cos(a)), z1 - b*(1 - Math.sin(a)), Math.sin(a)]); }
  for(const [off, z, nz] of rings) o.forEach((q, i) => {
    const s = Math.sqrt(Math.max(0, 1 - nz*nz));
    pos.push(q[0] + dir[i][0]*off, q[1] + dir[i][1]*off, z); nor.push(dir[i][0]*s, dir[i][1]*s, nz);
  });
  for(let k = 0; k < rings.length - 1; k++) for(let i = 0; i < n; i++){
    const a = k*n + i, c = k*n + (i + 1) % n; idx.push(a, c, a + n, c, c + n, a + n);
  }
  // the two flat sides
  const tris = ShapeUtils.triangulateShape(o.map((q, i) => new Vector2(q[0] - dir[i][0]*b, q[1] - dir[i][1]*b)), []);
  const last = (rings.length - 1)*n;
  for(const [a, c, d] of tris){ idx.push(last + a, last + c, last + d, a, d, c); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
