/**
 * アナログの画面。すべてのサンプルを 1 回ずつ描いて光をためる（Beam）。
 * 絵が動いていない間に設定や再生位置が変わったら、今の位置の音と今の設定で 1 枚を描き直す
 */
import { type AudioIn, cutLoop, DRAIN_PAD, type Fresh, NB } from '@lib/audio-input/capture';
import { DV } from '@lib/ui/scope';
import { Beam, type BeamOpt } from './beam';
import { upsample } from './upsample';

/** 表示する波形: 直近 NB 点のコピーと、トリガの位置（サンプルの番号） */
export interface Wave {
  L: Float32Array;
  R: Float32Array;
  c: number;
  fs: number;
}
/** 画面の設定のうち、アナログの描画が読むもの */
export interface Scene {
  view: 'yt' | 'xy';
  run: boolean;
  /** 1 div の時間 [s]・トリガ位置・描くチャンネル */
  hd: number;
  pos: number;
  ch1: boolean;
  ch2: boolean;
  /** リサジューの軸と、端の振幅 */
  xy: 'xy' | 'ms';
  xr: number;
  /** 振幅 v の高さ（表示窓の y） */
  y: (v: number, ch: 1 | 2) => number;
  /** 直近 NB 点から、トリガに合わせた波形を作る */
  trig: (L: Float32Array, R: Float32Array, fs: number) => Wave;
}

/** 表示窓の幅と、リサジューの中心（どちらも SVG の単位） */
const W = 10 * DV,
  H = 8 * DV,
  MID = H / 2;
/** 波形とリサジューの viewBox（oscilloscope.astro の SVG と同じ） */
const VIEW = { yt: [-50, -14, 462, 354], xy: [-8, -8, 336, 336] } as const;
/** 線を描く範囲（目盛りの内側。ふちの線が欠けないよう少し広げる） */
const CLIP = { yt: [-2, -2, W + 4, H + 4], xy: [-2, -2, H + 4, H + 4] } as const;
/** 止まっている波形を間引く標本化周波数の上限 [Hz] */
const YT_FS = 50000;
/** 止まっている絵に描く長さ [s]（波形は掃引を重ねる時間） */
const STILL = { yt: 0.1, xy: 0.15 };
/** 再生していないのに位置がこれより動いたら、頭出しとみて描き直す [s] */
const SEEK = 0.05;
/** 補間の倍率。線がなめらかに見える細かさにそろえる */
export const fineness = (fs: number): number => (fs <= 50000 ? 4 : fs <= 100000 ? 2 : 1);

/** サンプルの列を、点の間を補いながら X-Y の線にする */
export function feedXy(beam: Pick<Beam, 'move' | 'line'>, s: Fresh, o: Pick<Scene, 'xy' | 'xr'>): void {
  const u = fineness(s.fs),
    l = upsample(s.L, s.n, u),
    r = upsample(s.R, s.n, u),
    dt = 1 / (s.fs * u),
    ms = o.xy === 'ms',
    k = MID / o.xr;
  for (let i = 0; i < l.length; i++) {
    const x = MID + (ms ? (r[i] - l[i]) * Math.SQRT1_2 : l[i]) * k,
      y = MID - (ms ? (l[i] + r[i]) * Math.SQRT1_2 : r[i]) * k;
    if (i) beam.line(x, y, dt, (l.length - 1 - i) * dt, false);
    else beam.move(x, y);
  }
}

/** 波形を 1 回ぶん掃引する。光の量は dt [s] のぶんにする */
export function feedYt(beam: Pick<Beam, 'move' | 'line'>, w: Wave, o: Scene, dt: number): void {
  const x0 = o.pos * W,
    k = DV / (o.hd * w.fs),
    i0 = Math.max(0, Math.floor(w.c - x0 / k)),
    i1 = Math.min(w.L.length - 1, Math.ceil(w.c + (W - x0) / k)),
    e = dt / Math.max(1, i1 - i0);
  for (const ch of [1, 2] as const) {
    if (!(ch === 1 ? o.ch1 : o.ch2)) continue;
    const a = ch === 1 ? w.L : w.R;
    for (let i = i0; i <= i1; i++) {
      const x = x0 + (i - w.c) * k,
        y = Math.max(-60, Math.min(H + 60, o.y(a[i], ch)));
      if (i === i0) beam.move(x, y);
      else beam.line(x, y, e, 0, ch === 2);
    }
  }
}

