/**
 * 「送信から受信までの波形」。入力・AM 変調・電波・同調・検波・出力の 6 段を、同じ時刻にそろえて 15 ms ずつ描く。
 * 搬送波は細かすぎて描けないので、周波数を下げて描く（下げた割合は「電波」の段の下に書く）
 */
import { clamp } from '@lib/num/clamp';
import { type Ctx, fitCanvas } from '@lib/radio/canvas';
import type { Snap } from './link';
import { font, type Palette, rgba } from './palette';
import type { Setup } from './setup';

/** 段の幅の比（幅の狭い画面では 3 段ずつ 2 行で、同じ幅） */
const STAGE_W = [1, 1.15, 1.5, 1.15, 1, 1];
/** 描く長さ [s] と、その間に描く搬送波の山の数 */
const WINDOW = 0.015,
  CYCLES = 22;
/** 同期検波の片側で使うヒルベルト変換の係数（芯と同じ 63 タップ） */
const HH = Float32Array.from({ length: 63 }, (_, i) => {
  const t = i - 31;
  return t % 2
    ? (2 / (Math.PI * t)) * (0.42 - 0.5 * Math.cos((2 * Math.PI * i) / 62) + 0.08 * Math.cos((4 * Math.PI * i) / 62))
    : 0;
});

/**
 * 検波の出力（直流を落とす前）。包絡線は IF の包絡線。同期は、IF を窓の平均の搬送波の位相に合わせた同相の成分。
 * 上側・下側は、直交の成分をヒルベルト変換で 90° ずらして足し引きし、片側だけを残す
 */
