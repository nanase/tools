/** 立体の図のシェーダ。明るさは線形の値で計算し、最後に画面の値へ直す */
import { ISLET, SEA_X, SEA_Y } from './scenery';

const LIGHTING = `
uniform vec3 sunDir, sunCol, ambSky, ambGround;
uniform highp sampler2DShadow shadowMap;
uniform mat4 sunMat;
uniform vec4 lampPos[6];  // xyz [m]、w は届く広さ [m]
uniform vec3 lampCol[6];
uniform int lamps;
float sunLit(vec3 p, vec3 n){
  vec3 q = (sunMat*vec4(p + n*bias, 1.)).xyz*.5 + .5;
  if(q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return 1.;
  float s = 0.;
  vec2 t = 1./vec2(textureSize(shadowMap, 0));
  // 1 回の読み出しで、まわりの 4 点との比較をならした値が返る
  for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++)
    s += texture(shadowMap, vec3(q.xy + vec2(x, y)*t*1.8, q.z - .0012));
  return s/9.;
}
vec3 light(vec3 p, vec3 n){
  vec3 c = mix(ambGround, ambSky, n.z*.5 + .5) + sunCol*max(0., dot(n, sunDir))*sunLit(p, n);
  for(int i = 0; i < lamps; i++){
    vec3 L = lampPos[i].xyz - p;
    float d = length(L), f = d/lampPos[i].w;
    c += lampCol[i]*(.45 + .55*max(0., dot(n, L/d)))*max(0., 1. - f*f*.25)/(1. + 6.*f*f);
  }
  return c;
}
vec3 toScreen(vec3 c){
  c = c/(1. + max(0., max(c.r, max(c.g, c.b)) - .7)*.55);
  return pow(clamp(c, 0., 1.), vec3(1./2.2));
}`;

