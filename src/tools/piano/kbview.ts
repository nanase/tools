/**
 * 鍵盤の上に重ねる図（弦の図の代わり）。canvas に描く。
 * - 弦の振動: 振れている弦を、振れの大きさを幅にした紡錘形の輪郭で描き、楽譜と同じ一定の速さで鍵盤から上へ流す。
 *   打弦された弦は紫の面、共鳴弦は緑の中空の輪郭。
 *   明るい地（暗い配色では墨色）で、左上にダンパーペダルの LED
 * - 楽譜: 曲の音符を、鍵盤の側を濃くした柱にして上から鍵盤へ落とす（白鍵の音は青、黒鍵の音は緑。どちらも同じ幅）。
 *   柱の下端が今の線に届くと押した鍵の色に変わり、鳴っている間は今の線で削れるように短くなる。音名は鳴っている音にだけ付ける。
 *   背景は小節ごとに塗り分け、左に小節の番号、右に秒の目盛り。右端の溝がダンパーペダルを踏んでいる区間で、今の位置に LED
 * 横位置と高さは鍵盤の図（keys.ts）と同じ単位で、図の幅に合わせて拡大する。色は .a-kb の CSS 変数（style.css）
 */

import { KEY_HI, KEY_LO, KEYS } from '@lib/acoustics/piano/strings';
import { pixelRatio } from '@lib/gfx/canvas';
import { parseRgb } from '@lib/gfx/color';
import { isBlack, noteName } from '@lib/music/note';
import { perfNow } from '@lib/num/clock';
import { ampDb } from '@lib/num/db';
import { frameLoop } from '@lib/ui/frame-loop';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { FIG_KY, FIG_W, type KbView, keyMid, keyRect, type StringVel } from './keys';

/** 描く範囲の下端（図の単位。鍵盤の少し上） */
const BOT = FIG_KY - 4;
/** 弦の振動: 0 dB にする弦の速さの振幅 [m/s]（mf で打った弦がほぼ 0 dB）と、描く範囲 [dB] */
const A_REF = 5,
  RANGE = 40;
/** 楽譜: 見せる先の時間 [s]、音符を描く範囲の上端（図の単位）と、音符の幅（白鍵も黒鍵も同じ幅で、鍵の中心に置く） */
export const ROLL_S = 4;
const R_TOP = 16,
  NOTE_W = 8;
/** 流れる速さ [図の単位/s]。楽譜は R_TOP〜BOT に ROLL_S 秒先まで、弦の振動も同じ速さで流す */
const PXS = (BOT - R_TOP) / ROLL_S;
/** 弦の振動: 残す履歴 [s]（図の上端まで） */
export const HIST_S = BOT / PXS;
/** 図の上端より上に続ける背景の高さの上限（図の単位。style.css の --pno-top を図の単位にした大きさより大きくする）と、そこまで描くための履歴 [s] */
const HEAD = 14,
  KEEP_S = HIST_S + HEAD / PXS;
/** 弦の振動: 履歴を取る間隔 [s] と、履歴の行の数 */
const ROW_S = 1 / 60,
  ROWS = Math.ceil(KEEP_S / ROW_S) + 2;
/** 弦の振動: 履歴の 1 行の高さ（図の単位。1 行だけの振動もこの高さの輪郭にする） */
const ROW_H = ROW_S * PXS;
/** 弦の振動: 濃さ 1 のときの輪郭の半幅（図の単位）。打弦された弦・共鳴弦 */
const HIT_HW = 4.2,
  RES_HW = 2.3;
/** 弦の振動: 共鳴弦の輪郭の、濃さ 0 のときの半幅の比（共鳴は弱いので、細くなりすぎて中空に見えなくならないように） */
const RES_W0 = 0.35;
/** 楽譜: 小節の線の左右の端・秒の目盛りの右端・秒の文字の右端・ペダルの溝の左端と幅（図の単位） */
const BAR_X0 = 44,
  BAR_X1 = 938,
  SEC_X = 955,
  SEC_X_TXT = 980,
  PED_X = 987.4,
  PED_W = 3;

