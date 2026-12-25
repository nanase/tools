/** 2 つの像のずれの図と、ピントの位置の時間変化の図 */
import type { Match, Sample } from './af';
import type { Blur } from './blur';
import { arrow, COL, dot, MONO, posOf, sized, stroke, text } from './draw';
import { imageAt, SENSOR } from './optic';

/** 測る範囲と、ずらして探す幅 [mm] */
export const AREA = { w: 4, h: 2.6, search: 2.6 } as const;
const PAD = 14;
/** 縞の図 1 枚の見出しの高さ [px] */
const HEAD = 24;
/** 正負の符号を付ける */
export const signed = (v: number, digits = 2): string => {
  const t = Math.abs(v).toFixed(digits);
  return Number(t) === 0 ? t : `${v > 0 ? '+' : '−'}${t}`;
};

export interface Twin {
  sample: Sample;
  match: Match;
  /** 合わせる場所 [mm] */
  x: number;
  y: number;
  /** 測った像を見せて止めている間の進み（0〜1）。止めていなければ null */
  hold: number | null;
  /** ずれから計算した量だけ動かしている途中か */
  moving: boolean;
  /** 像のノイズ（1 画素） */
  noise: number;
}
/** 像をずらして見せ終える進み。ここから後は、重なった所で止めておく */
const SWEPT = 0.72;
export const swept = (hold: number): boolean => hold >= SWEPT;

/** 上から左側の像・右側の像・重ねた像・ずらした量ごとの差。blur には、いまのレンズの位置の像が入っていること */
export function drawTwin(cv: HTMLCanvasElement, blur: Blur, o: Twin): void {
  const g = sized(cv);
  if (!g) return;
  const { c, w, h, k } = g,
    { sample: m, match: r, x, y, hold, noise } = o,
    W = w - 2 * PAD,
    narrow = w < 420,
    /* 横は探す幅まで、縦は同じ縮尺で切り出す */
    span = AREA.w + 2 * AREA.search,
    px = W / span,
    sh = Math.round((h - 230) / 3),
    tall = sh / px,
    x0 = Math.max(-SENSOR.w / 2, Math.min(SENSOR.w / 2 - span, x - span / 2)),
    y0 = Math.max(-SENSOR.h / 2, Math.min(SENSOR.h / 2 - tall, y - tall / 2)),
    crop = [x0 / SENSOR.w + 0.5, y0 / SENSOR.h + 0.5, span / SENSOR.w, tall / SENSOR.h] as const,
    look = {
      crop,
      gain: Math.min(6, 0.42 / m.mean),
      noise: Math.min(0.5, noise * 3),
      seed: noise > 0.009 ? Math.random() : 0,
    },
    tops = [0, 1, 2].map((i) => HEAD + i * (sh + HEAD)),
    sweep = hold === null ? 1 : Math.min(1, hold / SWEPT),
    shift = hold === null ? 0 : sweep < 1 ? AREA.search * (2 * sweep - 1) : r.ok ? r.shift : 0;
  (['left', 'right', 'both'] as const).forEach((mode, i) => {
    const img = blur.show(mode, Math.round(W * k), Math.round(sh * k), { ...look, shift: i === 2 ? shift : 0 });
    c.drawImage(img, PAD, tops[i], W, sh);
    c.strokeStyle = 'rgba(255,255,255,.75)';
    c.lineWidth = 1.2;
    c.strokeRect(PAD + (x - AREA.w / 2 - x0) * px, tops[i] + 0.5, AREA.w * px, sh - 1);
  });
  text(c, '左側を通った光の像', PAD, tops[0] - 11, { col: COL.L });
  text(c, '右側を通った光の像', PAD, tops[1] - 11, { col: COL.R });
  text(c, overlaid(hold, sweep, r.ok, narrow), PAD, tops[2] - 11);

  const gy = tops[2] + sh + 32,
    gh = h - gy - 36,
    X = (v: number): number => PAD + W / 2 + v * px,
    top = r.curve.reduce((a, v) => Math.max(a, v), 0.02),
    Y = (v: number): number => gy + gh - (v / top) * (gh - 6),
    title = o.moving ? '動かす前に測った像の差' : '重ねたときの像の差';
  text(c, narrow ? title : `${title}（小さいほど重なる）`, PAD, gy - 13, { col: COL.ink2 });
  for (const v of [-2, -1, 0, 1, 2]) {
    stroke(
      c,
      [
        [X(v), gy],
        [X(v), gy + gh],
      ],
      COL.line,
    );
    text(c, signed(v, 0), X(v), gy + gh + 11, { col: COL.ink3, align: 'center', font: MONO });
  }
  stroke(
    c,
    [
      [PAD, gy + gh],
      [PAD + W, gy + gh],
    ],
    COL.line,
  );
  text(c, 'ずらした量（mm）', PAD + W, gy + gh + 27, { col: COL.ink3, align: 'right' });
  const shown = r.curve.subarray(0, Math.floor(sweep * (r.curve.length - 1)) + 1);
  stroke(
    c,
    Array.from(shown, (v, i) => [X((i - m.m) * m.pitch), Y(v)] as const),
    COL.ink,
    2,
  );
  if (sweep < 1) return;
  if (!r.ok) {
    text(c, '重なる位置が決まらない', PAD + W / 2, gy + gh / 2, { col: COL.ng, align: 'center', halo: true });
    return;
  }
  const at = X(r.shift),
    low = r.curve[Math.round(r.shift / m.pitch) + m.m];
  dot(c, at, Y(low), 5, COL.ok);
  if (Math.abs(r.shift) * px > 8) arrow(c, [X(0), gy + 8], [at, gy + 8], COL.ok);
  text(c, `最も重なる位置 ${signed(r.shift)} mm`, PAD + W, gy - 13, { col: COL.ok, align: 'right' });
}
function overlaid(hold: number | null, sweep: number, ok: boolean, narrow: boolean): string {
  if (hold !== null && sweep < 1) return '青をずらしながら重ねた像';
  if (hold !== null && ok) return 'ずれを打ち消して重ねた像';
  return narrow ? 'そのまま重ねた像' : 'そのまま重ねた像（ずれた部分に色が付く）';
}

