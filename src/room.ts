// The carriage built in 3D (Àlex, 07-11: a Rodalies regional of today; 22-12: after a class 449's moulded panels,
// shelf and navy seats), lit by the window and by the light that runs under its shelf, then painted with brush strokes
// (shaders/room.frag) that the watercolour pass (watercolor.frag) lays like the rest of the wall.
// Where the seats, the camera and the light go: carriage.ts; the seats' outlines: seat.ts. Rendered only when the
// screen, the window or the light change, never per frame: the watercolour pass reads the targets below as they were left
import { AmbientLight, BoxGeometry, CapsuleGeometry, CatmullRomCurve3, Color, CylinderGeometry, DepthTexture, DirectionalLight, DoubleSide, ExtrudeGeometry, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshNormalMaterial, Object3D, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, ShapeGeometry, Shape, TubeGeometry, Vector2, Vector3, Vector4, WebGLRenderTarget, type BufferGeometry, type Material, type WebGLRenderer } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { plan, type Win } from './carriage';
import { pad } from './pad';
import { arm, back, bracket, cloth, cushion, grow, outline, pan, shell, type P2 } from './seat';
import { ring, rrect, wallShape } from './wall';
import roomFrag from './shaders/room.frag?raw';

const LUX = Math.PI;   // lights as in r128 (see world.ts)

// sunUV: where the sun (or the moon) is painted in the window, 0–1 across and up it
export interface Light { sun: number[]; hor: number[]; wallA: number[]; sunUV?: number[] }
export interface Room {
  raw: WebGLRenderTarget;      // the carriage as rendered: its alpha, where there is something in front of the wall
  painted: WebGLRenderTarget;  // painted with brush strokes: the colour, and in alpha its edges
  paper: WebGLRenderTarget;    // the paper's tooth and washes, as a factor on the paint (r, less a half)
  layout(A: number, win: Win, r: number, wide: boolean, board: number): void;
  light(p: Light, night: number): void;
  render(W: number, H: number): void;
  compile(): void;
  coverage(): { over: number; gaps: number };   // check.py: how much of the window a seat covers, and of the wall is missing
}