/** 弦の速さの振幅 a [m/s] の濃さ（0〜1。RANGE dB より小さければ 0） */
export const levelOf = (a: number): number =>
  a > 0 ? Math.min(1, Math.max(0, (ampDb(a / A_REF) + RANGE) / RANGE)) : 0;

/** 弦の振動: age 秒前の高さ（図の単位。等間隔で、HIST_S 秒前で上端） */
export const ageY = (age: number): number => BOT - age * PXS;

/** 楽譜の音符（拍） */
export interface RollNote {
  /** 鍵・打つ拍・長さ [拍] */
  n: number;
  t: number;
  d: number;
}
/** 楽譜の図に描くもの。時刻は今からの秒（負は過ぎた時刻） */
export interface RollView {
  notes: { key: number; t0: number; t1: number }[];
  /** ペダルを踏んでいる区間 */
  ped: [number, number][];
  /** 小節の先頭と小節の番号 */
  bars: { t: number; n: number }[];
  /** 今の小節の番号（最初の小節の前は 0） */
  cur: number;
}

/** 拍の列 xs（昇順）で、x 以上の最初の位置 */
function lower(xs: readonly number[], x: number): number {
  let a = 0,
    b = xs.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (xs[m] < x) a = m + 1;
    else b = m;
  }
  return a;
}

/** 音符の拍の列（曲ごとに 1 回作る） */
const beatCache = new WeakMap<readonly RollNote[], number[]>();
function beatsOf(notes: readonly RollNote[]): number[] {
  let ts = beatCache.get(notes);
  if (!ts) {
    ts = notes.map((x) => x.t);
    beatCache.set(notes, ts);
  }
  return ts;
}

/**
 * 楽譜の図の中身。notes は打つ拍の順、maxD は最も長い音符の拍、ped はペダルを踏む区間 [拍]、starts は小節の先頭の拍、
 * beat は今の拍、sec は今から拍 b までの秒（テンポの変化を含む）。span 秒先までと、少し前に過ぎたものを返す
 */
export function rollWindow(
  notes: readonly RollNote[],
  starts: readonly number[],
  maxD: number,
  ped: readonly (readonly [number, number])[],
  beat: number,
  sec: (b: number) => number,
  span = ROLL_S,
): RollView {
  const out: RollView = { notes: [], ped: [], bars: [], cur: 0 },
    ts = beatsOf(notes);
  for (let i = lower(ts, beat - maxD); i < notes.length; i++) {
    const x = notes[i],
      t0 = sec(x.t);
    if (t0 > span) break;
    const t1 = sec(x.t + x.d);
    if (t1 > 0) out.notes.push({ key: x.n, t0, t1 });
  }
  for (const [a, b] of ped) {
    const t0 = sec(a),
      t1 = sec(b);
    if (t1 > 0 && t0 < span) out.ped.push([t0, t1]);
  }
  for (let i = Math.max(0, lower(starts, beat) - 1); i < starts.length; i++) {
    const t = sec(starts[i]);
    if (t > span) break;
    if (t >= -0.5) out.bars.push({ t, n: i + 1 });
  }
  /* 今の小節は、先頭が今の拍より前か同じ最後の小節 */
  let c = lower(starts, beat);
  if (c < starts.length && starts[c] === beat) c++;
  out.cur = c;
  return out;
}

/** ペダルのイベント（拍の順）から、踏んでいる区間 [拍]。最後まで離さなければ end まで */
export function pedalSpans(ev: readonly { b: number; on: boolean }[], end: number): [number, number][] {
  const out: [number, number][] = [];
  let on: number | null = null;
  for (const e of ev) {
    if (e.on && on === null) on = e.b;
    else if (!e.on && on !== null) {
      out.push([on, e.b]);
      on = null;
    }
  }
  if (on !== null) out.push([on, end]);
  return out;
}

