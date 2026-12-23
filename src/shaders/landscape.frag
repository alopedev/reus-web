// The landscape through the window, painted the way a watercolourist lays a coast seen from the train: a graded wash
// for the sky, then glazes from the far headlands down to the bank under the window, each a shape of its own with a
// soft or hard edge, a darker rim where the wet edge dried, and its paint uneven. Built in depth (a ground that
// recedes, rows of trees, the sea), so each thing travels past at the speed of its distance and keeps its strokes.
// The watercolour pass (watercolor.frag) then lays it on the paper with the brush's strokes, the glass and the mist.
// DIR_PASS: the same picture, but each point says which way the brush runs over what is there (tDir in watercolor.frag)
precision highp float;
uniform vec2 res;                 // the target's pixels
uniform float waspect, hor, T2;   // the window's aspect, the horizon's height in it, 2·tan(half the vertical field)
uniform float off, P;             // how far the train has gone, in metres, wrapped at the world's period P
uniform float tq, wx, moon, sunA; // time (s); weather (0 fair, 1 overcast, 2 rain, 3 fog); night; how much the sun shows
uniform vec3 skyTop, skyHor, sunCol, sunLight, skyLight;
uniform vec2 sunPos;              // where the sun (or the moon) is in the window, 0–1
varying vec2 vUv;

// ---------------------------------------------------------------------------------------------------------- noise
// hashes of small lattice coordinates; the land's noise repeats every P metres along the track, so the world wraps
// without a seam (the offset is kept small: big floats lose their decimals on a phone)
float hash(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233)))*43758.5453); }
float hash1(float c){ return fract(sin(c*91.3458)*47453.5453); }
float vnoise(vec2 p, float per){
  vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  float i0 = mod(i.x, per), i1 = mod(i.x + 1., per);
  return mix(mix(hash(vec2(i0, i.y)), hash(vec2(i1, i.y)), f.x), mix(hash(vec2(i0, i.y + 1.)), hash(vec2(i1, i.y + 1.)), f.x), f.y);
}
float noise(vec2 p){ return vnoise(p, 1e5); }
float fbm(vec2 p){ float v = 0., a = .5; for(int i = 0; i < 4; i++){ v += a*noise(p); p = p*2.03 + 7.1; a *= .5; } return v; }
// fbm along the track: per is the period in lattice cells at the first octave (doubles with each)
// three octaves, unrepeated: for the trees, whose own size sets the finest detail worth painting (cheaper; 22-12)
float fbm3(vec2 p){ return .5714*noise(p) + .2857*noise(p*2.03 + 7.1) + .1429*noise(p*4.12 + 3.3); }
float pfbm(vec2 p, float per){ float v = 0., a = .5; for(int i = 0; i < 4; i++){ v += a*vnoise(p, per); p *= 2.; per *= 2.; a *= .5; } return v; }

// -------------------------------------------------------------------------------------------------------- the view
// a: the angle across the window (radians, 0 at its middle); b: the angle up from the horizon. A thing at depth z,
// x metres along the track and y metres up shows at a = (x − off)/z, b = (y − ground)/z
float A(vec2 w){ return (w.x - .5)*waspect*T2; }
float B(vec2 w){ return (w.y - hor)*T2; }
const float SHORE = 230.;         // the beach, metres away
const float NEAR = 4.2;           // the bank under the window
float seaB(){ return hor - .095; }    // where the sea meets the land, in the window
// the land slopes down to the sea: depth z of the ground at the window's height y (1/z linear in y, as on a plane)
float landZ(float y){ float t = clamp((seaB() - y)/seaB(), 0., 1.); return 1./mix(1./SHORE, 1./NEAR, t); }
float landY(float z){ float t = (1./z - 1./SHORE)/(1./NEAR - 1./SHORE); return seaB() - t*seaB(); }

// ------------------------------------------------------------------------------------------------------- the light
vec3 SUNL;      // the sun's light on what faces it
vec3 SHADE;     // the light in the shade: the sky's, cool
float SIDE;     // which side the sun is on: 1 from the right, -1 from the left
float LOW;      // how low the sun is (0 high, 1 on the horizon), for longer shadows and warmer light
vec3 HAZE;      // the colour distance turns things into
float HAZEZ;    // the distance at which half of a thing's colour has gone into the haze

vec3 lit(vec3 alb, float k){ return alb*mix(SHADE, SUNL, k); }
vec3 aerial(vec3 c, float z){ return mix(c, HAZE, 1. - exp(-z/HAZEZ)); }

// --------------------------------------------------------------------------------------------------------- glazes
// the picture as it is painted, and (DIR_PASS) which way the brush ran over the last thing laid at each point
vec3 col; vec4 dirOut;
// 1 where the watercolour pass may lay its loose strokes over the thing; .7 on what runs through every depth (the
// fields, the verge), where a stroke can't travel at one speed and would break into grit
float STROKES = 1.;
// a glaze: a shape's coverage cov, its colour; the brush's direction there (in pixels) and the thing's depth
void lay(float cov, vec3 c, vec2 d, float z){
  col = mix(col, c, cov);
  if(cov > .5){ float a = atan(d.y, d.x); dirOut = vec4(vec2(cos(2.*a), sin(2.*a))*.5 + .5, sqrt(clamp(3./z, 0., 1.)), STROKES); }
}
// how much of a shape covers this point from its signed distance sd (negative inside) and the pixel's size pw in the
// same units: a hard edge is a pixel wide, a soft one (wet into wet) wider
float cover(float sd, float pw, float soft){ float w = pw*(1. + soft); return 1. - smoothstep(-w, w, sd); }
// the darker rim a wash leaves where it dried, inside its edge (in the shape's units, band wide)
float rim(float sd, float band){ return smoothstep(-band, 0., sd)*(1. - smoothstep(0., band*.3, sd)); }

