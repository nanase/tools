/** ふたを外したカセットとデッキの立体（WebGL2） */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Pose } from '@lib/ui/turn';
import type { Place } from './causes';
import { FRAG, SHADOW_FRAG, SHADOW_VERT, VERT } from './deck-shader';
import { SPEED } from './head';
import { add, apply, look, type M, move, mul, ortho, persp, rotY, unit, type V } from './mat';
import { CAP_X, ERASE_X, FACE, HUB, MID, type Name, parts, R_SUP, R_TAKE, ROLL } from './parts';

interface Skin {
  c: V;
  metal?: number;
  gloss?: number;
  kind?: number;
  cast?: boolean;
}
const STEEL: Skin = { c: [0.74, 0.75, 0.77], metal: 1, gloss: 0.9 },
  IVORY: Skin = { c: [0.8, 0.79, 0.74], gloss: 0.4, kind: 3 };
const SHELL: Skin = { c: [0.055, 0.062, 0.072], gloss: 0.55, kind: 3 };
const TAPE_C: V = [0.115, 0.062, 0.04];
/** 見る所ごとの、注視点・距離・向き（左右・上下） */
interface View {
  at: V;
  d: number;
  yaw: number;
  pitch: number;
}
const VIEWS: Record<Place, View> = {
  all: { at: [0, 0, 15], d: 205, yaw: 0, pitch: 1.0 },
  head: { at: [1, 4, 32], d: 88, yaw: -0.32, pitch: 0.86 },
  capstan: { at: [CAP_X, 4, 33], d: 86, yaw: 0.3, pitch: 0.86 },
  tape: { at: [-8, 4, 28], d: 98, yaw: -0.36, pitch: 0.86 },
  reel: { at: [-HUB + 3, 4, 3], d: 104, yaw: -0.16, pitch: 0.88 },
};
/** 視点を移す時間 [s] */
const TRIP = 1.8;
/** 図の名札と、拡大図へ引く線の根元 */
export const SPOTS: Record<Place, V> = {
  all: [0, MID + 1, FACE - 1.2],
  head: [0, MID + 1, FACE - 1.2],
  capstan: [CAP_X, MID + 2, FACE],
  tape: [0, MID + 1, FACE - 1.2],
  reel: [-HUB - R_SUP + 1.5, MID + 2, 4],
};
export const TAGS: { s: string; p: V; dx: number; dy: number; on: Place[] }[] = [
  { s: '録音再生ヘッド', p: [0, MID + 3, FACE + 9], dx: 0, dy: 74, on: ['all', 'head', 'tape'] },
  { s: '消去ヘッド', p: [ERASE_X, MID + 4, FACE + 6], dx: -52, dy: 48, on: ['all', 'head', 'tape'] },
  { s: 'キャプスタン', p: [CAP_X, MID + 7, FACE - 1.1], dx: 44, dy: -52, on: ['all', 'capstan'] },
  { s: 'ゴムのローラー', p: [CAP_X + 5, MID + 4, FACE + 8], dx: 70, dy: 44, on: ['all', 'capstan'] },
  { s: 'フェルト', p: [-1.4, MID + 1.9, FACE - 2.4], dx: -46, dy: -58, on: ['head', 'tape'] },
];
interface G {
  gl: WebGL2RenderingContext;
  a: WebGLProgram;
  b: WebGLProgram;
  u: (k: string) => WebGLUniformLocation | null;
  s: (k: string) => WebGLUniformLocation | null;
  map: WebGLTexture;
  to: WebGLFramebuffer;
  m: Record<Name, { vao: WebGLVertexArrayObject; n: number }>;
}
const SUN = unit([-0.5, 0.88, -0.36]);
export class Deck {
  private g: G | null = null;
  private vp: M = new Float32Array(16);
  private w = 1;
  private h = 1;
  private cam = VIEWS.all;
  /** 視点を移す前・移した後の見る所と、移した割合 */
  private from = VIEWS.all;
  private to: Place = 'all';
  private k = 1;
  constructor(private readonly cv: HTMLCanvasElement) {}
  async init(): Promise<void> {
    const gl = getGL2(this.cv, { antialias: true, alpha: false }),
      a = startProgram(gl, VERT, FRAG, 'aPos'),
      b = startProgram(gl, SHADOW_VERT, SHADOW_FRAG, 'aPos');
    await programReady(gl, a);
    await programReady(gl, b);
    const nl = gl.getAttribLocation(a, 'aNormal'),
      m = Object.fromEntries(
        Object.entries(parts()).map(([k, d]) => {
          const vao = gl.createVertexArray();
          gl.bindVertexArray(vao);
          gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
          gl.enableVertexAttribArray(nl);
          gl.vertexAttribPointer(nl, 3, gl.FLOAT, false, 24, 12);
          return [k, { vao, n: d.length / 6 }];
        }),
      ) as G['m'],
      map = gl.createTexture(),
      to = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const loc = (p: WebGLProgram) => {
      const c = new Map<string, WebGLUniformLocation | null>();
      return (k: string) => {
        if (!c.has(k)) c.set(k, gl.getUniformLocation(p, k));
        return c.get(k) ?? null;
      };
    };
    this.g = { gl, a, b, u: loc(a), s: loc(b), map, to, m };
  }
  /** 視点を place へ、dt [s] だけ近づける。まだ動いていれば真 */
  aim(place: Place, dt: number): boolean {
    if (place !== this.to) {
      this.from = this.cam;
      this.to = place;
      this.k = 0;
    }
    if (this.k === 1) return false;
    this.k = Math.min(1, this.k + dt / TRIP);
    const k = this.k ** 3 * (this.k * (this.k * 6 - 15) + 10),
      { from } = this,
      to = VIEWS[place],
      f = (a: number, b: number): number => a + (b - a) * k;
    this.cam = {
      at: [f(from.at[0], to.at[0]), f(from.at[1], to.at[1]), f(from.at[2], to.at[2])],
      d: f(from.d, to.d),
      yaw: f(from.yaw, to.yaw),
      pitch: f(from.pitch, to.pitch),
    };
    return this.k < 1;
  }
  /** 寄って見ているほど、巻いたテープを遅く回す割合。大きく映っても、画面の上の速さを変えない */
  get ease(): number {
    return this.cam.d / VIEWS.all.d;
  }
  /** ran はテープを送った時間 [s]、turn は手で回した角度、glow は部品ごとの強調の強さ */
  draw(
    w: number,
    h: number,
    dpr: number,
    { ran, turn, glow }: { ran: number; turn: Pose; glow: Partial<Record<Name, number>> },
  ): void {
    if (!this.g) return;
    const { gl, a, b, u, s, map, to, m } = this.g,
      W = Math.round(w * dpr),
      H = Math.round(h * dpr);
    resizeCanvas(this.cv, w, h, dpr);
    this.w = w;
    this.h = h;
    const c = this.cam,
      asp = w / h,
      yaw = c.yaw + turn.yaw,
      p = Math.max(0.35, Math.min(1.5, c.pitch + turn.pitch)),
      d = c.d * Math.max(1, 1.5 / asp),
      eye = add(c.at, [Math.sin(yaw) * Math.cos(p) * d, Math.sin(p) * d, Math.cos(yaw) * Math.cos(p) * d]);
    this.vp = mul(persp(0.5, asp, 5, 900), look(eye, c.at));
    const lk = Math.max(0.42, Math.min(1, c.d / 205)),
      lc: V = [c.at[0] * (1 - lk), 0, 14 + (c.at[2] - 14) * (1 - lk)],
      light = mul(ortho(92 * lk, 78 * lk, 10, 320), look(add(lc, SUN, 150), lc)),
      /* 円の巻きは、テープの速さで半径に応じて回る */
      r1 = rotY((SPEED * ran) / R_SUP),
      r2 = rotY((SPEED * ran) / R_TAKE),
      L = move(-HUB, 0, 0),
      R = move(HUB, 0, 0),
      id = move(0, 0, 0),
      brown: Skin = { c: TAPE_C, gloss: 0.7, kind: 1 },
      list: [Name, M, Skin][] = [
        ['deck', id, { c: [0.062, 0.066, 0.072], metal: 0.7, gloss: 0.4, kind: 2, cast: false }],
        ['floor', id, SHELL],
        ['wall', id, SHELL],
        ['liner', id, { c: [0.2, 0.205, 0.21], gloss: 0.5 }],
        ['screws', id, { ...SHELL, c: [0.08, 0.09, 0.1] }],
        ['pack1', mul(L, r1), brown],
        ['pack2', mul(R, r2), brown],
        ['hub', mul(L, r1), IVORY],
        ['hub', mul(R, r2), IVORY],
        ['spindle', mul(L, r1), { c: [0.1, 0.1, 0.11], gloss: 0.6 }],
        ['spindle', mul(R, r2), { c: [0.1, 0.1, 0.11], gloss: 0.6 }],
        ['tape', id, { c: TAPE_C, gloss: 1 }],
        ['roller', mul(move(-ROLL[0], 0, ROLL[1]), rotY((SPEED * ran) / 3.1)), IVORY],
        ['roller', mul(move(ROLL[0], 0, ROLL[1]), rotY((SPEED * ran) / 3.1)), IVORY],
        ['pin', move(-ROLL[0], 0, ROLL[1]), STEEL],
        ['pin', move(ROLL[0], 0, ROLL[1]), STEEL],
        ['felt', id, { c: [0.62, 0.56, 0.44], gloss: 0, kind: 4 }],
        ['spring', id, { c: [0.8, 0.5, 0.26], metal: 1, gloss: 0.8 }],
        ['shield', id, { ...STEEL, c: [0.5, 0.51, 0.53] }],
        ['base', id, { c: [0.34, 0.345, 0.355], metal: 0.9, gloss: 0.6, kind: 2 }],
        ['can', id, STEEL],
        ['epoxy', id, { c: [0.03, 0.03, 0.035], gloss: 0.5 }],
        ['erase', id, { c: [0.68, 0.66, 0.6], gloss: 0.5 }],
        ['eraseCan', id, { c: [0.05, 0.05, 0.055], gloss: 0.5 }],
        [
          'rubber',
          mul(move(CAP_X, 0, FACE + 6.6), rotY(-(SPEED * ran) / 6.5)),
          { c: [0.035, 0.036, 0.038], gloss: 0.28, kind: 3 },
        ],
        ['core', move(CAP_X, 0, FACE + 6.6), STEEL],
        ['arm', id, { ...STEEL, c: [0.55, 0.56, 0.57] }],
        ['capstan', move(CAP_X, 0, FACE - 1.12), STEEL],
        ['collar', move(CAP_X, 0, FACE - 1.12), { ...STEEL, c: [0.75, 0.58, 0.32] }],
        ['bolts', id, { ...STEEL, c: [0.62, 0.6, 0.55] }],
        ['guide', id, STEEL],
        ['wires', id, { c: [0.5, 0.09, 0.07], gloss: 0.5 }],
      ];
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.viewport(0, 0, 2048, 2048);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(b);
    gl.uniformMatrix4fv(s('uLight'), false, light);
    for (const [k, at, q] of list) {
      if (q.cast === false) continue;
      gl.uniformMatrix4fv(s('uPlace'), false, at);
      gl.bindVertexArray(m[k].vao);
      gl.drawArrays(gl.TRIANGLES, 0, m[k].n);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.05, 0.055, 0.062, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(a);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.uniform1i(u('uShadow'), 0);
    gl.uniformMatrix4fv(u('uView'), false, this.vp);
    gl.uniformMatrix4fv(u('uLight'), false, light);
    gl.uniform3fv(u('uEye'), eye);
    gl.uniform3fv(u('uSun'), SUN);
    for (const [k, at, q] of list) {
      gl.uniformMatrix4fv(u('uPlace'), false, at);
      gl.uniform3fv(u('uColor'), q.c);
      gl.uniform1f(u('uMetal'), q.metal ?? 0);
      gl.uniform1f(u('uGloss'), q.gloss ?? 0.4);
      gl.uniform1i(u('uKind'), q.kind ?? 0);
      gl.uniform1f(u('uGlow'), glow[k] ?? 0);
      gl.bindVertexArray(m[k].vao);
      gl.drawArrays(gl.TRIANGLES, 0, m[k].n);
    }
  }
  at(p: V): [number, number] {
    const q = apply(this.vp, p);
    return [((q[0] + 1) / 2) * this.w, ((1 - q[1]) / 2) * this.h];
  }
}