/** 図の色（CSS 変数から読む）と字体 */
interface Colors {
  screen: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  line2: string;
  accent: string;
  ledOff: string;
  keyOn: string;
  /** 弦の振動: 弦の線・時間の線・打弦された弦・共鳴弦・共鳴弦の中 */
  wire: string;
  rule: string;
  hit: string;
  res: string;
  resIn: string;
  /** 楽譜: 地・1 つおきの小節の地・白鍵の音と柱の下端・黒鍵の音と柱の下端・ペダルの溝と踏んでいる区間 */
  paper: string;
  band: string;
  nw: string;
  nwd: string;
  nk: string;
  nkd: string;
  /** 楽譜: 白鍵の音・黒鍵の音の柱の上端と下端の色（nw・nk を薄くしたもの） */
  nwG: [string, string];
  nkG: [string, string];
  trk: string;
  ped: string;
  mono: string;
  sans: string;
}
export interface KbCanvasOpt {
  /** 鍵ごとの弦の振れ */
  vels(): Map<number, StringVel>;
  /** 楽譜の図の中身（曲がなければ null） */
  roll(): RollView | null;
  /** ダンパーペダルを踏んでいるか */
  pedal(): boolean;
}

/** 文字を置いた範囲（重なる音名は描かない） */
type Box = [number, number, number, number];
const overlaps = (a: Box, bs: readonly Box[]): boolean =>
  bs.some((b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]);

