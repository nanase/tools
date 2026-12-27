/** VVVF のページの図（canvas）: 基本波 1 周期の波形・モード図・走行の記録。色はサイトの変数から読む */
import { COL, surface } from '@lib/gfx/wave-canvas';
import { lutOfStops } from '@lib/plot/colormap';
import { cssVars } from '@lib/ui/theme';
import { type Car, f1Of, hzPerKmh, type ModeNow, modeOf, pick, type Run, V_MAX } from './cars';
import type { DriveNow } from './drive';
import { tri } from './inverter';
import { AIR, ASYNC, COAST, type Pt, REC_CAP, REC_DT, REC_SPAN, STOP, Track } from './record';

type Ctx = CanvasRenderingContext2D;
const TAU = 2 * Math.PI;

/** ラベル: 背景色で縁取って線の上でも読めるようにする */
function tag(g: Ctx, s: string, x: number, y: number, col: string, al: CanvasTextAlign = 'left'): void {
  g.font = `500 11px ${COL.mono}`;
  g.textAlign = al;
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = 3;
  g.strokeStyle = COL.screen;
  g.strokeText(s, x, y);
  g.fillStyle = col;
  g.fillText(s, x, y);
}

/** 運転のパネルのモードの名前 */
export function modeName(M: ModeNow, r: Run): string {
  if (!M.on) return r.v > 0.1 ? (r.brake ? '空気ブレーキ' : '惰行') : '停止';
  return M.one ? '1 パルス' : M.sync ? '同期' : '非同期';
}
/** モードの名前の下の補足 */
export function modeNote(M: ModeNow, r: Run): string {
  if (!M.on) return r.v > 0.1 ? 'スイッチ停止' : '「自動」か「加速」で発車';
  return M.one ? '1 周期に 1 回のオン・オフ' : M.sync ? '基本波の整数倍' : '基本波と無関係';
}
/** キャリア ÷ 基本波 */
export function timesText(M: ModeNow): string {
  if (!M.on) return '—';
  if (M.sync) return `${M.n} 倍`;
  const q = M.fc / Math.max(M.f1, 0.01);
  return `${q >= 100 ? q.toFixed(0) : q.toFixed(2)} 倍`;
}

/**
 * 基本波 1 周期の波形。上に基本波とキャリア、下に出力。drift は非同期のパルスのずれ（0〜1）。
 * キャリアが多いときは 1 周期の一部だけを描く。止まっている間は 20 Hz あたりの例を描く
 */
export function drawCycle(c: HTMLCanvasElement, M0: ModeNow, r: Run, car: Car, drift: number): void {
  const s = surface(c);
  if (!s) return;
  const { g, w, h } = s;
  g.clearRect(0, 0, w, h);
  const top = 8,
    h1 = (h - top - 22) * 0.58,
    y1 = top + h1 / 2,
    y2t = top + h1 + 14,
    h2 = h - y2t - 8,
    y2 = y2t + h2 / 2;
  g.strokeStyle = COL.grid;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, y1);
  g.lineTo(w, y1);
  g.moveTo(0, y2);
  g.lineTo(w, y2);
  g.stroke();
  let M = M0;
  if (!M.on) {
    if (r.v > 0.1) {
      g.font = `13px ${COL.sans}`;
      g.fillStyle = COL.ink3;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('スイッチ停止', w / 2, h / 2);
      return;
    }
    M = modeOf(car, { v: 18, a: 0, power: true, brake: false });
  }
  const f1 = Math.max(M.f1, 0.5),
    rate = M.fc / f1,
    cycles = Math.min(1, 42 / Math.max(rate, 1)),
    N = Math.floor(w * 2),
    yA = h1 / 2 - 2,
    yB = h2 / 2 - 2,
    carAt = (x: number) => (M.sync ? -tri(M.n * x) : tri(rate * x + drift)),
    A = M.one ? 1 : Math.min(M.m, 1.6);
  if (!M.one) {
    g.lineWidth = 1;
    g.strokeStyle = COL.ink3;
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      const x = (i / N) * cycles,
        X = (i / N) * w,
        Y = y1 - carAt(x) * yA;
      if (i) g.lineTo(X, Y);
      else g.moveTo(X, Y);
    }
    g.stroke();
  }
  g.lineWidth = 1.8;
  g.strokeStyle = COL.ch2;
  g.beginPath();
  for (let i = 0; i <= N; i++) {
    const x = (i / N) * cycles,
      X = (i / N) * w,
      Y = y1 - Math.max(-1.25, Math.min(1.25, A * Math.sin(TAU * x))) * yA * 0.8;
    if (i) g.lineTo(X, Y);
    else g.moveTo(X, Y);
  }
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = COL.ch1;
  g.beginPath();
  for (let i = 0; i <= N; i++) {
    const x = (i / N) * cycles,
      X = (i / N) * w,
      on = M.one ? Math.sin(TAU * x) >= 0 : A * Math.sin(TAU * x) >= carAt(x),
      Y = y2 - (on ? 1 : -1) * yB;
    if (i) g.lineTo(X, Y);
    else g.moveTo(X, Y);
  }
  g.stroke();
  tag(g, '基本波', 8, top + 12, COL.ch2);
  if (!M.one) tag(g, 'キャリア', 66, top + 12, COL.ink2);
  tag(g, '出力（オン・オフ）', 8, y2t - 1, COL.ch1);
  tag(
    g,
    cycles < 1 ? `基本波 1 周期の ${(cycles * 100).toFixed(0)} % の範囲` : '基本波 1 周期',
    w - 8,
    top + 12,
    COL.ink2,
    'right',
  );
}

