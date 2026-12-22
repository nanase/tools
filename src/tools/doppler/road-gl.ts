/** 夜の道の立体図（WebGL2）。景色・乗り物・人を不透明に描いてから、波とマッハコーンを光のように足す */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Camera, V3 } from './camera';
import { LAMPS, type Place } from './layout';
import { listenerMesh, townMesh, type VehicleMesh, vehicleMesh } from './models';
import { CONE, hex, pitchRGB, type RGB } from './palette';
import { SHADERS, type ShaderName } from './shaders';
import type { SourceId } from './sources';

/** 波面（位置と半径は図の単位）。moving は動いている音源の出した波で、向きで高さが変わる */
export interface Shell {
  x: number;
  r: number;
  a: number;
  moving: boolean;
}
export interface Scene {
  src: SourceId;
  place: Place;
  /** 赤色灯（0 か 1）と前照灯の明るさ */
  red: number;
  beam: number;
  /** いま聞こえる音を出したときの音源の x。半透明で置く */
  ghosts: number[];
  /** 人を描くか。聞き手の目で見ている間は描かない */
  man: boolean;
  /** 人の足元の輪の色（いま聞こえる音の高さ） */
  ring: RGB;
  shells: Shell[];
  /** 波を半球で描くか。false なら地面の上の円だけ */
  solid: boolean;
  /** マッハ角 [rad]。音速より遅ければ 0 */
  mach: number;
}

const TAU = 2 * Math.PI,
  /** 円を分ける数 */
  ARC = 96,
  CONE_LEN = 190,
  CONE_RGB = hex(CONE),
  BLACK: RGB = [0, 0, 0],
  /** 線 1 本の数: 両端の位置・両端の色と濃さ・太さ */
  SEG = 15;
type MeshName = 'town' | 'mast' | 'man' | 'car' | 'lampOn' | 'lampOff' | 'shell' | 'cone';

/** 毎フレーム作り直す線の束 */
class Lines {
  data = new Float32Array(4096 * SEG);
  n = 0;
  add(a: V3, b: V3, ca: RGB, aa: number, cb: RGB, ab: number, width: number): void {
    if ((this.n + 1) * SEG > this.data.length) {
      const d = new Float32Array(this.data.length * 2);
      d.set(this.data);
      this.data = d;
    }
    const d = this.data;
    let i = this.n++ * SEG;
    for (const part of [a, b, ca]) for (const v of part) d[i++] = v;
    d[i++] = aa;
    for (const v of cb) d[i++] = v;
    d[i++] = ab;
    d[i] = width;
  }
}

/** 上半分の球面 */
function hemisphere(): number[] {
  const out: number[] = [],
    n = ARC,
    m = 24,
    at = (i: number, j: number): V3 => {
      const a = (i / n) * TAU,
        b = ((j / m) * Math.PI) / 2;
      return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
    };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++)
      out.push(...at(i, j), ...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j), ...at(i + 1, j + 1), ...at(i, j + 1));
  return out;
}
/** 上半分の円すい面。x は頂点からの割合、y・z は軸のまわりの向き */
function halfCone(): number[] {
  const out: number[] = [],
    n = 48,
    m = 12,
    at = (i: number, j: number): V3 => [j / m, Math.cos((i / n) * Math.PI), Math.sin((i / n) * Math.PI)];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++)
      out.push(...at(i, j), ...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j), ...at(i + 1, j + 1), ...at(i, j + 1));
  return out;
}