// ---------------------------------------------------------------------------------------------------------- the sky
vec3 skyPaint(vec2 w){
  float hy = clamp((w.y - hor)/(1. - hor), 0., 1.);
  vec3 s = mix(skyHor, skyTop, pow(hy, .8));
  // the wash laid unevenly: lighter and darker where the water pooled, a little granulation of the blue
  vec2 q = vec2(w.x*waspect, w.y);
  s *= 1. + (fbm(q*vec2(1.6, 2.4) + vec2(tq*.004, 0.)) - .5)*.09;
  // clouds: a few cumulus over the sea, each a heap of puffs on a flat base, drifting. Their sunny tops are left as
  // paper with a hard edge where the sky's blue was painted round them; their bellies a grey-violet wash that runs
  // soft into the sky beneath
  float drift = tq*.004 + off/(9000.*T2);
  vec2 cq = vec2(q.x + drift, q.y);
  float ov = step(.5, wx);
  vec2 Ls = normalize(vec2((sunPos.x - .5)*2., 1.));
  float cd = 1e3, cw = 0., cl = 0.; float base = 0., ch = 1.;
  float CW = .55;
  for(int i = -1; i <= 1; i++){
    float cell = floor(cq.x/CW) + float(i);
    float h = hash(vec2(cell, 1.)), h2 = hash(vec2(cell, 2.)), h3 = hash(vec2(cell, 3.)), h4 = hash(vec2(cell, 4.));
    if(h < .35) continue;
    float cx = (cell + .5)*CW + (h2 - .5)*.2*CW, by = hor + .07 + .07*h3, W = .1 + .16*h4, sc = .7 + .6*h;
    for(int j = 0; j < 6; j++){
      float fj = float(j), t = fj/5. - .5;
      float hj = hash(vec2(cell*7. + fj, 5.));
      float r = (.025 + .045*(1. - abs(t)*1.4)*(.6 + .8*hj))*sc;
      vec2 c = vec2(cx + t*W*1.7 + (hj - .5)*.04, by + r*.75 + (1. - abs(t)*2.)*.02*sc);
      float dj = length((cq - c)*vec2(1., 1.15)) - r;
      cd = min(cd, dj);
      float wt = exp(-max(dj, -.01)*90.);
      cl += dot(normalize(cq - c + vec2(.0001)), Ls)*wt; cw += wt;
    }
    if(abs(cq.x - cx) < W*1.2){ base = by; ch = W; }
  }
  cd = max(cd, base - cq.y - .002);                                 // a flat base
  cd += (fbm(cq*vec2(38., 42.) + 2.) - .5)*.012;
  float lt = cl/max(cw, 1e-4);
  float bottom = 1. - smoothstep(base, base + .05, cq.y);
  float ew = mix(.0035, .035, bottom);
  float cov = (1. - smoothstep(-ew, ew, cd))*(1. - ov);
  vec3 top = moon > .5 ? mix(skyTop*1.5, vec3(.72, .74, .8), .3) : mix(vec3(.99, .97, .93), sunCol*1.05, .12 + .6*LOW*LOW);
  vec3 skyHere = mix(skyHor, skyTop, smoothstep(hor, 1., cq.y));
  vec3 belly = mix(skyHere, vec3(dot(skyHere, vec3(.3, .5, .2))), .45)*vec3(.94, .93, 1.)*(moon > .5 ? .95 : .98);
  float shadeK = clamp(.45 - lt*.8 + bottom*.55 + (fbm(cq*14.) - .5)*.7, 0., 1.);
  vec3 cc = mix(top, belly, smoothstep(.2, .85, shadeK)*.85);
  s = mix(s, cc, cov);
  s *= 1. - .08*(1. - smoothstep(0., .006, abs(cd + .004)))*(1. - bottom)*(1. - ov);   // the back-run's darker line at the top
  float thr = .5;
  // high wisps, dragged sideways with an almost dry brush
  float wisp = smoothstep(.62, .8, fbm(vec2(cq.x*1.3, cq.y*14.) + 5.))*smoothstep(.25, .5, w.y - hor);
  s = mix(s, mix(s, vec3(.97, .96, .93), .5), wisp*(1. - ov)*(1. - moon*.6));
  // overcast: the whole sky laid again in greys, in bands, darker for rain
  if(wx > .5){
    vec3 grey = vec3(dot(s, vec3(.3, .5, .2)))*vec3(.92, .94, 1.)*(wx > 1.5 && wx < 2.5 ? .78 : .92);
    float bands = fbm(vec2(cq.x*1.4, cq.y*4.5) + vec2(tq*.008, 0.));
    s = mix(s, mix(grey*1.03, grey*.9, smoothstep(.35, .75, bands)), .88);
  }
  // the sun, or the moon at night: a disc of paper left unpainted, with a soft glow round it; an overcast sky veils it
  vec2 d = (w - sunPos)*vec2(waspect, 1.);
  float r = length(d) + (fbm(d*14. + 2.) - .5)*.008;
  float veil = ov*(1. - step(1.5, wx));
  float show = sunA*(1. - ov + veil*.75);
  float rad = moon > .5 ? .042 : .058;
  float disc = 1. - smoothstep(rad - .004 - veil*.01, rad + .004 + veil*.03, r);
  s = mix(s, mix(s, vec3(1., .98, .93), .55)*mix(vec3(1.), sunCol, .12), (exp(-r*7.)*.6 + exp(-r*22.)*.12)*show*(1. - moon*.6)*(1. - veil*.6));
  vec3 face = moon > .5 ? vec3(.86, .89, .92)*(1. - .1*smoothstep(.4, .7, fbm(d*55.))) : mix(vec3(.99, .98, .95), sunCol, .08);
  s = mix(s, mix(face, s*1.1 + .05, veil*.3), disc*show);
  // stars at night: a few specks of white flicked off the brush, none near the moon or the horizon
  if(moon > .5 && wx < .5){
    vec2 g = q*vec2(70., 70.); vec2 id = floor(g); float h = hash(id + 3.);
    float st = step(.965, h)*(1. - smoothstep(.0, .08 + .1*hash(id), length(fract(g) - .5 - (hash(id + 1.) - .5)*.5)/2.));
    s = mix(s, vec3(.95, .95, .9), st*smoothstep(.12, .3, w.y - hor)*smoothstep(.15, .3, r)*.8);
  }
  return s;
}