/** 図に同じ倍率の線を引く倍率 */
const RAYS = [3, 5, 9, 15, 27, 45];
/** 縦軸の上限 [Hz] */
const C_MAX = 2000;

/** モード図: 横軸は速度、縦軸はキャリアの周波数。同期は原点からの直線の上を進む */
export function drawMap(c: HTMLCanvasElement, r: Run, on: boolean, car: Car): void {
  const s = surface(c);
  if (!s) return;
  const { g, w, h } = s,
    L = 46,
    R = 12,
    T = 12,
    B = 36,
    W = w - L - R,
    H = h - T - B,
    k = hzPerKmh(car),
    X = (v: number) => L + (v / V_MAX) * W,
    Y = (fc: number) => T + H - (fc / C_MAX) * H;
  g.clearRect(0, 0, w, h);
  g.font = `11px ${COL.mono}`;
  g.textBaseline = 'alphabetic';
  g.lineWidth = 1;
  g.strokeStyle = COL.grid;
  g.fillStyle = COL.ink2;
  g.textAlign = 'right';
  g.beginPath();
  for (let y = 0; y <= C_MAX; y += 500) {
    g.moveTo(L, Y(y));
    g.lineTo(L + W, Y(y));
    g.fillText(String(y), L - 5, Y(y) + 4);
  }
  g.textAlign = 'center';
  for (let v = 0; v <= V_MAX; v += 20) {
    g.moveTo(X(v), T);
    g.lineTo(X(v), T + H);
    g.fillText(String(v), X(v), T + H + 14);
  }
  g.stroke();
  g.fillText('速度 [km/h]', L + W / 2, T + H + 30);
  g.save();
  g.translate(11, T + H / 2);
  g.rotate(-Math.PI / 2);
  g.fillText('キャリアの周波数 [Hz]', 0, 0);
  g.restore();
  g.strokeStyle = COL.grid2;
  g.setLineDash([3, 4]);
  g.textAlign = 'left';
  g.fillStyle = COL.ink3;
  for (const n of RAYS) {
    const end = Math.min(V_MAX, C_MAX / (n * k));
    g.beginPath();
    g.moveTo(X(0), Y(0));
    g.lineTo(X(end), Y(end * k * n));
    g.stroke();
    if (end >= V_MAX) g.fillText(`${n} 倍`, X(end) - 30, Y(end * k * n) - 4);
    else g.fillText(`${n} 倍`, Math.min(X(end) + 3, w - 34), Y(end * k * n) + 10);
  }
  g.setLineDash([]);
  const tab = r.brake ? car.brk : car.acc,
    /* 今のすべり周波数の分だけ、モードの線を速度の軸の上でずらす。点はいつも線の上にある */
    f1 = f1Of(car, r),
    sl = r.v > 0.02 || r.power ? f1 - k * r.v : 0,
    XF = (f: number) => X(Math.max(0, Math.min(V_MAX, (f - sl) / k))),
    fEnd = V_MAX * k + sl;
  tab.forEach((m, i) => {
    const nb = tab[i + 1],
      a = m.f,
      b = Math.min(nb?.f ?? fEnd, fEnd);
    if (a >= fEnd) return;
    const y0 = m.sync ? a * m.n : m.fc0,
      y1 = m.sync ? b * m.n : m.fc1;
    g.strokeStyle = m.sync ? COL.ch1 : COL.ch2;
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(XF(a), Y(y0));
    g.lineTo(XF(b), Y(y1));
    g.stroke();
    if (nb) {
      /* 切り替えの段差を細い点線でつなぐ */
      g.lineWidth = 1;
      g.setLineDash([2, 2]);
      g.beginPath();
      g.moveTo(XF(b), Y(y1));
      g.lineTo(XF(b), Y(nb.sync ? nb.f * nb.n : nb.fc0));
      g.stroke();
      g.setLineDash([]);
    } else if (m.sync && m.n === 1) {
      g.fillStyle = COL.ink2;
      g.textAlign = 'right';
      g.fillText('1 パルス（1 倍）', X(V_MAX) - 2, Y(fEnd) - 7);
    }
  });
  if (r.v > 0.02 || r.power) {
    const p = pick(tab, f1),
      yy = Y(Math.min(C_MAX, p.fc));
    g.beginPath();
    g.arc(X(Math.min(V_MAX, r.v)), yy, 5.5, 0, TAU);
    if (on) {
      g.fillStyle = COL.accent;
      g.shadowColor = COL.accent;
      g.shadowBlur = 8;
      g.fill();
      g.shadowBlur = 0;
    } else {
      g.strokeStyle = COL.accent;
      g.lineWidth = 2;
      g.stroke();
    }
  }
}