/** 鍵盤の上に重ねる canvas。弦の図の間は描かない */
export class KbCanvas {
  private mode: KbView = 'str';
  private readonly ctx: CanvasRenderingContext2D;
  private col: Colors | null = null;
  private colAt = 0;
  /** 描くコマ（dt は使わない。弦の振動の履歴は、上限で切らない実際の時刻差で vib() が進める） */
  private readonly frames = frameLoop((_dt, now) => this.frame(now), { maxDt: 0.25, noNegative: true });
  /**
   * 弦の振動の履歴: 行ごとの鍵ごとの濃さ（打弦・共鳴）。head が最も新しい行で、acc はその行からの秒
   */
  private readonly hh = new Float32Array(ROWS * KEYS);
  private readonly hr = new Float32Array(ROWS * KEYS);
  private head = 0;
  private rows = 0;
  private acc = 0;
  /** 今の濃さ */
  private readonly hitNow = new Float32Array(KEYS);
  private readonly resNow = new Float32Array(KEYS);
  /** 前に履歴を進めたコマの時刻 [ms]（弦の振動にしてから最初のコマの前は null） */
  private tPrev: number | null = null;
  /** 共鳴弦を描くか */
  private resOn = true;
  /** 輪郭の点を集める作業用の配列（column() が毎回使い回す） */
  private readonly pts: number[] = [];
  /** 履歴に何か残っている間の秒（流しきったら、次に鳴るまで描き直さない） */
  private live = 0;
  /** 今の大きさ・図・ペダルで一度描いたか */
  private painted = false;
  private pedShown = false;

  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly opt: KbCanvasOpt,
  ) {
    this.ctx = cv.getContext('2d') as CanvasRenderingContext2D;
    new ResizeObserver(() => this.resize()).observe(cv);
    /* 配色を変えたら、次のコマで色を読み直して描き直す */
    onThemeChange(() => {
      this.col = null;
      this.painted = false;
    });
  }

  setMode(m: KbView): void {
    if (m === 'vib' && this.mode !== 'vib') {
      this.clearHist();
      this.tPrev = null;
    }
    this.mode = m;
    this.cv.hidden = m === 'str';
    if (m === 'str') {
      this.frames.cancel();
      return;
    }
    this.painted = false;
    this.resize();
    this.kick();
  }

  /** 共鳴弦を描くか。描かなくしたら、記録した共鳴を消して描き直す（打弦の履歴は残す） */
  setRes(on: boolean): void {
    if (on === this.resOn) return;
    this.resOn = on;
    if (on) return;
    this.hr.fill(0);
    this.resNow.fill(0);
    this.painted = false;
    this.kick();
  }

  /** 図の単位あたりの canvas の画素 */
  private get k(): number {
    return this.cv.width / FIG_W;
  }

  /** canvas の画素を表示の大きさに合わせる */
  private resize(): void {
    const r = this.cv.getBoundingClientRect(),
      dpr = pixelRatio(2),
      w = Math.round(r.width * dpr),
      h = Math.round(r.height * dpr);
    if (!w || !h || (w === this.cv.width && h === this.cv.height)) return;
    this.cv.width = w;
    this.cv.height = h;
    this.painted = false;
    this.kick();
  }

  private colors(): Colors {
    const now = perfNow();
    if (this.col && now - this.colAt < 2000) return this.col;
    const v = cssVars(this.cv),
      fade = (s: string): [string, string] => {
        const [r, g, b] = parseRgb(s);
        return [`rgb(${r} ${g} ${b} / 0.22)`, `rgb(${r} ${g} ${b} / 0.95)`];
      };
    this.col = {
      screen: v('--screen'),
      ink: v('--ink'),
      ink2: v('--ink-2'),
      ink3: v('--ink-3'),
      line: v('--line'),
      line2: v('--line-2'),
      accent: v('--accent'),
      ledOff: v('--led-off'),
      keyOn: v('--key-on'),
      wire: v('--pno-wire'),
      rule: v('--pno-rule'),
      hit: v('--pno-hit'),
      res: v('--pno-res'),
      resIn: v('--pno-res-in'),
      paper: v('--pno-paper'),
      band: v('--pno-band'),
      nw: v('--pno-nw'),
      nwd: v('--pno-nwd'),
      nk: v('--pno-nk'),
      nkd: v('--pno-nkd'),
      trk: v('--pno-trk'),
      ped: v('--pno-ped'),
      nwG: fade(v('--pno-nw')),
      nkG: fade(v('--pno-nk')),
      mono: v('--mono', 'monospace'),
      sans: v('--sans', 'sans-serif'),
    };
    this.colAt = now;
    return this.col;
  }

  private kick(): void {
    if (this.mode !== 'str') this.frames.resume();
  }

  private frame(now: number): boolean {
    if (this.mode === 'str') return false;
    if (this.mode === 'vib') this.vib(now);
    else this.rollFrame();
    return true;
  }

  /** 図の単位で描くようにし、地を塗る */
  private begin(bg: string): CanvasRenderingContext2D {
    const { ctx, cv } = this,
      k = this.k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cv.width, cv.height);
    /* 図の上端は、上に続ける背景の分だけ下がる */
    ctx.setTransform(k, 0, 0, k, 0, cv.height - BOT * k);
    return ctx;
  }

  /** 背景色で縁取った文字 */
  private label(s: string, x: number, y: number, ink: string, halo: string): void {
    const { ctx } = this;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = halo;
    ctx.strokeText(s, x, y);
    ctx.fillStyle = ink;
    ctx.fillText(s, x, y);
  }

  /** LED（踏んでいれば光の輪を付ける） */
  private led(x: number, y: number, r: number, on: boolean, c: Colors): void {
    const { ctx } = this;
    if (on) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = c.accent;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.9, 0, 2 * Math.PI);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = on ? c.accent : c.ledOff;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  }

  /* ---------- 弦の振動 ---------- */
  private clearHist(): void {
    this.hh.fill(0);
    this.hr.fill(0);
    this.rows = 0;
    this.acc = 0;
    this.live = 0;
    this.painted = false;
  }

  /** 今の濃さを履歴の新しい行にする */
  private push(): void {
    this.head = (this.head + 1) % ROWS;
    this.rows = Math.min(ROWS, this.rows + 1);
    const o = this.head * KEYS;
    this.hh.set(this.hitNow, o);
    this.hr.set(this.resNow, o);
  }

  /** now はコマの時刻 [ms]。タブを裏にして描くコマが止まっても、戻ったときに止まっていた分だけ履歴を進める */
  private vib(now: number): void {
    const { hitNow, resNow } = this,
      dt = this.tPrev === null ? 0 : Math.max(0, (now - this.tPrev) / 1000);
    this.tPrev = now;
    hitNow.fill(0);
    resNow.fill(0);
    let any = false;
    for (const [key, v] of this.opt.vels()) {
      if (key < KEY_LO || key > KEY_HI) continue;
      const i = key - KEY_LO,
        lh = levelOf(v.hit);
      hitNow[i] = lh;
      if (this.resOn) resNow[i] = levelOf(v.res);
      if (lh > 0 || resNow[i] > 0) any = true;
    }
    /* 履歴を流しきるほど止まっていたら、履歴を消す（止まっていた間の行は今の濃さで埋める） */
    if (dt >= KEEP_S) this.clearHist();
    else this.acc += dt;
    while (this.acc >= ROW_S) {
      this.acc -= ROW_S;
      this.push();
    }
    const ped = this.opt.pedal();
    if (ped !== this.pedShown) this.painted = false;
    if (any) this.live = KEEP_S * 1.05;
    else if (this.live > 0) this.live = Math.max(0, this.live - dt);
    else if (this.painted) return;
    this.painted = true;
    this.pedShown = ped;
    this.vibDraw(ped);
  }

  private vibDraw(ped: boolean): void {
    const c = this.colors(),
      ctx = this.begin(c.screen);
    /* 鍵ごとの弦の線（C を濃く）と、白鍵の中心の下端の目盛り */
    ctx.strokeStyle = c.wire;
    for (const cOnly of [false, true]) {
      ctx.globalAlpha = cOnly ? 0.75 : 0.39;
      ctx.lineWidth = cOnly ? 0.9 : 0.55;
      ctx.beginPath();
      for (let key = KEY_LO; key <= KEY_HI; key++) {
        if ((key % 12 === 0) !== cOnly) continue;
        const x = keyMid(key);
        ctx.moveTo(x, -HEAD);
        ctx.lineTo(x, BOT);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.line2;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let key = KEY_LO; key <= KEY_HI; key++) {
      if (isBlack(key)) continue;
      const x = keyMid(key);
      ctx.moveTo(x, BOT - (key % 12 === 0 ? 7 : 4));
      ctx.lineTo(x, BOT);
    }
    ctx.stroke();
    this.timeRules(c);
    /* 共鳴弦を奥に、打弦された弦を手前に */
    for (const res of [true, false]) {
      ctx.lineJoin = 'round';
      for (let i = 0; i < KEYS; i++) this.column(i, res, c);
    }
    /* 何秒前かとペダルの LED は輪郭より手前に */
    ctx.font = `500 10px ${c.mono}`;
    ctx.textAlign = 'right';
    for (let s = 0; s <= ROLL_S; s++)
      this.label(s ? `−${s} s` : '0 s', FIG_W - 10, s ? ageY(s) - 4 : BOT - 5, c.ink3, c.screen);
    this.led(13, 13, 3.1, ped, c);
    ctx.font = `500 10px ${c.sans}`;
    ctx.textAlign = 'left';
    this.label('ペダル', 21, 16.5, c.ink3, c.screen);
  }

  /** 時間の線（1 秒ごとの線と 0.5 秒ごとの点線、両端に 0.5 秒ごとの目盛り。目盛りは上端の LED と秒の文字に重ねない） */
  private timeRules(c: Colors): void {
    const { ctx } = this;
    ctx.strokeStyle = c.rule;
    ctx.lineWidth = 0.7;
    for (const half of [false, true]) {
      ctx.globalAlpha = half ? 0.32 : 0.64;
      ctx.setLineDash(half ? [1.5, 4] : []);
      ctx.beginPath();
      for (let s = half ? 0.5 : 1; s < HIST_S; s++) {
        const y = ageY(s);
        ctx.moveTo(6, y);
        ctx.lineTo(FIG_W - 6, y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.ink3;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let s = 0.5; s < ROLL_S; s += 0.5) {
      const y = ageY(s);
      ctx.moveTo(6, y);
      ctx.lineTo(13, y);
      ctx.moveTo(FIG_W - 13, y);
      ctx.lineTo(FIG_W - 6, y);
    }
    ctx.stroke();
  }

  /**
   * 鍵 i の輪郭（打弦か共鳴）。今の濃さから古い行へたどり、濃さが 0 より大きい続きごとに 1 つの紡錘形にする
   */
  private column(i: number, res: boolean, c: Colors): void {
    const { pts } = this,
      buf = res ? this.hr : this.hh,
      now = res ? this.resNow : this.hitNow,
      hw = res ? RES_HW : HIT_HW,
      x = keyMid(i + KEY_LO);
    pts.length = 0;
    let lastY = Number.POSITIVE_INFINITY;
    for (let j = -1; j < this.rows; j++) {
      const age = j < 0 ? 0 : this.acc + j * ROW_S;
      if (age > KEEP_S + ROW_S) break;
      const o = j < 0 ? -1 : ((this.head - j + ROWS) % ROWS) * KEYS + i,
        l = o < 0 ? now[i] : buf[o],
        /* 打弦された弦が振れている間は、その弦の共鳴を描かない（打弦の輪郭の中に重なるので） */
        lh = res ? (o < 0 ? this.hitNow[i] : this.hh[o]) : 0;
      if (l <= 0 || lh > 0) {
        this.flush(x, res, c);
        lastY = Number.POSITIVE_INFINITY;
        continue;
      }
      const y = ageY(age),
        w = res ? hw * (RES_W0 + (1 - RES_W0) * l) : hw * l;
      /* 近い行は間引く（続きの両端は残す） */
      if (lastY - y >= 0.8 || pts.length < 4) {
        pts.push(y, w);
        lastY = y;
      } else {
        pts[pts.length - 2] = y;
        pts[pts.length - 1] = w;
      }
    }
    this.flush(x, res, c);
  }

  /** 集めた続きを紡錘形にして描き、空にする。1 行だけの続きは、履歴の 1 行の高さの短い輪郭にする */
  private flush(x: number, res: boolean, c: Colors): void {
    const { pts } = this;
    if (pts.length === 2) pts.push(pts[0] - ROW_H, pts[1]);
    if (pts.length >= 4) this.spindle(x, pts, res, c);
    pts.length = 0;
  }

  /** 紡錘形の輪郭: pts は [高さ, 半幅] の並び（下から上）。上端は丸め、下端は平ら */
  private spindle(x: number, pts: number[], res: boolean, c: Colors): void {
    const { ctx } = this,
      n = pts.length,
      yt = pts[n - 2],
      wt = pts[n - 1];
    ctx.beginPath();
    ctx.moveTo(x - pts[1], pts[0]);
    for (let j = 2; j < n; j += 2) ctx.lineTo(x - pts[j + 1], pts[j]);
    ctx.quadraticCurveTo(x - wt, yt - wt, x, yt - wt);
    ctx.quadraticCurveTo(x + wt, yt - wt, x + wt, yt);
    for (let j = n - 2; j >= 0; j -= 2) ctx.lineTo(x + pts[j + 1], pts[j]);
    ctx.closePath();
    if (res) {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = c.resIn;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = c.res;
      ctx.lineWidth = 0.9;
    } else {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = c.hit;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = c.hit;
      ctx.lineWidth = 1.15;
    }
    ctx.stroke();
  }

  /* ---------- 楽譜 ---------- */
  private rollFrame(): void {
    const c = this.colors(),
      ctx = this.begin(c.paper),
      v = this.opt.roll(),
      ped = this.opt.pedal();
    /* 曲がなくても、ペダルの溝と LED は描く */
    if (!v) {
      this.pedTrack([], ped, c, (t) => BOT - t * PXS);
      return;
    }
    const yOf = (t: number) => BOT - t * PXS;
    /* 小節ごとの背景（偶数の小節を色付きに） */
    const bars = v.bars.slice();
    if (v.cur > 0 && bars[0]?.n !== v.cur) bars.unshift({ t: Number.NEGATIVE_INFINITY, n: v.cur });
    ctx.fillStyle = c.band;
    for (let i = 0; i < bars.length; i++) {
      if (bars[i].n % 2) continue;
      const y0 = Math.min(BOT, yOf(bars[i].t)),
        y1 = Math.max(-HEAD, yOf(bars[i + 1]?.t ?? Number.POSITIVE_INFINITY));
      if (y0 > y1) ctx.fillRect(0, y1, FIG_W, y0 - y1);
    }
    /* オクターブの点線（C の左の境） */
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 0.8;
    ctx.setLineDash([1, 5]);
    ctx.beginPath();
    for (let key = 24; key <= KEY_HI; key += 12) {
      const x = keyRect(key)[0];
      ctx.moveTo(x, R_TOP);
      ctx.lineTo(x, BOT);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    this.barRules(v, c, yOf);
    this.secTicks(c);
    this.rollNotes(v, c, yOf);
    /* 今の線 */
    ctx.strokeStyle = c.ink2;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(6, BOT - 0.6);
    ctx.lineTo(FIG_W - 6, BOT - 0.6);
    ctx.stroke();
    this.pedTrack(v.ped, ped, c, yOf);
  }

  /** ダンパーペダルの溝: 踏んでいる区間を塗り、今の位置に LED */
  private pedTrack(spans: RollView['ped'], ped: boolean, c: Colors, yOf: (t: number) => number): void {
    const { ctx } = this;
    ctx.fillStyle = c.trk;
    ctx.beginPath();
    ctx.roundRect(PED_X, R_TOP, PED_W, BOT - R_TOP, PED_W / 2);
    ctx.fill();
    ctx.fillStyle = c.ped;
    for (const [a, b] of spans) {
      const y0 = Math.min(BOT, yOf(a)) - 0.6,
        y1 = Math.max(R_TOP, yOf(b)) + 0.6;
      if (y0 <= y1) continue;
      ctx.beginPath();
      ctx.roundRect(PED_X, y1, PED_W, y0 - y1, Math.min(PED_W / 2, (y0 - y1) / 2));
      ctx.fill();
    }
    this.led(PED_X + PED_W / 2, BOT - 3, 2.4, ped, c);
  }

  /**
   * 小節の線と番号。今の小節の番号は今の線の上に濃く置き、次の小節の線まで括弧を引く。
   * 番号は線が今の線に近づくと止まり、今の小節の番号を下へ押し出す
   */
  private barRules(v: RollView, c: Colors, yOf: (t: number) => number): void {
    const { ctx } = this,
      pin = BOT - 7;
    ctx.font = `700 15px ${c.mono}`;
    ctx.textAlign = 'center';
    let next: number | null = null;
    for (const b of v.bars) {
      if (b.t <= 0) continue;
      const y = yOf(b.t);
      next ??= y;
      ctx.strokeStyle = c.line2;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(BAR_X0, y);
      ctx.lineTo(BAR_X1, y);
      ctx.stroke();
      ctx.strokeStyle = c.ink3;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(BAR_X0, y - 4);
      ctx.lineTo(BAR_X0, y + 4);
      ctx.moveTo(BAR_X1, y - 4);
      ctx.lineTo(BAR_X1, y + 4);
      ctx.stroke();
      ctx.fillStyle = c.ink2;
      ctx.fillText(String(b.n), 23, Math.min(y + 5, pin));
    }
    if (v.cur <= 0) return;
    const top = next ?? R_TOP;
    ctx.fillStyle = c.ink;
    ctx.fillText(String(v.cur), 23, Math.max(pin, Math.min(top + 5, pin) + 18));
    if (BOT - 6 - (top + 8) > 10) {
      ctx.strokeStyle = c.line2;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(40, top + 8);
      ctx.lineTo(40, BOT - 6);
      ctx.lineTo(45, BOT - 6);
      ctx.stroke();
    }
  }

  /** 右の秒の目盛り（0.25 秒ごと、1 秒ごとに長く） */
  private secTicks(c: Colors): void {
    const { ctx } = this;
    ctx.strokeStyle = c.line2;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i <= ROLL_S * 4; i++) {
      const y = BOT - (PXS * i) / 4;
      ctx.moveTo(SEC_X - (i % 4 ? 5 : 9), y);
      ctx.lineTo(SEC_X, y);
    }
    ctx.stroke();
    ctx.fillStyle = c.ink3;
    ctx.font = `500 10px ${c.mono}`;
    ctx.textAlign = 'right';
    for (let i = 0; i <= ROLL_S; i++) ctx.fillText(`${i} s`, SEC_X_TXT, BOT - PXS * i + (i ? 3.5 : -2));
  }

  /**
   * 音符: これから弾く音は柱（白鍵は青、黒鍵は緑。鍵盤の側を濃く）と、今の線までの点線。
   * 鳴っている音は押した鍵の色で、今の線から終わりまで。鳴っている音だけ柱の右下に音名
   * （右のペダルの溝までに収まらないか、鳴っている柱・ほかの音名と重なれば柱の左下。左下も重なれば省く）
   */
  private rollNotes(v: RollView, c: Colors, yOf: (t: number) => number): void {
    const { ctx } = this,
      hw = NOTE_W / 2,
      boxes: Box[] = [],
      name = (key: number, x: number, y: number, sec0: Box) => {
        const s = noteName(key),
          w = ctx.measureText(s).width;
        for (const x0 of [x + hw + 3, x - hw - 3 - w]) {
          /* 隣の音名・柱との間を少し空ける */
          const b: Box = [x0 - 1.5, y - 8, x0 + w + 1.5, y + 1];
          if (x0 + w > PED_X - 1.5 || overlaps(b, boxes)) continue;
          boxes.push(b);
          /* 右端の「0 s」に掛かるときは、背景色で縁取って読めるようにする */
          if (overlaps(b, [sec0])) this.label(s, x0, y, c.keyOn, c.paper);
          else ctx.fillText(s, x0, y);
          return;
        }
      };
    /* これから弾く音（上端は描く範囲で切る） */
    ctx.save();
    ctx.beginPath();
    ctx.rect(6, R_TOP, FIG_W - 12, BOT - R_TOP);
    ctx.clip();
    ctx.strokeStyle = c.line2;
    ctx.lineWidth = 0.8;
    ctx.setLineDash([1.5, 4]);
    ctx.beginPath();
    for (const nt of v.notes) {
      if (nt.t0 <= 0 || nt.key < KEY_LO || nt.key > KEY_HI) continue;
      const x = keyMid(nt.key);
      ctx.moveTo(x, yOf(nt.t0));
      ctx.lineTo(x, BOT);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (const nt of v.notes) {
      if (nt.t0 <= 0 || nt.key < KEY_LO || nt.key > KEY_HI) continue;
      const x = keyMid(nt.key),
        y0 = yOf(nt.t0),
        y1 = Math.max(R_TOP - 4, yOf(nt.t1)),
        blk = isBlack(nt.key),
        [top, bot] = blk ? c.nkG : c.nwG,
        g = ctx.createLinearGradient(0, y1, 0, y0);
      /* 上を薄く、鍵盤の側を濃く */
      g.addColorStop(0, top);
      g.addColorStop(1, bot);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(x - hw, y1, NOTE_W, y0 - y1, Math.min(2.2, (y0 - y1) / 2));
      ctx.fill();
      ctx.fillStyle = blk ? c.nkd : c.nwd;
      ctx.beginPath();
      ctx.roundRect(x - hw, y0 - Math.min(4, y0 - y1), NOTE_W, Math.min(4, y0 - y1), 1.5);
      ctx.fill();
    }
    ctx.restore();
    /* 鳴っている音（これから弾く音の点線より手前） */
    ctx.fillStyle = c.keyOn;
    for (const nt of v.notes) {
      if (nt.t0 > 0 || nt.key < KEY_LO || nt.key > KEY_HI) continue;
      const x = keyMid(nt.key),
        y1 = Math.max(R_TOP, yOf(nt.t1));
      ctx.beginPath();
      ctx.roundRect(x - hw, y1, NOTE_W, BOT - y1, Math.min(2.2, (BOT - y1) / 2));
      ctx.fill();
      boxes.push([x - hw, y1, x + hw, BOT]);
    }
    /* 音名は柱を描いてから（後の柱に隠れないように） */
    ctx.font = `600 10px ${c.mono}`;
    ctx.textAlign = 'left';
    const sec0: Box = [SEC_X_TXT - ctx.measureText('0 s').width, BOT - 10, SEC_X_TXT, BOT];
    for (const nt of v.notes)
      if (nt.t0 <= 0 && nt.key >= KEY_LO && nt.key <= KEY_HI) name(nt.key, keyMid(nt.key), BOT - 5, sec0);
  }
}