// ------------------------------------------------------------------------------------------------- far headlands
// the coast ahead and behind, across the bay: capes that rise from the water in a slope and drop in a cliff, the far
// ones paler and bluer (two depths, each wrapping with the world). Their foot melts into the haze on the water
float capeH(float x, float per, float seed){
  float xp = x*per, cell = floor(xp), f = fract(xp);
  float on = step(.35, hash(vec2(mod(cell, per), seed)));
  float h1 = hash(vec2(mod(cell, per) + 3., seed));
  // a cape: a long rise to a summit two thirds along, then a steep fall; the ridge broken by smaller hills
  float rise = smoothstep(.05, .62, f), fall = 1. - smoothstep(.66 + .08*h1, .8 + .06*h1, f);
  float prof = rise*fall*(.55 + .45*h1);
  prof += prof*(pfbm(vec2(xp*6., seed), per*6.) - .5)*.5;
  return on*max(prof, 0.);
}
void headlands(vec2 w, float pw){
  float a = A(w);
  for(int k = 0; k < 2; k++){
    float z = k == 0 ? P : P*.5;
    float x = (a + off/z)/(P/z);                                    // 0–1 per period of the world
    float per = k == 0 ? 3. : 4.;
    float hgt = capeH(x, per, float(k)*13.)*(k == 0 ? .045 : .06);
    if(hgt < .0005) continue;
    float top = hor + hgt;
    float sd = (w.y - top)/T2;                                      // + above the ridge
    float c = cover(sd + (noise(vec2(w.x*120., float(k)))-.5)*.0006, pw, 1.);
    float foot = smoothstep(0., hgt*.8 + .004, w.y - hor);
    vec3 far = mix(vec3(.4, .44, .62), skyTop, .3);
    vec3 base = mix(far, HAZE, k == 0 ? .58 : .42);
    base = mix(HAZE, base, .35 + .65*foot);
    base *= 1. - .08*rim(sd, .003);
    // the nearer cape: its sunny slopes a little warmer, the cliff in shade, a scatter of white houses at its foot
    if(k == 1){
      float face = smoothstep(.0, .01, w.y - hor)*(pfbm(vec2(x*per*40., w.y*200.), per*40.) - .4);
      base = mix(base, base*vec3(1.04, 1.01, .96), clamp(face, 0., 1.)*.6);
      vec2 g = vec2(x*per*260., (w.y - hor)*500.);
      vec2 id = floor(g); vec2 f = fract(g);
      float hh = hash(vec2(mod(id.x, per*260.), id.y));
      float town = smoothstep(.55, .7, vnoise(vec2(x*per*12., 0.), per*12.));
      float hs = step(.45, hh)*step(w.y, hor + hgt*.4)*step(abs(f.x - .5), .35)*step(abs(f.y - .5), .3)*town;
      vec3 hc = moon > .5 ? vec3(.95, .76, .42) : mix(vec3(.96, .94, .88), HAZE, .35);
      base = mix(base, hc, hs*(moon > .5 ? step(.8, hh) : .55)*(1. - .7*step(.5, wx)));
    }
    if(moon > .5) base *= .85;
    lay(c*step(hor, w.y), base, vec2(1., 0.), z);
  }
}

// ---------------------------------------------------------------------------------------------------------- the sea
void sea(vec2 w, float pw){
  float sb = seaB();
  if(w.y > hor || w.y < sb - .02) return;
  float ts = clamp((hor - w.y)/(hor - sb), .0005, 1.);              // 0 at the horizon, 1 at the beach: linear down the window
  float z = SHORE/ts;
  float a = A(w), X = off + a*z;
  // the water laid in bands, wet into wet: a deep blue far out, the sky's light on the middle distance, a clearer
  // green-blue over the sand; a darker line right under the horizon, where the haze ends
  vec3 deep = moon > .5 ? vec3(.12, .16, .3) : vec3(.16, .3, .5);
  vec3 mid = moon > .5 ? vec3(.2, .26, .42) : vec3(.28, .48, .64);
  vec3 shallow = moon > .5 ? vec3(.22, .3, .4) : vec3(.4, .64, .66);
  float bands = pfbm(vec2(X/256., ts*3.), P/256.);
  vec3 c = mix(deep, mid, smoothstep(.05, .6, ts + (bands - .5)*.35));
  c = mix(c, shallow, smoothstep(.72, .98, ts + (bands - .5)*.15));
  c = mix(c, c*skyTop/max(dot(skyTop, vec3(.33)), .01)*.5 + c*.5, .45);   // the hour's light on the water
  c = mix(c, HAZE, (1. - smoothstep(0., .3, ts))*.4);
  // seen from the land, a few km off, the sea is barely darker than the sky over it
  c = mix(c, mix(skyHor, vec3(dot(skyHor, vec3(.3, .5, .2))), .3)*.9, .5);
  c = mix(vec3(dot(c, vec3(.3, .5, .2))), c, .75);
  c *= 1. - .16*(1. - smoothstep(.0, .06, ts))*smoothstep(.0, .01, ts);
  // the swell: rows of short dashes laid flat with a nearly dry brush, as long on the paper far as near, packed
  // tighter towards the horizon; each row at its own depth, so it travels past at its own speed
  float NR = 15.;
  float fv = ts*NR, iv = floor(fv);
  float zr = SHORE/((iv + .5)/NR);
  float n = max(1., floor(P/(zr*.07)));                             // dashes per period in this row
  float Lx = P/n;
  float u = X/Lx, cx = floor(u);
  float h = hash(vec2(mod(cx, n), iv)), h2 = hash(vec2(mod(cx, n) + 7.7, iv)), h3 = hash(vec2(iv, mod(cx, n)*.37));
  float sx = abs((w.x - sunPos.x)*waspect);
  float path = (1. - smoothstep(.03 + .2*ts, .07 + .4*ts, sx + (h3 - .5)*.04))*sunA*(1. - step(.5, wx));
  float on = step(mix(.45, .15, path), h);
  float du = abs(fract(u) - (.3 + .4*h2)), dl = .12 + .22*h3;
  float dv = abs(fract(fv) - .5 - (h2 - .5)*.3);
  float dash = on*(1. - smoothstep(dl*.6, dl, du))*(1. - smoothstep(.12, .28, dv))*smoothstep(.0, .08, ts);
  vec3 lightW = mix(c, skyHor*1.04, .65), darkW = c*.82;
  c = mix(c, h3 > .35 ? lightW : darkW, dash*(.45 + .5*path)*(1. - .4*step(.5, wx)));
  // the glitter under the sun (or the moon): those dashes left as bare paper
  vec3 gl = moon > .5 ? vec3(.86, .88, .9) : mix(vec3(1., .98, .92), sunCol, .25);
  c = mix(c, gl, dash*path*.95);
  c = mix(c, c*1.08 + .03, path*.3);
  lay(w.y >= sb ? 1. : 0., c, vec2(1., 0.), z);
  // where the water meets the sand: a thin line of foam that breaks, and the wet sand's sheen under it
  float fx = pfbm(vec2(X/8., floor(tq*.25)), P/8.);
  float foam = (1. - smoothstep(.0, .0035, abs(w.y - sb - .0035)))*smoothstep(.4, .62, fx);
  lay(foam*.8*(1. - moon*.5), mix(vec3(.97, .97, .94), HAZE, .25), vec2(1., 0.), z);
}

// ------------------------------------------------------------------------------------------------------- the land
// the plots: bands across the track about 26 m deep, each cut into fields 48–128 m long, each a crop of its own.
// Returns its kind (0 olive grove, 1 vineyard, 2 ploughed, 3 young wheat, 4 fallow and thyme, 5 hazel orchard),
// its hash, and how far the point is from its ends (m, along the track) and from its front edge (m, in depth)
const float BAND = 26.;
float wob(float X){ return 5.*pfbm(vec2(X/64., 0.), P/64.); }
vec4 plot(float X, float z){
  float zz = z + wob(X);
  float row = floor(zz/BAND);
  float h = hash1(row + 3.);
  float len = h < .25 ? 48. : h < .5 ? 64. : h < .75 ? 96. : 128.;
  float sh = floor(hash1(row)*len);
  float cx = floor((X + sh)/len);
  float id = hash(vec2(mod(cx, P/len), row));
  float kind = floor(id*6.);
  kind = id < .3 ? 0. : id < .46 ? 1. : id < .58 ? 2. : id < .72 ? 3. : id < .86 ? 4. : 5.;
  float ex = fract((X + sh)/len)*len;
  return vec4(kind, hash(vec2(id*91., row)), min(ex, len - ex), fract(zz/BAND)*BAND);
}

