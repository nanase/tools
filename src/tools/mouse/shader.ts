/** 立体図のシェーダ。塗り方（uKind）の番号は painter.ts の KIND、面の番号（uMat）は surface.ts の MATS の順と同じ */

export const VERT = `#version 300 es
in vec3 pos, nor;
uniform mat4 uModel, uView, uSunView;
out vec3 vPos, vNor, vLocal;
out vec4 vSun;
void main() {
  vec4 p = uModel * vec4(pos, 1);
  vLocal = pos;
  vPos = p.xyz;
  vNor = mat3(uModel) * nor;
  vSun = uSunView * p;
  gl_Position = uView * p;
}`;

export const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos, vNor, vLocal;
in vec4 vSun;
out vec4 color;
uniform vec3 uColor, uEye, uSun;
uniform float uMetal, uRough, uAlpha, uCut;
uniform int uKind, uMat;
/* 面の範囲（中心と半分の大きさ） */
uniform vec4 uPad;
/* センサの真下の位置と、もれる赤い光の強さ */
uniform vec2 uGlow;
uniform float uRed;
/* 動かせる範囲の点線の濃さと、端に着いた合図 */
uniform float uLine, uHit;
/* 映り込みの上に机を重ねているか */
uniform bool uMirror;
uniform sampler2D uPic, uTrail;
uniform sampler2DShadow uShadow;

const int SHELL = 1, SCREEN = 2, LIGHT = 3, DESK = 4, BOARD = 5, BALL = 6;
const int PAPER = 1, CLOTH = 2, GLASS = 3, MIRROR = 4;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float fractal(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 4; i++) {
    s += a * noise(p);
    p = p * 2.03 + 7.1;
    a *= .5;
  }
  return s;
}
/* 部屋の映り込み。k が大きいほどぼける */
vec3 room(vec3 r, float k) {
  float a = smoothstep(-k, k, .3 - abs(r.y - .78)) * smoothstep(-k * 2., k * 2., .55 - abs(r.x + .25));
  float b = smoothstep(-k, k, .12 - abs(r.y - .3)) * smoothstep(-k * 2., k * 2., .3 - abs(r.x - .7));
  return mix(vec3(.10, .10, .11), vec3(.42, .45, .5), smoothstep(-.5, 1., r.y)) + vec3(1., .97, .92) * a * 1.7 +
    vec3(.7, .82, 1.) * b * .7;
}
float sunlight() {
  vec3 s = vSun.xyz / vSun.w * .5 + .5;
  if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1.) return 1.;
  s.z -= .0012;
  float k = 0., w = 1.6 / 2048.;
  for (int j = -2; j <= 2; j++)
    for (int i = -2; i <= 2; i++) k += texture(uShadow, vec3(s.xy + vec2(float(i), float(j)) * w, s.z));
  return k / 25.;
}
vec3 wood(vec2 p) {
  float row = floor(p.y / 92.), x = p.x + row * 311.;
  vec2 q = vec2(x * .010, p.y * .085 + row * 9.);
  q.y += .9 * fractal(vec2(x * .006, p.y * .02 + row * 5.));
  float g = fractal(q * vec2(1., 2.4)), r = .5 + .5 * sin((q.y * 3.2 + g * 3.4) * 2.2),
    f = noise(vec2(x * .06, p.y * 3.4)) * .55 + noise(vec2(x * .13, p.y * 7.)) * .45;
  vec3 c = mix(vec3(.20, .105, .055), vec3(.44, .265, .15), r * .55 + g * .45);
  c *= .72 + .42 * f;
  c *= .9 + .2 * hash(vec2(row, 3.));
  float e = abs(fract(p.y / 92.) - .5) * 92.;
  return c * (1. - .6 * smoothstep(45.2, 45.8, e));
}

