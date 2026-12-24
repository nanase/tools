/** ダイヤの図。横が時刻、縦が線路の位置。列車の真ん中の位置を線にする */
import { cssVars } from '@lib/ui/theme';
import { LENGTH, STATIONS, STOPS, TRAIN } from './line';
import { HALT, type Model, SPAN_T, T0, T1 } from './model';
import { LATE, type Path, placeOf, REC } from './sim';

export interface Colors {
  /** 列車が駅間で停止した所 */
  stop: string;
  run: string;
  late: string;
  ink: string;
  ink3: string;
  line: string;
  line2: string;
  surface: string;
  font: string;
}
export function readColors(): Colors {
  const c = cssVars();
  return {
    stop: c('--trs-a0'),
    run: c('--trs-run'),
    late: c('--trs-late'),
    ink: c('--ink'),
    ink3: c('--ink-3'),
    line: c('--line'),
    line2: c('--line-2'),
    surface: c('--surface'),
    font: c('--sans'),
  };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const diaX = (b: Box, t: number): number => b.x + ((t - T0) / SPAN_T) * b.w;
const diaY = (b: Box, m: number): number => b.y + (m / LENGTH) * b.h;
const mid = (path: Path, p: number): number => {
  const { leg, s } = placeOf(path, p);
  return leg.dir * (s - TRAIN / 2);
};
const inside = (m: number): boolean => m > -300 && m < LENGTH + 300;

/** 時刻によって変わらない線。条件が変わったときだけ描き直す */
export function lines(m: Model, b: Box, c: Colors, dpr: number): HTMLCanvasElement {
  const cv = document.createElement('canvas'),
    g = cv.getContext('2d') as CanvasRenderingContext2D,
    X = (t: number): number => ((t - T0) / SPAN_T) * b.w,
    Y = (q: number): number => (q / LENGTH) * b.h;
  cv.width = Math.round(b.w * dpr);
  cv.height = Math.round(b.h * dpr);
  g.scale(dpr, dpr);
  g.lineJoin = 'round';
  g.strokeStyle = c.ink3;
  g.globalAlpha = 0.75;
  g.setLineDash([3, 3]);
  const { run } = m;
  m.plans.forEach(({ track, shift }, k) => {
    g.beginPath();
    let pen = false;
    for (let i = 0; i < track.p.length; i += 4) {
      const q = track.t0 + shift + i * REC,
        y = mid(run.paths[k], track.p[i]);
      if (q < T0 - 30 || q > T1 + 30 || !inside(y)) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(X(q), Y(y));
      else g.moveTo(X(q), Y(y));
      pen = true;
    }
    g.stroke();
  });
  g.setLineDash([]);
  g.globalAlpha = 1;
  /* 遅れの線は、重なる線の上に描く */
  for (const pass of [false, true])
    run.tracks.forEach((tr, k) => {
      const fast = run.services[k].fast;
      let late: boolean | null = null;
      g.lineWidth = fast ? 3.4 : 2;
      g.beginPath();
      for (let i = 0; i < tr.p.length; i += 3) {
        const q = tr.t0 + i * REC,
          y = mid(run.paths[k], tr.p[i]);
        if (q < T0 - 30 || q > T1 + 30 || !inside(y)) {
          if (late !== null) g.stroke();
          late = null;
          continue;
        }
        const d = (m.lates[k][i] ?? 0) > LATE;
        if (d !== late) {
          if (late !== null) {
            g.lineTo(X(q), Y(y));
            g.stroke();
          }
          late = d;
          g.beginPath();
          g.strokeStyle = d === pass ? (d ? c.late : c.run) : 'transparent';
        }
        g.lineTo(X(q), Y(y));
      }
      if (late !== null) g.stroke();
      /* 駅の間で止まった所 */
      g.strokeStyle = c.stop;
      g.lineWidth = 6;
      g.lineCap = 'round';
      for (const [a, z, p] of tr.halts) {
        const y = mid(run.paths[k], p);
        if (z - a < HALT || !inside(y)) continue;
        g.beginPath();
        g.moveTo(X(a), Y(y));
        g.lineTo(X(z), Y(y));
        g.stroke();
      }
      g.lineCap = 'butt';
    });
  return cv;
}

export function drawDia(
  g: CanvasRenderingContext2D,
  b: Box,
  m: Model,
  c: Colors,
  art: HTMLCanvasElement,
  dpr: number,
  step: number,
): void {
  const { t, run } = m;
  g.save();
  g.font = `11px ${c.font}`;
  g.textBaseline = 'middle';
  g.lineWidth = 1;
  for (let q = 0; q * 60 <= SPAN_T + 1; q += step) {
    const x = Math.round(diaX(b, T0 + q * 60)) + 0.5;
    g.strokeStyle = c.line;
    g.fillStyle = c.ink3;
    g.beginPath();
    g.moveTo(x, b.y);
    g.lineTo(x, b.y + b.h);
    g.stroke();
    g.textAlign = q === 0 ? 'left' : x > b.x + b.w - 12 ? 'right' : 'center';
    g.fillText(`${q} 分`, q === 0 ? b.x : x, b.y + b.h + 12);
  }
  STOPS.forEach((s, i) => {
    const y = Math.round(diaY(b, s - TRAIN / 2)) + 0.5;
    g.strokeStyle = c.line2;
    g.beginPath();
    g.moveTo(b.x, y);
    g.lineTo(b.x + b.w, y);
    g.stroke();
    g.fillStyle = c.ink;
    g.textAlign = 'right';
    g.font = `600 12px ${c.font}`;
    g.fillText(STATIONS[i], b.x - 8, y);
  });
  /* まだ来ていない時刻は薄くする */
  const x = diaX(b, t),
    past = Math.round((x - b.x) * dpr);
  g.globalAlpha = 0.42;
  g.drawImage(art, b.x, b.y, b.w, b.h);
  g.globalAlpha = 1;
  if (past > 0) g.drawImage(art, 0, 0, past, art.height, b.x, b.y, past / dpr, b.h);
  g.strokeStyle = c.ink;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x, b.y);
  g.lineTo(x, b.y + b.h);
  g.stroke();
  for (const pass of [false, true])
    run.tracks.forEach((tr, k) => {
      const i = Math.floor((t - tr.t0) / REC);
      if (i < 0 || i >= tr.p.length) return;
      const y = mid(run.paths[k], tr.p[i]);
      if (y < 0 || y > LENGTH || m.lateAt(k, t) > LATE !== pass) return;
      g.fillStyle = m.lateAt(k, t) > LATE ? c.late : c.run;
      g.strokeStyle = c.surface;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, diaY(b, y), 5, 0, 7);
      g.fill();
      g.stroke();
    });
  g.restore();
}
