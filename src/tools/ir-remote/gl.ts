/** 部屋と赤外線を描く（WebGL2）。影と光の届く距離の地図は、物が動いたときだけ作り直す */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Case } from './cases';
import type { Span } from './code';
import { furniture, movable } from './furniture';
import { FLOATS } from './mesh';
import { RAY_FLOATS, rayPath, reachMap, SUN, shadeOf, shadowMatrix, sourceOf } from './optics';
import { type Pose, type Reach, ROOM, solids } from './room';
import { DEPTH_F, DEPTH_V, FAN_F, FAN_V, LIGHTS, MAP, RAY_F, RAY_V, ROOM_F, ROOM_V, SHADOW } from './shaders';
import { shell } from './shell';
import { type P3, side } from './vec';
import type { Eye } from './view';

const PROGRAMS = {
  room: [ROOM_V, ROOM_F],
  fan: [FAN_V, FAN_F],
  ray: [RAY_V, RAY_F],
  depth: [DEPTH_V, DEPTH_F],
} as const;
type Name = keyof typeof PROGRAMS;
/** 点滅の表の横の数 */
const COLS = 2048;

/** 1 つのリモコンの光 */
export interface Beam {
  pose: Pose;
  r: Reach;
  /** 図での、広がる光と道すじの明るさ */
  k: number;
  ray: number;
}
/** 光の動き。並びは Beam と同じ */
export interface Live {
  /** 赤外線を見せる */
  on: boolean;
  /** 点滅していないときの明るさ */
  idle: number;
  /** 光が 1 m 進む時間 [µs] */
  flight: number;
  /** 送り始めてからの時間 [µs]。負なら送っていない */
  now: readonly number[];
  span: readonly number[];
}
interface Buf {
  b: WebGLBuffer;
  a: WebGLVertexArrayObject;
  n: number;
}

/** 光の軸に沿った面の三角形。直接の光は十字に 2 枚、照り返しは 1 枚 */
function fans(): number[] {
  const out: number[] = [];
  const tri = (w: number, turn: number, ...p: [number, number][]): void => {
    for (const [x, y] of p) out.push(x, y, turn, w);
  };
  for (const w of [2, 3]) {
    tri(w, 0, [0, -5], [4, -5], [4, 5]);
    tri(w, 0, [0, -5], [4, 5], [0, 5]);
  }
  for (const w of [0, 1]) for (const turn of [0, Math.PI / 2]) tri(w, turn, [0, 0], [7, 5.2], [7, -5.2]);
  return out;
}

export class RoomGL {
  /** 部屋の明るさ。赤外線を見せるときは落とす */
  dim = 1;
  ready = false;
  private readonly gl: WebGL2RenderingContext;
  private readonly progs = new Map<Name, WebGLProgram>();
  private readonly found = new Map<string, WebGLUniformLocation | null>();
  private readonly walls: Buf;
  private readonly still: Buf;
  private readonly moving: Buf;
  private readonly fans: Buf;
  private readonly rays: Buf;
  private readonly tex: Record<'env' | 'reach' | 'shadow' | 'scr', WebGLTexture>;
  private readonly shadowFb: WebGLFramebuffer;
  private readonly shade = shadeOf();
  private sm = new Float32Array(16);
  private look = '';
  private c: Case | null = null;
  private beams: readonly Beam[] = [];
  private dirty = true;
  private tv = 1;

