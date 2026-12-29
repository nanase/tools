/**
 * 「UART のしくみ」の 8 つの図（ビルド時に SVG にする）。
 * 押すと動く部品には uar-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）。
 * uar-k-q1〜q8 は、1 周の 65% を 8 つに分けた q 番目の時点で一度に切り替える
 */
import { miniSvg } from '@lib/bus/mini';

const W = 150,
  /** 線の High と Low の高さの差 */
  AMP = 16;
const svg = (body: string): string => miniSvg('ua-mini', W, 68, body);
const text = (x: number, y: number, t: string, c = ''): string =>
  `<text x="${x}" y="${y}" class="ua-mt${c && ` ${c}`}">${t}</text>`;
/** 始めから順に引かれる線。k は動きの時点の class */
const draw = (c: string, d: string, k = ''): string =>
  `<path pathLength="1" class="${c} uar-k-draw${k && ` ${k}`}" d="${d}"/>`;
const guide = (d: string, c = ''): string => `<path class="ua-l0 ua-dash${c && ` ${c}`}" d="${d}"/>`;
const dot = (x: number, y: number, c: string): string => `<circle cx="${x}" cy="${y}" r="3" class="${c}"/>`;
/** ビットの並びの線。x0 から 1 ビット u の幅で、High の高さを y とする */
function levels(bits: string, x0: number, u: number, y: number): string {
  const at = (b: string) => y + (b === '1' ? 0 : AMP);
  return [...bits].map((b, i) => `${i ? 'V' : `M${x0} `}${at(b)}H${x0 + (i + 1) * u}`).join('');
}
/** ビットのマス */
const cell = (x: number, y: number, w: number, v: string, c: string): string =>
  `<g class="${c}"><rect x="${x}" y="${y}" width="${w}" height="17" rx="2" class="uar-h-c${v === '1' ? ' uar-h-on' : ''}"/>${text(x + w / 2, y + 12.5, v, v === '1' ? 'uar-h-t1' : 'uar-h-t0')}</g>`;
/** 0〜1 の割合に当たる動きの時点（q1〜q8） */
const q = (u: number): string => `uar-k-q${Math.min(8, Math.max(1, Math.ceil(u * 8)))}`;