export class RoadGL {
  /** シェーダの用意が終わったら満たす。使えなければ断る */
  readonly ready: Promise<void>;
  private ok = false;
  private readonly gl: WebGL2RenderingContext;
  private readonly progs = {} as Record<ShaderName, WebGLProgram>;
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  private readonly meshes = new Map<MeshName, { vao: WebGLVertexArrayObject; buf: WebGLBuffer; n: number }>();
  private readonly empty: WebGLVertexArrayObject;
  private readonly lineVao: WebGLVertexArrayObject;
  private readonly lineBuf: WebGLBuffer;
  private readonly lines = new Lines();
  private now: ShaderName = 'sky';
  /** 今ある形の元 */
  private made: { src?: SourceId; side?: number; half?: number } = {};

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { antialias: true, alpha: false, depth: true });
    this.gl = gl;
    for (const [k, [vert, frag]] of Object.entries(SHADERS)) this.progs[k as ShaderName] = startProgram(gl, vert, frag);
    this.empty = gl.createVertexArray();
    this.lineVao = gl.createVertexArray();
    this.lineBuf = gl.createBuffer();
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    this.attribs([3, 3, 4, 4, 1], 1);
    this.put('shell', hemisphere(), [3]);
    this.put('cone', halfCone(), [3]);
    this.ready = Promise.all(Object.values(this.progs).map((p) => programReady(gl, p))).then(() => {
      this.ok = true;
    });
  }

  /** 結んでいるバッファに、並んだ属性を割り当てる */
  private attribs(sizes: readonly number[], divisor = 0): void {
    const { gl } = this,
      stride = sizes.reduce((a, b) => a + b) * 4;
    let off = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off);
      if (divisor) gl.vertexAttribDivisor(i, divisor);
      off += n * 4;
    });
  }
  private put(k: MeshName, data: number[], sizes: readonly number[] = [3, 3, 3]): void {
    const { gl } = this,
      old = this.meshes.get(k);
    if (old) {
      gl.deleteVertexArray(old.vao);
      gl.deleteBuffer(old.buf);
    }
    const vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    this.attribs(sizes);
    this.meshes.set(k, { vao, buf, n: data.length / sizes.reduce((a, b) => a + b) });
  }
  private drawMesh(k: MeshName): void {
    const m = this.meshes.get(k);
    if (!m?.n) return;
    this.gl.bindVertexArray(m.vao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, m.n);
  }

  private use(k: ShaderName, cam: Camera): void {
    this.now = k;
    this.gl.useProgram(this.progs[k]);
    this.set('E', ...cam.eye);
    this.set('R', ...cam.right);
    this.set('U', ...cam.up);
    this.set('F', ...cam.front);
    this.set('pj', cam.zoom / cam.aspect, cam.zoom);
  }
  private where(name: string): WebGLUniformLocation | null {
    const key = `${this.now}.${name}`;
    let l = this.at.get(key);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.progs[this.now], name);
      this.at.set(key, l);
    }
    return l;
  }
  /** いまのプログラムの uniform を、数の個数に合う型で書く。使わない名前には何もしない */
  private set(name: string, ...v: number[]): void {
    const { gl } = this,
      l = this.where(name);
    if (!l) return;
    if (v.length === 1) gl.uniform1f(l, v[0]);
    else if (v.length === 2) gl.uniform2fv(l, v);
    else if (v.length === 3) gl.uniform3fv(l, v);
    else gl.uniform4fv(l, v);
  }

  /** 音源・聞き手の側・道幅が変わったら、形を作り直す */
  private build(src: SourceId, { side, half }: Place): void {
    if (this.made.src !== src) {
      const m: VehicleMesh = vehicleMesh(src);
      this.put('car', m.body);
      this.put('lampOn', m.lampOn);
      this.put('lampOff', m.lampOff);
    }
    if (this.made.side !== side) this.put('man', listenerMesh(side));
    if (this.made.half !== half) {
      this.put('town', townMesh(false, half));
      this.put('mast', townMesh(true, half));
    }
    this.made = { src, side, half };
  }

  /** 描く。用意が終わる前は何もしない */
  draw(s: Scene, cam: Camera, dpr: number): void {
    if (!this.ok) return;
    this.build(s.src, s.place);
    const { gl, canvas } = this;
    resizeCanvas(canvas, cam.w, cam.h, dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    this.sky(s, cam);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    this.solids(s, cam);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    if (s.solid) this.shells(s, cam);
    this.lines.n = 0;
    for (const w of s.shells) this.shellLines(w, s.solid, cam);
    if (s.mach) this.cone(s, cam);
    if (s.man) this.ring(s);
    this.flushLines(cam);
    this.glows(s, cam);
  }

  private sky(s: Scene, cam: Camera): void {
    const { gl } = this,
      p = s.place;
    this.use('sky', cam);
    this.set('span', cam.aspect / cam.zoom, 1 / cam.zoom);
    gl.uniform1i(this.where('rail'), p.rail ? 1 : 0);
    this.set('half_', p.half);
    this.set('shift', p.shift);
    this.set('lamps', LAMPS);
    this.set('car', ...p.car);
    this.set('carK', p.carK);
    this.set('man', p.man[0], p.man[1], p.manK);
    this.set('red', s.red);
    this.set('beam', s.beam);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private solids(s: Scene, cam: Camera): void {
    const { gl } = this,
      p = s.place,
      mesh = (k: MeshName, at: V3, scale: number, alpha = 1): void => {
        this.set('at', ...at, scale);
        this.set('alpha', alpha);
        this.drawMesh(k);
      };
    this.use('mesh', cam);
    this.set('lamp', p.car[0], 0, 3 * p.carK);
    this.set('red', s.red);
    mesh(p.rail ? 'mast' : 'town', [0, p.shift, 0], 1);
    if (s.man) mesh('man', p.man, p.manK);
    mesh('car', p.car, p.carK);
    mesh(s.red ? 'lampOn' : 'lampOff', p.car, p.carK);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    /* 先に奥行きだけを書き、半透明の影の裏側の面が透けて重ならないようにする */
    for (const x of s.ghosts)
      for (const color of [false, true]) {
        gl.colorMask(color, color, color, color);
        mesh('car', [x, 0, 0], p.carK, 0.3);
      }
  }

  private shells(s: Scene, cam: Camera): void {
    this.use('shell', cam);
    this.set('high', ...pitchRGB(1));
    this.set('low', ...pitchRGB(-1));
    this.set('same', ...pitchRGB(0));
    for (const w of s.shells) {
      this.set('at', w.x, 0, 0, w.r);
      this.set('a', w.a);
      this.set('tinted', w.moving ? 1 : 0);
      this.drawMesh('shell');
    }
  }

  /** 波面の、地面の上の円と、球の見かけの縁 */
  private shellLines(w: Shell, solid: boolean, cam: Camera): void {
    const ground = (i: number): V3 => {
        const a = (i / ARC) * TAU;
        return [w.x + w.r * Math.cos(a), w.r * Math.sin(a), 0.04];
      },
      color = (i: number): RGB => pitchRGB(w.moving ? Math.cos((i / ARC) * TAU) : 0);
    for (let i = 0; i < ARC; i++)
      this.lines.add(ground(i), ground(i + 1), color(i), w.a * 0.95, color(i + 1), w.a * 0.95, 2);
    if (!solid) return;
    const d: V3 = [cam.eye[0] - w.x, cam.eye[1], cam.eye[2]],
      dist = Math.hypot(...d);
    if (dist < w.r * 1.02) return;
    /* 視点から球へ引いた接線の触れる円。q は視点の向き、a・b は円の面の 2 つの軸 */
    const q = d.map((k) => k / dist) as V3,
      flat = Math.hypot(q[0], q[1]) || 1e-6,
      /* 真上から見ると地面の円と重なるので消す */
      fade = Math.min(1, Math.max(0, (flat - 0.12) / 0.3));
    if (!fade) return;
    const mid = (w.r * w.r) / dist,
      rad = w.r * Math.sqrt(1 - (w.r / dist) ** 2),
      a: V3 = [-q[1] / flat, q[0] / flat, 0],
      b: V3 = [-q[2] * a[1], q[2] * a[0], q[0] * a[1] - q[1] * a[0]],
      rim = (i: number): V3 => {
        const t = (i / ARC) * TAU,
          ct = rad * Math.cos(t),
          st = rad * Math.sin(t);
        return [w.x + q[0] * mid + a[0] * ct + b[0] * st, q[1] * mid + a[1] * ct + b[1] * st, q[2] * mid + b[2] * st];
      },
      /** 地面の下へ出る端を、地面で切る */
      cut = (low: V3, high: V3): V3 => {
        const t = -low[2] / (high[2] - low[2]);
        return low.map((k, i) => k + (high[i] - k) * t) as V3;
      };
    for (let i = 0; i < ARC; i++) {
      let p = rim(i),
        e = rim(i + 1);
      if (p[2] < 0 && e[2] < 0) continue;
      if (p[2] < 0) p = cut(p, e);
      if (e[2] < 0) e = cut(e, p);
      const c = pitchRGB(w.moving ? (p[0] - w.x) / w.r : 0),
        alpha = w.a * 0.6 * fade;
      this.lines.add(p, e, c, alpha, c, alpha, 1.3);
    }
  }

  private cone(s: Scene, cam: Camera): void {
    const slope = Math.tan(s.mach),
      tip: V3 = [s.place.car[0], 0, 0];
    if (s.solid) {
      this.use('cone', cam);
      this.set('tip', ...tip);
      this.set('len', CONE_LEN);
      this.set('slope', slope);
      this.drawMesh('cone');
    }
    /** 頂点から向き p へ延びる線。先は消えていく */
    const edge = (p: number, width: number, alpha = 1): void => {
      const at = (u: number): V3 => [
        tip[0] - u * CONE_LEN,
        Math.cos(p) * u * CONE_LEN * slope,
        Math.sin(p) * u * CONE_LEN * slope + 0.05,
      ];
      this.lines.add(at(0), at(0.35), CONE_RGB, alpha, CONE_RGB, alpha, width);
      this.lines.add(at(0.35), at(1), CONE_RGB, alpha, BLACK, 0, width);
    };
    /* 地面の上の V 字。立体で斜めから見るときは、見かけの縁より控えめにする */
    const k = s.solid && cam.front[2] > -0.9 ? 0.5 : 1;
    edge(0, 1 + 1.6 * k, k);
    edge(Math.PI, 1 + 1.6 * k, k);
    if (!s.solid) return;
    /* 見かけの縁: 円すいの面の法線と視線が直交する向き */
    const dx = cam.eye[0] - tip[0],
      away = Math.hypot(cam.eye[1], cam.eye[2]),
      q = (-slope * dx) / away,
      base = Math.atan2(cam.eye[2], cam.eye[1]);
    if (Math.abs(q) >= 1) return;
    for (const side of [1, -1]) {
      const p = base + side * Math.acos(q);
      if (Math.sin(p) > 0.02) edge(p, 2.4);
    }
  }

  private ring({ place, ring }: Scene): void {
    const n = 40,
      r = place.manK * 0.62,
      at = (i: number): V3 => {
        const a = (i / n) * TAU;
        return [place.man[0] + r * Math.cos(a), place.man[1] + r * Math.sin(a), 0.04];
      };
    for (let i = 0; i < n; i++) this.lines.add(at(i), at(i + 1), ring, 1, ring, 1, 2.4);
  }

  private flushLines(cam: Camera): void {
    const { gl, lines } = this;
    this.use('line', cam);
    this.set('view', cam.w, cam.h);
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, lines.data.subarray(0, lines.n * SEG), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lines.n);
  }

  private glows(s: Scene, cam: Camera): void {
    const { gl } = this,
      p = s.place,
      glow = (at: V3, r: number, c: RGB): void => {
        this.set('at', ...at, r);
        this.set('col', ...c);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
    this.use('glow', cam);
    gl.bindVertexArray(this.empty);
    if (!p.rail) for (let i = -7; i <= 7; i++) glow([i * LAMPS, p.shift - p.half + 1.4, 11.4], 5.5, [0.62, 0.5, 0.3]);
    if (s.red) glow([p.car[0] + 0.7 * p.carK, 0, 2.7 * p.carK], 4.2 * p.carK, [0.8, 0.16, 0.12]);
  }
}
