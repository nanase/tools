/**
 * しくみの枠の工程。絵は viewBox 0 0 160 86 の SVG で、線と塗りの class は style.css の「しくみの図」にある:
 * gsn-h0〜gsn-h3 は 4 つの音の色、gsn-h-w 波形の線、gsn-h-b 塗り、gsn-h-ax 軸、gsn-h-tx 文字。
 * 押すと動く部品には gsn-k-* を付ける（動きは style.css の keyframes）
 */
import type { HowStep } from '@lib/ui/how';
import { env, preset } from './tune';

const f = (v: number): string => String(Math.round(v * 100) / 100);
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="gsn-h-tx" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${s}</text>`;
const svg = (label: string, s: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${s}</svg>`;
/** 1 周の a〜b % の間に進む動き */
const span = (a: number, b: number): string => `style="--how-e:linear(0,0 ${f(a)}%,1 ${f(b)}%,1)"`;
const line = (c: number, d: string, a: number, b: number): string =>
  `<path class="gsn-h-w gsn-h${c} gsn-k-line" d="${d}" pathLength="1" ${span(a, b)}/>`;
const box = (c: number, x: number, y: number, w: number, h: number, at: number, more = ''): string =>
  `<rect class="gsn-h-b gsn-h${c} gsn-k-on" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${more}${span(at, at + 1)}/>`;

/** パルス波。x から長さ T の周期を n 回、山の割合 q で描く */
function pulse(x: number, y: number, T: number, n: number, q: number, h: number): string {
  let d = `M${f(x)} ${f(y)}`;
  for (let i = 0; i < n; i++) d += `V${f(y - h)}h${f(T * q)}V${f(y)}h${f(T * (1 - q))}`;
  return d;
}
/** 0 と 1 の並び。1 つの長さが w */
const BITS = '1011000111010011010001110010110111001010001101';
function bits(x: number, y: number, w: number, W: number, h: number): string {
  let d = '';
  for (let i = 0; i * w < W - 0.01; i++) {
    const v = y - (BITS[i % BITS.length] === '1' ? h : 0);
    d += `${i ? 'V' : `M${f(x)} `}${f(v)}H${f(Math.min(x + W, x + (i + 1) * w))}`;
  }
  return d;
}

/* 1: 4 つの音の波形 */
function voices(): string {
  /* 三角波は 15 から 0 へ下りて上がる 32 段 */
  let tri = 'M60 40';
  for (let i = 0; i < 64; i++) {
    const s = i % 32,
      v = s < 16 ? 15 - s : s - 16;
    tri += `V${f(56 - v * 0.8)}h1.4375`;
  }
  return svg(
    'パルス波が 2 つと、三角波とノイズの波形',
    ['パルス波 1', 'パルス波 2', '三角波', 'ノイズ'].map((s, i) => text(6, [16, 36, 54, 75][i], s, 'start')).join('') +
      line(0, pulse(60, 18, 23, 4, 0.25, 11), 0, 18) +
      line(1, pulse(60, 38, 15.33, 6, 0.5, 11), 16, 34) +
      line(2, tri, 32, 50) +
      line(3, bits(60, 78, 2.3, 92, 11), 48, 65),
  );
}

/* 2: デューティ比の 3 つの値 */
function duty(): string {
  return svg(
    '山の幅が 1 周期の 12.5・25・50 % のパルス波',
    [0.125, 0.25, 0.5]
      .map((q, i) => {
        const y = 24 + i * 24;
        return (
          text(42, y - 3, ['12.5 %', '25 %', '50 %'][i], 'end') +
          [0, 1]
            .map(
              (k) =>
                `<rect class="gsn-h-b gsn-h-soft gsn-h0 gsn-k-wide" x="${50 + k * 50}" y="${y - 15}" width="${f(50 * q)}" height="15" ${span(i * 18, i * 18 + 22)}/>`,
            )
            .join('') +
          `<path class="gsn-h-w gsn-h0" d="${pulse(50, y, 50, 2, q, 15)}"/>`
        );
      })
      .join(''),
  );
}