export class AnalogView {
  private readonly beam: Beam;
  /** 止まっている絵を描き直す */
  private dirty = true;
  /** 最後に描いたファイルの位置 [s] と、最後に描いた波形 */
  private held = 0;
  private seen: Wave | null = null;
  private prev = 0;

  /** WebGL2 が使えなければ例外を投げる */
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly a: AudioIn,
    opt: BeamOpt,
  ) {
    this.beam = new Beam(cv, opt);
    new ResizeObserver(() => this.refit()).observe(cv);
  }

  setOpt(opt: BeamOpt): void {
    this.beam.opt = opt;
    this.dirty = true;
  }
  /** 入力が変わった。新しい入力の今の位置から描く */
  newInput(): void {
    this.held = this.a.pos;
    this.dirty = true;
  }
  /** 絵に反映する設定が変わった */
  redraw(): void {
    this.dirty = true;
  }
  /** たまった光を消して、波形・リサジューの画面に切り替える */
  setView(v: Scene['view']): void {
    this.beam.view = VIEW[v];
    this.beam.clip = CLIP[v];
    this.beam.clear();
    this.refit();
    this.dirty = true;
  }
  private refit(): void {
    const q = Math.min(2, devicePixelRatio);
    if (this.beam.resize(Math.round(this.cv.clientWidth * q), Math.round(this.cv.clientHeight * q))) this.dirty = true;
  }

  /** 1 フレームを描く。止まっている絵のために波形を取り直したら、それを返す */
  frame(now: number, fresh: boolean, w: Wave | null, o: Scene): Wave | null {
    const dt = Math.min(0.1, Math.max(0, (now - this.prev) / 1000)),
      { a } = this,
      s = a.drain();
    this.prev = now;
    if (o.run && fresh) {
      if (o.view === 'yt') {
        if (w) feedYt(this.beam, w, o, dt);
      } else if (s) feedXy(this.beam, s, o);
      this.beam.draw(dt);
      this.held = a.pos;
      this.seen = w;
      this.dirty = false;
      return w;
    }
    const moved = o.run && a.src === 'file' && Math.abs(a.pos - this.held) > SEEK;
    if (moved) this.held = a.pos;
    if (!this.dirty && !moved && this.seen === w) return w;
    this.dirty = false;
    this.seen = this.still(w, o);
    return this.seen;
  }

  private still(w: Wave | null, o: Scene): Wave | null {
    const { a } = this,
      art = a.src === 'file' ? a.art : null;
    let out = w;
    this.beam.clear();
    if (o.view === 'yt') {
      if (o.run && art) out = this.waveAt(art, o);
      if (out) feedYt(this.beam, out, o, STILL.yt);
    } else {
      const s = art ? this.tailAt(art) : tail(o.run ? a : w);
      if (s) feedXy(this.beam, s, o);
    }
    this.beam.draw(0);
    return out;
  }
  /** 今の位置までの NB 点の波形。高い周波数の音は間引き、動いている間と同じ長さの時間を持たせる */
  private waveAt(b: AudioBuffer, o: Scene): Wave {
    const q = Math.ceil(b.sampleRate / YT_FS),
      n = NB * q,
      s = cutLoop(b, Math.max(0, Math.round(this.held * b.sampleRate) - n), n),
      thin = (x: Float32Array) => (q === 1 ? x : Float32Array.from({ length: NB }, (_, i) => x[i * q]));
    return o.trig(thin(s.L), thin(s.R), b.sampleRate / q);
  }
  /** 今の位置までの音（リサジュー） */
  private tailAt(b: AudioBuffer): Fresh {
    const fs = b.sampleRate,
      n = stillLen(fs),
      i0 = Math.max(0, Math.round(this.held * fs) - n);
    return { ...cutLoop(b, i0 - DRAIN_PAD, n + 2 * DRAIN_PAD + 1), n, fs };
  }
}

const stillLen = (fs: number): number => Math.min(NB - 2 * DRAIN_PAD - 1, Math.round(fs * STILL.xy));
/** 直近 NB 点の末尾（リサジュー）。まだ音がなければ null */
function tail(s: { L: Float32Array; R: Float32Array; fs: number } | null): Fresh | null {
  if (!s || !(s.L.some(Boolean) || s.R.some(Boolean))) return null;
  const n = stillLen(s.fs),
    i0 = NB - (n + 2 * DRAIN_PAD + 1);
  return { L: s.L.slice(i0), R: s.R.slice(i0), n, fs: s.fs };
}