export function createRoom(renderer: WebGLRenderer): Room {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;   // three r186 turns PCFSoft into this at the first shadow, after compile(): a second link of every program
  const target = () => new WebGLRenderTarget(2, 2, {format:RGBAFormat, minFilter:LinearFilter, magFilter:LinearFilter});
  // the carriage as rendered, its edges smoothed: unsmoothed, the thin black rubber at the glass broke into dashes and
  // every edge into stairs of pixels, which the brush then traced (22-12)
  const raw = new WebGLRenderTarget(2, 2, {format:RGBAFormat, minFilter:LinearFilter, magFilter:LinearFilter, samples: 4});
  const normal = target(), lit = target(), way = target(), body = target(), painted = target(), paper = target();
  normal.depthTexture = new DepthTexture(2, 2);   // how far each point stands off the wall: the shade in the corners (AO_PASS)
  const normals = new MeshNormalMaterial();   // each surface's facing: which way the brush runs over it
  const scene = new Scene();
  const cam = new PerspectiveCamera(30, 1, .05, 50);
  let group = new Group(); scene.add(group);
  let sunK = 1, sunBase = LUX;
  const amb = new AmbientLight(0xffffff, .3*LUX); scene.add(amb);
  const sun = new DirectionalLight(0xffffff, LUX); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6; sun.shadow.bias = -.0004; sun.shadow.normalBias = .006;
  scene.add(sun); scene.add(sun.target);
  const ceil = new DirectionalLight(0xffffff, .4*LUX); scene.add(ceil); scene.add(ceil.target);   // the light of the rest of the carriage, from over our shoulder
  // two soft lights three has none of its kind for: the strip that runs the whole carriage under the shelf (an endless
  // line: stripAt, its height and how far it stands off the wall) and the window's sky and land (an area, in 12 points)
  const S = { stripAt:{value:new Vector2(1, .1)}, stripCol:{value:new Vector3()}, pane:{value:new Vector4(0, 0, 1, 1)}, skyCol:{value:new Vector3()}, landCol:{value:new Vector3()} };
  const soft = <T extends Material>(mat: T): T => {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, S);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (modelMatrix*vec4(transformed, 1.)).xyz;');
      // the camera looks straight at the wall, unturned: a normal seen from it is the room's own
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vAt; uniform vec2 stripAt; uniform vec3 stripCol, skyCol, landCol; uniform vec4 pane;
        vec3 softLight(vec3 p, vec3 n){
          vec2 d = stripAt - p.yz; float r = max(length(d), .035);
          vec3 c = stripCol*max(dot(n.yz, d)/r, 0.)*max(d.x/r, 0.)/r;
          for(int j = 0; j < 3; j++) for(int i = 0; i < 4; i++){
            vec2 f = (vec2(float(i), float(j)) + .5)/vec2(4., 3.);
            vec3 q = vec3(mix(pane.xy, pane.zw, f), 0.) - p; float l = max(length(q), .06);
            c += mix(landCol, skyCol, smoothstep(.25, .6, f.y))*max(dot(n, q)/l, 0.)*max(p.z/l, 0.)/(l*l)*(pane.z - pane.x)*(pane.w - pane.y)/12.;
          }
          return c;
        }`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse += softLight(vAt, normalize(normal))*diffuseColor.rgb;`);
    };
    return mat;
  };
  const M = (c: number) => soft(new MeshLambertMaterial({ color: c }));
  const mats = {
    gap: M(0x4a4540), wall: M(0xe3decf), dado: M(0x948c82), trim: M(0xb9b1a3), lining: M(0xf2ede2), rubber: M(0x232225),
    seat: M(0x4d6489), piping: M(0x26344f), head: M(0x3f5475), shell: M(0xeeeae0), foot: M(0x34332f), cloth: M(0xf1ece0),
    alu: M(0xc6c8c8), lip: M(0xe6dfd0), case: M(0x5d8a80), caseRib: M(0x3f5f59), pack: M(0xb5653a), packDark: M(0x6e3a22),
    dark: M(0x242326), red: M(0xb8321f), hole: M(0x3a3732), gulf: M(0x7a6a5c),
  };
  const led = new MeshBasicMaterial({ color: 0xffffff });
  mats.gap.side = DoubleSide;
  const add = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, parent: Object3D = group, cast = true) => {
    const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  };
  // the painting passes, each a full-screen quad of room.frag
  const quad = (defines: Record<string, string>) => {
    const mat = new ShaderMaterial({ defines, uniforms: U, vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`, fragmentShader: roomFrag });
    const s = new Scene(); s.add(new Mesh(new PlaneGeometry(2, 2), mat)); return s;
  };
  const U = { tRaw:{value:raw.texture}, tRoom:{value:lit.texture}, tRoomN:{value:normal.texture}, tDepth:{value:normal.depthTexture}, tFlow:{value:way.texture}, tBody:{value:body.texture}, eyeAt:{value:new Vector3(.5, .5, 1.7)}, unit:{value:.5}, sres:{value:new Vector2(2, 2)}, aspect:{value:1}, win:{value:new Vector4(0, 0, 1, 1)}, sunS:{value:new Vector3(.82, .82, 1)} };
  const shadeScene = quad({AO_PASS: ''}), wayScene = quad({FLOW_PASS: ''}), brushScene = quad({}), paperScene = quad({PAPER_PASS: ''}), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // a moulded panel: a rounded rectangle, a few millimetres proud of the wall behind it, with the window's opening
  function panel(x0: number, y0: number, x1: number, y1: number, r: number, thick: number, mat: Material, hole?: () => Shape){
    const p = new Shape(); rrect(p, x0, y0, x1, y1, r); if(hole) p.holes.push(hole());
    const b = thick*.5;
    return add(new ExtrudeGeometry(p, { depth: thick - b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 10 }), mat, 0, 0, 0, group, false);
  }

  function layout(A: number, win: Win, r: number, wide: boolean, board: number){
    scene.remove(group); group.traverse(o => { if(o instanceof Mesh) o.geometry.dispose(); });
    group = new Group(); scene.add(group);
    U.win.value.set(win.x, win.y, win.z, win.w); U.aspect.value = A; box = win; boxA = A; boxR = r;
    const P = plan(A, win, wide, board), { m, floorY, cx } = P;
    sunK = wide ? 1 : .5;                                // on a phone the lit cushion sits under the texts
    S.stripAt.value.set(P.strip[0], P.strip[1]); S.pane.value.set(win.x*A, win.y, win.z*A, win.w);
    // the wall: the gaps between its panels, then the panels, the middle one with the window's opening; under the sill
    // a darker one all along, a metal bead where they meet (lower than the journey's names on the board; on
    // a phone close under the window, above the words)
    const sill = win.y - (wide ? .2 : .085)*m, opening = () => { const h = new Shape(), g = .02*m; rrect(h, win.x*A - g, win.y - g, win.z*A + g, win.w + g, r + g); return h; };
    add(new ShapeGeometry(wallShape(A, win, r), 24), mats.gap, 0, 0, 0);
    const js = P.joints, g = .005*m;
    for(let i = 0; i < js.length - 1; i++) panel(js[i] + g, sill, js[i + 1] - g, 1.3, .03*m, .012*m, mats.wall, js[i] < win.x*A && js[i + 1] > win.z*A ? opening : undefined);
    if(js[0] > 0) panel(-.5, sill, js[0] - g, 1.3, .03*m, .012*m, mats.wall);
    if(js[js.length - 1] < A) panel(js[js.length - 1] + g, sill, A + .5, 1.3, .03*m, .012*m, mats.wall);
    add(new BoxGeometry(A + 4, sill + 1 - .012*m, .016*m), mats.dado, A/2, (sill - .012*m - 1)/2, .008*m, group, false);
    add(new CapsuleGeometry(.009*m, A + 4, 4, 10).rotateZ(Math.PI/2), mats.alu, A/2, sill - .004*m, .014*m, group, false);
    // round the window: a wide moulding that swells off the panel, then the black rubber that holds the glass, set in
    const band = (i0: number, i1: number, z: number, deep: number, mat: Material) => {
      const b = (i1 - i0)*m*.42;
      add(toCreasedNormals(new ExtrudeGeometry(ring(win, A, r, i0*m + b, i1*m - b), { depth: .002*m, bevelEnabled: true, bevelThickness: deep*m, bevelSize: b, bevelSegments: 6, curveSegments: 20 }), 1), mat, 0, 0, z*m, group);
    };
    band(.018, .068, .012, .022, mats.lining);
    band(0, .021, .012, .014, mats.rubber);
    // the shelf for the luggage, moulded in one piece the whole length of the carriage: its underside, its rounded lip,
    // and the strip of light let into it
    if(P.rack !== null){
      const rf = P.rack, section: P2[] = [[-.02, -.012], [.10, -.016], [.24, -.012], [.33, .0], [.372, .022], [.378, .048], [.362, .062], [.342, .056], [.33, .034], [.24, .02], [.0, .014], [-.02, .012]];
      const prof = outline(section, 5).map(q => [q[0]*m, q[1]*m] as P2);
      // the outline runs away from the wall: turned so that its width lies along the carriage
      add(pad(prof, -A - 2, 2, .001).rotateY(-Math.PI/2), mats.lip, 0, rf, 0);
      add(new BoxGeometry(A + 4, .004*m, .045*m), led, A/2, rf - .0165*m, P.strip[1], group, false);
    }
    // the luggage: a small hard case lying on its side, with its corners, its two latches and its handle
    if(P.luggage){
      const y = P.rack! + .02*m, { suitcase, bag: at } = P.luggage;
      if(suitcase !== null){
        const bag = new Group(); bag.position.set(suitcase, y, .19*m); bag.rotation.y = .05; bag.scale.setScalar(m); group.add(bag);
        bag.rotation.z = .012;
        add(new RoundedBoxGeometry(.42, .165, .28, 6, .028), mats.case, 0, .083, 0, bag);
        for(const dx of [-.186, .186]) add(new RoundedBoxGeometry(.052, .170, .285, 5, .028), mats.caseRib, dx, .083, 0, bag);   // its corners
        add(new BoxGeometry(.325, .007, .004), mats.dark, 0, .098, .1405, bag, false);                                              // where it opens
        for(const dx of [-.108, .108]) add(new RoundedBoxGeometry(.030, .036, .010, 2, .003), mats.alu, dx, .094, .143, bag);
        add(new TubeGeometry(new CatmullRomCurve3([[-.052, .098, .142], [-.048, .098, .166], [-.030, .096, .176], [.030, .096, .176], [.048, .098, .166], [.052, .098, .142]].map(q => new Vector3(q[0], q[1], q[2]))), 30, .010, 8), mats.dark, 0, 0, 0, bag);
      }
      // a weekend bag: a soft barrel in leather, two straps round it that rise into the handles
      const sack = new Group(); sack.position.set(at, y, .185*m); sack.rotation.set(0, -.10, -.014); sack.scale.setScalar(.92*m); group.add(sack);
      const end = outline([[-.115, .012], [-.05, .0], [.05, .0], [.115, .012], [.128, .07], [.108, .128], [.05, .156], [-.05, .156], [-.108, .128], [-.128, .07]], 5);
      const across = (o: P2[], x0: number, x1: number, r: number, mat: Material) => add(pad(o, x0, x1, r, 5).rotateY(Math.PI/2), mat, 0, 0, 0, sack);
      across(end, -.19, .19, .035, mats.pack);
      for(const dx of [-.10, .10]) across(grow(end, .0035), dx - .014, dx + .014, .003, mats.packDark);
      for(const z of [.05, -.05]){
        const c = new CatmullRomCurve3([[-.10, .145, z], [-.094, .175, z*1.05], [-.06, .196, z*1.1], [0, .203, z*1.12], [.06, .196, z*1.1], [.094, .175, z*1.05], [.10, .145, z]].map(q => new Vector3(q[0], q[1], q[2])));
        add(new TubeGeometry(c, 30, .0075, 8), mats.packDark, 0, 0, 0, sack);
      }
      for(const dx of [-.10, .10]) add(new CylinderGeometry(.009, .009, .006, 12).rotateX(Math.PI/2), mats.alu, dx, .075, .1335, sack, false);
    }
    // the hammer in its red holder by the window, the bin's lid under it
    if(P.hammer){
      const [x, y] = P.hammer;
      add(new RoundedBoxGeometry(.082*m, .20*m, .016*m, 3, .008*m), mats.lining, x, y, .02*m);
      add(new CapsuleGeometry(.0105*m, .115*m, 4, 12), mats.red, x, y - .012*m, .042*m);
      add(new CapsuleGeometry(.0135*m, .030*m, 4, 12).rotateZ(Math.PI/2), mats.red, x, y + .058*m, .042*m);
      for(const d of [-1, 1]) add(new CylinderGeometry(.001*m, .009*m, .016*m, 10).rotateZ(-d*Math.PI/2), mats.alu, x + d*.034*m, y + .058*m, .042*m);
    }
    if(P.bin){
      const [x, y] = P.bin;
      add(new RoundedBoxGeometry(.30*m, .20*m, .05*m, 4, .02*m), mats.trim, x, y, .025*m);
      add(new RoundedBoxGeometry(.25*m, .055*m, .02*m, 3, .009*m), mats.hole, x, y + .052*m, .044*m, group, false);
      add(new RoundedBoxGeometry(.25*m, .045*m, .03*m, 3, .01*m), mats.alu, x, y + .064*m, .052*m).rotation.x = -.35;
    }
    // the seats, in profile: a padded back in its plastic shell with a cloth over the headrest, the cushion on its
    // pan, the padded arm on its bracket, piping round the padding and a seam where the headrest begins
    const rim = (o: P2[], z: number, w: number, mat: Material, g: Group) => {
      const c = new CatmullRomCurve3(o.filter((_, i) => i % 2 === 0).map(q => new Vector3(q[0], q[1], z)), true);
      add(new TubeGeometry(c, o.length, w, 5, true), mat, 0, 0, 0, g, false);
    };
    const B = outline(back), C = outline(cushion);
    for(const s of P.seats){
      const g = new Group(); g.position.set(s.x, s.y0, 0); g.scale.set(s.dir*s.scale, s.scale, s.scale); group.add(g);
      const z0 = .05, z1 = .53;
      add(pad(B, z0, z1, .034, 5), mats.seat, 0, 0, 0, g);
      add(pad(C, z0, z1, .034, 5), mats.seat, 0, 0, 0, g);
      for(const o of [B, C]) rim(grow(o, -.0335*.45), z1 - .034*.12, .0042, mats.piping, g);
      for(const v of [.985, .665]){   // the seams across its front
        const f = B.reduce((q, t) => Math.abs(t[1] - v) < .02 && t[0] > q[0] ? t : q, [-1, v] as P2);
        add(new CylinderGeometry(.0045, .0045, z1 - z0 - .075, 6).rotateX(Math.PI/2), mats.piping, f[0] - .0015, f[1], (z0 + z1)/2, g, false);
      }
      add(pad(outline(shell), z0 - .012, z1 + .014, .012, 4), mats.shell, 0, 0, 0, g);
      add(pad(cloth(.0015), z0 + .055, z1 - .055, .001, 1), mats.cloth, 0, 0, 0, g);
      add(pad(outline(pan), z0 + .01, z1 - .01, .015, 3), mats.shell, 0, 0, 0, g);
      add(new RoundedBoxGeometry(.2, .34, .30, 2, .02), mats.foot, .25, .15, (z0 + z1)/2, g);
      add(pad(outline(bracket), z1 + .004, z1 + .034, .008, 3), mats.shell, 0, 0, 0, g);
      add(pad(outline(arm), z1 - .012, z1 + .05, .02, 4), mats.head, 0, 0, 0, g);
      add(new CylinderGeometry(.021, .021, .008, 20).rotateX(Math.PI/2), mats.trim, .01, .615, z1 + .036, g, false);
    }
    // between two seats back to back, the dark of the gap
    for(let i = 0; i + 1 < P.seats.length; i += 2){
      const a = P.seats[i]!, b = P.seats[i + 1]!;
      add(new BoxGeometry(Math.abs(a.x - b.x) + .02*m, 1.1*m, .02*m), mats.gulf, (a.x + b.x)/2, a.y0 + .42*m, .49*m, group, false);
    }
    // the camera in front of the wall, an off-axis frustum so that the wall at z = 0 fills the screen exactly
    const [ex, ey, ed] = P.eye, n = .05; U.eyeAt.value.set(ex, ey, ed); U.unit.value = m;
    cam.position.set(ex, ey, ed); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
    cam.projectionMatrix.makePerspective((0 - ex)*n/ed, (A - ex)*n/ed, (1 - ey)*n/ed, (0 - ey)*n/ed, n, 50);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    // the sun, from outside, through the window, down onto the seats and the aisle
    sun.position.set(cx - .35, win.w + .9, -1.4); sun.target.position.set(cx + .1, floorY + .3*m, .9);
    aimAt = { cx, cy: (win.y + win.w)/2, cushion: floorY + .5*m, m }; aim();
    const sc = sun.shadow.camera; sc.left = -2; sc.right = 2; sc.top = 2; sc.bottom = -2; sc.near = .1; sc.far = 6; sc.updateProjectionMatrix();
    ceil.position.set(A/2 - .6, 2.4, 3); ceil.target.position.set(A/2, .3, 0);
  }
  // the light of the hour (daylight in light.ts): the sun and the sky through the window, the ceiling's LEDs; at night
  // the carriage lit from inside (night: 0 by day, 1 at night)
  // the sun comes through the window from where it is painted in it (sunUV: right of the window and high by day, low
  // at dawn and dusk), so its patch on the seats moves with the hour (Àlex 08-11, idea 3 B)
  let aimAt = { cx: .5, cy: .5, cushion: .2, m: .3 }, sunUV = [.82, .82];
  function aim(){
    const { cx, cy, cushion } = aimAt;
    const e = (15 + 20*Math.min(1, Math.max(0, (sunUV[1] - .4)/.44)))*Math.PI/180, a = Math.sign(sunUV[0] - .5 || 1)*1.2;   // ahead of the train: across onto the facing seats
    const d = [-Math.sin(a)*Math.cos(e), -Math.sin(e), Math.cos(a)*Math.cos(e)];   // the way the light travels
    const t = (cy - cushion)/Math.sin(e);                                              // from the window down to the cushions
    sun.target.position.set(cx + d[0]*t, cy + d[1]*t, d[2]*t);
    sun.position.set(cx - d[0]*2, cy - d[1]*2, -d[2]*2);
  }
  function light(p: Light, night: number){
    const day = 1 - night, low = day*(1 - Math.min(1, Math.max(0, ((p.sunUV?.[1] ?? .8) - .5)/.25)));   // low: the sun by the horizon
    if(p.sunUV){ sunUV = p.sunUV; aim(); }
    // a watercolourist's light (Àlex 08-11, idea 3 B and colours B): a patch of sun on the seats with harder shadows,
    // the shade blue, and by day the sun golden so the room takes the warmth of the hour; at night the moon, from
    // where it is painted. The brightest light is left as paper (watercolor.frag)
    sun.color.setRGB(p.sun[0], p.sun[1], p.sun[2]).lerp(new Color(1, .97, .9), .45);   // sunlit blue cloth reads paler and warm, not green
    sun.color.lerp(new Color(.78, .85, 1), night).lerp(new Color(1, .86, .66), .7*day).lerp(new Color(1, .60, .30), .75*low);
    sunBase = (1.3*day - .8*low + .35*night)*LUX; sun.shadow.radius = 7;   // a patch of light with a soft edge: a hard one read as a stripe in the cloth
    // the sky's light through the window, blue above and the land's own colour below; the strip under the shelf, warm:
    // a touch of it by day, at night the light the carriage is lit by; and the shade between them
    const rgb = (v: Vector3, c: Color, k: number) => v.set(c.r*k, c.g*k, c.b*k);
    const sky = new Color(p.hor[0], p.hor[1], p.hor[2]);
    rgb(S.skyCol.value, sky.clone().lerp(new Color(.78, .88, 1), .5*day*(1 - low)), .75*day + .25*low + .12);
    rgb(S.landCol.value, new Color(1, .93, .84).lerp(new Color(1, .62, .36), low).lerp(sky, night), .15*day + .1*low + .03);
    const on = Math.min(1, night + .45*low);                                       // the strip: off by day, coming on at dusk
    const warm = new Color(1, .82, .58);
    rgb(S.stripCol.value, warm, .125*on); led.color.set(0xc6b9a2).multiplyScalar(.9 - .25*night).lerp(new Color(1, .93, .8), on);
    // from overhead: by day the light of the other windows, at night the carriage's own lamps
    ceil.color.setRGB(.99, .97, .94).lerp(new Color(1, .74, .62), low).lerp(new Color(1, .80, .56), night); ceil.intensity = (.38 - .14*low - .04*night)*LUX;
    amb.color.setRGB(p.wallA[0], p.wallA[1], p.wallA[2]).lerp(new Color(1, .955, .895), .75*day).lerp(new Color(.80, .60, .66), .75*low).lerp(new Color(.36, .42, .64), .7*night);
    amb.intensity = (.58 - .13*low - .27*night)*LUX;
    // the paper's relief lit from the sun (or the moon, faintly) where it is painted (Àlex 08-11, idea 2 A); a low
    // sun rakes it a little more, not much, or the drawing loses its edges
    U.sunS.value.set(sunUV[0], sunUV[1], day*(.78 - .12*Math.min(1, Math.max(0, (sunUV[1] - .4)/.44))) + .35*night);
  }
  function render(W: number, H: number){
    sun.intensity = sunBase*sunK;
    for(const t of [raw, normal, body, lit, way, painted, paper]) t.setSize(W, H);
    U.sres.value.set(W, H);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(raw); renderer.clear(); renderer.render(scene, cam);
    // the same again in nothing but each thing's own colour: where one ends and the next begins, whatever the light
    const glow = led.color.clone(); led.color.set(0xffff80);   // the light apart from the shelf it is let into
    const were = [amb.intensity, sun.intensity, ceil.intensity], white = amb.color.clone(), soft3 = [S.stripCol, S.skyCol, S.landCol].map(u => u.value.clone());
    amb.color.set(0xffffff); amb.intensity = LUX; sun.intensity = ceil.intensity = 0; for(const u of [S.stripCol, S.skyCol, S.landCol]) u.value.set(0, 0, 0);
    renderer.setRenderTarget(body); renderer.clear(); renderer.render(scene, cam);
    [amb.intensity, sun.intensity, ceil.intensity] = were as [number, number, number]; amb.color.copy(white); [S.stripCol, S.skyCol, S.landCol].forEach((u, i) => u.value.copy(soft3[i]!)); led.color.copy(glow);
    scene.overrideMaterial = normals;
    renderer.setClearColor(0x8080ff, 0); renderer.setRenderTarget(normal); renderer.clear(); renderer.render(scene, cam);
    scene.overrideMaterial = null; renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(lit); renderer.render(shadeScene, flat);
    renderer.setRenderTarget(way); renderer.render(wayScene, flat);
    renderer.setRenderTarget(painted); renderer.render(brushScene, flat);
    renderer.setRenderTarget(paper); renderer.render(paperScene, flat);
  }
  // read back once, only when check.py asks: the share of the window's box with the carriage in front of it, and of
  // the rest of the screen with nothing (a wall the triangulation lost shows as a black patch)
  let box = { x: 0, y: 0, z: 1, w: 1 }, boxA = 1, boxR = 0;
  function coverage(){
    const W = raw.width, H = raw.height, px = new Uint8Array(W*H*4);
    renderer.readRenderTargetPixels(raw, 0, 0, W, H, px);
    let inW = 0, over = 0, outW = 0, gaps = 0;
    for(let y = 0; y < H; y++) for(let x = 0; x < W; x++){
      const a = px[(y*W + x)*4 + 3], u = (x + .5)/W, v = (y + .5)/H;
      // how far from the window's opening (its rounded corners are wall), in wall units: a pixel either side of its
      // edge is the edge's own, counted in neither
      const qx = Math.abs(u*boxA - (box.x + box.z)/2*boxA) - ((box.z - box.x)/2*boxA - boxR), qy = Math.abs(v - (box.y + box.w)/2) - ((box.w - box.y)/2 - boxR);
      const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - boxR;
      if(sd < -2/H){ inW++; if(a > 242) over++; } else if(sd > 2/H){ outW++; if(a < 250) gaps++; }
    }
    return { over: over/Math.max(1, inW), gaps: gaps/Math.max(1, outW) };
  }
  // every program linked before the landscape's first frame: compile() leaves out the shadows' depth material, so the
  // carriage is also rendered once, at the size it has (check_shaders_ready)
  function compile(){
    renderer.compile(scene, cam);
    // compile() reads each mesh's own material, never the scene's override: the facings' material is lent to one
    const any = group.children.find(o => o instanceof Mesh) as Mesh | undefined;
    if(any){ const own = any.material; any.material = normals; renderer.compile(scene, cam); any.material = own; }
    for(const s of [shadeScene, wayScene, brushScene, paperScene]) renderer.compile(s, flat);
    render(raw.width, raw.height); renderer.setRenderTarget(null);   // and the shadows' depth material, before any draw
  }
  return { raw, painted, paper, layout, light, render, compile, coverage };
}