/** スペクトログラムの色（テーマに依らない。スペクトラムアナライザのページと同じ 黒 → 紫 → 青 → 緑 → 赤 → 白） */
const SG: readonly (readonly [number, number, number])[] = [
  [0x00, 0x00, 0x00],
  [0x5b, 0x1a, 0x8f],
  [0x20, 0x50, 0xe0],
  [0x1f, 0xb0, 0x4a],
  [0xe3, 0x26, 0x1f],
  [0xff, 0xff, 0xff],
];
const LUT = lutOfStops(SG);

/** 走行の記録の、音の高さの段の数と上限 [Hz] */
const FH = 200,
  F_MAX = 4000;

const recName = (m: number): string => {
  if (m > 1) return `${m} 倍`;
  return { 1: '1 パルス', [STOP]: '停止', [ASYNC]: '非同期', [COAST]: '惰行', [AIR]: '空気ブレーキ' }[m] ?? '';
};

/** 走行の記録: 横軸は発車からの時間。スペクトログラムに速度・キャリアの線とモードの区間を重ね、自動運転の予定を点線で足す */
export class RecordView {
  private readonly track = new Track();
  /** 音の列。x は track.pts の添字 */
  private readonly hist = document.createElement('canvas');
  private readonly hc: Ctx;
  private readonly col: ImageData;
  private data: Float32Array<ArrayBuffer> | null = null;
  /** hist に写した記録の番号・捨てた列の数・描いた列の数 */
  private runs = -1;
  private lost = 0;
  private drawn = 0;
  /** 前に届いた状態の時刻 [s] */
  private last = 0;
  private readonly ink: Record<'ink' | 'ink2' | 'ch1' | 'ch2' | 'accent' | 'bg', string>;

  constructor(private readonly cv: HTMLCanvasElement) {
    this.hist.width = REC_CAP;
    this.hist.height = FH;
    this.hc = this.hist.getContext('2d') as Ctx;
    this.col = this.hc.createImageData(1, FH);
    const v = cssVars(cv);
    this.ink = {
      ink: v('--vf-ink'),
      ink2: v('--vf-ink-2'),
      ch1: v('--vf-ch1'),
      ch2: v('--vf-ch2'),
      accent: v('--vf-accent'),
      bg: v('--vf-black'),
    };
  }