/** 1 つの方式の、時間とレンズの位置の並び */
export interface Track {
  path: readonly (readonly [t: number, s: number])[];
  time: number;
  /** ピントが合ったか。まだ動いていれば undefined */
  ok?: boolean;
  /** 終わりの点に添える距離 */
  end: string;
}
/** 位相差方式と、同じ所から始めたコントラスト方式のピントの位置。goals は合わせる物の距離 [m] */
export function drawRace(cv: HTMLCanvasElement, phase: Track, contrast: Track | null, goals: readonly number[]): void {
  const g = sized(cv);
  if (!g) return;
  const { c, w, h } = g,
    [L, R, T, B] = [44, 14, 30, 26],
    span = Math.max(1, Math.ceil(Math.max(phase.time, contrast?.time ?? 0) * 5 + 0.2) / 5),
    X = (t: number): number => L + (t / span) * (w - L - R),
    Y = (s: number): number => h - B - (1 - posOf(s)) * (h - T - B),
    level = (s: number, col: string): void =>
      stroke(
        c,
        [
          [L, Y(s)],
          [w - R, Y(s)],
        ],
        col,
      );
  for (const u of [Infinity, 5, 2.5, 1.5, 1]) {
    level(imageAt(u), COL.line);
    text(c, u === Infinity ? '∞' : `${u} m`, L - 6, Y(imageAt(u)), { col: COL.ink3, align: 'right', font: MONO });
  }
  for (let i = 0; i <= Math.round(span * 5); i++) {
    const x = X(i / 5);
    stroke(
      c,
      [
        [x, T],
        [x, h - B],
      ],
      COL.line,
    );
    if (x < w - R - 22) text(c, (i / 5).toFixed(1), x, h - B + 12, { col: COL.ink3, align: 'center', font: MONO });
  }
  text(c, '秒', w - R, h - B + 12, { col: COL.ink3, align: 'right' });
  c.setLineDash([4, 4]);
  for (const u of goals.slice(0, 3)) level(imageAt(u), '#c9d1d5');
  c.setLineDash([]);

  const tracks = [
    ...(contrast ? [{ ...contrast, name: 'コントラスト方式', col: COL.contrast }] : []),
    { ...phase, name: '位相差方式', col: COL.phase },
  ];
  /* 終わりの点の距離。2 つの点が近いときは、上下に分けて重ねない */
  const last = (t: Track): readonly [number, number] => {
    const [at, s] = t.path[t.path.length - 1] ?? [0, 0];
    return [X(at), Y(s)];
  };
  const lower = contrast && last(contrast)[1] >= last(phase)[1] ? COL.contrast : COL.phase,
    close =
      contrast &&
      Math.abs(last(phase)[0] - last(contrast)[0]) < 90 &&
      Math.abs(last(phase)[1] - last(contrast)[1]) < 24;
  for (const t of tracks) {
    if (!t.path.length) continue;
    stroke(
      c,
      t.path.map(([at, s]) => [X(at), Y(s)] as const),
      t.col,
      2.4,
    );
    const [x, y] = last(t);
    dot(c, x, y, 4, t.col);
    if (!contrast) continue;
    const below = close ? t.col === lower : y < T + 16;
    text(c, t.end, Math.min(w - R - 34, Math.max(L + 34, x)), y + (below ? 14 : -13), {
      col: t.col,
      align: 'center',
      halo: true,
    });
  }
  let x = L;
  for (const t of tracks.toReversed()) {
    const s = `${t.name}${t.ok === undefined ? '' : t.ok ? ` ${Math.round(t.time * 1000)} ms` : ' 合わない'}`;
    c.fillStyle = t.col;
    c.fillRect(x, 13, 14, 3);
    text(c, s, x + 19, 15, { col: t.col });
    x += 34 + c.measureText(s).width;
  }
}
