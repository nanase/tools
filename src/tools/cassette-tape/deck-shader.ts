/** 立体の図のシェーダ。uKind は面の模様: 1 巻いたテープ、2 筋目の付いた金属の板、3 樹脂、4 フェルト */
export const VERT = `#version 300 es
in vec3 aPos; in vec3 aNormal;
uniform mat4 uView, uPlace, uLight;
out vec3 vPos, vNormal, vLocal; out vec4 vShadow;
void main() {
  vec4 w = uPlace * vec4(aPos, 1.);
  vPos = w.xyz; vLocal = aPos; vNormal = mat3(uPlace) * aNormal; vShadow = uLight * w;
  gl_Position = uView * w;
}`;
export const FRAG = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vPos, vNormal, vLocal; in vec4 vShadow; out vec4 color;
uniform vec3 uEye, uColor, uSun; uniform float uMetal, uGloss, uGlow; uniform int uKind;
uniform sampler2DShadow uShadow;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float lit() {
  vec3 s = vShadow.xyz / vShadow.w * .5 + .5; float a = 0.;
  for (int i = 0; i < 25; i++) a += texture(uShadow, vec3(s.xy + (vec2(i % 5, i / 5) - 2.) * .0008, s.z - .0012));
  return a / 25.;
}
vec3 room(vec3 r) {
  vec3 c = mix(vec3(.05, .055, .06), vec3(.34, .36, .39), smoothstep(-.3, 1., r.y));
  c += vec3(1.1, 1.06, 1.) * smoothstep(.72, .95, dot(r, normalize(vec3(-.45, .8, -.35))));
  c += vec3(.5, .56, .64) * smoothstep(.84, .96, dot(r, normalize(vec3(.8, .5, .2))));
  c += vec3(.35) * smoothstep(.22, .0, abs(r.y - .25)) * smoothstep(-.1, .6, -r.z);
  return c;
}
float sheen(vec3 t, vec3 v, float k) {
  float a = dot(normalize(vec3(-.45, .8, -.5)) + v, t), b = dot(normalize(vec3(.8, .55, .3)) + v, t);
  return exp(-a * a * k) + exp(-b * b * k * 1.6) * .55;
}
vec3 tone(vec3 c) { c = c / (1. + .22 * c); return pow(c, vec3(1. / 2.2)); }
void main() {
  vec3 n = normalize(vNormal), v = normalize(uEye - vPos);
  if (dot(n, v) < 0.) n = -n;
  vec3 r = reflect(-v, n), base = uColor; float s = lit(), front = max(0., dot(n, uSun)), gloss = uGloss, metal = uMetal; vec3 add = vec3(0.);
  if (uKind == 1 && n.y > .5) {
    /* 巻いたテープ。細い円の重なり */
    float q = length(vLocal.xz); vec2 l = vLocal.xz / q; vec3 T = vec3(-l.y, 0., l.x);
    float ln = noise(vec2(q * 9., 1.)) * .6 + noise(vec2(q * 31., 5.)) * .4;
    base *= .72 + .5 * ln; add = vec3(.30, .25, .22) * sheen(T, v, 14.) * (.6 + .7 * ln);
  } else if (uKind == 2) {
    /* 筋目の付いた金属の板 */
    float b = noise(vec2(vPos.x * .12, vPos.z * 9.)) * .6 + noise(vec2(vPos.x * .3, vPos.z * 31.)) * .4;
    base *= .8 + .4 * b; if (n.y > .5) add = base * sheen(vec3(1., 0., 0.), v, 3.5) * (.5 + .7 * b) * 1.1; r = normalize(r + vec3(0., 0., (b - .5) * .2)); gloss *= .4; metal *= .5;
  } else if (uKind == 3) {
    /* 樹脂の細かなざらつき */
    base *= .94 + .12 * noise(vPos.xz * 14.);
  } else if (uKind == 4) base *= .72 + .5 * noise(vPos.xy * vec2(9., 9.) + vPos.z * 7.);
  float up = smoothstep(-1., 7., vPos.y);
  vec3 f0 = mix(vec3(.04), base, metal), f = f0 + (1. - f0) * pow(1. - max(0., dot(n, v)), 5.) * gloss,
    c = base * (1. - metal * .85) * ((.36 + .26 * n.y) * (.62 + .38 * up) * vec3(.74, .78, .84) + front * s * vec3(1.42, 1.34, 1.22));
  c += f * room(r) * mix(.6 * gloss, .95, metal) * (.45 + .55 * s);
  c += f * pow(max(0., dot(n, normalize(uSun + v))), mix(16., 110., gloss)) * s * 1.6 * gloss;
  c += add * (.4 + .6 * s);
  c = mix(c, vec3(1., .72, .15), uGlow * (.16 + .6 * pow(1. - max(0., dot(n, v)), 2.)));
  if (uKind == 2 && vPos.y < -1.) c *= smoothstep(190., 40., length(vPos.xz - vec2(0., 12.))) * .85 + .15;
  color = vec4(tone(c), 1.);
}`;
/** 影を作るためのシェーダ */
export const SHADOW_VERT = `#version 300 es
in vec3 aPos; uniform mat4 uLight, uPlace; void main() { gl_Position = uLight * uPlace * vec4(aPos, 1.); }`;
export const SHADOW_FRAG = `#version 300 es
precision mediump float; void main() {}`;