  /** WebGL2 を使えなければ投げる（getGL2）。描けるようになるのは prepare の後 */
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly eye: Eye,
  ) {
    const gl = getGL2(cv, { antialias: true, alpha: false });
    this.gl = gl;
    for (const [k, [v, f]] of Object.entries(PROGRAMS)) this.progs.set(k as Name, startProgram(gl, v, f));
    this.walls = this.buffer([3, 3, 3, 3], FLOATS);
    this.still = this.buffer([3, 3, 3, 3], FLOATS);
    this.moving = this.buffer([3, 3, 3, 3], FLOATS);
    this.fans = this.buffer([4], 4);
    this.rays = this.buffer([3, 3, 4, 1], RAY_FLOATS);
    this.fill(this.fans, fans(), 4);

    const env = this.texture(gl.TEXTURE_2D, gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, COLS, 2);
    const scr = this.texture(gl.TEXTURE_2D, gl.LINEAR);
    const reach = this.texture(gl.TEXTURE_2D_ARRAY, gl.NEAREST);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R32F, MAP, MAP, LIGHTS);
    const shadow = this.texture(gl.TEXTURE_2D, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    this.tex = { env, reach, shadow, scr };
    this.shadowFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    for (const p of this.progs.values()) await programReady(this.gl, p);
    this.ready = true;
  }

  /** テレビの画面の絵を替える */
  screen(c: HTMLCanvasElement, on: boolean): void {
    const { gl } = this;
    this.tv = Number(on);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.scr);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  }

  /** 物の置き方と光の道すじを替える */
  place(c: Case, beams: readonly Beam[], press: number): void {
    const { gl } = this;
    const look = `${c.day},${c.lamp > 0}`;
    if (look !== this.look) {
      this.look = look;
      this.fill(this.walls, shell(c.day, this.shade).d);
      this.fill(this.still, furniture(c.day, c.lamp > 0).d);
      this.sm = shadowMatrix(c.day) as typeof this.sm;
    }
    this.c = c;
    this.beams = beams;
    this.press(press);
    this.dirty = true;
    const list = solids(c.box);
    const d = new Float32Array(MAP * MAP);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex.reach);
    beams.forEach(({ pose, r }, i) => {
      for (const s of [0, 1] as const) {
        reachMap(list, sourceOf(pose, r, s === 1), s, d);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i + 2 * s, MAP, MAP, 1, gl.RED, gl.FLOAT, d);
      }
    });
    this.fill(
      this.rays,
      beams.flatMap(({ pose, r, ray }, i) => rayPath(pose, r, i, ray)),
      RAY_FLOATS,
    );
  }

  /** 押しているボタンを替える。-1 なら押していない */
  press(n: number): void {
    const { c } = this;
    if (c) this.fill(this.moving, movable(c.me, c.other, c.box, n).d);
  }

  /** 光の点滅の並び。リモコンごとに 1 行 */
  pattern(list: readonly { on: readonly Span[]; end: number }[]): void {
    const { gl } = this;
    const d = new Uint8Array(COLS * 2);
    list.forEach(({ on, end }, r) => {
      for (const [a, b] of on) {
        const [x0, x1] = [(a / end) * COLS, (b / end) * COLS];
        for (let x = Math.floor(x0); x < Math.min(COLS, x1); x++) {
          const v = 255 * Math.min(1, x + 1 - x0, x1 - x);
          d[r * COLS + x] = Math.max(d[r * COLS + x], v);
        }
      }
    });
    gl.bindTexture(gl.TEXTURE_2D, this.tex.env);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, COLS, 2, gl.RED, gl.UNSIGNED_BYTE, d);
  }

  draw(live: Live): void {
    const { gl, cv, c } = this;
    if (!this.ready || !c) return;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    if (this.dirty) this.shadows();
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { env, reach, shadow, scr } = this.tex;
    [env, reach, shadow, scr].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(t === reach ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, t);
    });
    gl.activeTexture(gl.TEXTURE0);

    const u = this.use('room', live);
    gl.uniformMatrix4fv(u('sm'), false, this.sm);
    gl.uniform3fv(u('eye'), this.eye.pos);
    gl.uniform3fv(u('sun'), SUN);
    gl.uniform3fv(u('room'), ROOM);
    gl.uniform1i(u('shadow'), 2);
    gl.uniform1i(u('scr'), 3);
    gl.uniform1f(u('day'), Number(c.day));
    gl.uniform1f(u('tv'), this.tv);
    gl.uniform1f(u('expo'), c.day ? 1.2 : 1.15);
    gl.uniform1f(u('show'), Number(live.on));
    gl.uniform1f(u('dim'), this.dim);
    for (const b of [this.walls, this.still, this.moving]) this.go(b);
    if (live.on) this.infrared(live);
    gl.bindVertexArray(null);
  }

  /** 影の地図を作る */
  private shadows(): void {
    const { gl } = this;
    this.dirty = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    gl.useProgram(this.progs.get('depth') ?? null);
    gl.uniformMatrix4fv(this.where('depth', 'sm'), false, this.sm);
    this.go(this.still);
    this.go(this.moving);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** 光の面と道すじを、部屋の上に足す */
  private infrared(live: Live): void {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    gl.depthMask(false);
    const f = this.use('fan', live);
    gl.uniform3fv(f('eye'), this.eye.pos);
    /* すぐ近くの壁に向けたときは、照り返しと重なって明るくなりすぎるので抑える */
    const r0 = this.beams[0]?.r;
    gl.uniform1f(f('gain'), 0.4 + (r0 ? (0.22 * r0.direct) / r0.e : 0));
    this.go(this.fans);
    const r = this.use('ray', live);
    gl.uniform2f(r('px'), this.cv.width, this.cv.height);
    this.go(this.rays);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /** プログラムを選び、視点と光の値を渡す */
  private use(name: Name, live: Live): (n: string) => WebGLUniformLocation | null {
    const { gl, beams } = this;
    const u = (n: string): WebGLUniformLocation | null => this.where(name, n);
    gl.useProgram(this.progs.get(name) ?? null);
    gl.uniformMatrix4fv(u('m'), false, this.eye.m);
    const all = Array.from({ length: LIGHTS }, (_, w) => {
      const i = w & 1;
      const b = beams[i];
      const none: P3 = [0, 0, -1];
      const { o, a } = b ? sourceOf(b.pose, b.r, w > 1) : { o: none, a: none };
      return {
        o,
        a,
        s: side(a),
        now: live.now[i] ?? -1,
        span: live.span[i] ?? 1,
        k: b && live.on ? b.k : 0,
        before: b && w > 1 ? b.r.spotD : 0,
      };
    });
    gl.uniform3fv(
      u('from'),
      all.flatMap((v) => v.o),
    );
    gl.uniform3fv(
      u('axis'),
      all.flatMap((v) => v.a),
    );
    gl.uniform3fv(
      u('side'),
      all.flatMap((v) => v.s),
    );
    gl.uniform4fv(
      u('now'),
      all.map((v) => v.now),
    );
    gl.uniform4fv(
      u('span'),
      all.map((v) => v.span),
    );
    gl.uniform4fv(
      u('power'),
      all.map((v) => v.k),
    );
    gl.uniform4fv(
      u('before'),
      all.map((v) => v.before),
    );
    gl.uniform1f(u('idle'), live.idle);
    gl.uniform1f(u('flight'), live.flight);
    gl.uniform1i(u('env'), 0);
    gl.uniform1i(u('reach'), 1);
    return u;
  }

  private where(p: Name, n: string): WebGLUniformLocation | null {
    const key = `${p}.${n}`;
    const old = this.found.get(key);
    if (old !== undefined) return old;
    const at = this.gl.getUniformLocation(this.progs.get(p) as WebGLProgram, n);
    this.found.set(key, at);
    return at;
  }
  private buffer(parts: readonly number[], stride: number): Buf {
    const { gl } = this;
    const a = gl.createVertexArray();
    const b = gl.createBuffer();
    gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    let o = 0;
    parts.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4);
      o += n;
    });
    return { a, b, n: 0 };
  }
  private fill(b: Buf, d: readonly number[], stride = FLOATS): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    b.n = d.length / stride;
  }
  private texture(k: number, filter: number): WebGLTexture {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(k, t);
    gl.texParameteri(k, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(k, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(k, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(k, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private go(b: Buf): void {
    this.gl.bindVertexArray(b.a);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, b.n);
  }
}
