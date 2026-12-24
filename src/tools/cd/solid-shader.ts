/** 部品の立体を描くシェーダ */

export const VERT = `#version 300 es
in vec3 aPos;
in vec3 aNormal;
uniform mat4 uView, uPlace, uShadowView;
out vec3 vPos, vNormal, vLocal;
out vec4 vShadow;
void main() {
  vec4 w = uPlace * vec4(aPos, 1.);
  vPos = w.xyz;
  vLocal = aPos;
  vNormal = mat3(uPlace) * aNormal;
  vShadow = uShadowView * w;
  gl_Position = uView * w;
}`;

/** 材質の種類（uKind） */
export const KIND = { part: 0, disc: 1, beam: 2 } as const;

export const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos, vNormal, vLocal;
in vec4 vShadow;
out vec4 color;
uniform vec3 uEye, uColor, uSun;
uniform float uMetal, uGloss, uAlpha, uCut;
uniform int uKind;
uniform sampler2DShadow uShadow;
uniform sampler2D uLabel;

/* 波長 [nm] の色（CIE 1931 の等色関数の近似） */
vec3 hue(float l) {
  float x = 1.056 * exp(-.5 * pow((l - 599.8) / (l < 599.8 ? 37.9 : 31.), 2.))
          + .362 * exp(-.5 * pow((l - 442.) / (l < 442. ? 16. : 26.7), 2.)),
        y = .821 * exp(-.5 * pow((l - 568.8) / (l < 568.8 ? 46.9 : 40.5), 2.))
          + .286 * exp(-.5 * pow((l - 530.9) / (l < 530.9 ? 16.3 : 31.1), 2.)),
        z = 1.217 * exp(-.5 * pow((l - 437.) / (l < 437. ? 11.8 : 36.), 2.))
          + .681 * exp(-.5 * pow((l - 459.) / (l < 459. ? 26. : 13.8), 2.));
  return max(vec3(0.), vec3(3.2406 * x - 1.5372 * y - .4986 * z,
                            -.9689 * x + 1.8758 * y + .0415 * z,
                            .0557 * x - .204 * y + 1.057 * z));
}
/* 1.6 µm おきのトラックで回折した光の色。r は半径の向き、t は回る向き、h は明かりの向きと目の向きの和 */
vec3 rainbow(vec3 r, vec3 t, vec3 h) {
  float u = abs(dot(h, r)) * 1600., w = dot(h, t);
  vec3 c = vec3(0.);
  for (int m = 1; m <= 3; m++) {
    float nm = u / float(m);
    if (nm > 380. && nm < 720.) c += hue(nm) / float(m);
  }
  return c * exp(-w * w * 115.);
}
/* 部屋の明かり。xyz は位置 [mm]、w は強さ */
const vec4 LAMPS[5] = vec4[5](
  vec4(-170., 210., -120., 1.2), vec4(190., 190., 70., .9), vec4(-40., 240., 210., .9),
  vec4(-230., 150., 60., 1.), vec4(60., 170., -230., 1.));

float lit() {
  vec3 s = vShadow.xyz / vShadow.w * .5 + .5;
  float a = 0.;
  for (int i = 0; i < 9; i++) a += texture(uShadow, vec3(s.xy + (vec2(i % 3, i / 3) - 1.) * .0011, s.z - .0016));
  return a / 9.;
}
/* 面に映る部屋 */
vec3 room(vec3 r) {
  vec3 c = mix(vec3(.035, .04, .05), vec3(.30, .33, .38), smoothstep(-.3, 1., r.y));
  c += vec3(.95, .93, .88) * smoothstep(.80, .93, dot(r, normalize(vec3(-.45, .8, .35))));
  c += vec3(.42, .48, .58) * smoothstep(.86, .95, dot(r, normalize(vec3(.8, .42, .45))));
  c += vec3(.30) * smoothstep(.25, .0, abs(r.y - .25)) * smoothstep(-.1, .6, -r.z);
  return c;
}
/* 細かい円の並びは、光を半径の向きへ長く広げて返す */
float sheen(vec3 t, vec3 v) {
  float a = dot(normalize(vec3(-.5, .8, -.32)) + v, t),
        b = dot(normalize(vec3(.72, .55, .42)) + v, t),
        c = dot(normalize(vec3(-.35, .6, .72)) + v, t);
  return exp(-a * a * 26.) * 1.1 + exp(-b * b * 60.) * .7 + exp(-c * c * 60.) * .6;
}
vec3 tone(vec3 c, float k) { return pow(c / (1. + k * c), vec3(1. / 2.2)); }

vec3 disc(vec3 n, vec3 v, vec3 r) {
  float q = length(vPos.xz);
  vec3 R = vec3(vPos.x / q, 0., vPos.z / q), T = vec3(-R.z, 0., R.x);
  /* 記録した所は鏡になり、内側と外のふちは透明な樹脂 */
  float rec = smoothstep(22.4, 22.9, q) * (1. - smoothstep(58.4, 58.9, q));
  vec3 c = mix(vec3(.10, .115, .13) + room(r) * .12,
               vec3(.045, .048, .054) + room(r) * .5 + vec3(.52, .54, .57) * sheen(T, v) + vec3(.05) * step(24.9, q),
               rec);
  vec3 b = vec3(0.);
  for (int i = 0; i < 5; i++) b += rainbow(R, T, normalize(LAMPS[i].xyz - vPos) + v) * LAMPS[i].w;
  c += b * rec * .6;
  vec4 print = texture(uLabel, vLocal.xz / 122. + .5);
  c = mix(c, print.rgb * (.35 + .5 * max(0., dot(n, uSun))), print.a * .9 * step(0., n.y));
  return c + vec3(.18) * exp(-pow((q - 17.6) / .3, 2.));
}
void main() {
  vec3 n = normalize(vNormal), v = normalize(uEye - vPos);
  if (uKind == ${KIND.beam}) {
    color = vec4(uColor * pow(abs(dot(n, v)), 1.5) * uAlpha, 0.);
    return;
  }
  if (dot(n, v) < 0.) n = -n;
  vec3 r = reflect(-v, n);
  if (uKind == ${KIND.disc}) {
    float a = atan(vPos.z, vPos.x);
    if (uCut > 0. && a > .004 && a < uCut) discard;
    color = vec4(tone(disc(n, v, r), .2), 1.);
    return;
  }
  float s = lit(), front = max(0., dot(n, uSun)), low = smoothstep(-27., -8., vPos.y),
        soft = (.42 + .24 * n.y) * (.55 + .45 * low);
  vec3 f0 = mix(vec3(.04), uColor, uMetal),
       f = f0 + (1. - f0) * pow(1. - max(0., dot(n, v)), 5.) * uGloss,
       c = uColor * (1. - uMetal * .82) * (soft * vec3(.62, .68, .76) + front * s * vec3(1.25, 1.18, 1.06));
  c += f * room(r) * mix(.55 * uGloss, .95, uMetal) * (.45 + .55 * s) * (.6 + .4 * low);
  c += f * pow(max(0., dot(n, normalize(uSun + v))), mix(18., 90., uGloss)) * s * 1.6 * uGloss;
  color = vec4(tone(c, .22), 1.);
}`;

/** 影の深さだけを描く */
export const SHADOW_VERT = `#version 300 es
in vec3 aPos;
uniform mat4 uShadowView, uPlace;
void main() { gl_Position = uShadowView * uPlace * vec4(aPos, 1.); }`;
export const SHADOW_FRAG = `#version 300 es
precision mediump float;
void main() {}`;
