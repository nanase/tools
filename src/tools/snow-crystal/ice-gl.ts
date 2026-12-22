/**
 * 氷の結晶の立体図（WebGL2）。氷の濃さの 3D テクスチャを視線に沿って進み、濃さが 0.5 を横切る所を氷の面とみなす。
 * 面ごとに照明の映り込みと縁の光を足し、奥の面ほど弱くする。結晶の軸（c 軸）が z、枝の 1 本が x の向き
 */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';

export type RGB = readonly [r: number, g: number, b: number];

/** 見る向きと大きさ */
export interface Camera {
  /** 軸まわりの回転と、傾き（0 で真上、π/2 で真横）[rad] */
  yaw: number;
  pitch: number;
  /** 図の縦の半分に入る長さ（格子の間隔が単位） */
  scale: number;
}

export interface Look {
  /** 明るい背景で、光を透かして見る */
  bright: boolean;
  /** 温度の色を混ぜる割合 */
  tint: number;
  /** 背景の中央と端の色 */
  center: RGB;
  rim: RGB;
  /** 1 画素を 4 点で描いて縁をなめらかにする */
  fine: boolean;
  /** 背景を塗らない */
  clear?: boolean;
}

/** 描く結晶。colors は凍った順の番号（0〜255）の色（RGBA） */
export interface Volume {
  width: number;
  depth: number;
  data: Uint8Array<ArrayBuffer>;
  r: number;
  z: number;
  colors: Uint8Array<ArrayBuffer>;
}

