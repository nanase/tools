/** 立体図を描く（WebGL2）。影を落とす太陽 1 つと、空と地面からの光。地面の絵（路面・目盛り）は塗る式の中で作る */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { type Geo, type RGB, STRIDE, type V3 } from '@lib/street/car-geo';
import type { Cam } from './camera';

export type Mat = Float32Array<ArrayBuffer>;
export const mul = (a: Mat, b: Mat): Mat => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
/** 位置と、z 軸まわりの向き・y 軸まわりの回転（車輪の回転や、車体の前後の傾き） */
export function place(x: number, y: number, z: number, yaw = 0, roll = 0): Mat {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  return new Float32Array([c * cr, s * cr, -sr, 0, -s, c, 0, 0, c * sr, s * sr, cr, 0, x, y, z, 1]);
}
/** 記録 a・b の間を f で補った、位置と向き（w, x, y, z）。o は 7 つずつ並んだ値の始まり、y は横にずらす量 */
export function posed(a: ArrayLike<number>, b: ArrayLike<number>, f: number, o: number, y: number): Mat {
  const v = [0, 1, 2, 3, 4, 5, 6].map((i) => a[o + i]),
    s = [3, 4, 5, 6].reduce((n, i) => n + a[o + i] * b[o + i], 0) < 0 ? -1 : 1;
  for (let i = 0; i < 7; i++) v[i] += (b[o + i] * (i < 3 ? 1 : s) - v[i]) * f;
  const l = Math.hypot(v[3], v[4], v[5], v[6]),
    [w, i, j, k] = [v[3] / l, v[4] / l, v[5] / l, v[6] / l];
  return new Float32Array([
    1 - 2 * (j * j + k * k),
    2 * (i * j + w * k),
    2 * (i * k - w * j),
    0,
    2 * (i * j - w * k),
    1 - 2 * (i * i + k * k),
    2 * (j * k + w * i),
    0,
    2 * (i * k + w * j),
    2 * (j * k - w * i),
    1 - 2 * (i * i + j * j),
    0,
    v[0],
    v[1] + y,
    v[2],
    1,
  ]);
}
export interface Item {
  m: Part;
  at: Mat;
  /** 全体に掛ける色と、光って見せる強さ */
  tint?: RGB;
  glow?: number;
  alpha?: number;
  /** 影を落とさない */
  flat?: boolean;
}
export interface Part {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
}
export interface Look {
  sky: RGB;
  /** 上からの光・下からの光・太陽 */
  up: RGB;
  down: RGB;
  sun: RGB;
  dir: V3;
  fog: readonly [number, number];
  road: number;
  dark: number;
  /** 影を写す範囲 */
  span: number;
}
const VERT = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 c; layout(location=3) in float g;
uniform mat4 vp, m, sh; out vec3 P,N,C,S; out float M;
void main(){ vec4 w=m*vec4(p,1.); P=w.xyz; N=mat3(m)*n; C=c; M=g; vec4 s=sh*w; S=s.xyz*.5+.5; gl_Position=vp*w; }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 P,N,C,S; in float M; out vec4 o;
uniform vec3 eye,sky,up,down,sun,dir,tint,focus; uniform vec2 fog; uniform float glow,alpha,road,dark; uniform sampler2DShadow shadow;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return .5*vn(p)+.25*vn(p*2.1+7.)+.125*vn(p*4.3+3.)+.0625*vn(p*8.7); }
vec3 env(vec3 r){ float t=r.z*.5+.5; vec3 c=mix(down*.8,up*1.15,smoothstep(.35,.62,t)); return c+sun*.5*smoothstep(.86,.98,dot(r,dir)); }
// 石。xy は高さの傾き、z は明るさ、w は縁からの距離
vec4 stone(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; vec2 q=vec2(0); float id=0.;
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y); float k=h2(i+g); vec2 r=g+vec2(k,h2(i+g+17.))*.8+.1-f; float d=dot(r,r); if(d<a){b=a;a=d;q=r;id=k;}else if(d<b)b=d; }
  return vec4(-q,id,sqrt(b)-sqrt(a)); }
