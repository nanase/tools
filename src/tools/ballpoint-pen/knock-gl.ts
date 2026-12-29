/** ノックの 3D の図（WebGL2）。ペンの断面と、カムの拡大図 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Cam } from './cam';
import { buildParts, CX, LEAD, type PartKey, SPRING, WIRE } from './knock-mesh';

const VERT = `#version 300 es
in vec3 a,b;uniform mat4 uV;uniform vec4 uM;uniform float uW;out vec3 P,N;
/* uM = 軸に沿う位置・伸び率・回転の cos と sin。ばねはワイヤの太さ uW を保って伸ばす */
void main(){vec3 c=a-b*uW;c.x*=uM.y;c+=b*uW;
 P=vec3(c.x+uM.x,uM.z*c.y-uM.w*c.z,uM.w*c.y+uM.z*c.z);N=vec3(b.x,uM.z*b.y-uM.w*b.z,uM.w*b.y+uM.z*b.z);gl_Position=uV*vec4(P,1);}`;
const FRAG = `#version 300 es
precision highp float;in vec3 P,N;uniform vec3 uC,uE;uniform float uMet,uRo,uAl,uCut,uK;out vec4 o;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
vec3 env(vec3 r,float k){float a=smoothstep(-k,k,.22-abs(r.y-.72))*smoothstep(-k*2.,k*2.,.9-abs(r.x));float b=smoothstep(-k,k,.09-abs(r.y-.05))*step(0.,r.z);
 return mix(vec3(.05,.055,.06),vec3(.26,.29,.33),smoothstep(-.6,1.,r.y))+vec3(1.,.97,.92)*a*2.2+vec3(.6,.75,.95)*b*.5;}