const VERT = `#version 300 es
in vec2 p;
out vec2 v;
void main(){ v = p; gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 v;
out vec4 color;
uniform sampler3D ice;      // R: 氷の濃さ、G: 凍った順の番号
uniform sampler2D stamps;   // 番号の色
uniform vec3 size;
uniform mat3 turn;
uniform vec2 body;          // 結晶の半径と、上半分の高さ
uniform vec2 span;
uniform vec2 pixel;
uniform bool bright;
uniform bool clear;
uniform bool fine;
uniform float tint;
uniform vec3 center, rim;

vec2 at(vec3 p){ return texture(ice, vec3(p.xy + size.x*.5, abs(p.z) + 1.5)/size).rg; }
float density(vec3 p){ return at(p).r; }

vec3 normalAt(vec3 p){
  const float h = .95;
  vec3 g = vec3(
    density(p - vec3(h,0,0)) - density(p + vec3(h,0,0)),
    density(p - vec3(0,h,0)) - density(p + vec3(0,h,0)),
    density(p - vec3(0,0,h)) - density(p + vec3(0,0,h)));
  return g/(length(g) + 1e-5);
}

// 映り込む照明: 上の大きな柔らかい光、左右の細い光、足元の青い照り返し
vec3 lamps(vec3 r){
  float a = smoothstep(.55, .98, dot(r, normalize(vec3(-.35,.75,.55)))),
        b = smoothstep(.86, .99, dot(r, normalize(vec3(.85,.1,.5)))),
        c = smoothstep(.8, .99, dot(r, normalize(vec3(-.8,-.45,.35))));
  return vec3(.80,.93,1.)*a*1.25 + vec3(.62,.80,1.)*b*.9 + vec3(.95,.86,.98)*c*.45
       + mix(vec3(.015,.035,.09), vec3(.10,.19,.30), .5 + .5*r.y);
}

vec4 shade(vec2 v){
  vec3 ro = turn*vec3(v*span, body.x*2. + body.y*2. + 4.),
       rd = turn*vec3(0,0,-1),
       bg = mix(rim, center, smoothstep(1.15, 0., length(v*vec2(1.,.92))));
  vec4 miss = clear ? vec4(0) : vec4(bg, 1);

  // 結晶を囲む円柱の中だけを進む
  float R = body.x + 1.6, H = body.y + 1.6, t0 = 0., t1 = 1e5,
        a = dot(rd.xy, rd.xy), b = dot(ro.xy, rd.xy), c = dot(ro.xy, ro.xy) - R*R;
  if(a > 1e-6){
    float D = b*b - a*c;
    if(D < 0.) return miss;
    D = sqrt(D); t0 = (-b - D)/a; t1 = (-b + D)/a;
  } else if(c > 0.) return miss;
  if(abs(rd.z) > 1e-6){
    float u = (-H - ro.z)/rd.z, w = (H - ro.z)/rd.z;
    t0 = max(t0, min(u, w)); t1 = min(t1, max(u, w));
  }
  if(t1 <= t0) return miss;

  float st = max(.5, (t1 - t0)/420.), t = t0, before = 0., inside = 0.;
  vec3 sum = vec3(0), through = vec3(1), hue = vec3(0);
  float hueW = 0., edge = 0., front = .35;
  vec2 bend = vec2(0);
  int hits = 0;
  bool hit = false;
  for(int i = 0; i < 430; i++){
    t += st;
    if(t > t1 + st) break;
    float x = t > t1 ? 0. : density(ro + rd*t);
    if(x > .5) inside += st;
    if((x > .5) != (before > .5)){
      // 面の位置を 3 回の二分で詰める
      float k = (.5 - before)/(x - before), ta = t - st, tb = t;
      for(int j = 0; j < 3; j++){
        float tm = ta + (tb - ta)*clamp(k, .12, .88), y = tm > t1 ? 0. : density(ro + rd*tm);
        if((y > .5) == (before > .5)) ta = tm; else tb = tm;
        k = .5;
      }
      vec3 p = ro + rd*(ta + tb)*.5, n = normalAt(p), vn = n*turn;
      float nv = abs(dot(n, rd)), rimlight = pow(1. - nv, 2.2);
      hit = true;
      if(x > .5 && (hits == 0 || tint > 0.)){
        hue += texture(stamps, vec2(at(p - n*.6).g, .5)).rgb*through.x;
        hueW += through.x;
      }
      vec3 mirror = lamps(reflect(rd, n)*turn);
      float key = max(0., dot(vn, normalize(vec3(-.62,.62,.48))));
      if(bright){
        if(hits == 0) front = dot(vn, normalize(vec3(-.62,.62,.48)));
        edge += (.10 + .9*pow(1. - nv, 1.5))*(hits == 0 ? 1. : .6);
        sum += mirror*rimlight*.12*through;
        through *= .86;
      } else {
        float g = pow(1. - nv, 1.5),
              side = max(0., dot(vn*(x > .5 ? 1. : -1.), normalize(vec3(-.55,.75,.35)))),
              power = (x > .5 ? 1. : .55)*(hits < 1 ? 1. : hits < 2 ? .6 : .30);
        sum += through*power*(mirror*(.16 + .95*rimlight) + vec3(.70,.87,1.)*g*(.12 + 1.45*side));
        if(hits == 0) sum += vec3(.36,.52,.74)*pow(key, 1.8)*.62;
        through *= mix(vec3(.88,.93,.96), vec3(.55,.66,.76), g);
      }
      bend += vn.xy*(x > .5 ? 1. : -.8);
      hits++;
      if(hits > 9) break;
    }
    before = x;
  }
  if(!hit) return miss;

  vec3 stamp = hueW > 0. ? hue/hueW : vec3(1);
  if(bright){
    vec2 q = v*.5 + bend*.25;
    vec3 back = mix(rim, center, smoothstep(1.3, 0., length(q - vec2(-.2,.25))));
    sum = back*mix(vec3(.93,.965,1.), vec3(1), exp(-inside*.03))*(1. - min(.86, edge*.50)) + sum*.6;
    sum *= clamp(.62 + .72*front, .45, 1.12);
    sum = mix(sum, sum*mix(vec3(1), stamp, .75), tint);
  } else {
    vec2 q = v + bend*.32;
    vec3 back = mix(rim, center, smoothstep(1.15, 0., length(q)))*1.25 + vec3(.030,.060,.095);
    sum += back*through*exp(-inside*vec3(.020,.009,.005));
    float light = dot(sum, vec3(.25,.45,.30));
    sum = mix(sum, stamp*(light*1.95 + .09) + vec3(max(0., light - .75)), tint);
  }
  return vec4(sum, 1);
}

void main(){
  if(!fine){ color = shade(v); return; }
  color = vec4(0);
  color += shade(v + vec2(-.125,-.375)*pixel);
  color += shade(v + vec2( .375,-.125)*pixel);
  color += shade(v + vec2( .125, .375)*pixel);
  color += shade(v + vec2(-.375, .125)*pixel);
  color *= .25;
}`;