void ground(vec2 w, float pw){
  float sb = seaB();
  if(w.y > sb + .003) return;
  float z = landZ(w.y), a = A(w), X = off + a*z;
  float pm = pw*z;                                                  // a pixel in metres across, at this depth
  float dzpx = z*z*(1./NEAR - 1./SHORE)/sb/res.y;                    // ... and in depth
  vec4 pl = plot(X, z);
  float kind = pl.x;
  vec3 earth = vec3(.74, .56, .42);       // the Camp's red earth
  vec3 alb;
  float n = pfbm(vec2(X/24., z/9.), P/24.);
  if(kind < .5){                                                    // olive grove: bare red earth, harrowed
    alb = earth*(.98 + .06*n);
  } else if(kind < 1.5){                                            // vineyard in winter: rows of pruned stocks on red earth
    alb = earth*1.02;
    float d = abs(fract(X/2.56) - .5)*2.56;                         // metres to the nearest row (rows run away from the track)
    float wv = .18 + pm*.5;
    // each stock a knot of old wood every 1.2 m with the pruned canes' stubs, not a line ruled across the field
    float sz2 = abs(fract(z/1.2 + .37*hash1(floor(X/2.56))) - .5)*1.2;
    float stock = (1. - smoothstep(wv*.6, wv*1.3, d))*(1. - smoothstep(.12, .24 + dzpx*.5, sz2));
    float fade = 1. - smoothstep(.22, .55, pm);                     // gone before the rows come closer than a few pixels: closer, they alias into broad stripes
    alb = mix(alb, vec3(.5, .38, .32), stock*fade*.5);
    alb = mix(alb, alb*.93, (1. - fade)*.6);
  } else if(kind < 2.5){                                            // ploughed: furrows along the track
    alb = earth*vec3(.95, .93, .95);
    float fur = .5 + .5*sin(pl.w*6.2832/1.4);
    alb *= 1. - fur*.16*(1. - smoothstep(.25, .6, dzpx));
  } else if(kind < 3.5){                                            // young wheat: green over the earth, drilled in rows
    alb = mix(vec3(.6, .68, .38), vec3(.68, .7, .42), n);
    float d = abs(fract(X/.8) - .5)*.8;
    alb *= 1. - .08*(1. - smoothstep(.1, .25, d))*(1. - smoothstep(.15, .35, pm));
  } else if(kind < 4.5){                                            // fallow: dry grass, thyme and rosemary in clumps
    alb = mix(vec3(.78, .73, .54), vec3(.7, .68, .5), n);
    float cl = smoothstep(.62, .7, pfbm(vec2(X/3., z/2.5), P/3.));
    alb = mix(alb, vec3(.48, .5, .38), cl*.7*(1. - smoothstep(.6, 1.5, pm)));
  } else {                                                          // hazel orchard: earth kept clean under the bushes
    alb = mix(earth, vec3(.7, .6, .45), .4)*(.97 + .06*n);
  }
  // close to the track, the earth itself: clods with a lit top and a shadow under, a pale stone here and there, a
  // tuft of dry grass; gone where they would be smaller than a few pixels (an empty field reads as a painted floor)
  float near = 1. - smoothstep(.04, .12, pm);
  if(near > 0. && kind < 4.5){
    vec2 cq = vec2(X/1.3, z/.75) + .35*vec2(noise(vec2(X, z)*1.7), noise(vec2(z, X)*1.7));
    vec2 ci = floor(cq), cf = fract(cq) - .5;
    float ch = hash(vec2(mod(ci.x, P/1.3), ci.y));
    float cd = length(cf*vec2(1., 1.3) - (vec2(ch, fract(ch*7.)) - .5)*.45) + (noise(vec2(X, z)*5.) - .5)*.12;
    float clod = (1. - smoothstep(.12, .24, cd*(.8 + .5*fract(ch*13.))))*step(.62, ch);
    alb *= 1. - near*clod*(.12 + .1*step(.5, cf.y - (fract(ch*7.) - .5)*.4)) + near*clod*.08*step(cf.y, -.05);
    alb = mix(alb, vec3(.88, .84, .76), near*step(.965, ch)*(1. - smoothstep(.1, .2, cd))*.8);
    float tuft = smoothstep(.72, .8, pfbm(vec2(X/1.6, z/1.1), P/1.6));
    alb = mix(alb, vec3(.66, .6, .4), near*tuft*.5*(kind < .5 || kind > 1.5 && kind < 2.5 ? 1. : .3));
  }
  // the plot's wash, uneven and darker at its dried edges; a dry-stone bank at the front of each band, lit on top
  alb *= .93 + .14*pfbm(vec2(X/11., z/5.) + pl.y*7., P/11.);
  float edge = 1. - smoothstep(0., max(pm*2.5, 1.2), pl.z);
  alb *= 1. - .035*edge*(.5 + pfbm(vec2(X/7., z/3.), P/7.));             // the edge between two fields, faint and broken: drawn hard, the plots read as floor tiles
  float bank = 1. - smoothstep(.0, max(dzpx*1.4, .45), abs(pl.w - .6));
  float under = (1. - smoothstep(.0, max(dzpx*2., .9), pl.w - 1.4))*step(1., pl.w);
  // wet into wet: the earth's wash warmer and cooler in broad patches; the shadows of the clouds drifting over it
  float wv = pfbm(vec2(X/90., z/40.) + 2., P/90.);
  alb *= mix(vec3(.94, .97, 1.04), vec3(1.05, 1., .94), wv);
  float cshade = smoothstep(.55, .68, pfbm(vec2((X - tq*2.)/160., z/90.) + 9., P/160.))*(1. - step(.5, wx))*(1. - moon);
  vec3 c = lit(alb, .92 - .6*cshade);
  c = mix(c, lit(vec3(.86, .8, .7), 1.), bank*.75);
  c = mix(c, c*SHADE/max(dot(SHADE, vec3(.33)), .01)*.6, under*.55);
  // the beach: from the water to the dune, pale, the wet sand darker at the edge
  float beach = smoothstep(SHORE - 28., SHORE - 16., z);
  vec3 sand = lit(vec3(.9, .82, .66), .95)*(.96 + .06*n);
  sand *= 1. - .14*smoothstep(SHORE - 6., SHORE - 1., z);
  c = mix(c, sand, beach);
  c = aerial(c, z);
  // the brush follows the rows of the groves and vineyards, which run away from the track to a point on the horizon
  // straight ahead; the ploughed and the wheat along the furrows
  vec2 rows = vec2((w.x - .5)*res.x, (w.y - hor)*res.y);
  STROKES = .7;
  lay(cover((w.y - sb)/T2, pw, 1.), c, kind < 1.5 ? rows : vec2(1., 0.), z);
  STROKES = 1.;
}