void main() {
  if (vLocal.x > uCut) discard;
  vec3 v = normalize(uEye - vPos), n = normalize(vNor), c = uColor;
  float metal = uMetal, rough = uRough;
  if (uKind == LIGHT) {
    color = vec4(c * uAlpha, 0.);
    return;
  }
  if (uKind == SCREEN) {
    vec3 t = pow(texture(uPic, vec2(vLocal.x, 1. - vLocal.y)).rgb, vec3(2.2));
    color = vec4(pow(t * 1.02 + room(reflect(-v, n), .3) * .012, vec3(.4545)), 1);
    return;
  }
  if (!gl_FrontFacing) {
    /* 切り口から見える内側は、陰を付けずに明るく塗る */
    if (uCut < 900.) {
      color = vec4(pow(mix(c, vec3(.75), .35) * (.55 + .2 * n.y * n.y), vec3(.4545)), uAlpha);
      return;
    }
    n = -n;
  }

  bool pad = false;
  float rim = 0., trail = 0., dash = 0.;
  if (uKind == DESK) {
    vec2 w = vPos.xz, from = abs(w - uPad.xy), d = from - uPad.zw + 7.;
    float e = length(max(d, 0.)) - 7.;
    c = wood(w);
    rough = .42;
    pad = e < 0.;
    if (pad && uMat == PAPER) {
      c = vec3(.66, .65, .62) * (.965 + .05 * noise(w * 2.2) + .03 * noise(w * .35));
      rough = .95;
    } else if (pad && uMat == CLOTH) {
      vec2 t = w * 1.6;
      float weave = .5 + .5 * sin(t.x * 3.14) * sin(t.y * 3.14);
      c = vec3(.045, .07, .095) * (.75 + .5 * weave) * (.9 + .2 * noise(w * .9));
      rough = 1.;
      if (e > -2.4) c *= .6 + .5 * step(.5, fract((w.x + w.y) * .35));
    } else if (pad && uMat == GLASS) {
      c = mix(c, vec3(.55, .66, .63), .16);
      rough = .02;
    } else if (pad && uMat == MIRROR) {
      c = vec3(.62, .66, .68);
      metal = 1.;
      rough = 0.;
    } else if (!pad && uMat > 0) c *= mix(.62, 1., smoothstep(0., 5., e));
    /* マウスを動かせる範囲の点線 */
    if (uLine > 0.) {
      vec2 q = from - uPad.zw + 16.;
      float g = abs(length(max(q, 0.)) + min(max(q.x, q.y), 0.) - 10.), s = q.x > q.y ? w.y : w.x,
        thick = mix(.75, 1.5, uHit),
        gaps = max(uHit, smoothstep(0., .06, abs(fract(s / 11.) - .5) - .19));
      dash = uLine * (1. - smoothstep(thick, thick + .5, g)) * mix(gaps, 1., step(0., min(q.x, q.y)));
    }
    if (pad) {
      vec4 t = texture(uTrail, (w - uPad.xy) / uPad.zw * .5 + .5);
      rim = t.r * t.a;
      trail = t.g * t.a;
    }
  }
  if (uKind == SHELL && n.y > -.4) {
    /* 左右のボタンの溝と、ホイールの穴 */
    float z = vLocal.z, s = min(abs(vLocal.x), 20.), seam = 8.5 + .0016 * z * z,
      g = z < -6. && vLocal.y > 7. ? 1. - smoothstep(.25, .6, s) : 0.;
    if (vLocal.y > 7.) g = max(g, 1. - smoothstep(.25, .6, abs(z + 6. + vLocal.x * vLocal.x * .006)));
    g = max(g, 1. - smoothstep(.2, .45, abs(vLocal.y - seam)));
    if (vLocal.y > 12. && length(vec2(max(abs(vLocal.x) - 2.6, 0.), max(abs(z + 30.) - 9., 0.))) < 2.2) discard;
    if (vLocal.y < seam) {
      c *= .34;
      rough = .7;
    }
    c *= 1. - .86 * g;
    rough = mix(rough, 1., g);
    c *= .97 + .06 * noise(vLocal.xz * 9.);
  }
  if (uKind == BALL) {
    /* 回転が分かるように、ボールに線を付ける */
    vec3 u = abs(normalize(vLocal));
    float g = min(min(min(u.x, u.y), u.z), min(abs(u.x - u.y), min(abs(u.y - u.z), abs(u.x - u.z))));
    c = mix(vec3(.42, .43, .42), c, smoothstep(.02, .035, g));
  }
  if (uKind == BOARD) {
    vec2 q = fract(vLocal.xz / 4.) - .5;
    c = mix(c, c * 1.6, smoothstep(.08, .04, abs(q.y + (q.x > 0. ? q.x * .5 : 0.))) * .6);
    c = mix(c, vec3(.7, .6, .3), smoothstep(.13, .1, length(fract(vLocal.xz / 8.) - .5)));
  }

  vec3 L = normalize(uSun), H = normalize(L + v), r = reflect(-v, n), f0 = mix(vec3(.04), c, metal);
  float nl = max(dot(n, L), 0.), nh = max(dot(n, H), 0.), fres = pow(1. - max(dot(n, v), 0.), 5.), lit = sunlight();
  vec3 q = c * (1. - metal) *
    (nl * lit * vec3(1.75, 1.66, 1.52) +
      mix(vec3(.10, .095, .09), vec3(.42, .46, .52), n.y * .5 + .5) * mix(.62, 1., lit));
  q += room(r, mix(.05, .8, rough)) * (f0 + (1. - f0) * fres * (1. - rough)) * mix(1., .3, rough) * mix(.55, 1., lit) +
    f0 * pow(nh, mix(260., 12., rough)) * (1. - rough) * 2. * lit;
  float alpha = uAlpha;
  if (uKind == DESK) {
    float d = length(vPos.xz - uGlow);
    q += vec3(1., .05, .02) * uRed * (exp(-d * d / 90.) * 1.6 + exp(-d * .045) * .12) *
      (uMat >= GLASS && pad ? .25 : 1.) * (.35 + dot(c, vec3(.33)));
    q = mix(mix(q, vec3(.012, .013, .016), rim * .92), vec3(1.12, .74, .03), trail);
    if (uMat == GLASS && pad) q += vec3(.02, .03, .03);
    bool pale = uMat == PAPER || uMat == MIRROR;
    q = mix(q, pale ? vec3(.05, .07, .09) : vec3(1.1, 1.08, 1.), dash * .92);
    if (uMirror && pad) alpha = max(max(rim, dash * .9), uMat == MIRROR ? .12 : mix(.80, .25, fres));
  } else if (alpha < 1.) alpha = clamp(alpha + fres * .5 + .4 * pow(nh, 60.), 0., 1.);
  q = q / (1. + .18 * q);
  color = vec4(pow(q, vec3(.4545)), alpha);
}`;

export const SHADOW_VERT = `#version 300 es
in vec3 pos;
uniform mat4 uModel, uSunView;
out float vX;
void main() {
  vX = pos.x;
  gl_Position = uSunView * uModel * vec4(pos, 1);
}`;
export const SHADOW_FRAG = `#version 300 es
precision mediump float;
in float vX;
uniform float uCut;
void main() {
  if (vX > uCut) discard;
}`;
