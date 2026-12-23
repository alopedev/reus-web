precision highp float;
uniform vec4 dep, cel[16];   // the departures' board and the cells on it, as boxes of the screen (world.ts)
uniform sampler2D tScene; uniform vec2 res, sres; uniform float tq, reveal, aspect, waspect, hor, wrad, foldY, shade;
uniform vec3 skyTop, skyHor, sunCol, wood; uniform vec2 sunPos; uniform float sunA; uniform vec4 win; uniform float wx; uniform vec4 brd; uniform vec4 txt[5]; uniform float washAll;
// the carriage (room.ts): as rendered (its alpha), painted (room.frag), and the paper's factor; overWin: a seat over the window
uniform sampler2D tRoom, tRoomP, tPaper; uniform float overWin; uniform float still;
// the brush's direction rendered from the landscape (tDir, world.ts), how far the land has moved (flowOff, over a
// period flowP) and the camera's focal length in the target's pixels (fpx)
uniform sampler2D tDir; uniform float flowOff, flowP, fpx;
// the pencil sketch the page opens on (tPoster, posterOn); the mist on the glass (vaho: on; tWipe: where it is wiped;
// aliento: a breath on it, 0–1; vaho.ts)
uniform sampler2D tPoster; uniform float posterOn; uniform sampler2D tWipe; uniform float vaho, aliento;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
float sdRR(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
// what the window shows, before it becomes paint
float ring(float sd, float w){ return 1. - smoothstep(0., w, abs(sd)); }
// the landscape painted along the brush (Àlex 08-11, idea 1 C: marked strokes) --------------------------------------
// the direction of the brush at this point, in the target's pixels: rendered from the scene where there is land; in
// the sky, level bands that wander and curve round the sun
vec2 brushDir(vec2 s, vec2 w, out vec4 dd){
  dd = texture2D(tDir, s);
  if(dd.a < .5){
    vec2 F = normalize(vec2(1., (fbm(w*vec2(1.5,2.5)+5.)-.5)*.6));
    return F;
  }
  float a = atan(dd.g*2.-1., dd.r*2.-1.)*.5;
  return vec2(cos(a), sin(a));
}
// the paint dragged along the brush (a line integral along the field): facets of the same thing at the same
// distance along the stroke melt into one wash, edges across it stay
vec4 drag(vec2 p, vec2 F0, float steps, float stepPx){
  vec2 px = 1./res; vec4 c0 = texture2D(tScene, p), acc = c0; float n = 1.;
  for(int sgn=0; sgn<2; sgn++){
    vec2 q = p, F = F0*(sgn==0 ? 1. : -1.);
    for(int i=0;i<10;i++){
      if(float(i) >= steps) break;
      q += F*px*stepPx;
      vec4 d = texture2D(tDir, q);
      vec2 Fn = d.a < .5 ? vec2(1.,0.) : vec2(cos(atan(d.g*2.-1., d.r*2.-1.)*.5), sin(atan(d.g*2.-1., d.r*2.-1.)*.5));
      F = Fn*sign(dot(Fn, F) + 1e-4);
      vec4 c = texture2D(tScene, q);
      vec4 dc = c - c0;
      float wgt = (1. - float(i)/(steps+1.)) * exp(-dot(dc, dc)*30.);   // only over the same colour: edges stay
      acc += c*wgt; n += wgt;
    }
  }
  return acc/n;
}
// one layer of loose strokes over the land, on a grid that travels with it (shift: px the land has moved here)
void strokesA(vec2 q, vec2 F, vec2 G, float cs, float off, float shift, vec3 here, float tol, out vec3 col, out float cover, out float rim){
  col = here; cover = 0.; rim = 0.;
  vec2 qa = q + vec2(shift, 0.);
  vec2 cq = vec2(dot(qa, F), dot(qa, G))/cs + off;
  vec2 cell = floor(cq);
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 c = cell + vec2(float(i), float(j));
    float r1 = hash(c + off*7.1), r2 = hash(c.yx + 3.3 + off), r3 = hash(c + 9.7);
    vec2 cen = c + .5 + (vec2(r1, r2) - .5)*vec2(.6, .5);
    float rr = length((cq - cen)/vec2(1.05 + .4*r3, .36 + .12*r1));
    float k = 1. - smoothstep(.55, 1., rr);
    if(k <= 0.) continue;
    vec2 cuv = ((cen.x - off)*cs*F + (cen.y - off)*cs*G - vec2(shift, 0.))/res;
    vec4 sc4 = texture2D(tScene, cuv);
    vec3 sc = sc4.a > .5 ? sc4.rgb/sc4.a : here;
    if(length(sc - here) > tol) continue;
    // each stroke a little lighter or darker than the colour it carries; less so in pale, greyish colours (the sand, the
    // haze), where the same spread reads as grit (Àlex 08-11: the sand, softer)
    float sat = max(sc.r, max(sc.g, sc.b)) - min(sc.r, min(sc.g, sc.b)), lum = dot(sc, vec3(.299,.587,.114));
    float spread = mix(.13, .06, smoothstep(.55, .78, lum)*(1. - smoothstep(.12, .3, sat)));
    if(k > cover){ col = sc*(.98 + spread*(r2 - .5)); cover = k; rim = ring(rr - .85, .2); }
  }
}
// strokes in the sky (it is not in the scene): only how loaded each one was, and its rim
vec3 skyStrokes(vec2 q, vec2 F, float cs){
  vec2 G = vec2(-F.y, F.x), cq = vec2(dot(q, F), dot(q, G))/cs, cell = floor(cq);
  vec3 o = vec3(0.);
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 c = cell + vec2(float(i), float(j));
    float r1 = hash(c + 4.1), r2 = hash(c.yx + 8.3), r3 = hash(c + 1.7);
    vec2 cen = c + .5 + (vec2(r1, r2) - .5)*vec2(.6, .5);
    float rr = length((cq - cen)/vec2(1.3 + .5*r3, .34 + .1*r1));
    float k = 1. - smoothstep(.55, 1., rr);
    if(k > o.x) o = vec3(k, r2, ring(rr - .85, .2));
  }
  return o;
}
// the land and sky painted along the brush: returns the filtered colour (premultiplied, alpha = land)
vec4 brushed(vec2 s, vec2 w, out vec3 strokeCol, out float strokeK, out float strokeRim){
  vec4 dd; vec2 F = brushDir(s, w, dd), G = vec2(-F.y, F.x);
  // near things get longer strokes than far ones (dd.b: sqrt(3/depth))
  float near = dd.a > .5 ? .35 + dd.b : 1.;
  vec4 k = drag(s, F, 10., 2.8*near*res.y/400.);
  strokeCol = vec3(0.); strokeK = 0.; strokeRim = 0.;
  {
    vec3 here = k.a > .02 ? k.rgb/k.a : vec3(0.);
    if(dd.a < .5) here = vec3(0.);
    // the land moves past at a speed set by its depth (dd.b = sqrt(3/z)); two grids that take turns, each fading
    // out before it jumps back, so the strokes travel with the land and never pop
    float ppu = dd.a > .5 ? dd.b*dd.b/3.*fpx : 0.;
    float cs = 30.*res.y/400.*(.5 + (dd.a > .5 ? dd.b : .5));
    float ph0 = fract(flowOff/flowP), ph1 = fract(flowOff/flowP + .5);
    float w0 = 1. - abs(2.*ph0 - 1.), w1 = 1. - w0;
    vec2 q = s*res;
    vec3 c0, c1, c2, c3; float k0, k1, k2, k3, r0, r1, r2, r3;
    float tol = .3;
    strokesA(q, F, G, cs, 0., ph0*flowP*ppu, here, tol, c0, k0, r0);
    strokesA(q, F, G, cs*.8, .5, ph0*flowP*ppu, here, tol, c1, k1, r1);
    strokesA(q, F, G, cs, .25, ph1*flowP*ppu, here, tol, c2, k2, r2);
    strokesA(q, F, G, cs*.8, .75, ph1*flowP*ppu, here, tol, c3, k3, r3);
    float ka = max(k0, k1), kb = max(k2, k3);
    vec3 ca = mix(c0, c1, step(k0, k1*.9)), cb = mix(c2, c3, step(k2, k3*.9));
    strokeK = ka*w0 + kb*w1;
    strokeCol = (ca*ka*w0 + cb*kb*w1)/max(strokeK, 1e-4);
    strokeRim = max(r0*k0, r1*k1)*w0 + max(r2*k2, r3*k3)*w1;
    if(dd.a < .9) strokeK = 0.;   // the sky has its own (skyStrokes); none on the fields (landscape.frag, STROKES)
    // only on what is far enough to pass slowly (the far rows, the headlands, the sea): up close a tree is painted in its
    // own dabs (landscape.frag), and the strokes, travelling fast, broke into grit over it (22-12)
    strokeK *= 1. - smoothstep(.22, .32, dd.b);
  }
  return k;
}
// --------------------------------------------------------------------------------------------------------------
vec3 outside(vec2 w, float t, out float e, out float pen){
  vec2 wo = vec2(fbm(w*vec2(7.,5.)+t*1.7), fbm(w*vec2(6.,8.)-t*1.3)) - .5;
  vec2 s = w + wo*.004;
  vec3 sCol; float sK = 0., sRim = 0.;
  vec4 k = brushed(s, w, sCol, sK, sRim);
  float land = step(.5, texture2D(tDir, s).a);
  vec3 obj = k.rgb/max(k.a,.001);
  // the loose strokes over the land carry their own colour, a little lighter or darker, with a rim where they dried
  obj = mix(obj, mix(obj, sCol, .55), sK);
  obj *= 1. - .07*sRim*(1. - smoothstep(.4, .9, texture2D(tDir, s).b));   // the dried rims, lost on the blurred verge
  vec2 px = 1./res;
  vec4 bl = (texture2D(tScene,s+vec2(4.,1.)*px)+texture2D(tScene,s-vec2(4.,1.)*px)+texture2D(tScene,s+vec2(-1.,4.)*px)+texture2D(tScene,s-vec2(-1.,4.)*px))*.25;
  e = smoothstep(.06,.35,length(k-bl))*land; pen = smoothstep(.55,1.,e)*.15;
  vec3 c = obj;
  {
    vec4 dd; vec2 F = brushDir(s, w, dd);
    vec3 st = skyStrokes(s*res, F, 30.*res.y/400.);
    float amp = .4*max(step(.5, wx), smoothstep(.1, .16, length((w - sunPos)*vec2(waspect,1.))));   // not on the sun's (or the moon's) disc
    c *= mix(1., mix(1., .95 + .09*st.y, amp), st.x*(1. - land));
    c *= 1. - .06*amp*st.z*st.x*(1. - land);
  }
  return c;
}

