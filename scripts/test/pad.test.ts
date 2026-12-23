// the padded shapes of the seats (src/pad.ts): an outline given a width, its edges rounded. `npm test`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { pad } from '../../src/pad.ts';
import { back, outline } from '../../src/seat.ts';

for(const [name, o] of [['a square', [[0, 0], [1, 0], [1, 1], [0, 1]]], ['the same square, the other way round', [[0, 0], [0, 1], [1, 1], [1, 0]]], ['the backrest', outline(back)]] as [string, [number, number][]][])
  test(`${name}: every face looks outwards, and it fills its width`, () => {
    const g = pad(o, .1, .5, .02), p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.getIndex()!;
    g.computeBoundingBox();
    assert.ok(Math.abs(g.boundingBox!.min.z - .1) < 1e-6 && Math.abs(g.boundingBox!.max.z - .5) < 1e-6);
    const at = (i: number) => new Vector3().fromBufferAttribute(p, i), no = (i: number) => new Vector3().fromBufferAttribute(n, i);
    let vol = 0;
    for(let k = 0; k < ix.count; k += 3){
      const [a, b, c] = [0, 1, 2].map(j => ix.getX(k + j)), face = at(b).sub(at(a)).cross(at(c).sub(at(a)));
      if(face.length() < 1e-9) continue;
      vol += at(a).dot(at(b).cross(at(c)))/6;
      assert.ok(face.dot(no(a).add(no(b)).add(no(c))) > -1e-9, 'the winding and the normals agree');
    }
    assert.ok(vol > 0, 'closed, the right way out');
  });