// trees, rows of them at set depths, far to near, each with its shadow on the ground
// olive: a short twisted trunk, a silvery crown in clumps with sky through it; carob: a dark dome to the ground;
// stone pine: a tall bare trunk and a flat umbrella; cypress: a dark flame
float sdEllipse(vec2 p, vec2 r){ float k = length(p/r); return (k - 1.)*min(r.x, r.y); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba)/dot(ba, ba), 0., 1.); return length(pa - ba*h); }
float smin(float a, float b, float k){ float h = clamp(.5 + .5*(b - a)/k, 0., 1.); return mix(b, a, h) - k*h*(1. - h); }

// the crown of tree kind k with random r, at p (metres from the base). A painter lays a crown as a few clumps, each
// catching the light on its sunny top and dark beneath: returns its signed distance in .x and in .y how lit the clump
// under the point is (−1 to 1); cen: the crown's centre
vec2 clump(vec2 p, vec2 c, vec2 r, vec2 Ldir, float d){
  float e = sdEllipse(p - c, r);
  float l = dot(normalize((p - c)/r + vec2(.0001)), Ldir);
  return vec2(e, l);
}
vec2 crown(int k, vec2 p, float r, float sz, vec2 Ldir, out vec2 cen, out float holes){
  float d = 1e3, lt = 0., best = 0.; holes = 0.;
  if(k == 0 || k == 4 || k == 2){
    // olive: four or five clumps spread wide, silvery; hazel: three round ones low on the ground; stone pine: a flat
    // umbrella of four, its underside flat
    int n = k == 0 ? 5 : k == 4 ? 3 : 4;
    cen = k == 0 ? vec2((r - .5)*.6, 2.7)*sz : k == 4 ? vec2(0., 1.8)*sz : vec2((r - .5)*1.5, 9.6)*sz;
    for(int i = 0; i < 5; i++){
      if(i >= n) break;
      float fi = float(i), h1 = hash1(r*7. + fi), h2 = hash1(r*3. + fi*1.7), h3 = hash1(r + fi*3.1);
      vec2 c, rr;
      if(k == 0){ c = cen + vec2((fi - 2.)*1.05 + (h1 - .5)*.8, (h2 - .5)*1.3 + (fi == 2. ? .5 : 0.))*sz; rr = vec2(1.15 + .45*h3, .8 + .3*h1)*sz; }
      else if(k == 4){ c = cen + vec2((fi - 1.)*1.05 + (h1 - .5)*.5, (h2 - .5)*.5 + (fi == 1. ? .3 : 0.))*sz; rr = vec2(1.2, 1.15)*sz; }
      else { c = cen + vec2((fi - 1.5)*1.9 + (h1 - .5)*.8, (h2 - .3)*.9)*sz; rr = vec2(2.1 + .4*h3, 1.15)*sz; }
      vec2 cl = clump(p, c, rr, Ldir, 0.);
      d = smin(d, cl.x, .45*sz);
      float wt = exp(-3.*max(cl.x, -.6*sz)/sz);
      lt += cl.y*wt; best += wt;
    }
    lt /= max(best, 1e-4);
    if(k == 2) d = max(d, -(p.y - (cen.y - 1.1*sz)) - .15*sz);
    float fr = k == 0 ? 1.6 : k == 4 ? 1.9 : 1.3;
    d += (fbm3(vec2(p.x*fr + r*40., p.y*fr)) - .5)*(k == 0 ? .75 : .7)*sz;
    
  } else if(k == 1){                                                // carob: a dark dome down to the ground
    cen = vec2(0., 2.5)*sz;
    vec2 a = clump(p, cen, vec2(3., 2.2)*sz, Ldir, 0.), b = clump(p, cen + vec2(1.3, .7)*sz, vec2(1.9, 1.6)*sz, Ldir, 0.);
    d = smin(a.x, b.x, .8*sz); lt = a.x < b.x ? a.y : b.y;
    d += (fbm3(vec2(p.x*1.1 + r*50., p.y*1.1)) - .5)*1.*sz;
  } else {                                                          // cypress: a dark flame
    cen = vec2(0., 4.8)*sz;
    vec2 q = p - vec2(0., .4*sz);
    float hgt = 9.*sz, wdt = .85*sz*(1. - pow(clamp(q.y/hgt, 0., 1.), 1.8)*.85)*smoothstep(-.3, 1.2*sz, q.y);
    d = max(abs(q.x) - wdt, max(-q.y, q.y - hgt));
    d += (fbm3(vec2(p.x*3., p.y*1.3 + r*9.)) - .5)*.45*sz;
    lt = q.x*sign(Ldir.x)/max(wdt, .01)*.8;
  }
  return vec2(d, lt);
}

const vec3 OLIVE = vec3(.58, .6, .5), CAROB = vec3(.3, .42, .24), PINE = vec3(.33, .46, .27), CYPRESS = vec3(.2, .3, .22), HAZEL = vec3(.5, .56, .34);
const vec3 BARK = vec3(.33, .27, .23);