// the wash's front at this point of the wall: where it has climbed to (foldY, shade), roughened by 2D noise
float washFront(vec2 uv){
  float washTop = foldY + shade*(1.08 - foldY);
  return uv.y - washTop - (fbm(uv*vec2(9.,6.)*vec2(aspect,1.) + 4.7) - .5)*.11;
}
// the boards let into the wall (Àlex 23-12, option B of three): cream like the window's frame, their flaps the seats' blue.
// enamel(): the light on them, read off that frame as it is painted under the window, clear of the seats: gold by day,
// rose at dusk. By night it is lifted a little, as if lit, so that their words in ink still read
const vec3 CREAM = vec3(.85,.776,.64), FLAP = vec3(.275,.376,.498);
vec3 enamel(){ vec3 w = vec3(0.);
  for(int i=0;i<6;i++) w += texture2D(tRoomP, vec2(mix(win.x, win.z, .5 + .07*float(i)), win.y - .017)).rgb/6.;
  float v = max(dot(w, vec3(.3,.55,.15)), .01);
  return mix(w/CREAM, vec3(v/dot(CREAM, vec3(.3,.55,.15))), .3)*max(1., .67/v); }   // (some of its hue held back: lifted, the dusk's rose came out as salmon)
#ifdef WASH_PASS
// While the wall turns away only its wash changes. Rather than painting the whole wall again every frame, the wall is
// kept painted twice, dry and fully washed (washAll), and this pass lays the wash between them: in the pigment model
// below the paint is linear in how much the wash darkens the colour, so a part-wash is the mix of the two. Its rim
// darkens the paint the way the full pass's edge term does
uniform sampler2D tDry, tWet, tFine, tFineWet;   // Fine: the wall alone, at the screen's own fineness (world.ts)
vec3 laid(sampler2D live, sampler2D wall, vec2 uv){ vec4 f = texture2D(wall, uv); return mix(texture2D(live, uv).rgb, f.rgb, f.a); }
void main(){
  vec2 uv = vUv;
  float washD = washFront(uv);
  float wash = (1. - smoothstep(-.04, .04, washD)) * step(.001, shade);
  vec3 c = mix(laid(tDry, tFine, uv), laid(tWet, tFineWet, uv), wash*(.35 + .65*shade));
  vec3 paper = vec3(.94,.93,.90) * (.965 + .06*fbm(uv*sres*.09));
  c = paper - (paper - c)*(1. + ring(washD, .03)*wash*.32);
  gl_FragColor = vec4(max(c, 0.), 1.);
}
#else
void main(){
  vec2 uv = vUv, t2 = vec2(tq);
  float t = tq;
  vec2 wc = (win.xy+win.zw)*.5, wh = (win.zw-win.xy)*.5;
  vec2 wobble = (vec2(fbm(uv*vec2(16.,11.)+3.), fbm(uv*vec2(12.,17.)-5.))-.5)*.006;   // hand-painted edges
  // the glass's own edge barely wobbles: it has to stay inside the black rubber, or the rubber shows in dashes (22-12)
  float sdW = sdRR((uv+wobble*.25-wc)*vec2(aspect,1.), wh*vec2(aspect,1.), wrad);
  vec3 col; float edge = 0., pen = 0., order, behind = 0.;

  // on a phone our seat stands in front of the window's lower-left corner (overWin): there the carriage is painted
  bool ahead = overWin > .5 && texture2D(tRoom, uv).a > .95;
  // the wall alone (still), for the copy laid over the live painting: nothing in the window but its very edge
  float hair = fwidth(uv.y), seat = overWin*smoothstep(.5, 1., texture2D(tRoom, uv).a);
  if(still > .5 && sdW < -hair && seat <= 0.){ gl_FragColor = vec4(0.); return; }
  if(sdW < 0. && !ahead && still < .5){
    vec2 w = (uv - win.xy)/(win.zw - win.xy);
    float e;
    col = outside(w, t, e, pen);
    edge = e*.35;
    // the sash bar across the glass, and a faint reflection
    float bar = ring(w.y-.64, .012*(1.+.3*noise(uv*80.)));
    col = mix(col, wood*.9, bar*.9);
    col = mix(col, vec3(1.), .06*smoothstep(.2,.9,w.x-w.y+.5)*(1.-smoothstep(.0,.3,abs(w.x-w.y-.1))));
    // the rubber's shadow on the glass all round, one soft continuous line
    col *= 1. - .35*(1. - smoothstep(0., 2.5/res.y, -sdW));
    // rain: drops on the glass, still (they sit on the window, not on the landscape going by), a darker rim each
    // and a trail under the bigger ones
    if(wx > 1.5 && wx < 2.5){
      vec2 g = vec2(w.x*waspect, w.y)*15.;
      vec2 id = floor(g), f = fract(g)-.5;
      float h = hash(id), r = .10 + .16*hash(id+7.3);
      vec2 o = (vec2(hash(id+1.1), hash(id+2.2))-.5)*.5;
      float d = length((f-o)*vec2(1.,.85));
      float drop = step(.55, h) * (1.-smoothstep(r-.03, r, d));
      float rim = step(.55, h) * ring(d-r+.02, .025);
      float trail = step(.86, h) * step(f.y, o.y) * (1.-smoothstep(.02,.05,abs(f.x-o.x))) * smoothstep(-.5, o.y, f.y);
      col = mix(col, col*1.12 + .05, drop*.7 + trail*.35);
      col = mix(col, col*.62, rim*.6);
      edge += rim*.3;
    }
    // mist on the inside of the glass, every day, thicker with rain or fog at home; wiped where a finger or the cursor
    // passed (vaho.ts; Àlex 08-11, idea 4 B)
    if(vaho > .5){
      float wp = texture2D(tWipe, w).r;
      vec2 m = vec2(w.x*waspect, w.y);
      // thickest low down and in the corners, where the warm air of the carriage doesn't reach, thin across the middle
      // of the pane; a breath covers it all
      float rimD = min(min(w.x, 1. - w.x)*waspect, min(w.y*1.6, 1. - w.y));
      float lowM = max(1. - smoothstep(0., .22, rimD), 1. - smoothstep(0., .3, w.y));
      float prof = mix(mix(.3, .9, lowM), 1., max(aliento, wx > 1.5 ? .7 : 0.));   // with rain or fog, the whole pane
      float d = mix(wx > 1.5 ? .8 : .66, .92, aliento)*prof*(.8 + .4*fbm(m*5. + 2.));
      float speck = step(.86, noise(m*420.))*.1*lowM;               // the beads of the mist, where it is thick
      float skyL = dot(skyHor, vec3(.3,.5,.2));
      vec3 mist = mix(vec3(skyL), skyHor, .4)*.92 + .1*smoothstep(.2, .6, skyL);   // at night it only dulls the dark
      float k = d*(1. - wp);
      col = mix(col, mist, k*(.88 + speck));
      float rim = ring(wp - .45, .18)*d;                            // the water the finger pushed to the wipe's edge
      col = mix(col, col*.8, rim*.35); edge = mix(edge, edge*.3, k); pen *= 1. - k;
    }
    // at night the glass is a dark mirror: the strip of light under the shelf a thin warm line along its top in its glow, and the
    // carriage's own light a faint warm wash low down (22-12)
    float nk = 1. - smoothstep(.55, .75, dot(skyHor, vec3(.3,.5,.2)));
    if(nk > 0.){
      float ends = smoothstep(.02, .30, w.x)*(1. - smoothstep(.66, .97, w.x))*(.9 + .2*noise(uv*vec2(5., 3.)));
      float up = w.y - .885 + (noise(vec2(uv.x*9., 2.)) - .5)*.006;
      col += vec3(1., .86, .62)*(.30*exp(-pow(up/.009, 2.)) + .15*exp(-pow(up/.05, 2.)))*ends*nk;
      col = mix(col, col + vec3(.09, .07, .045), nk*(1. - smoothstep(.0, .45, w.y))*.6);
    }
    order = .45 + (w.y > hor ? (1.-w.y)/(1.-hor)*.24 : .24 + (hor-w.y)/hor*.3) + (fbm(w*vec2(3.,4.)+3.1)-.5)*.25;
  } else {
    // the carriage wall: the carriage built in 3D (room.ts), painted with brush strokes (room.frag), the brush
    // wandering a little; only its own edges, so nothing under a seat shows through
    vec2 wob = (vec2(fbm(uv*vec2(14.,10.)+1.), fbm(uv*vec2(10.,15.)-2.))-.5)*.0028*smoothstep(.006, .03, sdW);   // still at the window's lining: its thin rubber broke into dashes
    vec4 rp = texture2D(tRoomP, uv + wob);
    col = rp.rgb;
    col *= mix(.7, 1., smoothstep(0., .24, uv.y));                    // the foot of the wall in shadow: the ruler reads over it
    edge = rp.a*.7;
    pen = smoothstep(.5, 1., rp.a)*.3;
    // fewer ink lines: an edge darkens the paint a little, a line shows only where two colours are far apart; and the
    // strongest light left as paper, the way a watercolourist leaves the white of the sheet (Àlex 08-11, idea 3 B)
    edge *= .35; pen *= .25;
    float lum = dot(col, vec3(.3,.55,.15));
    vec3 hue = col/max(max(col.r, col.g), max(col.b, .01));             // white in a noon sun, gold in a low one
    col = mix(col, vec3(.98,.95,.88)*mix(vec3(1.), hue, .7), smoothstep(.62, .9, lum)*.7);
    // behind small text (txt, world.ts) the sunlit paint keeps a shade, so the cream letters read: a soft glaze over
    // what is pale only, nothing over what is already dark enough
    for(int i = 0; i < 5; i++){
      vec4 t = txt[i];
      if(t.z <= t.x) continue;
      vec2 c = (t.xy + t.zw)*.5, h = (t.zw - t.xy)*.5 + vec2(.012/aspect, .012);
      behind = max(behind, 1. - smoothstep(-.012, .115, (fbm(uv*vec2(9., 7.) + 1.) - .5)*.05 + sdRR((uv - c)*vec2(aspect, 1.), h*vec2(aspect, 1.), .01)));
    }
    lum = dot(col, vec3(.3,.55,.15));
    float most = mix(.17, .4, smoothstep(.3, .6, dot(skyHor, vec3(.3,.55,.15))));   // at night the strip light would run through the subtitle
    float knee = most*.84, held = lum < knee ? lum : knee + (lum - knee)*.17;   // held down, but its lights and shades still told apart
    col = mix(col, col*held/max(lum, .01), behind);
    // the name's split-flap board (.tauler), painted on the wall like the window and the seats (Àlex, 10-10): a cream
    // panel with a soft shadow, and eight cells with their hinge. Its geometry in em, as hero.css lays it out:
    // 8.58 × 1.58 em overall, the cells 0.97 × 1.32 em every 1.05 em, starting 0.13 em in (padding + border)
    if(brd.z > brd.x){
      vec2 bc = (brd.xy+brd.zw)*.5, bh = (brd.zw-brd.xy)*.5, bhA = bh*vec2(aspect,1.);
      vec2 q = (uv+wobble*.5-bc)*vec2(aspect,1.);
      float sdB = sdRR(q, bhA, bhA.y*.1);
      float sdSh = sdRR(q-vec2(.004,-.009), bhA, bhA.y*.1);
      col *= 1. - .38*(1.-smoothstep(-.004, .018, sdSh))*step(0., sdB);   // its shadow on the wall
      float inB = 1.-smoothstep(0., .0025, sdB);
      vec2 l = (uv+wobble*.5-brd.xy)/(brd.zw-brd.xy);
      float xe = l.x*8.58 - .13, ye = (1.-l.y)*1.58 - .13;                // em, from the first cell's top-left
      float k = clamp(floor((xe+.04)/1.05), 0., 7.);
      float sdc = sdRR(vec2(xe - k*1.05 - .485, ye - .66), vec2(.485,.66), .07) + (fbm(uv*60.+k)-.5)*.03;
      float inC = (1.-smoothstep(0., .02, sdc))*inB;
      vec3 lit = enamel(), blau = mix(vec3(dot(lit, vec3(.333))), lit, .5);
      col = mix(col, CREAM*lit, inB); edge *= 1. - inB; pen *= 1. - inB;   // nothing of the wall behind shows through it
      col = mix(col, CREAM*1.1*lit*mix(1.12, .86, smoothstep(-.5, .5, -q.y/bhA.y)), (1.-smoothstep(0., .0016, abs(sdB+.0026)-.0026)));
      col = mix(col, FLAP*blau*(ye < .66 ? .9 : .73), inC);
      col += vec3(.1,.08,.055)*(1.-smoothstep(.02, .09, ye))*inC;                    // the top flap lighter than the bottom one
      col = mix(col, vec3(.08,.065,.055), ring(ye-.66, .025)*inC);        // the hinge
      edge += ring(sdB, .003)*.5 + ring(sdc, .03)*.35*inB;
    }
    // the departures' board (#sortides, 23-12), painted the same way: its panel sunk in a lighter rim, its soft shadow on the
    // wall and the seats, and each time's cells where the page lays them (cel)
    if(dep.z > dep.x && uv.x > dep.x - .04 && uv.x < dep.z + .04 && uv.y > dep.y - .06 && uv.y < dep.w + .04){
      vec2 bc = (dep.xy+dep.zw)*.5, bhA = (dep.zw-dep.xy)*.5*vec2(aspect,1.), q = (uv+wobble*.5-bc)*vec2(aspect,1.);
      float sdB = sdRR(q, bhA, .0095), sdSh = sdRR(q-vec2(.003,-.012), bhA, .0095);
      col *= 1. - .5*(1.-smoothstep(-.006, .026, sdSh))*step(0., sdB);
      float inB = 1.-smoothstep(0., .0022, sdB), px = 1.5/sres.y;
      vec3 lit = enamel(), panel = CREAM*lit*(.94 + .12*fbm(uv*vec2(9.*aspect, 9.)+4.)), frame = CREAM*1.1*lit*mix(1.12, .86, smoothstep(-.6, .6, -q.y/bhA.y)), blau = mix(vec3(dot(lit, vec3(.333))), lit, .5);
      panel *= 1. - .34*(1.-smoothstep(0., .03, bhA.y - q.y - .008));   // let into the wall: the rim's shade falls in it
      col = mix(col, mix(panel, frame, smoothstep(-.0062, -.0044, sdB)), inB); edge *= 1. - inB; pen *= 1. - inB;
      edge += ring(sdB, .0025)*.6 + ring(sdB + .0053, .0016)*.7*inB;
      for(int i = 0; i < 16; i++){
        vec4 b = cel[i];
        if(b.z <= b.x || uv.x < b.x - .004 || uv.x > b.z + .004 || uv.y < b.y - .006 || uv.y > b.w + .006) continue;
        vec2 h = (b.zw-b.xy)*.5*vec2(aspect,1.), p = (uv+wobble*.18-(b.xy+b.zw)*.5)*vec2(aspect,1.);
        float sdc = sdRR(p, h, h.x*.16) + (fbm(uv*70.+float(i)*3.)-.5)*h.x*.05;
        float inC = 1.-smoothstep(-px, px, sdc), up = step(0., p.y);
        col = mix(col, vec3(.05,.04,.035), ring(sdc - h.x*.06, h.x*.09)*.8);                       // the slot the flaps turn in
        col = mix(col, FLAP*blau*1.12*(up > .5 ? mix(.78, .95, smoothstep(0., h.y, p.y)) : mix(.72, .6, smoothstep(0., h.y, -p.y)))*(.94+.12*hash(vec2(float(i), 3.))), inC);
        col += vec3(.13,.1,.07)*smoothstep(h.y*.88, h.y*.97, p.y)*inC;                              // the light on the flap's top edge
        col = mix(col, vec3(.06,.05,.042), ring(p.y, max(h.y*.028, px))*inC);                       // the hinge
        edge += ring(sdc, h.x*.07)*.3;
      }
    }
    // the paint reaches the wall in patches over the first two seconds, from the top down, while the pencil sketch
    // shows beneath (Àlex 08-11: the sketch is of the whole cover, not the window alone); done by reveal .7, before
    // the texts come in at .75 (scenery.ts)
    order = .2 + (1.-uv.y)*.35 + (fbm(uv*vec2(3.,2.)+7.)-.5)*.4;
  }

  // the wall's shadow as it turns away from the light: a pigment wash that starts at the hinge (foldY)
  // and climbs the whole wall, window included, as the wall turns (shade); it deepens as it climbs.
  // Its front is one continuous line roughened by 2D noise, so it advances unevenly by zone, and
  // darker and grainier at its rim, like a real wash
  // (washAll: the whole wall fully washed, with no rim, the far end the WASH_PASS mixes towards)
  float washD = washFront(uv);
  float wash = (1. - smoothstep(-.04, .04, washD)) * step(.001, shade);
  col *= mix(vec3(1.), vec3(.42,.38,.35), washAll > .5 ? 1. : wash*(.35 + .65*shade));
  edge += ring(washD, .03)*wash*.8*(1. - washAll);

  // paint it: absorbance, uneven density, granulation, darker edges, paper
  float wet = clamp((reveal*1.3 - order)/.16, 0., 1.);
  float front = wet*(1.-wet)*4.;
  vec3 A = 1. - col;
  A *= .86 + .3*fbm(uv*vec2(3.5,2.5)*vec2(aspect,1.)+11.);
  A *= 1. + (noise(uv*sres*.4)-.5)*(sdW<0.&&!ahead&&still<.5?.0:.02)*smoothstep(.1,.6,dot(A,vec3(.333)));
  A *= 1. + edge*.4;
  // the rim pools on pale paint; a dark board or floor is as deep as pigment goes, and pooled there it came out as black blots (23-12)
  A *= mix(.25, 1., wet) * (1. + front*.9*(1.-min(A,1.))*(1.-min(A,1.))) * step(.001, wet+front);
  vec3 paper = vec3(.94,.93,.90) * (.965 + .06*fbm(uv*sres*.09));
  vec3 c = paper * (1. - clamp(A,0.,1.));
  // the paper's tooth and the wall's broad washes, and the light its relief catches from the sun (room.frag)
  // (behind small text the relief is kept low: its sunny bumps would sparkle round the letters)
  if(sdW >= 0. || ahead || still > .5){ vec4 pp = texture2D(tPaper, uv); float dk = smoothstep(.05, .45, dot(c, vec3(.3,.55,.15)));   // the paper shows through pale paint, not through dark
    c = c*(1. + (pp.r - .5)*(1. - .7*behind)*mix(.35, 1., dk)) + (pp.g - .5)*(1. - behind)*vec3(1., .97, .9); }
  c *= 1. - pen*wet*vec3(.62,.6,.55);
  if(posterOn > .5) c = mix(texture2D(tPoster, vUv).rgb, c, clamp((wet + front)*1.4, 0., 1.));   // the sketch, until the paint reaches it
  gl_FragColor = vec4(c, still > .5 ? max(smoothstep(-hair, hair, sdW), seat) : 1.);
}
#endif
