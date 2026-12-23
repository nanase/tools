/**
 * WebGL2 の描画: 場面の絵を初めて使うときに作り、シェーダで 1 枚を描く。
 * 立体の計算は Worker（parts.ts）で、絵を焼く GPU の仕事は少しずつ積み、作っている間も操作が止まらないようにする
 */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { perfNow } from '@lib/num/clock';
import { type Art, makeArt, type Steps } from './art';
import { Baker } from './bake/gl';
import {
  BIKE_MID,
  CAR_MID,
  CAR_VIEW,
  GOLF,
  GOLF_V0,
  GOLF_VIEW,
  HELI_VIEW,
  type Inputs,
  MOTO_VIEW,
  type Subject,
  TRAIN_MID,
  TRAIN_VIEW,
  type View,
} from './motion';
import { makeParts } from './parts';
import { FRAG, SUBJECT_ID, VERT } from './shader';

const VIEWS: Record<Subject, View> = {
  prop: [0, 0, 1, 1],
  train: TRAIN_VIEW,
  car: CAR_VIEW,
  golf: GOLF_VIEW,
  moto: MOTO_VIEW,
  heli: HELI_VIEW,
};
export interface Frame {
  subject: Subject;
  p: Inputs;
  /** 羽の数・逆回転（プロペラ） */
  nb: number;
  rev: boolean;
  /** 最初の行の露光の始まりの時刻 */
  t0: number;
  /** 0: 上から下、1: 左から右 */
  dir: 0 | 1;
  /** 読み出した行の割合（1 で全部）と、まだ読み出していない行に描く今の時刻 */
  cut: number;
  now: number;
  /** 露光の間に平均する時刻の数 */
  k: number;
}

/** GPU に一度に積む仕事の目安 [ms]。画面の更新（16.7 ms）より短くし、描画の時間を残す */
const SLICE_MS = 12;
/** GPU の仕事が終わったかを確かめる間隔 [ms] */
const POLL_MS = 2;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 作っている途中の絵 */
interface Job {
  s: Subject;
  on: boolean;
  stop: () => void;
}

export class RsRenderer {
  readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly u = new Map<string, WebGLUniformLocation | null>();
  private readonly baker: Baker;
  private readonly arts = new Map<Subject, Art>();
  private readonly vao: WebGLVertexArrayObject;
  private job: Job | null = null;
  /** 描くコマの真ん中の時刻 */
  private mid = 0;
  /** シェーダの準備が終わると解決する。それまで draw を呼ばない */
  readonly ready: Promise<void>;