void tree(vec2 p, int k, float r, float sz, float z, float pm, vec2 cpx){
  vec2 Ldir = normalize(vec2(SIDE*(.5 + .7*LOW), 1. - .55*LOW));
  // the shadow on the ground, a cool glaze away from the sun: short at noon, long and sideways when it is low
  float h = k == 2 ? 10. : k == 3 ? 9. : k == 4 ? 2.8 : 3.5;
  float len = (.3 + 2.2*LOW*LOW)*h;
  // nothing of this tree here, nor of its shadow (whose noisy edge reaches 1.8 times its ellipse; 22-12)
  float crownX = (k == 2 ? 7.5 : k == 0 ? 5.2 : 4.4)*sz + 3.*pm, lowY = -1.2*sz - 3.*pm;
  bool inShadow = abs(p.x) < 1.5*len + 4.5*sz + 8.*pm && p.y > lowY && p.y < sz + 8.*pm;
  bool inTree = abs(p.x) < crownX && p.y > lowY && p.y < (h + 2.5)*sz + 3.*pm;
  if(!inShadow && !inTree) return;
  vec2 sc = vec2(-SIDE*len*.55, -.15*sz);
  float shw = (k == 3 ? 1. : k == 2 ? 2.6 : 2.2)*sz;
  float sh = sdEllipse(p - sc, vec2(shw + len*.5, .45*sz)) + (noise(p*vec2(.5, 1.5)/sz + r*11.) - .5)*.7*sz;
  float shc = cover(sh, pm, 2.)*.32*(1. - step(.5, wx)*.7)*(1. - moon*.6);
  col = mix(col, col*SHADE/max(dot(SHADE, vec3(.33)), .01)*.68, shc);
  // nothing more of this tree here, its trunk, crown or soft edge: most of the pixels a row looks at (22-12)
  if(!inTree) return;
  // detail the brush can still make at this size: none on a tree a few pixels high, where it would only flicker
  float fd = 1. - smoothstep(.06, .25, pm/sz);
  // the trunk
  float tw = (k == 2 ? .22 : k == 0 ? .28 : .2)*sz;
  float th = (k == 2 ? 9.2 : k == 0 ? 2. : k == 1 ? 1.4 : k == 4 ? 1.2 : 1.)*sz;
  float lean = (r - .5)*(k == 2 ? 1.8 : .6)*sz;
  float tk = sdSeg(p, vec2(0.), vec2(lean, th)) - tw*(1.15 - .4*clamp(p.y/th, 0., 1.));
  if(k == 0) tk = min(tk, sdSeg(p, vec2(lean*.3, th*.4), vec2(lean - .8*sz, th*1.05)) - tw*.55);   // a fork
  if(k == 0 || k == 1) for(int i = 0; i < 4; i++){                // limbs into the crown, seen through its gaps
    float fi = float(i), hb = hash1(r*5. + fi*2.3);
    vec2 to = vec2(lean + (fi - 1.5)*1.25*sz + (hb - .5)*.6*sz, th + (1.1 + .9*hb)*sz);
    vec2 fr = vec2(lean*.9, th*.9), md = mix(fr, to, .5) + vec2(0., .25*sz)*(hb - .3);
    tk = min(tk, min(sdSeg(p, fr, md) - tw*.42, sdSeg(p, md, to) - tw*.26));
  }
  if(k == 4) tk = min(tk, min(sdSeg(p, vec2(0.), vec2(-.8*sz, th)), sdSeg(p, vec2(0.), vec2(.7*sz, th))) - tw*.6);
  if(k == 2) tk = min(tk, sdSeg(p, vec2(lean, th*.85), vec2(lean + 1.5*sz*(r > .5 ? 1. : -1.), th*1.03)) - tw*.45);
  tk += (noise(p*4.) - .5)*.05*sz;
  // round, not two flat halves: the light turns across the trunk, dark at its foot and under the crown
  float across = (p.x - lean*clamp(p.y/th, 0., 1.))/max(tw, 1e-4);
  float tl = smoothstep(-.7, .9, across*SIDE)*(1. - .5*smoothstep(th*.7, th*1.05, p.y))*smoothstep(-.2*sz, .6*sz, p.y);
  // olive bark grey and furrowed along the twist of the trunk, the others browner
  vec3 bk = k == 0 ? vec3(.46, .42, .37) : BARK;
  float furrow = smoothstep(.55, .8, noise(vec2((p.x - lean*clamp(p.y/th, 0., 1.))*6./sz, p.y*.8/sz) + r*5.));
  vec3 bark = lit(bk*(1. - .35*furrow*fd), tl*.75 + .1);
  lay(cover(tk, pm, .3), aerial(bark, z), vec2(0., 1.), z);
  // a hazel in December: bare, a fan of grey stems from the ground, their twigs a purple-grey haze at the top, laid
  // with a nearly dry brush
  if(k == 4){
    float tdist = 1e3;
    for(int i = 0; i < 7; i++){
      float fi = float(i), hb = hash1(r*9. + fi*1.3), hc = hash1(r*4. + fi*2.1);
      vec2 a0 = vec2((fi - 3.)*.08*sz, 0.), a1 = vec2((fi - 3.)*(.42 + .2*hb)*sz, (2.2 + .7*hc)*sz);
      tdist = min(tdist, sdSeg(p, a0, a1) - mix(.05, .018, clamp(p.y/(2.6*sz), 0., 1.))*sz);
      vec2 m = mix(a0, a1, .55 + .2*hb);
      tdist = min(tdist, sdSeg(p, m, m + vec2((hb - .5)*1.2*sz, (.6 + .4*hc)*sz)) - .014*sz);
    }
    vec2 cc = vec2(0., 2.1*sz);
    float haze = sdEllipse(p - cc, vec2(1.9, 1.)*sz) + (noise(p*2.5/sz + r*7.) - .5)*.6*sz;
    vec3 tw = lit(vec3(.5, .44, .44), .6);
    lay(cover(haze, pm, 6.)*.32*smoothstep(.6*sz, 1.6*sz, p.y), aerial(mix(tw, HAZE, .3), z), vec2(0., 1.), z);
    lay(cover(tdist, pm, .3)*mix(.85, .5, 1. - fd), aerial(lit(vec3(.4, .35, .34), tl*.6 + .25), z), vec2(0., 1.), z);
    return;
  }
  // the crown: each clump lit on its sunny top, a cool shade under it, a few deep pockets; the line between light
  // and shade wet in places, sharp in others; the edge broken where the brush ran dry
  vec2 cen; float holes;
  vec2 cr = crown(k, p, r, sz, Ldir, cen, holes);
  float d = cr.x;
  // up close a crown is laid as dabs of the brush, each a cluster of leaves lit on its sunny side, the sky showing
  // where they leave a gap; the crown's outline the dabs' scallops. Far off, the crown's outline alone
  float dabL = 0.;
  vec2 dabC = cen;
  if(fd > 0. && k != 3){
    float cs = (k == 0 ? .8 : k == 4 ? .75 : k == 2 ? 1.05 : .95)*sz, dabS = 1e3, dw = 0.;
    vec2 id0 = floor(p/cs);
    for(int j = -1; j <= 1; j++) for(int i = -1; i <= 1; i++){
      vec2 id = id0 + vec2(float(i), float(j));
      float h = hash(id + r*31.), h2 = hash(id.yx + r*17.);
      vec2 c = (id + .5 + (vec2(h, h2) - .5)*.85)*cs;
      if(hash(id + r*7. + 2.3) < .06) continue;                     // a gap
      float rr = cs*(.56 + .26*hash(id + 3.7));
      float e = length((p - c)*vec2(1., k == 2 ? 1.6 : 1.2)) - rr;
      float wt = exp(-max(e, -.5*rr)/rr*4.);
      dabL += dot((p - c)/rr, Ldir)*wt; dw += wt;
      if(e < dabS) dabC = c;
      dabS = min(dabS, e);
    }
    dabL = clamp(dabL/max(dw, 1e-4), -1., 1.);
    d = mix(d, max(d - .15*sz, dabS + (noise(p*3./sz + r*3.) - .5)*.3*sz + (noise(p*9./sz + r) - .5)*.14*sz), fd);
    d += (noise(p*14./sz + r*9.) - .5)*.16*sz*fd;                  // the outline frayed into sprigs of leaves
  }
  float cv = cover(d, pm, .5);
  vec3 alb = k == 0 ? OLIVE : k == 1 ? CAROB : k == 2 ? PINE : k == 4 ? HAZEL : CYPRESS;
  alb *= .92 + .16*hash1(r*13.);
  // the shade a painter lays over the first wash: under the crown and away from the sun, in blotches, its edge wet
  // in places (the soft part of the smoothstep) and hard in others
  float wet = fbm3(p*.75/sz + r*7.), wet2 = noise(p*2.2/sz + r*5.);
  vec2 v = (p - cen)/vec2(2.6, 1.6)/sz;
  float L = mix(.55, .3, fd)*cr.y + mix(.45, .22, fd)*(.8*v.y + .4*v.x*SIDE) + .75*dabL*fd + (wet - .5)*mix(.35, .3, fd) + (wet2 - .5)*.08*fd;
  float soft = mix(.015, .14, smoothstep(.45, .8, noise(p*.6/sz + r)));
  float kk = smoothstep(-.1 - soft, -.1 + soft, L);
  vec3 c = lit(alb, mix(kk*.82 + .18, .3 + .3*kk, step(.5, wx)));   // under a grey sky, hardly a sunny side
  c *= 1. - .14*fd*smoothstep(.62, .7, noise(p*1.3/sz + r*3.))*(1. - kk);      // pockets of deep shade
  // close up, the leaves themselves: a broken grain of small touches inside each dab, and on an olive the silver of
  // their undersides catching the light on the sunny side (a crown laid flat reads as cut paper; 22-12)
  if(fd > 0. && k != 3){
    float g = .65*noise(p*6.5/sz + r*4.) + .35*noise(mat2(.8, .6, -.6, .8)*p*12./sz + r*2.);
    c *= mix(1., .8 + .4*g, fd*(.45 + .55*kk));
    if(k == 0) c = mix(c, lit(vec3(.74, .76, .7), 1.), fd*kk*smoothstep(.6, .76, g)*.45*(1. - step(.5, wx)*.6));
  }
  c *= 1. - .22*rim(d, .3*sz)*fd - .1*rim(d, .3*sz);                                     // the wet edge dried darker
  c = aerial(c, z);
  // the light from behind when the sun is low: the crown's edge on the sun's side glows (contre-jour)
  float back = LOW*LOW*(1. - step(.5, wx))*(1. - moon);
  float face = max(dot(normalize(p - cen + vec2(.0001)), normalize(vec2(sign(sunPos.x - .5 + .0001), .35))), 0.);   // towards where the sun is painted
  c += SUNL*.6*back*face*face*smoothstep(-.9*sz, -.03*sz, d)*(.6 + .4*fd);
  // at night the moon does the same, cold and faint, so a crown is a shape with an edge and not a dark blot
  c += vec3(.13, .15, .2)*moon*(1. - step(.5, wx))*(.35 + .65*face*face)*smoothstep(-.6*sz, -.02*sz, d)*(.5 + .5*fd);
  // the brush: round the whole crown when it is small; close up, each dab a straight touch at its own slant, so a big
  // crown is laid as many short touches and not one swirl (round each dab, it drew rings; 22-12)
  vec2 dd = k == 3 ? vec2(0., 1.) : fd > .5 ? vec2(cos(.6 + 1.9*hash(floor(dabC*7.))), sin(.6 + 1.9*hash(floor(dabC*7.)))) : vec2(-cpx.y, cpx.x) + vec2(.0001, 0.);
  lay(cv, c, dd, z);
}

