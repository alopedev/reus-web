import { grain as fineness, passes, sizes } from './pases';
import { Color, ColorManagement, HalfFloatType, LinearFilter, LinearSRGBColorSpace, NearestFilter, Mesh, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, TextureLoader, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer } from 'three';
import { daylight, type Hour } from './light';
import { enamel, tones } from './esmalt';
import { PHONE } from './phone';
import type { Weather } from './weather';
import watercolorFrag from './shaders/watercolor.frag?raw';
import landscapeFrag from './shaders/landscape.frag?raw';
import { createRoom } from './room';
import { shade } from './carriage';
import { reduce } from './state';
import { createVaho } from './vaho';

export interface World {
  frame(dx: number, time: number, reveal: number, timed?: boolean): void;   // move the landscape by dx and paint it
  done(): boolean;                                         // the graphics card has finished the last timed frame
  turning(): boolean;                                      // the wall is on its way to the table (shelf.ts)
  setTime(min: number): Hour;                              // light it for a time of day
  resize(): void;
  setWash(foldY: number, shade: number): void;             // the pigment wash on the wall (see shelf.ts)
  setWeather(w: Weather): void;                            // the weather at home, in the window (see weather.ts)
  grain(): number;                                         // px of the landscape per px of the window (check.py)
  snap(r: DOMRect): HTMLCanvasElement | null;              // a copy of the painting in that box of the viewport (flaps.ts)
  painted(): number;                                       // share of the canvas the last watercolour pass painted (check.py)
  walls(): number;                                         // how many times the whole wall has been painted (check.py)
  landscapes(): number;                                    // how many times the landscape has been painted (check.py)
  carriage(): { over: number; gaps: number; seats: boolean }; // the 3D carriage: the window a seat covers, the wall missing (check.py)
  mist(): number | null;                                   // how much of the glass is wiped, null without mist (check.py)
}