  /** 緊急停止を押したとき・音を止めたときに呼ぶ */
  halt(): void {
    this.track.halt();
  }
  /** 運転の状態が届くたびに記録する。描画と分けるので、タブを裏に回していた間の走りも残る。t は音の時計 [s] */
  add(s: DriveNow, car: Car, t: number): void {
    this.track.step(s, car, t - this.last);
    this.last = t;
  }
  /** 描く。変わっていなければ描かない（force は大きさが変わったとき） */
  draw(an: AnalyserNode | null, s: DriveNow, car: Car, force = false): void {
    const t = this.track;
    /* 停止中は状態が届かないので、車種の変更をここで伝える */
    if (!t.moving && s.kind === 'stop') t.step(s, car, 0);
    this.syncHist();
    const k = t.lost + t.pts.length - this.drawn;
    this.drawn += k;
    if (an && k) this.column(an, k);
    if (!t.changed && !force) return;
    t.changed = false;
    this.paint();
  }
  /** 記録が消えたか左へ送られた分を、音の列にも写す */
  private syncHist(): void {
    const t = this.track,
      k = t.runs === this.runs ? t.lost - this.lost : REC_CAP;
    if (t.runs !== this.runs) this.drawn = 0;
    this.runs = t.runs;
    this.lost = t.lost;
    if (k <= 0) return;
    if (k < REC_CAP) this.hc.drawImage(this.hist, -k, 0);
    this.hc.fillStyle = this.ink.bg;
    this.hc.fillRect(Math.max(0, REC_CAP - k), 0, k, FH);
  }
  /** 今の音のスペクトルを右端の k 列に描く。長く止まっていた間の音は分からないので、最後の 1 列だけにする */
  private column(an: AnalyserNode, k: number): void {
    this.data ??= new Float32Array(an.frequencyBinCount);
    an.getFloatFrequencyData(this.data);
    const df = an.context.sampleRate / an.fftSize,
      d = this.col.data,
      n = this.track.pts.length;
    for (let y = 0; y < FH; y++) {
      const v = this.data[Math.round((((FH - y) / FH) * F_MAX) / df)],
        q = Math.round(Math.max(0, Math.min(1, (v + 100) / 70)) * 255) * 3,
        o = y * 4;
      d[o] = LUT[q];
      d[o + 1] = LUT[q + 1];
      d[o + 2] = LUT[q + 2];
      d[o + 3] = 255;
    }
    for (let i = k > 8 ? 1 : k; i > 0; i--) this.hc.putImageData(this.col, n - i, 0);
  }