const UNIFORMS = [
  'ice',
  'stamps',
  'size',
  'turn',
  'body',
  'span',
  'pixel',
  'bright',
  'clear',
  'fine',
  'tint',
  'center',
  'rim',
] as const;
type Uniform = (typeof UNIFORMS)[number];

export class IceGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly at = {} as Record<Uniform, WebGLUniformLocation | null>;
  private readonly ice: WebGLTexture;
  private readonly stamps: WebGLTexture;
  private shape: { width: number; depth: number; r: number; z: number } | null = null;
  private ready = false;

  /** WebGL2 を使えなければ投げる（getGL2）。描けるようになるのは prepare の後 */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    this.gl = gl;
    this.program = startProgram(gl, VERT, FRAG, 'p');
    this.ice = this.texture(gl.TEXTURE0, gl.TEXTURE_3D);
    this.stamps = this.texture(gl.TEXTURE1, gl.TEXTURE_2D);
  }

  private texture(unit: number, kind: number): WebGLTexture {
    const gl = this.gl,
      t = gl.createTexture();
    gl.activeTexture(unit);
    gl.bindTexture(kind, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(kind, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(kind, k, gl.CLAMP_TO_EDGE);
    if (kind === gl.TEXTURE_3D) gl.texParameteri(kind, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    const { gl, program } = this;
    await programReady(gl, program);
    gl.useProgram(program);
    for (const u of UNIFORMS) this.at[u] = gl.getUniformLocation(program, u);
    gl.uniform1i(this.at.ice, 0);
    gl.uniform1i(this.at.stamps, 1);
    bindFullscreenTriangle(gl);
    this.ready = true;
  }

  load(v: Volume): void {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, this.ice);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, v.width, v.width, v.depth, 0, gl.RG, gl.UNSIGNED_BYTE, v.data);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.stamps);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, v.colors);
    this.shape = { width: v.width, depth: v.depth, r: v.r, z: v.z };
  }

  /** キャンバスの全体に描く。結晶がまだなければ背景の端の色で塗る */
  draw(cam: Camera, look: Look): void {
    const { gl, at, canvas, shape } = this,
      w = canvas.width,
      h = canvas.height;
    if (!this.ready) return;
    gl.viewport(0, 0, w, h);
    if (!shape) {
      gl.clearColor(...look.rim, look.clear ? 0 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const cy = Math.cos(cam.yaw),
      sy = Math.sin(cam.yaw),
      cp = Math.cos(cam.pitch),
      sp = Math.sin(cam.pitch);
    gl.uniform3f(at.size, shape.width, shape.width, shape.depth);
    gl.uniform2f(at.body, shape.r, shape.z);
    gl.uniform2f(at.span, (cam.scale * w) / h, cam.scale);
    gl.uniform2f(at.pixel, 2 / w, 2 / h);
    /* 列は、画面の右・上・手前が結晶の座標で向く方向 */
    gl.uniformMatrix3fv(at.turn, false, [cy, sy, 0, -sy * cp, cy * cp, sp, sy * sp, -cy * sp, cp]);
    gl.uniform1i(at.bright, Number(look.bright));
    gl.uniform1i(at.clear, Number(!!look.clear));
    gl.uniform1i(at.fine, Number(look.fine));
    gl.uniform1f(at.tint, look.tint);
    gl.uniform3f(at.center, ...look.center);
    gl.uniform3f(at.rim, ...look.rim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