/** 3 本の線。TX と RX は交差し、GND は GND どうし */
export function wiresFig(): string {
  const ys = [14, 34, 54],
    chip = (x: number, side: 'm' | 's') =>
      `<rect x="${x}" y="3" width="42" height="62" rx="4" class="uar-h-b uar-h-${side}"/>` +
      ['TX', 'RX', 'GND'].map((t, i) => text(x + 21, ys[i] + 3.6, t)).join('');
  return svg(
    chip(4, 'm') +
      chip(104, 's') +
      draw('ua-l0', 'M46 54H104', 'uar-k-e3') +
      draw('ua-l0', 'M104 14C78 14 72 34 46 34', 'uar-k-e2') +
      draw('ua-l2 uar-h-w', 'M46 14C72 14 78 34 104 34', 'uar-k-e1'),
  );
}
/** スタートビット。Low に落ちた所から受信側の刻みが始まる */
export function startFig(): string {
  let ticks = '';
  for (let i = 0; i <= 12; i++) {
    const x = 62 + i * 7;
    ticks += `<path class="uar-ls uar-h-k uar-k-fade ${q((x - 6) / 140)}" d="M${x} ${i % 4 ? 49 : 45}V54"/>`;
  }
  return svg(
    guide('M62 4V56') +
      draw('ua-l2', `M6 12H62V${12 + AMP}H118V12H146`) +
      ticks +
      text(34, 27, '待機') +
      text(90, 21, 'スタート') +
      text(98, 65, '受信側の時計', 'uar-h-s8'),
  );
}
/** 下のビットから。A の 8 ビットが右から順に線へ出る */
export function orderFig(): string {
  const bits = '01000001',
    u = 15,
    x0 = 26,
    sent = [...bits].reverse().join('');
  return svg(
    text(11, 17, 'A', 'uar-h-a') +
      [...bits].map((v, i) => cell(x0 + i * u, 4, 13, v, `uar-k-dim uar-k-q${8 - i}`)).join('') +
      draw('ua-l2', levels(sent, x0 - 1, u, 34)) +
      [...sent].map((v, i) => text(x0 + 6.5 + i * u, 64, v, `uar-k-fade uar-k-q${i + 1}`)).join(''),
  );
}
/** ストップビット。High に戻り、次の Low を見分ける */
export function stopFig(): string {
  return svg(
    guide('M72 4V36M108 4V36') +
      draw('ua-l2', `M6 14H24V${14 + AMP}H72V14H108V${14 + AMP}H146`) +
      `<path class="ua-l2 uar-h-w uar-k-fade uar-k-q6" d="M72 14H108"/>` +
      text(39, 48, 'データ') +
      text(90, 48, 'ストップ', 'uar-k-fade uar-k-q5') +
      text(130, 48, '次の', 'uar-k-fade uar-k-q7') +
      text(130, 61, 'スタート', 'uar-k-fade uar-k-q7'),
  );
}
/** 3 回の読み取り。1 ビットを 16 に刻み、真ん中の 3 回を読む */
export function voteFig(): string {
  const x0 = 19,
    d = 7;
  let ticks = '';
  for (let i = 0; i <= 16; i++) ticks += `<path class="uar-ls uar-h-k" d="M${x0 + i * d} ${i % 16 ? 46 : 41}V51"/>`;
  return svg(
    `<path class="ua-l2" d="M6 ${14 + AMP}H${x0}V14H${x0 + 16 * d}V${14 + AMP}H144"/>` +
      ticks +
      [8, 9, 10]
        .map((k, i) => {
          const x = x0 + (k - 0.5) * d,
            c = `uar-k-q${3 + i}`;
          return `<path class="uar-ls ua-dash uar-k-fade ${c}" d="M${x} 14V46"/>${dot(x, 14, `uar-fs uar-k-fade ${c}`)}`;
        })
        .join('') +
      text(75, 64, '1・1・1 → 1', 'uar-k-fade uar-k-q7'),
  );
}
/** 読み取りの点。始めの点からの間隔を step とし、ビットの幅 u の真ん中からのずれを見せる */
function reads(bits: string, x0: number, u: number, y: number, step: number, from = 0): string {
  return [...bits]
    .map((_, i) => {
      const x = x0 + u / 2 + i * step,
        v = bits[Math.min(bits.length - 1, Math.floor((x - x0) / u))],
        bad = Math.abs(x - x0 - (i + 0.5) * u) > u / 2,
        c = `uar-k-fade ${q((from + x - 6) / 140)}`;
      return `<path class="${bad ? 'uar-lw' : 'uar-ls'} uar-h-k ${c}" d="M${x} ${y + (v === '1' ? 0 : AMP)}V56"/>${dot(x, y + (v === '1' ? 0 : AMP), `${bad ? 'uar-fw' : 'uar-fs'} ${c}`)}`;
    })
    .join('');
}
/** 時計のずれ。受信側が遅く、読み取る点が後ろのビットほど右へずれ、最後は隣のビットに入る */
export function driftFig(): string {
  const bits = '0101100101',
    u = 14;
  let g = '';
  for (let i = 0; i <= 10; i++) g += `M${5 + i * u} 6V56`;
  return svg(
    `${guide(g)}<path class="ua-l2" d="${levels(bits, 5, u, 18)}"/>${reads(bits.slice(0, 9), 5, u, 18, u + 0.95)}`,
  );
}
/** 文字ごとの合わせ直し。2 文字目のスタートビットで、点が真ん中へ戻る */
export function resyncFig(): string {
  const bits = '01011',
    u = 13.5,
    x1 = 7.5 + 5 * u;
  let g = '';
  for (let i = 0; i <= 10; i++) g += `M${7.5 + i * u} 14V56`;
  return svg(
    guide(g) +
      `<path class="ua-l2" d="${levels(bits + bits, 7.5, u, 20)}"/>` +
      reads(bits, 7.5, u, 20, u + 1) +
      reads(bits, x1, u, 20, u + 1) +
      text(38, 10, '1 文字目', 'uar-h-s8') +
      text(112, 10, '2 文字目', 'uar-h-s8') +
      `<path class="uar-ls uar-k-fade ${q(0.52)}" d="M${x1} 15V56"/>`,
  );
}
/** 偶数パリティ。C（0x43）の 1 は 3 個なので、1 を足して 4 個にする */
export function parityFig(): string {
  const bits = '01000011',
    u = 14;
  return svg(
    [...bits].map((v, i) => cell(5 + i * u, 12, 12.5, v, '')).join('') +
      `<g class="uar-k-pop">${cell(126, 12, 14, '1', 'uar-h-p')}</g>` +
      text(60, 50, '1 が 3 個', 'uar-k-fade uar-k-q3') +
      text(128, 50, '+1 = 4', 'uar-k-fade uar-k-q7'),
  );
}