export const BODY_VERT = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec4 c;
layout(location=3) in vec3 root; // 木の根元の位置と番号（木でなければ番号は −1）
uniform mat4 view;
uniform vec4 grow[24];           // 木ごとの大きさ（0 で消える）
uniform vec4 pose;               // 置く場所と大きさ
uniform vec4 spin;               // 向きの cos・sin、上へ行くほど横へ傾ける割合、上下の倍率
out vec3 at, nn;
out vec4 col;
void main(){
  int i = int(root.z);
  float g = i < 0 ? 1. : grow[i >> 2][i & 3];
  vec3 o = vec3(root.xy, 0.);
  mat3 r = mat3(spin.x, spin.y, 0., -spin.y, spin.x, 0., 0., 0., 1.);
  vec3 q = o + (p - o)*g;
  q = vec3(q.x + q.z*spin.z, q.y, q.z*spin.w);
  at = pose.xyz + r*q*pose.w;
  nn = r*n; col = c;
  gl_Position = view*vec4(at, 1.);
}`;
export const BODY_FRAG = `#version 300 es
precision highp float;
in vec3 at, nn;
in vec4 col;
uniform float bias, alpha;
out vec4 o;
${LIGHTING}
void main(){
  vec3 n = normalize(nn), a = pow(col.rgb, vec3(2.2));
  // 足元ほど暗くして、地面に置いた感じを出す
  float foot = .72 + .28*smoothstep(0., 10.*bias, at.z);
  o = vec4(toScreen(mix(a*light(at, n)*foot, a*1.15, col.a)), alpha);
}`;
export const SHADOW_FRAG = `#version 300 es
precision mediump float;
in vec3 at, nn;
in vec4 col;
void main(){ if(col.a > .9) discard; }`;

export const GROUND_VERT = `#version 300 es
layout(location=0) in vec2 p;
uniform mat4 view;
uniform vec4 area;
out vec2 at;
void main(){ at = mix(area.xy, area.zw, p); gl_Position = view*vec4(at, 0., 1.); }`;

/** 乱数となめらかな雑音 */
const NOISE = `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p + 17.17)); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3. - 2.*f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ return .5*noise(p) + .27*noise(p*2.03 + 7.1) + .15*noise(p*4.1 + 3.7) + .08*noise(p*8.3 + 1.3); }
vec3 hex(float r, float g, float b){ return pow(vec3(r, g, b)/255., vec3(2.2)); }
`;
const SCATTER = `
// 散らばった粒（落ち葉・小石・花）。e は 1 画素の幅、返す値は 覆い・色を選ぶ乱数・粒の中での高さ
vec3 scatter(vec2 p, float e, float r, float thin, float keep){
  vec2 c = floor(p);
  vec3 best = vec3(0.);
  for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++){
    vec2 g = c + vec2(x, y), h = hash2(g);
    if(hash(g + 5.5) > keep) continue;
    vec2 d = p - g - .2 - .6*h;
    float a = h.x*6.283;
    d = mat2(cos(a), -sin(a), sin(a), cos(a))*d;
    d.y /= thin;
    float z = r*(.7 + .6*h.y), q = length(d)/z, w = e/z;
    float k = 1. - smoothstep(1. - w, 1. + w, q);
    if(k > best.x) best = vec3(k, hash(g + 2.2), 1. - q);
  }
  return best;
}
`;
/**
 * 地面の動かない模様。場所・広さ・画面の大きさ・配色が変わったときだけ、画面と同じ大きさのテクスチャに描く。
 * 色は平方根で持つ。模様の細かさは図の上の大きさに合わせる（unit = 図の上の 12 px にあたる長さ [m]）
 */
export const BASE_FRAG = `#version 300 es
precision highp float;
in vec2 at;
uniform float unit;
uniform int kind;
uniform vec2 size;         // 場所の幅と奥行き
uniform vec3 waterSky;
layout(location=0) out vec4 base;   // 地面の色と、ぬれ具合（路地）か砂の広がりの乱れ
layout(location=1) out vec4 beach;  // 砂の色と、波打ちぎわの乱れ
${NOISE}${SCATTER}vec3 grass(vec2 q, float e){
  float a = fbm(q*.16), b = noise(q*vec2(5., 2.2)), c = noise(q*vec2(2.4, 1.1) + 9.);
  vec3 k = mix(hex(96., 124., 62.), hex(128., 146., 74.), smoothstep(.3, .7, a));
  k *= .82 + .22*b + .14*c;
  vec3 f = scatter(q*.55, e*.55, .11, .9, .16);
  k = mix(k, f.y > .5 ? hex(206., 196., 150.) : hex(192., 170., 92.), f.x*.85);
  return k;
}
vec3 woods(vec2 q, float e){
  float a = fbm(q*.13 + 3.), b = noise(q*3.7);
  vec3 moss = mix(hex(92., 112., 60.), hex(112., 128., 68.), b), soil = mix(hex(112., 92., 66.), hex(128., 106., 76.), b);
  vec3 k = mix(moss, soil, smoothstep(.44, .6, a));
  vec3 l = scatter(q*1.5, e*1.5, .27, .5, .5), l2 = scatter(q*1.1 + 31., e*1.1, .24, .55, .3);
  k = mix(k, mix(hex(142., 108., 62.), hex(158., 134., 80.), l.y), l.x*.6*smoothstep(.36, .56, a));
  k = mix(k, mix(hex(110., 128., 66.), hex(136., 148., 82.), l2.y), l2.x*.6);
  return k;
}
vec3 sand(vec2 q){
  float a = fbm(q*.2), r = sin(q.y*1.7 + 3.*fbm(q*.25) + q.x*.3)*.5 + .5;
  return mix(hex(188., 166., 124.), hex(204., 184., 142.), a)*(.95 + .05*r)*(.95 + .1*noise(q*7.));
}
vec3 planks(vec2 p, float w, float l, vec3 a, vec3 b){
  float row = floor(p.y/w), x = p.x/l + hash(vec2(row, 3.))*3.;
  vec2 id = vec2(floor(x), row), f = vec2(fract(x), fract(p.y/w));
  float g = noise(vec2(p.x*2.2, p.y*34.) + id*13.), g2 = noise(vec2(p.x*.9, p.y*9.) + id*7.);
  vec3 c = mix(a, b, hash(id))*(.86 + .16*g + .12*g2);
  vec2 e = min(f, 1. - f)*vec2(l, w), s = fwidth(p)*.9;
  return c*mix(.5, 1., smoothstep(0., .006 + s.y, e.y))*mix(.55, 1., smoothstep(0., .005 + s.x, e.x));
}
// 石畳。目地と石ごとの色
vec4 paving(vec2 p, vec2 s){
  float row = floor(p.y/s.y), x = p.x/s.x + (mod(row, 2.) < .5 ? 0. : .5) + .22*(hash(vec2(row, 1.)) - .5);
  vec2 id = vec2(floor(x), row), f = vec2(fract(x), fract(p.y/s.y)), e = min(f, 1. - f)*s;
  float m = smoothstep(.015, .045, min(e.x, e.y) + .012*(noise(p*9.) - .5));
  vec3 c = mix(hex(112., 112., 108.), hex(138., 134., 124.), hash(id))*(.86 + .2*fbm(p*3.));
  return vec4(mix(hex(64., 66., 62.), c, m), m);
}
void main(){
  vec2 q = at/unit;
  float e = max(fwidth(q.x), fwidth(q.y)), a = 0.;
  vec3 c;
  if(kind == 1) c = grass(q, e);
  else if(kind == 3) c = woods(q, e);
  else if(kind == 2){
    // 田んぼ: 25 m ごとの畦と、水の中の苗の列
    vec2 cell = vec2(50., 25.), g = abs(fract(at/cell + .5) - .5)*cell/unit;
    float dike = min(g.x, g.y) + .25*(noise(q*.8) - .5), rows = .62;
    vec2 r = vec2(q.x/.5, q.y/rows), f = fract(r) - .5, id = floor(r);
    vec3 w = mix(waterSky*.75, waterSky, fbm(q*vec2(.12, .3)));
    w *= .93 + .1*noise(q*vec2(.8, 3.));
    float tuft = (1. - smoothstep(.18, .36, abs(f.y + .12*(noise(q*2.6) - .5))))*(.55 + .45*(1. - smoothstep(.25, .5, abs(f.x))))*step(.95, min(g.x, g.y));
    c = mix(w, mix(hex(104., 140., 60.), hex(134., 164., 78.), hash(id)), tuft*.95);
    vec3 bank = grass(q, e)*.96;
    float mud = smoothstep(.72, .45, dike);
    c = mix(c, hex(104., 88., 64.), mud);
    c = mix(c, bank, smoothstep(.5, .3, dike));
  }else if(kind == 4){
    // 路地: 石畳と、建物に沿った溝
    float side = size.y*.5 - abs(at.y);
    vec4 s = paving(at, vec2(.95, .5));
    c = s.rgb*.86;
    float hole = smoothstep(.5, .57, fbm(at*vec2(.32, .6) + 4.) + .1*(1. - s.a));
    a = hole;
    c *= mix(.86, .5, hole);
    c = mix(c, waterSky*.55, hole*.55);
    float gut = 1. - smoothstep(.0, .03, abs(side - .28) - .12);
    c = mix(c, hex(58., 60., 58.)*(.7 + .5*step(.35, fract(at.x*3.2))), gut);
    if(side < 0.) c = hex(92., 84., 72.);
  }else if(kind == 5) c = planks(at, .16, 1.5, hex(158., 118., 78.), hex(178., 138., 94.));
  else if(kind == 6){
    vec2 t = at/1.5, f = fract(t), g = min(f, 1. - f)*1.5;
    float k = mod(floor(t.x) + floor(t.y), 2.);
    c = mix(hex(146., 136., 118.), hex(120., 110., 94.), k)*(.86 + .26*fbm(at*1.3 + k*9.));
    c *= mix(.62, 1., smoothstep(.0, .03 + fwidth(at.x), min(g.x, g.y)));
  }else c = hex(150., 152., 148.)*(.97 + .05*noise(q*5.));

  base = vec4(sqrt(c), kind == 4 ? a : fbm(q*.3));
  beach = vec4(sqrt(sand(q)), fbm(q*.16 + 2.));
}`;

/** 地面。動かない模様（BASE_FRAG）に、水・影・明かり・格子を重ねる */
export const GROUND_FRAG = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D base, beach;
uniform float bias, unit, gridStep, gridInk, time;
uniform int kind;
uniform vec2 size;         // 場所の幅と奥行き
uniform vec3 outside;      // 部屋の外の色
uniform vec4 streams[6];   // 小川: 音源の位置・中央への寄せ・曲がりの長さ
uniform int streamCount;
uniform vec3 shores[6];    // 波: 音源の位置・浅瀬の大きさ
uniform int shoreCount;
uniform vec3 rains[6];     // 雨: 音源の位置・届く広さ
uniform int rainCount;
uniform vec4 fan;          // 聞き手の位置・向き・半径
uniform vec3 waterSky;
out vec4 o;
${LIGHTING}
${NOISE}${SCATTER}float ripples(vec2 q, float t){
  float s = 0.;
  for(int k = 0; k < 2; k++){
    vec2 p = q*.42 + float(k)*4.7, g = floor(p), h = hash2(g + float(k)*9.), d = p - g - .25 - .5*h;
    float u = fract(t*.8 + h.x), r = u*.42, l = length(d);
    s += (1. - u)*(1. - smoothstep(.0, .045, abs(l - r)));
  }
  return s;
}
// 小川の中心線からの隔たり（scenery.ts の streamGap と同じ式）
float streamAt(vec2 p, vec4 s){
  float d = (p.y - s.y)/s.w;
  return (p.x - s.x - s.z*(1. - exp(-d*d*.35)) - .09*s.w*(sin(p.y/s.w*2.4) - sin(s.y/s.w*2.4)))/unit;
}
// 波打ちぎわからの隔たり。沖が正（scenery.ts の seaAt と同じ式）
const vec2 SEA = vec2(${SEA_X}, ${SEA_Y});
float seaAt(vec2 p, out float wide){
  float sum = 0.;
  for(int i = 0; i < shoreCount; i++){
    vec2 v = (p - shores[i].xy)/unit;
    float side = (v.x*SEA.y - v.y*SEA.x)*.45;
    sum += exp(clamp((dot(v, SEA) + 2. - sqrt(4. + side*side))/1.5, -60., 60.));
  }
  float s = 1.5*log(sum);
  wide = s; // 浅瀬を除いた隔たり
  for(int i = 0; i < shoreCount; i++){
    float k = shores[i].z, r = ${ISLET.toFixed(1)}*k,
      d = length((p - shores[i].xy)/unit + SEA*r) - r + (1. - k)*3.,
      h = max(0., 1.5 - abs(s - d))/1.5;
    s = min(s, d) - h*h*.375;
  }
  return s;
}
void main(){
  bool room = kind == 5 || kind == 6;
  vec2 w1 = fwidth(at); // 1 画素の幅 [m]
  if(room && (abs(at.x) > size.x*.5 || abs(at.y) > size.y*.5)){
    o = vec4(outside, 1.);
    return;
  }
  vec2 q = at/unit;
  float e = max(w1.x, w1.y)/unit;
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 ground = texelFetch(base, px, 0);
  vec3 c = ground.rgb*ground.rgb, n = vec3(0., 0., 1.);
  float wet = kind == 4 ? ground.a : 0.;

  // 砂浜: 波の音源を岸が通る
  float s = -1e5, wide = s;
  if(shoreCount > 0){
    s = seaAt(at, wide);
    // 岸は波の音源の少し手前。寄せた先を時間で前後させる
    vec4 dune = texelFetch(beach, px, 0);
    float shift = 1.6 + 1.5*(dune.a - .5) + .45*sin(time*.9 + q.x*.1);
    s += shift;
    wide += shift;
    vec3 b = dune.rgb*dune.rgb;
    float dry = smoothstep(kind == 1 ? -30. : -9., kind == 1 ? -22. : -6., s + 5.*(ground.a - .5));
    c = mix(c, b, dry);
    c = mix(c, b*vec3(.66, .63, .6), smoothstep(-4.2, -1.2, s)*dry);
  }
  // 小川
  for(int i = 0; i < streamCount; i++){
    float along = at.y, d = streamAt(at, streams[i]);
    if(abs(d) > 3.) continue;
    float a = abs(d) + .5*(noise(q*.7) - .5);
    float reach = length(at - streams[i].xy)/unit;
    vec3 st = scatter(q*1.25, e*1.25, .5, .8, .95);
    vec3 stone = mix(hex(112., 112., 102.), hex(152., 148., 134.), st.y)*(.62 + .5*st.x*(.5 + st.z));
    c = mix(c, stone, smoothstep(2.7, 2.35, a));
    float w = smoothstep(1.75, 1.6, a);
    if(w <= 0.) continue;
    float flow = noise(vec2(d*2.4 + .6*sin(along/unit*.5), along/unit*.42 + time*1.7)), fine = noise(vec2(d*5., along/unit*1.1 + time*2.6));
    vec3 wa = mix(hex(108., 146., 138.), hex(52., 104., 116.), smoothstep(1.6, .3, a));
    wa *= .82 + .32*flow;
    float foam = smoothstep(.66, .82, fine*.55 + flow*.5) *.5 + smoothstep(3.6, .6, reach)*smoothstep(.42, .7, fine*.6 + flow*.45);
    wa = mix(wa, hex(214., 224., 218.), clamp(foam, 0., .85));
    c = mix(c, wa, w);
  }
  // 海
  if(shoreCount > 0 && s > -.12){
    float w = smoothstep(-.12, .12, s);
    // 浅瀬のまわりは、すぐに深くする
    float near = min(wide, s*2.4);
    vec3 sea = mix(hex(122., 168., 164.), hex(70., 132., 146.), smoothstep(0., 7., near));
    sea = mix(sea, hex(42., 94., 120.), smoothstep(6., 24., near))*mix(vec3(1.), waterSky*2.2, .35);
    sea *= .9 + .2*noise(vec2(wide*1.6 - time*.8, dot(q, vec2(.35, -.35))));
    float edge = 1. - smoothstep(.0, .55 + .5*noise(q*1.3), abs(s - .35));
    float crest = 0.;
    for(int k = 1; k < 4; k++){
      float at0 = float(k)*4.6 + 1.2*sin(float(k)*2. + q.x*.13 - q.y*.09) - .5*sin(time*.7 + float(k)), g = wide - at0;
      crest += (smoothstep(-.42, -.05, g) - smoothstep(.0, .3 + .7*noise(q*1.1 + float(k)*5.), g))*smoothstep(.36, .56, noise(q*.21 + float(k)*7.));
    }
    // 音源の所は白波を濃くする
    float surf = 0.;
    for(int i = 0; i < shoreCount; i++){
      vec2 v = (at - shores[i].xy)/unit, z = vec2(dot(v, vec2(SEA.y, -SEA.x)), dot(v, SEA));
      if(length(z/vec2(3.6, 1.5)) > 1.) continue;
      surf = max(surf, smoothstep(1., .55, length(z/vec2(3.6, 1.5)))*smoothstep(.3, .62, noise(vec2(z.x*1.1, z.y*2.6 + time*1.4)) + .3*noise(z*4.)));
    }
    sea = mix(sea, hex(214., 224., 218.), clamp(max(max(edge, crest*.75*smoothstep(1.5, 5., s)), surf), 0., 1.)*.9);
    c = mix(c, sea, w);
  }
  // 雨の当たる所: 水たまりと波紋
  for(int i = 0; i < rainCount; i++){
    float r = length(at - rains[i].xy)/rains[i].z;
    if(r > 1.) continue;
    float pool = smoothstep(.52, .44, length((at - rains[i].xy)/unit)/6.5 + .22*(fbm(q*.42) - .5));
    c = mix(c, waterSky*.62, pool*.72);
    wet = max(wet, pool);
    c = mix(c, hex(206., 218., 222.), clamp(ripples(q, time), 0., 1.)*(1. - smoothstep(.55, 1., r))*(.16 + .5*wet));
  }
  if(gridInk > 0.){
    vec2 g = abs(fract(at/gridStep + .5) - .5)*gridStep, w = w1;
    float l = max(1. - smoothstep(w.x*.4, w.x*1.1, g.x), 1. - smoothstep(w.y*.4, w.y*1.1, g.y));
    c = mix(c, vec3(gridInk > 1.5 ? 1. : .015), l*fract(gridInk));
  }
  // 向いている方の扇形
  vec2 f = at - fan.xy;
  float ang = abs(mod(atan(f.x, f.y) - fan.z + 3.14159, 6.28318) - 3.14159), r = length(f);
  float wedge = (1. - smoothstep(.5236 - .02, .5236 + .02, ang))*(1. - smoothstep(fan.w*.35, fan.w, r));
  vec3 lit = c*light(vec3(at, 0.), n);
  lit = mix(lit, lit*1.75 + .07, wedge*.8);
  if(room){
    // 壁ぎわを少し暗くする
    float side = min(size.x*.5 - abs(at.x), size.y*.5 - abs(at.y));
    lit *= .78 + .22*smoothstep(0., unit*4., side);
  }
  o = vec4(toScreen(lit), 1.);
}`;