void main(){
  vec3 n=normalize(N), v=normalize(eye-P); if(dot(n,v)<0.)n=-n; float g=M; vec3 c=C*tint; float spec=0.,refl=0.;
  float far=length(P.xy-focus.xy);
  if(M>9.5){
    vec2 q=P.xy; g=.05; float fine=1.-smoothstep(12.,40.,far);
    float n1=fbm(q*.35), n2=fbm(q*6.);
    if(M>10.5){ c=mix(C,C*.84,smoothstep(.35,.65,fbm(q*.12+3.))); c*=.95+.1*n2*fine; if(road>2.5) c=mix(vec3(.86,.89,.92),vec3(.77,.81,.87),n1)*(dark>.5?.5:1.); }
    else if(road<.5){ c=vec3(.50,.515,.53); c*=.93+.1*n1+fine*(.16*(vn(q*38.)-.5)+.1*(n2-.5)); }
    else if(road<1.5){ c=vec3(.30,.325,.35); c*=.9+.14*n1+fine*.12*(vn(q*38.)-.5); float pud=smoothstep(.4,.66,fbm(q*vec2(.22,.6)+9.)); g=.1; refl=.16+.34*pud; c=mix(c,c*.85,pud); n=normalize(n+vec3(vn(q*9.)-.5,vn(q*9.+4.)-.5,0.)*.05*(1.-pud*.7)); }
    else if(road<2.5){ vec4 st=stone(q*8.); vec4 s2=stone(q*19.+3.); vec3 a=mix(vec3(.56,.53,.48),vec3(.74,.71,.66),st.z); c=mix(vec3(.62,.59,.54),a*smoothstep(0.,.16,st.w)*.45+a*.55,fine); c*=.94+.12*n1+fine*.2*(s2.z-.5); n=normalize(n+vec3(st.xy,0.)*.9*fine); }
    else if(road<3.5){ c=mix(vec3(.83,.86,.895),vec3(.73,.78,.83),n1*1.1); c*=.98+.05*(n2-.4)*fine; n=normalize(n+vec3(fbm(q*2.)-.45,fbm(q*2.+8.)-.45,0.)*.22*fine); g=.12; }
    else { c=mix(vec3(.66,.77,.85),vec3(.80,.87,.92),smoothstep(.2,.7,n1)); float cr=smoothstep(.035,.0,abs(fbm(q*.9)-.47))*.5+smoothstep(.02,.0,abs(fbm(q*2.3+5.)-.5))*.3*fine; c=mix(c,vec3(.93,.96,.98),cr); g=.5; refl=.42; }
    if(dark>.5) c*=M>10.5?1.:road>2.5&&road<3.5?.8:.62;
  }
  float nl=max(0.,dot(n,dir)), sh=1.;
  if(all(greaterThan(S,vec3(0.)))&&all(lessThan(S,vec3(1.)))){ sh=0.; vec2 px=1./vec2(textureSize(shadow,0)); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++) sh+=texture(shadow,vec3(S.xy+vec2(x,y)*px*1.2,S.z-.0003-.0012*(1.-nl))); sh/=9.; }
  vec3 h=normalize(v+dir); float fr=pow(1.-max(0.,dot(n,v)),5.);
  vec3 amb=mix(down,up,n.z*.5+.5); vec3 col=c*(amb+sun*nl*sh);
  spec=pow(max(0.,dot(n,h)),mix(12.,110.,min(1.,g)))*min(1.,g)*1.1*sh;
  float rf=clamp(refl+ (M<9.5? g*g*.55:0.),0.,1.); rf=mix(rf,1.,fr*min(1.,g*1.1+refl));
  vec3 er=env(reflect(-v,n)); col=mix(col,er*(M<9.5?mix(vec3(1.),c*1.25,.75):vec3(1.)),rf*(M<9.5?1.:.8)); col+=sun*spec;
  col=mix(col,C*tint,glow);
  float f=smoothstep(fog.x,fog.y,far); o=vec4(mix(col,sky,f),alpha*(1.-f*step(alpha,.999)));
}`;
const DV = `#version 300 es
layout(location=0) in vec3 p; uniform mat4 sh,m; void main(){ gl_Position=sh*m*vec4(p,1.); }`;
const DF = `#version 300 es
precision mediump float; void main(){}`;
/** 影の絵の 1 辺 [px] と、画角の半分 [rad] */
const SIZE = 2048;
const HALF_FOV = 0.3;
type U = Record<string, WebGLUniformLocation | null>;
export class Scene {
  private readonly gl: WebGL2RenderingContext;
  private readonly main: WebGLProgram;
  private readonly depth: WebGLProgram;
  private u: U = {};
  private du: U = {};
  private readonly tex: WebGLTexture;
  private readonly fb: WebGLFramebuffer;
  private vp: Mat = new Float32Array(16);
  w = 0;
  h = 0;
  /** WebGL2 を使えなければ投げる（getGL2） */
  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { alpha: false, antialias: true });
    this.gl = gl;
    this.main = startProgram(gl, VERT, FRAG);
    this.depth = startProgram(gl, DV, DF);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SIZE, SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** シェーダの準備を待つ。終わるまで draw を呼ばない */
  async prepare(): Promise<void> {
    const { gl } = this;
    await Promise.all([programReady(gl, this.main), programReady(gl, this.depth)]);
    const all = (p: WebGLProgram): U => {
      const o: U = {};
      for (let i = 0; i < (gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number); i++) {
        const n = gl.getActiveUniform(p, i)?.name ?? '';
        o[n] = gl.getUniformLocation(p, n);
      }
      return o;
    };
    this.u = all(this.main);
    this.du = all(this.depth);
  }

  part(g: Geo): Part {
    const { gl } = this,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.d), gl.STATIC_DRAW);
    let at = 0;
    for (const [i, n] of [3, 3, 3, 1].entries()) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, at * 4);
      at += n;
    }
    gl.bindVertexArray(null);
    return { vao, buf, n: g.count };
  }
  /** 毎コマ作り直す形 */
  refill(p: Part, g: Geo): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, p.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.d), gl.DYNAMIC_DRAW);
    p.n = g.count;
  }
  draw(cam: Cam, look: Look, items: readonly Item[]): void {
    const { gl, canvas, u, du } = this;
    this.w = canvas.clientWidth;
    this.h = canvas.clientHeight;
    if (!this.w || !this.h) return;
    resizeCanvas(canvas, this.w, this.h, pixelRatio(2));
    const { turn, tilt, dist, at } = cam,
      ct = Math.cos(tilt),
      st = Math.sin(tilt),
      s = Math.sin(turn),
      c = Math.cos(turn),
      X: V3 = [c, -s, 0],
      Y: V3 = [-st * s, -st * c, ct],
      Z: V3 = [ct * s, ct * c, st],
      eye: V3 = [at[0] + Z[0] * dist, at[1] + Z[1] * dist, at[2] + Z[2] * dist],
      dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      f = 1 / Math.tan(HALF_FOV),
      asp = this.w / this.h,
      near = dist * 0.08,
      far = dist + look.fog[1] * 1.6 + 5,
      cols = (x: V3, y: V3, z: V3, e: V3): Mat =>
        new Float32Array([
          x[0],
          y[0],
          z[0],
          0,
          x[1],
          y[1],
          z[1],
          0,
          x[2],
          y[2],
          z[2],
          0,
          -dot(x, e),
          -dot(y, e),
          -dot(z, e),
          1,
        ]),
      proj = new Float32Array([
        f / asp,
        0,
        0,
        0,
        0,
        f,
        0,
        0,
        0,
        0,
        (far + near) / (near - far),
        -1,
        0,
        0,
        (2 * far * near) / (near - far),
        0,
      ]);
    this.vp = mul(proj, cols(X, Y, Z, eye));
    /* 太陽から見た、注目点のまわりの正投影 */
    const L = look.dir,
      sx: V3 = [L[1] / Math.hypot(L[0], L[1]), -L[0] / Math.hypot(L[0], L[1]), 0],
      sy: V3 = [L[1] * sx[2] - L[2] * sx[1], L[2] * sx[0] - L[0] * sx[2], L[0] * sx[1] - L[1] * sx[0]],
      R = look.span,
      ortho = new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / (R * 2), 0, 0, 0, 0, 1]),
      sh = mul(ortho, cols(sx, sy, L, at));
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, SIZE, SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth);
    gl.uniformMatrix4fv(du.sh, false, sh);
    for (const i of items) {
      if (i.flat || (i.alpha ?? 1) < 1 || !i.m.n) continue;
      gl.uniformMatrix4fv(du.m, false, i.at);
      gl.bindVertexArray(i.m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, i.m.n);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(look.sky[0], look.sky[1], look.sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.main);
    gl.uniformMatrix4fv(u.vp, false, this.vp);
    gl.uniformMatrix4fv(u.sh, false, sh);
    const v3 = (n: string, v: readonly number[]): void => gl.uniform3f(u[n], v[0], v[1], v[2]);
    v3('eye', eye);
    v3('focus', at);
    for (const k of ['sky', 'up', 'down', 'sun', 'dir'] as const) v3(k, look[k]);
    gl.uniform2f(u.fog, look.fog[0], look.fog[1]);
    gl.uniform1f(u.road, look.road);
    gl.uniform1f(u.dark, look.dark);
    gl.uniform1i(u.shadow, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const pass of [0, 1]) {
      if (pass) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
      }
      for (const i of items) {
        const a = i.alpha ?? 1;
        if (a < 1 !== !!pass || !i.m.n) continue;
        gl.uniformMatrix4fv(u.m, false, i.at);
        v3('tint', i.tint ?? [1, 1, 1]);
        gl.uniform1f(u.glow, i.glow ?? 0);
        gl.uniform1f(u.alpha, a);
        gl.bindVertexArray(i.m.vao);
        gl.drawArrays(gl.TRIANGLES, 0, i.m.n);
      }
    }
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
  /** 図の中の位置 [px]。視点の後ろなら null */
  project(p: V3): { x: number; y: number } | null {
    const m = this.vp,
      r = (i: number): number => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i],
      w = r(3);
    return w <= 0 ? null : { x: ((1 + r(0) / w) / 2) * this.w, y: ((1 - r(1) / w) / 2) * this.h };
  }
}
/** 明暗の配色ごとの光 */
export const lookOf = (dark: boolean, road: number, span: number, fog: readonly [number, number]): Look => ({
  sky: dark ? [0.075, 0.095, 0.11] : [0.87, 0.9, 0.9],
  up: dark ? [0.5, 0.56, 0.62] : [0.72, 0.76, 0.8],
  down: dark ? [0.2, 0.21, 0.22] : [0.44, 0.43, 0.4],
  sun: dark ? [0.44, 0.42, 0.38] : [0.5, 0.47, 0.41],
  dir: (() => {
    const v = [0.36, 0.5, 0.79],
      l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l] as V3;
  })(),
  fog,
  road,
  dark: dark ? 1 : 0,
  span,
});