void main(){if(uCut>.5&&P.z>0.)discard;vec3 v=normalize(uE-P),n=normalize(N);vec3 c=uC;float met=uMet,ro=uRo;
 /* 切った所からは裏の面が見える。そこを平らな切り口として塗る */
 if(!gl_FrontFacing){if(uCut>.5){vec3 L=normalize(vec3(-.3,.7,.8));c=mix(uC,vec3(.92),.34)*(.92+.12*ns(vec2(P.x*1.2+P.y*1.2,(P.x-P.y)*9.)));
  o=vec4(pow(c*(.42+.55*L.z),vec3(.4545)),1);return;}n=-n;}
 if(uK>.5&&uK<1.5){float g=smoothstep(.55,.75,abs(fract(P.x*.42)-.5)*2.);c*=mix(1.,.55,g);ro=.8;}
 if(uK>1.5)n=normalize(n+vec3((ns(vec2(P.x*30.,1.))-.5)*.10,0,0));
 vec3 L=normalize(vec3(-.35,.85,.55)),H=normalize(L+v),r=reflect(-v,n);float nl=max(dot(n,L),0.),fr=pow(1.-max(dot(n,v),0.),5.);
 vec3 f0=mix(vec3(.04),c,met);vec3 k=c*(1.-met)*(nl*vec3(1.05,1.,.93)+mix(vec3(.13,.125,.12),vec3(.34,.37,.41),n.y*.5+.5));
 k+=env(r,mix(.04,.7,ro))*(f0+(1.-f0)*fr*(1.-ro))*mix(1.,.55,ro)+f0*pow(max(dot(n,H),0.),mix(160.,14.,ro))*(1.-ro)*1.4;
 k=k/(1.+.2*k);o=vec4(pow(k,vec3(.4545)),uAl);if(uAl<1.)o.a=clamp(uAl+fr*.6+.25*pow(max(dot(n,H),0.),30.),0.,1.);}`;

type Vec3 = readonly [number, number, number];
/** 図の中の置き場所 [CSS px]。左・上・幅・高さ */
export type Box = readonly [number, number, number, number];

const COLOR = {
  barrel: [0.1, 0.16, 0.2],
  grip: [0.035, 0.045, 0.05],
  metal: [0.78, 0.77, 0.75],
  rotor: [0.86, 0.55, 0.06],
  knock: [0.06, 0.42, 0.58],
  ink: [0.012, 0.045, 0.24],
  grease: [0.75, 0.7, 0.45],
  tube: [0.55, 0.6, 0.63],
  guide: [0.55, 0.62, 0.66],
  clear: [0.7, 0.78, 0.82],
  clip: [0.6, 0.63, 0.65],
} as const satisfies Record<string, Vec3>;

/** 視点。平行投影に近づけるため、遠くから見る */
export class Eye {
  private readonly m: number[];
  readonly at: Vec3;

  /** (tx, ty) を中心に、横 wide [mm] が入るように見る。yaw は左右、pitch は上下の向き */
  constructor(tx: number, ty: number, wide: number, box: Box, yaw: number, pitch: number) {
    const f = Math.min(4, 600 / wide),
      D = wide * f,
      cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      z: Vec3 = [sy * cp, sp, cy * cp],
      x: Vec3 = [cy, 0, -sy],
      y: Vec3 = [-sy * sp, cp, -cy * sp],
      e: Vec3 = [tx + z[0] * D, ty + z[1] * D, z[2] * D],
      dot = (a: Vec3): number => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]),
      view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, dot(x), dot(y), dot(z), 1],
      n = Math.max(5, D - 90),
      F = D + 90,
      s = (2 * D) / wide,
      lens = [s, 0, 0, 0, 0, (s * box[2]) / box[3], 0, 0, 0, 0, (n + F) / (n - F), -1, 0, 0, (2 * n * F) / (n - F), 0];
    this.at = e;
    this.box = box;
    this.m = Array.from({ length: 16 }, (_, i) =>
      [0, 1, 2, 3].reduce((q, k) => q + lens[k * 4 + (i % 4)] * view[(i >> 2) * 4 + k], 0),
    );
  }
  readonly box: Box;
  get matrix(): Float32List {
    return this.m;
  }
  /** 図の中の位置 [CSS px] */
  place(x: number, y: number, z: number): readonly [number, number] {
    const { m, box: b } = this,
      w = m[3] * x + m[7] * y + m[11] * z + m[15],
      X = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
      Y = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    return [b[0] + ((X + 1) / 2) * b[2], b[1] + ((1 - Y) / 2) * b[3]];
  }
}

interface Look {
  /** 軸に沿う位置 [mm]、伸び率、軸のまわりの角度 [°] */
  x?: number;
  stretch?: number;
  turn?: number;
  metal?: number;
  rough?: number;
  alpha?: number;
  cut?: boolean;
  /** 表面の模様。1 がグリップの溝、2 が金属の筋 */
  kind?: 0 | 1 | 2;
}

export class KnockGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly parts = new Map<PartKey, { vao: WebGLVertexArrayObject; n: number }>();
  private readonly spots = new Map<string, WebGLUniformLocation | null>();
  ready = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    /* 止まっている間は描き直さないので、描いた絵を残す */
    this.gl = getGL2(canvas, { antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.prog = startProgram(this.gl, VERT, FRAG, 'a');
  }

  async load(): Promise<void> {
    const { gl, prog } = this;
    await programReady(gl, prog);
    const b = gl.getAttribLocation(prog, 'b');
    for (const [key, v] of Object.entries(buildParts()) as [PartKey, Float32Array<ArrayBuffer>][]) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
      for (const [at, off] of [
        [0, 0],
        [b, 12],
      ]) {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 24, off);
      }
      this.parts.set(key, { vao, n: v.length / 6 });
    }
    this.ready = true;
  }

  /** ペンの全体と、カムの拡大図を描く。sharp は CSS の 1 px あたりの画素 */
  draw(cam: Cam, pen: Eye, zoom: Eye, cut: boolean, sharp: number): void {
    if (!this.ready) return;
    const { gl, canvas } = this;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.SCISSOR_TEST);
    for (const [eye, big] of [
      [pen, false],
      [zoom, true],
    ] as const) {
      const [x, y, w, h] = eye.box.map((v) => Math.round(v * sharp)),
        at = [x, canvas.height - y - h, w, h] as const;
      gl.viewport(...at);
      gl.scissor(...at);
      if (big) gl.clearColor(0.1, 0.118, 0.13, 1);
      else gl.clearColor(0.075, 0.09, 0.1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.spot('uV'), false, eye.matrix);
      gl.uniform3f(this.spot('uE'), ...eye.at);
      this.inside(cam);
      if (big) this.clearGuide();
      else this.shell(cut);
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  private inside({ u, th, p }: Cam): void {
    const x = u - LEAD,
      rotor = { x: CX + u, turn: th, rough: 0.35 };
    this.part('tip', COLOR.metal, { x, metal: 0.95, rough: 0.22, kind: 2 });
    this.part('tube', COLOR.tube, { x, rough: 0.25 });
    this.part('ink', COLOR.ink, { x, rough: 0.12 });
    this.part('grease', COLOR.grease, { x, rough: 0.2 });
    this.part('collar', COLOR.tube, { x, rough: 0.3 });
    /* ばねは口金の段から、替え芯のつばまで */
    this.part('spring', COLOR.metal, { x: SPRING, stretch: 26 + x - SPRING - WIRE, metal: 0.95, rough: 0.25 });
    for (const k of ['rotor', 'claw0', 'claw1', 'claw2'] as const) this.part(k, COLOR.rotor, rotor);
    this.part('crown', COLOR.knock, { x: CX + p, rough: 0.35 });
    this.part('knob', COLOR.knock, { x: CX + p, rough: 0.3 });
  }
  private shell(cut: boolean): void {
    this.part('nose', COLOR.metal, { metal: 0.9, rough: 0.3, cut, kind: 2 });
    this.part('grip', COLOR.grip, { rough: 0.75, cut, kind: 1 });
    this.part('body', COLOR.barrel, { rough: 0.28, cut });
    this.part('guide', COLOR.guide, { rough: 0.4, cut });
    this.part('clip', COLOR.clip, { metal: 0.35, rough: 0.35 });
  }
  /** 拡大図では、軸の内側の突起を透かして見せる */
  private clearGuide(): void {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    this.part('guide', COLOR.clear, { rough: 0.3, alpha: 0.16 });
    gl.cullFace(gl.BACK);
    this.part('guide', COLOR.clear, { rough: 0.25, alpha: 0.22 });
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  private part(key: PartKey, color: Vec3, o: Look): void {
    const { gl } = this,
      m = this.parts.get(key);
    if (!m) return;
    const a = ((o.turn ?? 0) * Math.PI) / 180;
    gl.uniform4f(this.spot('uM'), o.x ?? 0, o.stretch ?? 1, Math.cos(a), Math.sin(a));
    gl.uniform1f(this.spot('uW'), o.stretch === undefined ? 0 : WIRE);
    gl.uniform3f(this.spot('uC'), ...color);
    gl.uniform1f(this.spot('uMet'), o.metal ?? 0);
    gl.uniform1f(this.spot('uRo'), o.rough ?? 0.4);
    gl.uniform1f(this.spot('uAl'), o.alpha ?? 1);
    gl.uniform1f(this.spot('uCut'), o.cut ? 1 : 0);
    gl.uniform1f(this.spot('uK'), o.kind ?? 0);
    gl.bindVertexArray(m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
  private spot(name: string): WebGLUniformLocation | null {
    let u = this.spots.get(name);
    if (u === undefined) {
      u = this.gl.getUniformLocation(this.prog, name);
      this.spots.set(name, u);
    }
    return u;
  }
}