  private paint(): void {
    const s = surface(this.cv);
    if (!s) return;
    const { g, w, h } = s,
      C = this.ink,
      { pts, plan, lost } = this.track,
      T = 24,
      B = 20,
      H = h - T - B,
      n = pts.length,
      span = Math.max(REC_SPAN, n, plan.length + 40),
      X = (i: number) => (i / span) * w,
      Y = (v: number) => T + H - (v / V_MAX) * (H - 4),
      YF = (f: number) => T + H * (1 - f / F_MAX),
      colOf = (m: number) => (m === ASYNC ? C.ch2 : m > 0 ? C.ch1 : C.ink2);
    g.fillStyle = C.bg;
    g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = true;
    if (n) g.drawImage(this.hist, 0, 0, n, FH, 0, T, X(n), H);
    g.font = `500 11px ${COL.mono}`;
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    const text = (t: string, x: number, y: number, c: string, al: CanvasTextAlign = 'left'): void => {
      g.textAlign = al;
      g.lineWidth = 3;
      g.strokeStyle = C.bg;
      g.strokeText(t, x, y);
      g.fillStyle = c;
      g.fillText(t, x, y);
    };
    /* モードの区間。図の上端に色の線と名前、境に縦の点線 */
    const modes = (P: readonly Pt[], from: number, alpha: number): void => {
      g.globalAlpha = alpha;
      for (let a = 0, b = 0; a < P.length; a = b) {
        const m = P[a].m;
        while (b < P.length && P[b].m === m) b++;
        const x0 = X(from + a),
          x1 = X(from + b),
          full = recName(m),
          /* 狭い区間は数字だけにする */
          t = g.measureText(full).width + 6 < x1 - x0 ? full : m > 0 ? String(m) : '';
        g.fillStyle = colOf(m);
        g.fillRect(x0, T - 5, Math.max(1, x1 - x0 - 1), 3);
        if (t && g.measureText(t).width < x1 - x0 - 1) text(t, (x0 + x1) / 2, T - 9, colOf(m), 'center');
        if (a && x1 - x0 > 3) {
          g.strokeStyle = 'rgba(255,255,255,.4)';
          g.lineWidth = 1;
          g.setLineDash([2, 3]);
          g.beginPath();
          g.moveTo(x0, T);
          g.lineTo(x0, T + H);
          g.stroke();
          g.setLineDash([]);
        }
      }
      g.globalAlpha = 1;
    };
    const speed = (P: readonly Pt[], from: number, planned: boolean): void => {
      if (P.length < 2) return;
      g.beginPath();
      P.forEach((p, i) => {
        g.lineTo(X(from + i), Y(p.v));
      });
      if (planned) {
        g.setLineDash([5, 4]);
        g.globalAlpha = 0.65;
      } else {
        g.strokeStyle = 'rgba(0,0,0,.7)';
        g.lineWidth = 5;
        g.stroke();
      }
      g.strokeStyle = C.ink;
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    };
    /* キャリアの線は、モードか車種が変わる所で切る */
    const carrier = (P: readonly Pt[], from: number, alpha: number): void => {
      g.globalAlpha = alpha;
      g.lineWidth = 1.5;
      for (let a = 0, b = 0; a < P.length; a = b) {
        const { m, car } = P[a];
        while (b < P.length && P[b].m === m && P[b].car === car) b++;
        if (b - a < 2 || (m <= 0 && m !== ASYNC)) continue;
        g.strokeStyle = colOf(m);
        g.beginPath();
        for (let i = a; i < b; i++) g.lineTo(X(from + i), YF(P[i].fc));
        g.stroke();
      }
      g.globalAlpha = 1;
    };
    modes(pts, 0, 1);
    carrier(pts, 0, 1);
    const next = plan.slice(n).filter((p) => !!p);
    modes(next, n, 0.55);
    carrier(next, n, 0.7);
    speed(next, n, true);
    speed(pts, 0, false);
    if (n && this.track.moving) {
      g.fillStyle = C.accent;
      g.beginPath();
      g.arc(X(n - 1), Y(pts[n - 1].v), 5, 0, TAU);
      g.fill();
    }
    /* 車種の名前。走行中に替えた所には縦線を引く */
    for (let a = 0, b = 0; a < n; a = b) {
      const { car } = pts[a];
      while (b < n && pts[b].car === car) b++;
      if (a) {
        g.fillStyle = C.ink;
        g.fillRect(X(a), T, 1.5, H);
      }
      if (b === n || g.measureText(car.name).width + 8 < X(b) - X(a)) text(car.name, X(a) + 5, T + 13, C.ink);
    }
    if (this.track.cut) text('緊急停止', Math.max(X(n) - 5, 56), T + H - 8, C.accent, 'right');
    for (const f of [1, 2, 3]) {
      g.fillStyle = 'rgba(255,255,255,.75)';
      g.fillRect(0, YF(f * 1000), 6, 1);
      text(`${f} kHz`, 9, YF(f * 1000) + 4, C.ink);
    }
    for (const v of [40, 80]) {
      g.fillStyle = 'rgba(255,255,255,.75)';
      g.fillRect(w - 6, Y(v), 6, 1);
      text(`${v} km/h`, w - 9, Y(v) + 4, C.ink, 'right');
    }
    const t0 = lost * REC_DT,
      step = span > 2000 ? 20 : 10;
    for (let t = Math.ceil(t0 / step) * step; t < t0 + span * REC_DT; t += step) {
      const x = X(t / REC_DT - lost);
      if (t && (x < 18 || x > w - 18)) continue;
      text(t ? `${t} 秒` : '発車', Math.max(4, x), h - 6, C.ink2, t ? 'center' : 'left');
    }
  }
}