  /** art は場面の絵ができたとき、fail は 1 枚も作れなかったときに呼ぶ */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly on: { art: () => void; fail: (s: Subject, e: unknown) => void },
  ) {
    const gl = getGL2(canvas, { antialias: false, alpha: false, preserveDrawingBuffer: false });
    this.gl = gl;
    this.prog = startProgram(gl, VERT, FRAG, 'aPos');
    this.baker = new Baker(gl);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    bindFullscreenTriangle(gl);
    this.ready = Promise.all([programReady(gl, this.prog), this.baker.ready]).then(() => {
      gl.useProgram(this.prog);
      for (let i = 0; i < 6; i++) gl.uniform1i(this.loc(`uTex${i}`), i);
    });
  }

  private loc(n: string): WebGLUniformLocation | null {
    if (!this.u.has(n)) this.u.set(n, this.gl.getUniformLocation(this.prog, n));
    return this.u.get(n) ?? null;
  }

  /** 場面の絵を作り始める。シェーダの準備の前に呼んでもよい。別の場面を作っていれば、そちらはやめる */
  load(s: Subject): void {
    if (this.arts.has(s) || this.job?.s === s) return;
    const parts = makeParts(s);
    this.start(s, parts.stop, async (job) => {
      const [P] = await Promise.all([parts.done, this.ready]);
      const art = await this.drive(
        makeArt(this.baker, s, P, () => this.mid),
        job,
      );
      if (art) this.arts.set(s, art);
    });
  }
  private start(s: Subject, stop: () => void, run: (job: Job) => Promise<void>): void {
    if (this.job) {
      this.job.on = false;
      this.job.stop();
    }
    const job: Job = { s, on: true, stop };
    this.job = job;
    const end = (f: () => void) => () => {
      if (this.job !== job) return;
      this.job = null;
      f();
    };
    const fail = (e: unknown) => () => {
      const art = this.arts.get(s);
      if (!art) this.on.fail(s, e);
      // 焼き直しの失敗なら、前の絵を使い続ける
      else art.turn = undefined;
    };
    run(job).then(end(this.on.art), (e) => end(fail(e))());
  }
  /** 手順を最後まで進める。積んだ仕事を GPU が終えるのを待ち、掛かった時間から次に積む段の数を決める */
  private async drive<T>(g: Steps<T>, job: Job): Promise<T | null> {
    const gl = this.gl;
    let n = 1;
    while (job.on && !gl.isContextLost()) {
      const t = perfNow();
      for (let i = 0; i < n; i++) {
        const r = g.next();
        if (r.done) return r.value;
      }
      const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      do await wait(POLL_MS);
      while (s && job.on && gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED);
      gl.deleteSync(s);
      n = Math.max(1, Math.min(2 * n, Math.round((n * SLICE_MS) / Math.max(1, perfNow() - t))));
    }
    g.return(undefined as never);
    return null;
  }

  /** 題材ごとの入力 uP */
  private params(f: Frame): [number, number, number, number] {
    const { p } = f;
    const tm = f.t0 + p.tr / 2 + p.te / 2;
    switch (f.subject) {
      case 'prop':
        return [(f.rev ? -1 : 1) * p.rps, f.nb, 0, 0];
      case 'train': {
        const v = p.kmh / 3.6;
        return [v, TRAIN_MID - 10.25 - v * tm, 0, 0];
      }
      case 'car': {
        const v = p.kmh / 3.6;
        const vb = p.bike / 3.6;
        return [v, CAR_MID - v * tm, vb, BIKE_MID - vb * tm];
      }
      case 'golf': {
        const k = p.vs / GOLF_V0;
        return [k, GOLF.smash * p.vs, 0, 0];
      }
      case 'moto':
        return [0, 0, 0, 0];
      case 'heli':
        return [p.rotor, 0, 0, 0];
    }
  }

  /** 1 枚を描く。場面の絵がまだなければ、作り始めて false を返す */
  draw(f: Frame): boolean {
    const gl = this.gl;
    const { width: w, height: h } = this.canvas;
    this.mid = f.t0 + (f.p.tr + f.p.te) / 2;
    const art = this.arts.get(f.subject);
    if (!art) {
      this.load(f.subject);
      return false;
    }
    const turn = this.job ? null : art.turn?.(this.mid);
    if (turn)
      this.start(
        f.subject,
        () => undefined,
        async (job) => {
          await this.drive(turn, job);
        },
      );
    gl.bindVertexArray(this.vao);
    gl.useProgram(this.prog);
    gl.viewport(0, 0, w, h);
    gl.uniform2f(this.loc('uR'), w, h);
    gl.uniform1i(this.loc('uS'), SUBJECT_ID[f.subject]);
    gl.uniform1i(this.loc('uDir'), f.dir);
    gl.uniform1i(this.loc('uK'), Math.max(1, Math.min(48, Math.round(f.k))));
    gl.uniform1f(this.loc('uT0'), f.t0);
    gl.uniform1f(this.loc('uTr'), f.p.tr);
    gl.uniform1f(this.loc('uTe'), f.p.te);
    gl.uniform1f(this.loc('uCut'), f.cut);
    gl.uniform1f(this.loc('uNow'), f.now);
    gl.uniform4f(this.loc('uView'), ...VIEWS[f.subject]);
    gl.uniform4f(this.loc('uP'), ...this.params(f));
    this.setArt(art);
    for (let i = 0; i < 6; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, art.tex[i] ?? null);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  private setArt(a: Art): void {
    const gl = this.gl;
    gl.uniform1i(this.loc('uFlat'), a.flat ? 1 : 0);
    // 使わない場面で 0 に戻す値
    gl.uniform3fv(this.loc('uW'), new Float32Array(12));
    gl.uniform1f(this.loc('uPeriod'), 0);
    for (const [k, v] of Object.entries(a.f1 ?? {})) gl.uniform1f(this.loc(k), v);
    for (const [k, v] of Object.entries(a.f2 ?? {})) gl.uniform2f(this.loc(k), ...v);
    for (const [k, v] of Object.entries(a.f4 ?? {})) gl.uniform4f(this.loc(k), ...v);
    for (const [k, v] of Object.entries(a.f3v ?? {})) gl.uniform3fv(this.loc(k), v);
  }
}