// a farmhouse (masia): stone walls, a low terracotta roof of two waters, small dark windows; lit windows at night
void masia(vec2 p, float r, float z, float pm){
  float W = 11. + 5.*r, H = 6. + 2.*r;
  vec2 q = p - vec2(0., H*.5);
  float body = max(abs(q.x) - W*.5, abs(q.y) - H*.5);
  float roof = max(p.y - H - (W*.55 - abs(p.x))*.28, -(p.y - H + .4));
  roof = max(roof, abs(p.x) - W*.55);
  float side = step(0., p.x*SIDE);                                  // the face towards the sun lit, the other in shade
  vec3 wall = lit(vec3(.86, .74, .58), side*.85 + .1);
  wall *= .93 + .1*noise(p*2.);
  lay(cover(body, pm, .3), aerial(wall*(1. - .1*rim(body, .6)), z*.6), vec2(1., 0.), z);
  lay(cover(roof, pm, .3), aerial(lit(vec3(.7, .36, .26), .75), z*.6), vec2(1., 0.), z);
  // windows: a row of small dark holes, one lit at night
  vec2 g = vec2((p.x + W*.5)/2.6, (p.y - 1.2)/2.4);
  vec2 id = floor(g), f = fract(g) - .5;
  float win = step(abs(f.x), .17)*step(abs(f.y), .25)*step(abs(p.x), W*.5 - 1.)*step(.0, p.y - 1.2)*step(p.y, H - .8)*step(.25, hash(id + r));
  vec3 wc = moon > .5 && hash(id + 7.) > .4 ? vec3(1., .78, .42) : vec3(.18, .14, .14);
  lay(win*.9, aerial(wc, z*(moon > .5 ? .3 : 1.)), vec2(1., 0.), z);
}