/* 3: 16 段階の音量を 1 コマごとに書き換える */
function volume(): string {
  const p = { ...preset(0, 'brass'), dec: 12, sus: 45, vol: 15 },
    n = 24;
  return svg(
    '1 コマごとに変わる 16 段階の音量',
    text(8, 12, '音量', 'start') +
      Array.from({ length: n }, (_, k) => {
        const v = k < 20 ? env(p, k) : Math.round((env(p, 19) * (24 - k)) / 5),
          h = v * 3.9;
        return box(0, 10 + k * 5.9, 70 - h, 4.7, h, (k / n) * 64);
      }).join('') +
      '<path class="gsn-h-ax" d="M8 70.5H152"/>' +
      text(152, 81, '時間', 'end'),
  );
}

/* 4: 和音の 3 つの音を順に切り替える */
function arpeggio(): string {
  const y = [58, 40, 18];
  return svg(
    '高さの違う 3 つの音を順に切り替える図',
    y
      .map((v, i) => `<path class="gsn-h-ax" d="M28 ${v + 3}H152"/>${text(22, v + 6, ['ド', 'ミ', 'ソ'][i], 'end')}`)
      .join('') +
      Array.from({ length: 15 }, (_, k) => box(1, 30 + k * 8.1, y[k % 3], 7.4, 6, (k / 15) * 64)).join('') +
      text(152, 81, '時間', 'end'),
  );
}

/* 5: 三角波の高さを急に下げる */
function kick(): string {
  return svg(
    '三角波の高さが短い時間で下がる図',
    text(8, 12, '高さ', 'start') +
      '<path class="gsn-h-ax" d="M8 70.5H152"/>' +
      [0, 1]
        .map((k) => {
          const x = 24 + k * 66,
            at = k * 32;
          return (
            Array.from({ length: 6 }, (_, i) => box(2, x + i * 6.6, 18 + i * 8.4, 6, 4.4, at + i * 2.4)).join('') +
            text(x + 20, 81, 'ドン')
          );
        })
        .join(''),
  );
}

/* 6: 0 と 1 の列を読み出す速さ */
function noise(): string {
  return svg(
    '読み出しが遅いノイズと速いノイズの波形',
    text(8, 13, '遅い読み出し', 'start') +
      line(3, bits(8, 36, 9, 144, 16), 0, 38) +
      text(8, 53, '速い読み出し', 'start') +
      line(3, bits(8, 76, 3.2, 144, 16), 36, 65),
  );
}

export const STEPS: readonly HowStep[] = [
  {
    h: '4 つの音',
    fig: voices(),
    anim: 4.5,
    p: '2 つのパルス波と三角波・ノイズを重ねて、旋律・伴奏・低音・太鼓を鳴らします。',
  },
  {
    h: 'デューティ比',
    fig: duty(),
    anim: 4,
    p: 'パルス波の山が 1 周期に占める割合を変えると、音の高さはそのままで音色が変わります。',
  },
  {
    h: '音量の変化',
    fig: volume(),
    anim: 4,
    p: '16 段階の音量を約 1/60 秒ごとに書き換えて、音の立ち上がりと減衰を作ります。',
  },
  {
    h: 'アルペジオ',
    fig: arpeggio(),
    anim: 4,
    p: '1 つの音では和音を鳴らせないので、和音の音を 1 つずつ素早く切り替えます。',
  },
  {
    h: 'バスドラム',
    fig: kick(),
    anim: 3.5,
    p: '三角波の高さを一瞬で下げると、低い太鼓をたたいたような音になります。',
  },
  {
    h: 'ノイズの高さ',
    fig: noise(),
    anim: 4,
    p: 'ノイズは 0 と 1 の不規則な列です。読み出しを速くするほど高い音になります。',
  },
];
