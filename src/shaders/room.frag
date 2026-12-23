// The carriage built in 3D (room.ts), painted. Two passes, each once per screen, window or light, never per frame:
// the brush strokes over the rendered carriage (Àlex, 07-11, option B of three: a wash that follows each surface,
// then strokes along it with a darker rim where they dry), and the paper's tooth with the wall's broad washes
// (PAPER_PASS). The watercolour pass (watercolor.frag) lays both like the rest of the wall.
precision highp float;
uniform sampler2D tRoom, tRoomN, tRaw, tDepth, tFlow, tBody; uniform vec3 eyeAt; uniform float unit; uniform vec2 sres; uniform float aspect; uniform vec4 win; uniform vec3 sunS;
varying vec2 vUv;
// the same noise as watercolor.frag's
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
float ring(float sd, float w){ return 1. - smoothstep(0., w, abs(sd)); }
// how far a point stands off the wall, from the camera's depth (near .05, far 50; eyeAt: the camera)
float off(vec2 p){ float d = texture2D(tDepth, p).r*2. - 1.; return eyeAt.z - 5./(50.05 - d*49.95); }
vec3 at(vec2 p){ float z = off(p); vec3 w = vec3(p*vec2(aspect, 1.), 0.); return eyeAt + (w - eyeAt)*(eyeAt.z - z)/eyeAt.z; }

