/**
 * 時刻の図: イベント（部分食の始め・食の最大など）と、光の量の曲線の SVG。画面の部品には触らない
 */
import type { Disks, Local } from './local';
import { HORIZON } from './local';
import { residualFlux } from './shade';

/** 時刻の範囲を等分した 1 点 */
export interface Sample {
  /** 要素の t [時間] */
  t: number;
  /** 光の量（食の前が 1） */
  f: number;
  /** 太陽の高度 [rad] */
  alt: number;
}

/** 時刻の図のイベント */
export interface TimeEvent {
  name: string;
  t: number;
  /** 日の出・日の入り */
  sun?: boolean;
}

/** 太陽と月の円盤から、残っている光の量 */
export const fluxOf = (d: Disks): number => (d.sep >= d.sun + d.moon ? 1 : residualFlux(d.sun, d.moon, d.sep));

/** 日の出・日の入り: サンプルの間を直線でつなぎ、太陽の中心が地平線を通る時刻を求める */
export function sunEvents(samples: Sample[]): TimeEvent[] {
  const out: TimeEvent[] = [];
  for (let k = 1; k < samples.length; k++) {
    const a = samples[k - 1].alt - HORIZON;
    const b = samples[k].alt - HORIZON;
    // サンプルがちょうど地平線に当たっても 2 回数えないよう、0 は上の側に入れる
    if (a < 0 === b < 0) continue;
    const t = samples[k - 1].t + ((samples[k].t - samples[k - 1].t) * a) / (a - b);
    out.push({ name: a < 0 ? '日の出' : '日の入り', t, sun: true });
  }
  return out;
}

/** 図の範囲に入るイベント（時刻の順）。観測地で見えない日食は、世界での食の最大だけにする */
export function eventsOf(L: Local, tGreatest: number, samples: Sample[], span: readonly [number, number]): TimeEvent[] {
  const ev: TimeEvent[] = [];
  if (L.seen && L.c1 && L.c4) {
    ev.push({ name: '部分食の始め', t: L.c1.t });
    if (L.c2 && L.c3) {
      const nm = L.kind === 'total' ? '皆既' : '金環';
      ev.push(
        { name: L.kind === 'total' ? 'ダイヤモンドリング' : '金環の 5 秒前', t: L.c2.t - 5 / 3600 },
        { name: `${nm}の始め`, t: L.c2.t },
        { name: '食の最大', t: L.max.t },
        { name: `${nm}の終わり`, t: L.c3.t },
      );
    } else ev.push({ name: '食の最大', t: L.max.t });
    ev.push({ name: '部分食の終わり', t: L.c4.t });
  } else ev.push({ name: '世界での食の最大', t: tGreatest });
  // 日の出・日の入りが見える最大になる日食では、サンプルから求めた時刻のわずかなずれを、その時刻にそろえる
  const edge = L.seen?.edge ? L.seen.t : null;
  for (const e of sunEvents(samples)) ev.push(edge !== null && Math.abs(e.t - edge) < 1 / 3600 ? { ...e, t: edge } : e);
  return ev.sort((a, b) => a.t - b.t).filter((e) => e.t >= span[0] && e.t <= span[1]);
}

export interface TimelineScene {
  /** 図の大きさ [px] */
  w: number;
  h: number;
  span: readonly [number, number];
  samples: Sample[];
  events: TimeEvent[];
  /** 皆既・金環の間 */
  central: readonly [number, number] | null;
  /** span[0] の時刻（0 時からの分。日本時間か世界時） */
  minute0: number;
}

/** イベントのボタンを 1 行に並べる幅。これより狭いと 3 列に折り返すので、ボタンからの線は引かない */
const WIDE = 620;
/** 光の量の対数の下限（10 の −4.5 乗） */
const LOG_LO = 4.5;
/** 図の下の、時刻の数字と今の時刻のマークの高さ [px] */
const FOOT = 32;

/** 時刻 → 図の横の位置 [px] */
export const timeX = (t: number, span: readonly [number, number], w: number): number =>
  1 + ((t - span[0]) / (span[1] - span[0])) * (w - 2);

export function timelineSvg({ w, h, span, samples, events, central, minute0 }: TimelineScene): string {
  const X = (t: number) => timeX(t, span, w).toFixed(1);
  const wide = w >= WIDE;
  const y0 = wide ? 24 : 4;
  const top = y0 + 8;
  const bot = h - FOOT;
  const FY = (f: number) => bot - f * (bot - top);
  const line = (fn: (s: Sample) => number) =>
    samples.map((s, k) => `${k ? 'L' : 'M'}${X(s.t)} ${FY(fn(s)).toFixed(1)}`).join('');
  const lin = line((s) => s.f);
  const log = line((s) => (Math.max(-LOG_LO, Math.log10(Math.max(s.f, 1e-6))) + LOG_LO) / LOG_LO);
  const bandRect = (cls: string, a: number, b: number, min = 0) =>
    `<rect class="${cls}" x="${X(a)}" y="${y0}" width="${Math.max(min, Number(X(b)) - Number(X(a))).toFixed(1)}" height="${bot - y0}"/>`;
  let o = '';
  // 太陽が地平線の下にある間
  let n0: number | null = null;
  samples.forEach((s, k) => {
    if (s.alt < HORIZON && n0 === null) n0 = s.t;
    if (n0 !== null && (s.alt >= HORIZON || k === samples.length - 1)) {
      o += bandRect('se-tnight', n0, s.t);
      n0 = null;
    }
  });
  o += `<path class="se-tgrid" d="M0 ${FY(1)}H${w}M0 ${FY(0)}H${w}"/>`;
  o += `<path class="se-tarea" d="${lin}L${X(span[1])} ${bot}L${X(span[0])} ${bot}Z"/>`;
  if (central) o += bandRect('se-tcen', central[0], central[1], 2);
  o += `<path class="se-tlog" d="${log}"/><path class="se-tlin" d="${lin}"/>`;
  o += `<text x="4" y="${FY(1) + 13}">1</text><text x="4" y="${FY(0) - 5}">0</text>`;
  // 目盛り: 15 分ごと。数字は 30 分ごと（狭い図では 1 時間ごと）
  const step = wide ? 30 : 60;
  for (let m = Math.ceil(minute0 / 15) * 15; ; m += 15) {
    const t = span[0] + (m - minute0) / 60;
    if (t > span[1]) break;
    const x = Number(X(t));
    o += `<path class="se-ttick" d="M${x} ${bot}v${m % step ? 3 : 6}"/>`;
    if (m % step === 0 && x > 16 && x < w - 16) {
      const mm = ((m % 1440) + 1440) % 1440;
      o += `<text x="${x}" y="${h - 4}" text-anchor="middle">${Math.floor(mm / 60)}:${String(mm % 60).padStart(2, '0')}</text>`;
    }
  }
  // イベント: 広い図では、上のボタンの中央から時刻まで線でつなぐ
  events.forEach((e, k) => {
    const x = X(e.t);
    const from = wide ? `${(((k + 0.5) / events.length) * w).toFixed(1)} 0V6L${x} 18` : `${x} ${y0}`;
    o += `<path class="se-tev" d="M${from}V${bot}"/>`;
  });
  o += `<g id="tl-cur"><path class="se-tcur" d="M0 ${y0 - 2}V${bot + 4}"/><path class="se-tknob" d="M-7 ${bot + 2}h14v8l-7 6l-7 -6z"/></g>`;
  return o;
}