// the landscape through the window: a 3D scene rendered to a target, then painted in watercolor by the post
// pass, which also paints the carriage wall around the window. Returns null without WebGL
const CELLS = 16;   // the departures' board: four digits, two times a trip, two trips (watercolor.frag, cel)
export function build3D(): World | null {
  const canvas = document.createElement('canvas'); canvas.id='gl'; canvas.setAttribute('aria-hidden','true');
  let renderer: WebGLRenderer;
  try{ renderer = new WebGLRenderer({canvas, antialias:false, powerPreference:'low-power'}); }catch(e){ return null; }
  if(!renderer.getContext()) return null;
  const hero = document.getElementById('hero')!; hero.prepend(canvas); hero.classList.add('pintada');
  renderer.setClearColor(0x000000, 0);
  // painted as in three r128, before colour management: every colour (pigments, lights, daylight's walls) is used as
  // written, and the post pass writes the canvas as it is. Since r152 three would turn the hex colours to linear and
  // the output back to sRGB, a darker, harsher landscape for the same numbers
  ColorManagement.enabled = false; renderer.outputColorSpace = LinearSRGBColorSpace;
  // the landscape through the window, painted by layers in depth (shaders/landscape.frag): the sky's wash, the far
  // headlands, the sea, the fields with their trees and farmhouses, the bank; drawn into a target, then laid on the
  // paper by the watercolour pass. Its second pass writes which way the brush runs at each point (tDir): round a
  // crown, up a trunk, level over water and fields; in b how near it is, sqrt(3/depth)
  // P: the world repeats every P metres along the track (its noise and its rows of trees wrap), so the offset stays small
  const P = 3072, L = 240;
  const LU = { res:{value:new Vector2(2,2)}, waspect:{value:1}, hor:{value:.42}, T2:{value:1}, off:{value:0}, P:{value:P},
    tq:{value:0}, wx:{value:0}, moon:{value:0}, sunA:{value:.85}, skyTop:{value:new Vector3()}, skyHor:{value:new Vector3()},
    sunCol:{value:new Vector3()}, sunLight:{value:new Vector3()}, skyLight:{value:new Vector3()}, sunPos:{value:new Vector2()} };
  const flatVert = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
  const landMat = new ShaderMaterial({ uniforms: LU, vertexShader: flatVert, fragmentShader: landscapeFrag });
  const landDirMat = new ShaderMaterial({ uniforms: LU, vertexShader: flatVert, fragmentShader: '#define DIR_PASS\n' + landscapeFrag });
  const landScene = new Scene(), landDirScene = new Scene(), flatCam = new OrthographicCamera(-1,1,1,-1,0,1);
  landScene.add(new Mesh(new PlaneGeometry(2,2), landMat)); landDirScene.add(new Mesh(new PlaneGeometry(2,2), landDirMat));


  const rt = new WebGLRenderTarget(2, 2, {format:RGBAFormat, minFilter:LinearFilter, magFilter:LinearFilter});
  // half floats: the depth in its third channel sets how far each loose stroke has travelled, and in 8 bits its steps
  // scattered the strokes into grit (22-12)
  const dirRT = new WebGLRenderTarget(2, 2, {format:RGBAFormat, type:HalfFloatType, minFilter:NearestFilter, magFilter:NearestFilter});
  const post = new ShaderMaterial({
    uniforms:{ tScene:{value:rt.texture}, res:{value:new Vector2(1,1)}, sres:{value:new Vector2(1,1)}, tq:{value:0}, reveal:{value:1},
      skyTop:{value:new Vector3()}, skyHor:{value:new Vector3()}, sunCol:{value:new Vector3()}, sunPos:{value:new Vector2()}, sunA:{value:.85},
      aspect:{value:1}, waspect:{value:1}, hor:{value:.42}, win:{value:new Vector4(.2,.3,.8,.8)}, wrad:{value:.04}, seats:{value:1},
      wallA:{value:new Vector3()}, wallB:{value:new Vector3()}, wood:{value:new Vector3()}, seat:{value:new Vector3()},
      foldY:{value:0}, shade:{value:0}, wx:{value:0}, brd:{value:new Vector4(0,0,0,0)}, dep:{value:new Vector4(0,0,0,0)}, cel:{value:Array.from({length:CELLS}, () => new Vector4(0,0,0,0))}, esmalt:{value:new Vector3(1,1,1)}, txt:{value:[0,1,2,3,4].map(() => new Vector4(0,0,0,0))}, washAll:{value:0},
      tRoom:{value:null as unknown}, tRoomP:{value:null as unknown}, tPaper:{value:null as unknown}, overWin:{value:0},
      tDir:{value:dirRT.texture}, flowOff:{value:0}, fpx:{value:1}, flowP:{value:L},
      tPoster:{value:null as unknown}, posterOn:{value:0}, tWipe:{value:null as unknown}, vaho:{value:0}, aliento:{value:0}, still:{value:0} },
    vertexShader:`varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: watercolorFrag,
  });
  const postScene = new Scene(), postCam = new OrthographicCamera(-1,1,1,-1,0,1);
  postScene.add(new Mesh(new PlaneGeometry(2,2), post));
  const U = post.uniforms;
  // the mist on the glass (vaho.ts), every day; none with reduced motion
  const vh = reduce ? null : createVaho(); if(vh){ U.tWipe.value = vh.tex; U.vaho.value = 1; }
  // the pencil sketch the page opens on (index.html, Àlex 08-11, idea 5 B) stays under the paint until it reaches it
  const poster = document.documentElement.dataset.poster;
  // until it arrives the page's own background shows it (the canvas over it was bare paper: sketch, blank, sketch, 23-12)
  // and it stays there until the painting is whole and on the screen: `bare` takes it off (24-12)
  let whole = false;
  const bare = () => { if(whole && !canvas.style.visibility) delete document.documentElement.dataset.poster; };
  // the wall's own colour goes behind it all only once the sketch or the canvas covers it: on a slow line it was the
  // first thing on the screen, a flat dark page before the sketch (24-12)
  let tint = '';
  const back = () => { if(!canvas.style.visibility) document.body.style.backgroundColor = tint; };
  const show = () => { if(!canvas.style.visibility) return; canvas.style.visibility = ''; back(); bare(); };
  if(poster){
    canvas.style.visibility = 'hidden';
    // a copy that fails or is late is not waited for, but not replaced with bare paper either: the page's sketch stays
    // until the paint covers the wall (frame, WALL), as a phone went sketch, blank, painting (24-12)
    new TextureLoader().load(poster, t => { U.tPoster.value = t; U.posterOn.value = 1; requestAnimationFrame(() => requestAnimationFrame(show)); });
  }
  // the carriage round the window, built in 3D and painted with brush strokes (room.ts)
  const room = createRoom(renderer);
  U.tRoom.value = room.raw.texture; U.tRoomP.value = room.painted.texture; U.tPaper.value = room.paper.texture;
  // the painting is kept in `kept` and copied to the screen. Outside the window nothing moves once the wall is
  // painted (the wall, the board, the seats do not depend on the time of the landscape), and the watercolour pass
  // is most of the GPU's work: so a frame repaints only the window's box, unless the wall itself changes (the
  // paint-in, a wash, a new size or light). The wall at rest is painted once more, without its window, at the screen's
  // own fineness (`fine`, sizes() in pases.ts): the copy lays it over the coarser live painting. On a screen where both
  // are the same size the copy is exact: the same texels, the same 8 bits per channel
  const board = () => new WebGLRenderTarget(2, 2, {format:RGBAFormat, minFilter:LinearFilter, magFilter:LinearFilter, depthBuffer:false});
  const kept = board(), fine = board();
  const copy = new ShaderMaterial({ uniforms:{ tKept:{value:kept.texture}, tFine:{value:fine.texture}, fineOn:{value:0} },
    vertexShader:post.vertexShader,
    fragmentShader:`uniform sampler2D tKept, tFine; uniform float fineOn; varying vec2 vUv;
      void main(){ vec4 f = texture2D(tFine, vUv); gl_FragColor = vec4(mix(texture2D(tKept, vUv).rgb, f.rgb, f.a*fineOn), 1.); }` });
  const copyScene = new Scene(); copyScene.add(new Mesh(new PlaneGeometry(2,2), copy));
  // while the wall turns away (a wash, see shelf.ts), the wall is also kept fully washed in `wet` (and `fineWet`), and
  // the WASH_PASS of the same shader lays each frame's wash between the two: the watercolour still only repaints the window
  const wet = board(), fineWet = board();
  const washU = { ...U, tDry:{value:kept.texture}, tWet:{value:wet.texture}, tFine:{value:fine.texture}, tFineWet:{value:fineWet.texture} };
  const washMat = new ShaderMaterial({ uniforms:washU, vertexShader:post.vertexShader, fragmentShader:'#define WASH_PASS\n' + watercolorFrag });
  const washScene = new Scene(); washScene.add(new Mesh(new PlaneGeometry(2,2), washMat));
  // wallKept/wetKept: the wall is painted in kept/wet; dryFresh/wetFresh: their window holds the latest landscape
  let wallKept = false, wetKept = false, dryFresh = false, wetFresh = false, share = 1, walls = 0, scapes = 0, seen = '';
  // a phone's hero (phone.ts; held sideways too) has a small window: its landscape is painted finer (grain in pases.ts)
  const STACKED = matchMedia(PHONE);
  let grain = 0, wall = '';
  function resize(){
    const cw = innerWidth, ch = innerHeight;
    const { live: [W, H], wall: [FW, FH] } = sizes(cw, ch, devicePixelRatio), s = W/cw;
    renderer.setPixelRatio(1); renderer.setSize(FW, FH, false);
    U.sres.value.set(W, H); U.aspect.value = W/H;
    kept.setSize(W, H); wet.setSize(W, H); fine.setSize(FW, FH); fineWet.setSize(FW, FH);
    // the wall's boxes at rest: a new size can come while the wall is turned away (iOS Safari's toolbar shrinks as
    // the page scrolls), and its tilt (shelf.ts) would put the window and the board elsewhere on the screen
    const tilt = hero.style.transform; hero.style.transform = '';
    const win = document.getElementById('win')!, r = win.getBoundingClientRect();
    U.win.value.set(r.left/cw, 1-r.bottom/ch, r.right/cw, 1-r.top/ch);
    U.wrad.value = parseFloat(getComputedStyle(win).borderTopLeftRadius)/ch;
    // where small text sits on the wall (the subtitle, the board's rows, the phone's day tabs, the ruler's hours): the shader keeps the
    // sunlit paint behind it from going pale, so the cream letters still read (Àlex 08-11: the sun's white patch hid
    // «el pròxim» and the subtitle in the afternoon). Measured without the texts' own entrance rise
    const rise = [...document.querySelectorAll<HTMLElement>('.top, .info, .tauler, .sortides')].map(e => [e, e.style.transform, e.style.transition] as const);
    rise.forEach(([e]) => { e.style.transition = 'none'; e.style.transform = 'none'; });
    // the name's board is painted on the wall too (.pintada in hero.css), where it rests: while the texts come in, the
    // board cancels their rise with a transform of its own, but only once #hero is .pintada. Measured with neither
    // (22-12: with the window painted in layers the first measure could land before .pintada, and the painted board
    // stayed 6 px off the letters)
    const b = document.querySelector('.tauler')?.getBoundingClientRect();
    if(b) U.brd.value.set(b.left/cw, 1-b.bottom/ch, b.right/cw, 1-b.top/ch);
    // the departures' board and its cells the same way (23-12)
    const uvBox = (v: Vector4, r: DOMRect | undefined) => r && r.width ? v.set(r.left/cw, 1-r.bottom/ch, r.right/cw, 1-r.top/ch) : v.set(0, 0, 0, 0);
    uvBox(U.dep.value, document.querySelector('#sortides')?.getBoundingClientRect());
    const cells = [...document.querySelectorAll('.plafo .cells i')].map(c => c.getBoundingClientRect()).filter(c => c.width > 0);
    U.cel.value.forEach((v: Vector4, i: number) => uvBox(v, cells[i]));
    const across = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };   // the subtitle's own words: its box runs on past them
    const texts = [...document.querySelectorAll('.sub, #cap, .hours')].map(e => e.className === 'sub' ? across(e) : e.getBoundingClientRect()).filter(t => t.width > 0 && t.height > 0);
    rise.forEach(([e, t]) => { e.style.transform = t; }); void hero.offsetWidth; rise.forEach(([e, , tr]) => { e.style.transition = tr; });
    U.seats.value = (cw/ch > 1.15 && r.left > cw*.12) ? 1 : 0;
    U.txt.value.forEach((v: Vector4, i: number) => { const t = texts[i]; if(!t) return void v.set(0, 0, 0, 0);
      const box = { x: t.left/cw, y: 1-t.bottom/ch, z: t.right/cw, w: 1-t.top/ch };
      const s = t.top < r.top ? box : shade(box, { x: r.left/cw, y: 1-r.bottom/ch, z: r.right/cw, w: 1-r.top/ch }, U.seats.value > 0); v.set(s.x, s.y, s.z, s.w); });
    hero.style.transform = tilt;
    const k = fineness(r.width, r.height, s, STACKED.matches);
    const rw = Math.max(2, Math.round(r.width*k)), rh = Math.max(2, Math.round(r.height*k));
    grain = rw / Math.max(1, r.width);
    const pass = passes(rw, rh);
    rt.setSize(...pass.colour); U.res.value.set(rw, rh); dirRT.setSize(...pass.dir);
    const wa = r.width/Math.max(1,r.height); U.waspect.value = wa;
    // the wall is painted again only if it changed: a resize that leaves the screen, the window and the board as they
    // were (the arrows' own, a toolbar's, a ResizeObserver's) would cost a whole watercolour pass for nothing (30-10)
    const was = wall; wall = JSON.stringify([W, H, U.win.value.toArray(), U.wrad.value, U.brd.value.toArray(), U.dep.value.toArray(), U.cel.value.map((v: Vector4) => v.toArray()), U.txt.value.map((v: Vector4) => v.toArray().map(n => Math.round(n*400))), U.seats.value, rw, rh]);
    if(wall !== was){
      wallKept = wetKept = false;
      // a wide screen has a bay of seats either side of the window; a phone (or any screen with no room at the
      // sides) our seat alone, close up over the window's lower-left corner (carriage.ts)
      room.layout(W/H, {x:U.win.value.x, y:U.win.value.y, z:U.win.value.z, w:U.win.value.w}, U.wrad.value, U.seats.value > .5, (U.dep.value.z - U.dep.value.x)/2*W/H);
      U.overWin.value = U.seats.value > .5 ? 0 : 1;
      if(lit) paintRoom(FW, FH);
    }
    const fov = wa < 1.3 ? 50 : 40, hor = .42; U.hor.value = hor;
    const vfov = fov*Math.PI/180;
    U.fpx.value = (rh/2)/Math.tan(vfov/2);
    LU.res.value.set(rw, rh); LU.waspect.value = wa; LU.hor.value = hor; LU.T2.value = 2*Math.tan(vfov/2);
  }
  let lit = '';
  // the carriage painted, and its light read off the window's frame under the glass, right of the middle, where no seat
  // stands (or the bare wall right of it, where the glass reaches the foot of the screen: a phone held sideways): the boards let into the wall and the holders of the tickets are of that same piece (esmalt.ts)
  function paintRoom(w: number, h: number){
    room.render(w, h);
    const win = U.win.value, px = new Uint8Array(4), read: number[][] = [], under = win.y > .06;
    for(let i = 0; i < 6; i++){
      const at = (v: number, size: number) => Math.min(size - 1, Math.max(0, Math.round(v*size)));
      const x = under ? win.x + (win.z - win.x)*(.5 + .07*i) : win.z + .06/U.aspect.value, y = under ? win.y - .017 : win.y + (win.w - win.y)*(.5 + .07*i);
      renderer.readRenderTargetPixels(room.painted, at(x, room.painted.width), at(y, room.painted.height), 1, 1, px);
      read.push([px[0], px[1], px[2]]);
    }
    const light = enamel(read); U.esmalt.value.set(...light);
    for(const [k, v] of Object.entries(tones(light))) hero.style.setProperty(k, v);
  }
  function setTime(min: number){
    const p = daylight(min);
    // the same light as the one painted (all day long but in the 40-min blends): nothing to paint again (30-10)
    const key = JSON.stringify(p); if(key === lit) return p.name; lit = key;
    U.skyTop.value.set(...p.top); U.skyHor.value.set(...p.hor); U.sunCol.value.set(...p.sun); U.sunPos.value.set(...p.sunUV); U.sunA.value = p.glow;
    U.wallA.value.set(...p.wallA); U.wallB.value.set(...p.wallB); U.wood.value.set(...p.wood); U.seat.value.set(...p.seat);
    wallKept = wetKept = false;
    // the carriage's light: the night's, by how dark the wall gets (wallA, 0 by day, 1 at night)
    const l = .3*p.wallA[0] + .55*p.wallA[1] + .15*p.wallA[2];
    room.light(p, 1 - Math.min(1, Math.max(0, (l - .25)/.2)));
    paintRoom(fine.width, fine.height);
    const c = new Color();
    LU.skyTop.value.set(...p.top); LU.skyHor.value.set(...p.hor); LU.sunCol.value.set(...p.sun); LU.sunPos.value.set(...p.sunUV); LU.sunA.value = p.glow;
    c.set(p.dir[0]); LU.sunLight.value.set(c.r, c.g, c.b).multiplyScalar(p.dir[1]);
    c.set(p.hemi[0]); LU.skyLight.value.set(c.r, c.g, c.b).multiplyScalar(p.hemi[2]);
    LU.moon.value = p.name === 'night' ? 1 : 0;
    // Safari on iPhone paints the strip around the Dynamic Island in one flat colour, read at load: the top edge of
    // the painted wall, wallA under the luggage rack's shadow (×.9), the corners' shade averaged across the width
    // (×.94) and the watercolour's pigment (×.89, measured on an iPhone). Safari 26 takes it from the body (a fixed
    // element with its own background would win, and a faded band of that colour came out darker); Safari 18 and
    // earlier from theme-color
    const top = `rgb(${p.wallA.map(v=>Math.round(v*.75*255)).join(',')})`;
    tint = top; back();   // the colour alone: the sketch over it is still the page's picture (bare)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', top);
    return p.name;
  }
  // the wall is all painted by this much of `reveal` (watercolor.frag), before the texts come in (scenery.ts, .75)
  const WALL = .7;
  let offset = 0, washRaf = 0, washed = true;
  // timed: the graphics card says when this frame is out of it (done()), for the pace of the landscape (pace.ts)
  const gl = renderer.getContext() as WebGL2RenderingContext; let sent: WebGLSync | null = null;
  function done(){
    if(!sent) return true;
    if(gl.clientWaitSync(sent, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
    gl.deleteSync(sent); sent = null; return true;
  }
  const turning = () => U.shade.value > 0;
  function frame(dx: number, time: number, reveal: number, timed = false){
    if(vh) U.aliento.value += (vh.breath.v - U.aliento.value)*.12;   // a breath on the glass thickens the mist
    offset += dx;
    LU.off.value = ((offset % P) + P) % P; LU.tq.value = time;
    U.tq.value = time; U.reveal.value = reveal;
    // a still frame asked for again with nothing new in it (the minute's redraw, the arrows, a resize, the fonts) keeps
    // the landscape as it is painted: coming in, the page painted it six times over, and with no graphics card a click
    // waited behind them all (1000 × 1300, 23-12). With mist on the glass it is always painted: the mist moves alone
    const key = [LU.off.value, time, lit, LU.wx.value, wall].join();
    if(key !== seen || vh){
      seen = key; scapes++;
      renderer.setRenderTarget(rt); renderer.render(landScene, flatCam);
      renderer.setRenderTarget(dirRT); renderer.render(landDirScene, flatCam); U.flowOff.value = ((offset % L) + L) % L;
      dryFresh = wetFresh = false;
    }
    paint();
    washed = true;
    if(reveal >= WALL) show();
    if(!whole && reveal >= 1){ whole = true; bare(); }
    if(timed && !sent){ sent = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); }
  }
  // the watercolour pass onto the screen. While the wall paints in, all of it, every frame; once it is painted, all of it once into `kept`, then only the window's box, with a margin for the painted wobble of its
  // edge (up to .003 of the screen) and its rounded corners. While it turns away, the same into `wet` (the wall
  // fully washed), and the wash is laid between the two (WASH_PASS); at rest `kept` is copied as it is
  function paint(){
    if(U.reveal.value < 1){
      wallKept = wetKept = false; share = 1; walls++;
      renderer.setRenderTarget(kept); renderer.render(postScene, postCam); copy.uniforms.fineOn.value = 0;
      renderer.setRenderTarget(null); renderer.render(copyScene, postCam); return;
    }
    const W = kept.width, H = kept.height, w = U.win.value, m = .006;
    const x0 = Math.max(0, Math.floor((w.x - m)*W) - 2), y0 = Math.max(0, Math.floor((w.y - m)*H) - 2);
    const x1 = Math.min(W, Math.ceil((w.z + m)*W) + 2), y1 = Math.min(H, Math.ceil((w.w + m)*H) + 2);
    const box = Math.max(0, x1 - x0)*Math.max(0, y1 - y0)/(W*H);
    // into a target: the whole wall the first time, then the window's box; returns the share of the screen painted
    const into = (target: WebGLRenderTarget, whole: boolean) => {
      target.scissorTest = !whole; target.scissor.set(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
      renderer.setRenderTarget(target); renderer.render(postScene, postCam); if(whole) walls++; return whole ? 1 : box;
    };
    const still = (target: WebGLRenderTarget) => { U.still.value = 1; renderer.setRenderTarget(target); renderer.render(postScene, postCam); U.still.value = 0; };
    const shade = U.shade.value; share = 0;
    U.shade.value = 0; copy.uniforms.fineOn.value = 1;
    if(!wallKept || !dryFresh){ if(!wallKept) still(fine); share += into(kept, !wallKept); wallKept = dryFresh = true; }
    if(shade > 0 && (!wetKept || !wetFresh)){ U.washAll.value = 1; if(!wetKept) still(fineWet); share += into(wet, !wetKept); wetKept = wetFresh = true; U.washAll.value = 0; }
    U.shade.value = shade;
    renderer.setRenderTarget(null); renderer.render(shade > 0 ? washScene : copyScene, postCam);
  }
  // the wash follows the scroll directly (no smoothing of its own). It must show even when the loop is not
  // running (paused, or before the landscape starts), so it lays the wash again over the wall already painted
  // (paint(): with the landscape unchanged, no watercolour at all), at most once per frame however many scroll
  // events arrive. Scroll events come before the animation frames: when the loop paints in that same frame it
  // already lays this wash, and a second pass would only double the cost (washed: the latest wash is on screen)
  function setWash(foldY: number, shade: number){
    U.foldY.value = foldY; U.shade.value = shade; washed = false;
    if(!washRaf) washRaf = requestAnimationFrame(() => { washRaf = 0; if(washed) return; paint(); washed = true; });
  }
  resize(); addEventListener('resize', resize);
  // every program the canvas will use is linked now, before the first frame: the landscape and the watercolour,
  // then the copy of the kept wall and the wash. Left to their first use, the copy compiled in the middle of the
  // board's flaps and the wash on the first turn to the table, a stop of over a second on a modest phone
  // (rendimiento/movil.md, 30-10). The browser links them on its own thread; only a first use waits for one
  renderer.compile(landScene, flatCam); renderer.compile(landDirScene, flatCam);
  for(const s of [postScene, copyScene, washScene]) renderer.compile(s, postCam);
  room.compile();
  // 0 fair, 1 overcast, 2 rain (drops on the glass), 3 fog: the shader's wx
  function setWeather(w: Weather){ U.wx.value = LU.wx.value = ['clear', 'cloudy', 'rain', 'fog'].indexOf(w); }
  // the painting under a box of the viewport, copied at the device's pixels: the post pass is drawn again first,
  // since without a preserved drawing buffer the canvas can only be read in the same task that drew it
  function snap(r: DOMRect){
    const dpr = devicePixelRatio || 1, out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(r.width*dpr)); out.height = Math.max(1, Math.round(r.height*dpr));
    const ctx = out.getContext('2d'); if(!ctx) return null;
    paint(); washed = true;   // with the latest wash: a turn that starts as the flaps do is not painted twice
    const k = canvas.width / innerWidth;
    ctx.drawImage(canvas, r.left*k, r.top*k, r.width*k, r.height*k, 0, 0, out.width, out.height);
    return out;
  }
  return {frame, done, turning, setTime, resize, setWash, setWeather, grain: () => grain, snap, painted: () => share, walls: () => walls, landscapes: () => scapes,
    carriage: () => ({ ...room.coverage(), seats: U.seats.value > .5 }), mist: () => vh ? vh.wiped() : null};
}