#ifdef AO_PASS
// the shade that gathers where surfaces meet: how much of the room each point is hidden from by what stands near it
void main(){
  vec4 c = texture2D(tRaw, vUv);
  vec3 p = at(vUv), n = normalize(texture2D(tRoomN, vUv).rgb*2. - 1.);
  float R = .20*unit, hid = 0., turn = 6.283*fract(52.9829*fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
  for(int i = 0; i < 28; i++){
    float f = (float(i) + .5)/28., a = turn + float(i)*2.39996;
    vec2 o = vec2(cos(a), sin(a))*sqrt(f)*R*eyeAt.z/(eyeAt.z - p.z);
    vec3 d = at(vUv + o/vec2(aspect, 1.)) - p; float l = length(d) + 1e-5;
    hid += max(dot(n, d)/l - .08, 0.)*(1. - smoothstep(R*.5, R*1.3, l));
  }
  float ao = clamp(1. - 2.4*hid/28., 0., 1.);
  // the daylight (at night the strip's) dies away from the window: the far ends of the bay in a deeper wash
  vec2 fw = max(abs(vUv - (win.xy + win.zw)*.5) - (win.zw - win.xy)*.5, 0.)*vec2(aspect, 1.);
  c.rgb *= mix(vec3(1.10, 1.09, 1.06), vec3(.72, .73, .78), smoothstep(.02, 1.5, length(fw*vec2(1., .8))/unit));
  c.rgb /= max(c.a, .02);                                            // at an edge over the glass, the seat's own colour, not the hole's black
  gl_FragColor = vec4(c.rgb*mix(vec3(.30, .27, .32), vec3(1.), ao) + (hash(gl_FragCoord.xy) - .5)/200., c.a);
}
#elif defined(PAPER_PASS)
// the tooth of a watercolour paper, about 50 bumps to a screen high, in four rotated octaves (value noise in one
// grid shows its squares when lit)
float tooth(vec2 q){
  mat2 r1 = mat2(.8, .6, -.6, .8), r2 = mat2(.38, -.92, .92, .38);
  return .5 + 2.*(.4*noise(q*55.) + .3*noise(r1*q*110. + 7.) + .15*noise(r2*q*220. + 1.) + .15*noise(r2*q*14. + 3.) - .5);   // spread like a scanned sheet's
}
void main(){
  vec2 uv = vUv, P = uv*vec2(aspect, 1.), q = P*2.6;
  float e = 1.5/1024., h = tooth(q);
  float hx = tooth(q + vec2(e, 0.)) - tooth(q - vec2(e, 0.)), hy = tooth(q + vec2(0., e)) - tooth(q - vec2(0., e));
  float k = 1. - (.5 - h)*.075;                                      // pigment settles in the tooth's pits
  // broad blooms of pigment, wider than anything drawn on it
  float dens = (fbm(P*1.7 + 2.) - .5)*.22 + (fbm(P*5.5 + 9.) - .5)*.12;
  dens += .04*(fbm(q*4. + 5.) - .5);                                 // the paper's own mottling
  k *= 1. - dens;
  // the tooth lit: the light comes the way the sun is, from where it is painted in the window (sunS.xy), parallel across the whole
  // wall; stronger the lower the sun (sunS.z), faint by moonlight (Àlex 08-11, idea 2 A). r: the factor the paint is
  // multiplied by, less .5; g: the light the bumps' sunny faces catch even where the paint is dark, plus .5
  vec2 wc = (win.xy + win.zw)*.5;
  vec2 sp = vec2(mix(win.x, win.z, sunS.x), mix(win.y, win.w, sunS.y));
  vec2 Ls = normalize((sp - wc)*vec2(aspect, 1.) + vec2(.0001));
  float lit = clamp(-(hx*Ls.x + hy*Ls.y)*3., -1., 1.);
  gl_FragColor = vec4(k*(1. + lit*.075*sunS.z) - .5, .5 + lit*.012*sunS.z, 0., 1.);
}
#elif defined(FLOW_PASS)
// which way the brush runs at each point: along the edges of the carriage's colours (their structure tensor) where
// there are edges; elsewhere along each surface as it turns away from us (its facing, tRoomN), and in a nearly level,
// wandering wash on what faces us
// (what things are: their own colour, tBody, and how they face; never the light on them, or a patch of sun would be drawn round)
float lum(vec2 p){ vec3 n = texture2D(tRoomN, p).rgb; return dot(texture2D(tBody, p).rgb, vec3(.3,.55,.15)) + .22*(n.g - n.r*.6); }
vec3 tensor(vec2 q, vec2 px){
  float gx = lum(q+vec2(px.x,0.)) - lum(q-vec2(px.x,0.)), gy = lum(q+vec2(0.,px.y)) - lum(q-vec2(0.,px.y));
  return vec3(gx*gx, gy*gy, gx*gy);
}
// the direction along the edges a tensor holds, how clear it is (z) and how strong (w)
vec4 along(vec3 T){
  float d = sqrt(max((T.x-T.y)*(T.x-T.y) + 4.*T.z*T.z, 0.)), l1 = .5*(T.x+T.y+d), l2 = .5*(T.x+T.y-d);
  vec2 e = abs(T.z) < 1e-7 ? (T.x > T.y ? vec2(0.,1.) : vec2(1.,0.)) : normalize(vec2(l1 - T.x, -T.z) + vec2(1e-6, 0.));
  return vec4(e, (l1 - l2)/(l1 + l2 + 1e-5), l1);
}
vec2 way(vec2 p){
  vec2 px = 2./sres; vec3 T = vec3(0.);
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) T += tensor(p + vec2(float(i),float(j))*px*2., px);
  vec4 near = along(T);
  float coh = near.z*smoothstep(.004, .03, near.w);                  // a slow gradient's steps of colour are no edge
  vec3 n = texture2D(tRoomN, p).rgb*2. - 1.;
  float tilt = length(n.xy), a0 = .06 + (fbm(p*vec2(3.,2.)*vec2(aspect,1.) + 3.) - .5)*.35;
  vec2 face = vec2(cos(a0), sin(a0));
  // a flat side that stands off the wall (a seat's shell) is painted along the edges around it, the nearest most
  if(off(p) > .04*unit){
    T = vec3(0.);
    for(int i = 0; i < 30; i++){
      float r = 4. + float(i)*1.5, a = float(i)*2.39996;
      T += tensor(p + vec2(cos(a), sin(a))*r*sres.y/900./sres, px)/(r*r);
    }
    vec4 wide = along(T); face = normalize(mix(face, wide.xy*sign(dot(wide.xy, face) + 1e-4), smoothstep(.1, .4, wide.z)));
  }
  vec2 turn = tilt > .05 ? normalize(vec2(-n.y, n.x)) : face;
  vec2 base = normalize(mix(face, turn*sign(dot(turn, face) + 1e-4), smoothstep(.15, .5, tilt)));
  return normalize(mix(base, near.xy*sign(dot(near.xy, base) + 1e-4), coh));
}
void main(){ gl_FragColor = vec4(way(vUv)*.5 + .5, 0., 1.); }
#else
vec2 flow(vec2 p){ return normalize(texture2D(tFlow, p).rg*2. - 1. + vec2(1e-5, 0.)); }
// the paint pulled along the brush: a colour averaged along the way it runs, so an edge comes out as one clean stroke
// and what lies across it stays apart
vec3 pull(vec2 p, vec2 F0, float len){
  vec4 c = texture2D(tRoom, p); float n = c.a + 1e-3; vec3 b0 = texture2D(tBody, p).rgb, acc = c.rgb*n;   // the glass has no paint of its own (alpha 0)
  for(int s = 0; s < 2; s++){
    vec2 q = p, F = F0*(s == 0 ? 1. : -1.);
    for(int i = 1; i <= 5; i++){
      q += F*len/5./sres;
      if(i == 3){ vec2 f = flow(q); F = f*sign(dot(f, F) + 1e-4); }   // the way turns with the shape
      c = texture2D(tRoom, q); float w = (1. - float(i)/6.5)*c.a*(1. - smoothstep(.06, .22, length(texture2D(tBody, q).rgb - b0)));   // never into another colour: it left a second line beside every edge
      acc += c.rgb*w; n += w;
    }
  }
  return acc/n;
}
// one layer of strokes: one to a cell of a jittered grid, each a straight, tapering dab laid the way the brush runs
// where it starts, in the colour it finds there (and only over its own surface: it dries out before another colour);
// a later one covers an earlier one
void strokes(vec2 q, float cs, float seed, inout vec3 col, inout float rim, float on){
  vec2 cell = floor(q/cs + seed); vec3 here = col, own = texture2D(tBody, q/sres).rgb, face = texture2D(tRoomN, q/sres).rgb*2. - 1.; float top = -1.;
  vec3 best = col; float cover = 0., edge = 0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 c = cell + vec2(float(i), float(j));
    float r1 = hash(c + seed*7.1), r2 = hash(c.yx + 3.3 + seed), r3 = hash(c + 9.7);
    vec2 cen = (c + .5 + (vec2(r1, r2) - .5)*.7 - seed)*cs, F = flow(cen/sres), d = q - cen;
    vec2 l = vec2(dot(d, F), dot(d, vec2(-F.y, F.x)))/cs;
    l.y += l.x*l.x*(r1 - .5)*.35;                                    // a turn of the wrist
    float wide = (.20 + .12*r2)*(1. - .35*smoothstep(-.6, 1., l.x)), y = abs(l.y)/wide, x = abs(l.x)/(.72 + .25*r3);
    float body = (1. - smoothstep(.72, 1., y))*(1. - smoothstep(.75, 1., x + .10*(noise(vec2(l.y*26., r1*40.)) - .5)));
    if(body <= .01 || r3 < top) continue;
    vec3 sc = texture2D(tRoom, cen/sres).rgb;
    body *= 1. - smoothstep(.04, .12, length(texture2D(tBody, cen/sres).rgb - own));
    body *= smoothstep(.72, .93, dot(texture2D(tRoomN, cen/sres).rgb*2. - 1., face));   // nor round a corner: a stroke belongs to one face
    if(body <= .01) continue;
    float hair = .5 + .5*(noise(vec2(l.y*34. + r1*50., l.x*1.6)) - .5);   // the hairs of the brush
    top = r3; best = mix(sc, here, .35)*(.87 + .2*r2 + .10*hair); cover = body; edge = smoothstep(.55, .9, max(y, x))*body;
  }
  col = mix(col, best, cover*on); rim = max(rim, edge*on);
}
void main(){
  vec2 p = vUv, px = 1./sres;
  vec2 F = flow(p);
  float s = sres.y/900.;
  vec3 col = pull(p, F, 7.*s);
  // where two things meet the pigment pools: on the darker one, and a little in a fold of one and the same
  vec3 own = texture2D(tBody, p).rgb, n0 = texture2D(tRoomN, p).rgb*2. - 1.; float bl = 0., fold = 0., bn = 1e-3;
  for(int i = 0; i < 20; i++){
    float a = float(i)*2.39996, r = 3.4*sqrt((float(i) + .5)/20.);
    vec2 q = p + vec2(cos(a), sin(a))*r*s*px; vec4 c = texture2D(tBody, q); vec3 n = texture2D(tRoomN, q).rgb*2. - 1.;
    bl += dot(c.rgb, vec3(.3,.55,.15))*c.a; fold += (1. - smoothstep(.55, .98, dot(n, n0)))*c.a; bn += c.a;
  }
  float e = max(smoothstep(.02, .13, bl/bn - dot(own, vec3(.3,.55,.15))), .5*smoothstep(.12, .5, fold/bn));
  // strokes that follow the shape, in three sizes, each glazed over the last; on the bare wall only
  // the breath of a wide brush, or the panels read as wood (22-12)
  float bare = smoothstep(.985, .998, texture2D(tRoomN, p).b*2. - 1.)*(1. - smoothstep(.03, .06, off(p)/unit));
  vec2 q = p*sres; float on = mix(.62, .16, bare), rim = 0.;
  strokes(q, 40.*s, .0, col, rim, on);
  strokes(q, 28.*s, .37, col, rim, on);
  strokes(q, 20.*s, .71, col, rim, on*.8);
  col *= 1. - .05*rim;
  col *= 1. - .30*e;
  gl_FragColor = vec4(col, e*.6);
}
#endif