void trees(vec2 w, float pw){
  float a = A(w), b = B(w);
  // rows from the shore to the nearest, far to near
  for(int i = 0; i < 13; i++){
    float fi = float(i);
    float z = 215.*pow(.78, fi);
    float gy = landY(z);
    float hb = (gy - hor)*T2;                                       // the ground's angle at this row
    float rel = (b - hb)*z;                                         // metres above the ground there
    if(rel < -2.5 || rel > 14.) continue;                           // nothing of this row here
    float X = off + a*z;
    float sp = 8.;                                                  // spacing along the row, in metres
    float cell = floor(X/sp);
    float pm = pw*z;
    for(int j = -2; j <= 2; j++){
      float c = cell + float(j);
      float cm = mod(c, P/sp);
      float h1 = hash(vec2(cm, fi*7.1)), h2 = hash(vec2(cm + 3.3, fi)), h3 = hash(vec2(fi, cm*1.7 + .5));
      float Xc = (c + .5)*sp;
      vec4 pl = plot(Xc, z);
      // what grows here: olives in the groves, hazels in the orchards, pines along the shore, a lone carob or
      // pine in the fields, a farmhouse now and then with its cypress
      float seg = floor(c*sp/256.), hm = hash(vec2(mod(seg, P/256.), fi));
      if(i > 1 && i < 8 && hm < .16 && pl.x > 3.5 && pl.x < 4.5 && c == floor((seg*256. + 128.)/sp)){
        vec2 p = vec2((a - (Xc - off)/z)*z, rel);
        masia(p, h1, z, pm);
        tree(p - vec2(-SIDE*9., 0.), 3, h2, 1.05, z, pm, (p - vec2(-SIDE*9., 4.8))/z/T2*res.y);
        continue;
      }
      if(j*j > 1) continue;
      int k = -1; float sz = .85 + .3*h3, jit = .5;
      if(z > SHORE - 40.){ if(h1 < .5) k = 2; else if(h1 < .56) k = 3; }
      else if(pl.x < .5){
        // an old grove is never a perfect grid: trees missing in patches, others replanted out of line, and the
        // nearest rows as full as the far ones so the field in front is not left empty (22-12)
        float gap = smoothstep(.38, .52, pfbm(vec2(Xc/90., fi*3.7), P/90.));
        if(h1 < (i > 11 ? .32 : i > 8 ? .5 : i > 6 ? .8 : .9)*mix(.4, 1., gap) && pl.z > 3.) k = 0;
        jit = .32; sz = .72 + .5*h3*h3 + .1*h2;
      }
      else if(pl.x > 4.5){ if(h1 < (i > 11 ? .25 : i > 8 ? .45 : .9) && pl.z > 2.) k = 4; jit = .1; sz = .8 + .15*h3; }
      else if(pl.x > 3.5){ if(h1 < .1) k = 1; else if(h1 < .16) k = 2; }
      else if(h1 < .06 && pl.z < 6.){ k = h2 < .6 ? 1 : 4; if(k == 4) sz = 1.25; }   // a lone carob, or an almond bare in winter, at a field's end
      if(k < 0) continue;
      Xc += (h2 - .5)*jit*sp;
      vec2 p = vec2((a - (Xc - off)/z)*z, rel);
      float cy = k == 2 ? 9.6 : k == 3 ? 4.8 : k == 4 ? 1.8 : 2.6;
      tree(p, k, h1, sz, z, pm, (p - vec2(0., cy*sz))/z/T2*res.y);
    }
  }
}

// the bank right under the window, gone by too fast to see: dry grass and fennel smeared along the track, warm, its
// top a soft ragged line; it travels so fast that only long streaks stay still from one frame to the next
void bank(vec2 w, float pw){
  // the verge beside the track: dry grass, fennel and broom going past too fast to see, a streaked band, gold on top
  // where the sun catches the seed heads, dark at the roots
  float z = 5.;
  float X = off + A(w)*z;
  float edge = .1 + .05*pfbm(vec2(X/24., 2.), P/24.);
  float tips = (pfbm(vec2(X/9., 7.), P/9.) - .5)*.035 + max(0., pfbm(vec2(X/2.5, 3.), P/2.5) - .55)*.12;
  if(w.y > edge + tips + .03) return;
  vec2 q = vec2(X/60., w.y*70.);
  float n = pfbm(q, P/60.), n2 = pfbm(vec2(X/30., w.y*160.) + 4., P/30.), n3 = pfbm(vec2(X/14., w.y*260.) + 8., P/14.);
  vec3 c = mix(vec3(.46, .46, .28), vec3(.82, .7, .44), smoothstep(.3, .7, n));
  c = mix(c, vec3(.3, .36, .22), smoothstep(.55, .75, n2)*.75);
  c = mix(c, vec3(.88, .78, .52), smoothstep(.62, .78, n3)*.6);
  float top = smoothstep(-.05, 0., w.y - edge - tips);
  c = lit(c, .45 + .5*smoothstep(-.07, 0., w.y - edge - tips));
  c *= 1. - .4*(1. - smoothstep(0., edge*.8, w.y));
  STROKES = .7;
  lay(cover((w.y - edge - tips)/T2, pw, 6.), c, vec2(1., 0.), z);
  STROKES = 1.;
}

// the line's catenary on the far track: steel masts every 64 m flicking past, blurred by the speed, and the wires
// they carry, the messenger sagging between them and the contact wire level under it, at the top of the pane
void catenary(vec2 w, float pw){
  float a = A(w), b = B(w);
  float zm = 10., X = off + a*zm, xm = X - (floor(X/64.) + .5)*64.;
  float hm = b*zm;                                                  // metres above the eye, at the masts
  float blur = 22./30., hw0 = .16;
  float on = clamp((hw0 + blur*.5 - abs(xm))/blur, 0., hw0*2./blur)*(1. - smoothstep(4.2, 4.4, hm));
  vec3 steel = aerial(lit(vec3(.36, .38, .36), .35), zm);
  // the far track's wires as far off as puts the contact wire near the top of the pane, clear of the sun
  float zw = 3.25/((.93 - hor)*T2), Xw = off + a*zw, u = fract(Xw/64. + .5);
  float hw = b*zw, pmw = pw*zw;
  float mess = 3.95 - .55*(1. - (2.*u - 1.)*(2.*u - 1.)), cont = 3.25;
  float wire = max(1. - smoothstep(.2*pmw, 1.1*pmw, abs(hw - mess)), 1. - smoothstep(.2*pmw, 1.1*pmw, abs(hw - cont)));
  float drop = (1. - smoothstep(.2*pmw, 1.*pmw, abs(fract(Xw/8.) - .5)*8.))*step(cont, hw)*step(hw, mess)*.6;
  lay(max(wire, drop)*.6, aerial(vec3(.22, .22, .24), zw), vec2(1., 0.), zw);
}

void main(){
  vec2 w = vUv;
  float pw = T2/res.y;                                              // a pixel, in radians
  // the light of the hour: the sun's and the sky's (light.ts), how low the sun is, the haze it leaves on distance
  SUNL = mix(vec3(dot(sunLight, vec3(.3, .5, .2))), sunLight, .55)*1.08; SHADE = skyLight*vec3(.82, .88, 1.08)*.78;
  SIDE = sunPos.x > .5 ? 1. : -1.;
  LOW = clamp(1. - (sunPos.y - .4)/.45, 0., 1.);
  HAZE = mix(skyHor, vec3(dot(skyHor, vec3(.3, .5, .2))), .25);
  HAZEZ = wx > 2.5 ? 70. : wx > .5 ? 260. : 520.;
  col = skyPaint(w); dirOut = vec4(.5, .5, 0., 0.);
  if(w.y < hor + .14) headlands(w, pw);
  sea(w, pw);
  ground(w, pw);
  trees(w, pw);
  bank(w, pw);
  catenary(w, pw);
  if(moon > .5) col = mix(dot(col, vec3(.3, .5, .2))*vec3(.84, .92, 1.12), col, .55);   // moonlight leaves little colour, and that blue
  // under a grey sky the land loses colour; in fog everything near the horizon thins into it
  if(wx > .5) col = mix(col, mix(vec3(dot(col, vec3(.3, .5, .2))), col, .6)*.95, w.y < hor ? .7 : 0.);
#ifdef DIR_PASS
  gl_FragColor = dirOut;
#else
  gl_FragColor = vec4(col, 1.);
#endif
}