function detOut(s: Snap, st: Setup, o0: number, M: number): Float32Array {
  const v = new Float32Array(M),
    mode = st.det === 'sync' ? st.sb : 'env';
  if (mode === 'env') {
    for (let k = 0; k < M; k++) v[k] = s.ifE[o0 + k];
    return v;
  }
  let mi = 0,
    mq = 0;
  for (let k = 0; k < M; k++) {
    mi += s.ifI[o0 + k];
    mq += s.ifQ[o0 + k];
  }
  const ph = Math.atan2(mq, mi),
    c = Math.cos(ph),
    sn = Math.sin(ph),
    zr = (i: number) => s.ifI[i] * c + s.ifQ[i] * sn,
    zi = (i: number) => s.ifQ[i] * c - s.ifI[i] * sn,
    sb = mode === 'usb' ? -1 : 1;
  for (let k = 0; k < M; k++) {
    const i = o0 + k;
    if (mode === 'sync') {
      v[k] = zr(i);
      continue;
    }
    let hs = 0;
    for (let j = 0; j < 63; j += 2) hs += HH[j] * zi(i - 31 + j);
    v[k] = zr(i) - sb * hs;
  }
  return v;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WayFrame {
  s: Snap;
  st: Setup;
  /** 断片の音の標本化周波数 [Hz] */
  fs: number;
  /** 再生中の断片か（止めている間の断片なら、過変調の割合を断片の中から数える） */
  live: boolean;
  raw: boolean;
}

/** 段の見出しが 2 行に折り返したか。tops は見出しの上端 [px] で、4 つ目の段が 1 つ目より下にあれば折り返している */
export const twoRows = (tops: readonly number[]): boolean => tops.length > 3 && tops[3] > tops[0] + 9;

export class Way {
  /** 音の倍率の目安（送った番組の山をゆっくり追う） */
  private level = 0.3;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly ratio: HTMLElement,
    /** 段の見出しの並び。見出しが 2 行に折り返したかで、絵も 2 行にする（FM と同じ決め方） */
    private readonly list: HTMLElement,
  ) {}

  draw({ s, st, fs, live, raw }: WayFrame, pal: Palette): void {
    const { q, w, h } = fitCanvas(this.canvas);
    q.clearRect(0, 0, w, h);
    const mob = twoRows(Array.from(this.list.children, (e) => (e as HTMLElement).offsetTop)),
      rowH = h / (mob ? 2 : 1),
      tot = STAGE_W.reduce((a, b) => a + b, 0),
      box = (i: number): Box => {
        const r = mob ? Math.floor(i / 3) : 0,
          c = mob ? i % 3 : i;
        if (mob) return { x: (w * c) / 3, y: r * rowH, w: w / 3, h: rowH };
        let x = 0;
        for (let k = 0; k < c; k++) x += (w * STAGE_W[k]) / tot;
        return { x, y: 0, w: (w * STAGE_W[c]) / tot, h: rowH };
      };
    /* 送る側と受ける側のまとまり */
    const group = (a: number, b: number) => {
      const A = box(a),
        B = box(b);
      q.strokeStyle = pal.grid;
      q.fillStyle = rgba(pal.dark ? '#ffffff' : '#000000', 0.035);
      q.lineWidth = 1;
      q.beginPath();
      q.roundRect(A.x + 3, A.y + 26, B.x + B.w - A.x - 6, A.h - 32, 12);
      q.fill();
      q.stroke();
    };
    if (!mob) {
      group(0, 1);
      group(3, 5);
    }
    /* 同じ時刻にそろえる: 並び A の i 番目のサンプルは、番組の「最後の時刻 − (長さ − 1 − i) / サンプリング周波数 − delay[A]」にあたる。
       表示する 15 ms の終わりを、最後の時刻から U0 サンプル前に置く（同期検波の片側の計算に、IF の先の 31 サンプルを使う分を空ける） */
    const M = Math.round(WINDOW * fs),
      dl = s.delay,
      U0 = 4 + Math.max(dl.out, dl.if + 31),
      back = (d: number) => U0 + M - 1 - d,
      t0 = s.tx.length - 1 - back(dl.tx),
      r0 = s.rfI.length - 1 - 2 * back(dl.rf),
      o0 = s.ifI.length - 1 - back(dl.if),
      s0 = s.out.length - 1 - back(dl.out),
      fv = CYCLES / WINDOW,
      wv = (2 * Math.PI * fv) / fs;
    /* 音の倍率は送った番組の山に合わせてゆっくり動かし、受けた音にも同じ倍率を掛ける */
    let pk = 0;
    for (let i = s0; i < s0 + M; i++) pk = Math.max(pk, Math.abs(s.src[i]));
    this.level = this.level ? this.level + (pk - this.level) * (pk > this.level ? 0.35 : 0.06) : pk;
    const ga = clamp(0.85 / Math.max(this.level, 1e-3), 1, 8),
      plot = (
        bx: Box,
        f: (k: number) => number,
        n: number,
        col: string,
        amp: number,
        mid: number,
        lw = 1.5,
        alpha = 1,
      ) => {
        q.save();
        q.beginPath();
        q.rect(bx.x + 4, bx.y + 22, bx.w - 8, bx.h - 24);
        q.clip();
        q.strokeStyle = rgba(col, alpha);
        q.lineWidth = lw;
        q.beginPath();
        for (let i = 0; i < n; i++) {
          const x = bx.x + 10 + ((bx.w - 20) * i) / (n - 1),
            y = mid - f(i) * amp;
          if (i) q.lineTo(x, y);
          else q.moveTo(x, y);
        }
        q.stroke();
        q.restore();
      },
      send = pal.ch2,
      got = raw ? pal.screenInk : pal.ch1,
      det = detOut(s, st, o0, M);
    for (let i = 0; i < 6; i++) {
      const b = box(i),
        mid = b.y + 26 + (b.h - 32) / 2,
        amp = (b.h - 40) / 2,
        ka = amp * 0.48;
      q.strokeStyle = rgba(pal.screenInk, 0.25);
      q.setLineDash([2, 3]);
      q.lineWidth = 1;
      q.beginPath();
      q.moveTo(b.x + 10, mid);
      q.lineTo(b.x + b.w - 10, mid);
      q.stroke();
      q.setLineDash([]);
      if (i === 0) plot(b, (k) => s.src[s0 + k], M, send, amp * ga, mid);
      if (i === 1) this.modulated(q, b, s, t0, M, wv, ka, mid, amp, live, pal, plot);
      if (i === 2) {
        let pr = 0;
        for (let k = 0; k < 2 * M; k++) pr = Math.max(pr, Math.hypot(s.rfI[r0 + k], s.rfQ[r0 + k]));
        const kr = Math.min(ka, (amp * 0.95) / Math.max(pr, 1e-6)),
          wr = wv / 2;
        plot(b, (k) => s.rfI[r0 + k] * Math.cos(wr * k) - s.rfQ[r0 + k] * Math.sin(wr * k), 2 * M, got, kr, mid, 1);
      }
      if (i === 3) {
        plot(b, (k) => s.ifI[o0 + k] * Math.cos(wv * k) - s.ifQ[o0 + k] * Math.sin(wv * k), M, got, ka, mid, 1.1);
        plot(b, (k) => s.ifE[o0 + k], M, got, ka, mid, 1, 0.45);
      }
      if (i === 4) this.detected(q, b, det, M, got, ka, mid + amp * 0.72, pal, plot);
      /* 出力は耳に届く音（原音のときは原音に切り替えた後の heard） */
      if (i === 5) {
        const o = raw ? s.heard : s.out;
        let po = 0;
        for (let k = 0; k < M; k++) po = Math.max(po, Math.abs(o[s0 + k]));
        const go = Math.min(ga, 0.98 / Math.max(po, 1e-6));
        plot(b, (k) => s.src[s0 + k], M, send, amp * go, mid, 1, 0.4);
        plot(b, (k) => o[s0 + k], M, raw ? send : pal.ch1, amp * go, mid, 1.5);
      }
    }
    if (!mob) this.icons(q, box, pal);
    this.ratio.textContent = `搬送波 約 1/${Math.round((st.f * 1000) / fv / 10) * 10}`;
  }

  /** AM 変調の段。包絡線を薄く重ね、搬送波が途切れた所に色を付け、途切れた時間の割合を書く */
  private modulated(
    q: Ctx,
    b: Box,
    s: Snap,
    t0: number,
    M: number,
    wv: number,
    ka: number,
    mid: number,
    amp: number,
    live: boolean,
    pal: Palette,
    plot: (
      bx: Box,
      f: (k: number) => number,
      n: number,
      col: string,
      amp: number,
      mid: number,
      lw?: number,
      alpha?: number,
    ) => void,
  ): void {
    const base = mid + amp * 0.05;
    plot(b, (k) => s.tx[t0 + k] * Math.cos(wv * k), M, pal.ch2, ka, base, 1.1);
    plot(b, (k) => s.tx[t0 + k], M, pal.ch2, ka, base, 1, 0.45);
    q.fillStyle = rgba(pal.warn, 0.35);
    for (let k = 0; k < M; k++)
      if (s.tx[t0 + k] <= 0) q.fillRect(b.x + 10 + ((b.w - 20) * k) / (M - 1) - 0.5, mid - amp, 1.2, amp * 2);
    /* 搬送波が途切れた時間の割合。再生中は 1 秒のならし（clipAvg）、止めている間は断片の中の割合 */
    let cut = s.clipAvg;
    if (!live) {
      let n = 0;
      for (let k = 0; k < s.tx.length; k++) if (s.tx[k] <= 0) n++;
      cut = n / s.tx.length;
    }
    if (cut < 0.0005) return;
    const pc = cut * 100,
      text = `過変調 ${pc < 1 ? pc.toFixed(1) : Math.round(pc)} %`;
    q.font = font(pal.sans, 10.5, 700);
    const tw = q.measureText(text).width,
      ty = b.y + b.h - 12;
    q.fillStyle = rgba(pal.screen, 0.92);
    q.strokeStyle = pal.warn;
    q.lineWidth = 1;
    q.beginPath();
    q.roundRect(b.x + b.w / 2 - tw / 2 - 6, ty - 9, tw + 12, 17, 4);
    q.fill();
    q.stroke();
    q.fillStyle = pal.warn;
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    q.fillText(text, b.x + b.w / 2, ty + 0.5);
  }

  /** 検波の段。出力の平均（搬送波の分）を破線で引き、「搬送波の分」の名前を波形の空いている側に置く */
  private detected(
    q: Ctx,
    b: Box,
    det: Float32Array,
    M: number,
    col: string,
    ka: number,
    base: number,
    pal: Palette,
    plot: (
      bx: Box,
      f: (k: number) => number,
      n: number,
      col: string,
      amp: number,
      mid: number,
      lw?: number,
      alpha?: number,
    ) => void,
  ): void {
    plot(b, (k) => det[k], M, col, ka, base, 1.5);
    let m = 0;
    for (let k = 0; k < M; k++) m += det[k];
    m /= M;
    const yc = base - m * ka;
    q.strokeStyle = rgba(pal.screenInk, 0.6);
    q.setLineDash([4, 3]);
    q.beginPath();
    q.moveTo(b.x + 10, yc);
    q.lineTo(b.x + b.w - 10, yc);
    q.stroke();
    q.setLineDash([]);
    q.font = font(pal.mono, 9.5, 500);
    const label = '搬送波の分',
      tw = q.measureText(label).width,
      tx = b.x + b.w - 12 - tw,
      ty = clamp(base + 12, b.y + 30, b.y + b.h - 8);
    q.fillStyle = rgba(pal.screen, 0.9);
    q.fillRect(tx - 3, ty - 10, tw + 6, 13);
    q.fillStyle = pal.screenInk;
    q.textAlign = 'left';
    q.textBaseline = 'alphabetic';
    q.fillText(label, tx, ty);
    q.strokeStyle = rgba(pal.screenInk, 0.6);
    q.lineWidth = 1;
    q.beginPath();
    q.moveTo(tx + tw / 2, ty - 10);
    q.lineTo(tx + tw / 2, yc + 2);
    q.stroke();
  }

  /** 段の間の記号（掛け算・送信・受信・検波・直流を除く） */
  private icons(q: Ctx, box: (i: number) => Box, pal: Palette): void {
    const kinds = ['mul', 'tx', 'rx', 'det', 'cap'] as const;
    for (let i = 0; i < 5; i++) {
      const b = box(i + 1),
        x = b.x,
        y = b.y + 26 + (b.h - 32) / 2;
      q.fillStyle = pal.screen;
      q.strokeStyle = pal.screenInk;
      q.lineWidth = 1.2;
      q.beginPath();
      q.arc(x, y, 11, 0, 6.3);
      q.fill();
      q.stroke();
      q.lineWidth = 1.3;
      q.beginPath();
      switch (kinds[i]) {
        case 'mul':
          q.moveTo(x - 4, y - 4);
          q.lineTo(x + 4, y + 4);
          q.moveTo(x + 4, y - 4);
          q.lineTo(x - 4, y + 4);
          break;
        case 'tx':
          q.moveTo(x - 4, y + 6);
          q.lineTo(x, y - 5);
          q.lineTo(x + 4, y + 6);
          q.moveTo(x - 2.5, y + 1);
          q.lineTo(x + 2.5, y + 1);
          break;
        case 'rx':
          q.moveTo(x, y + 6);
          q.lineTo(x, y - 2);
          q.moveTo(x - 5, y - 6);
          q.lineTo(x, y - 1);
          q.lineTo(x + 5, y - 6);
          break;
        case 'det':
          q.moveTo(x - 6, y);
          q.lineTo(x - 3, y);
          q.moveTo(x - 3, y - 4);
          q.lineTo(x - 3, y + 4);
          q.lineTo(x + 3, y);
          q.closePath();
          q.moveTo(x + 3, y - 4);
          q.lineTo(x + 3, y + 4);
          q.moveTo(x + 3, y);
          q.lineTo(x + 6, y);
          break;
        case 'cap':
          q.moveTo(x - 6, y);
          q.lineTo(x - 2, y);
          q.moveTo(x - 2, y - 5);
          q.lineTo(x - 2, y + 5);
          q.moveTo(x + 2, y - 5);
          q.lineTo(x + 2, y + 5);
          q.moveTo(x + 2, y);
          q.lineTo(x + 6, y);
          break;
      }
      q.stroke();
    }
  }
}
