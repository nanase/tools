/**
 * 「しくみ」のパネルの工程。図は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .sn-how にある:
 * sn-ic・sn-lid 氷の面、sn-ln 氷の細い線、sn-ar・sn-thin 枝、sn-at 水の分子、sn-bd 分子のつながり、sn-ol 六角の輪郭、
 * sn-vp・sn-vh 水蒸気の矢印（線・矢じり）、sn-few 少ない水蒸気、sn-vt・sn-tx 文字。
 * 押すと動く部品には sn-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (p: readonly XY[]): string => `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const k = (c: string, body: string): string => `<g class="${c}">${body}</g>`;
const polar = ([x, y]: XY, r: number, deg: number): XY => [
  x + r * Math.cos((deg * Math.PI) / 180),
  y + r * Math.sin((deg * Math.PI) / 180),
];
const hex = (c: XY, r: number, from = 0): string =>
  `${line(Array.from({ length: 6 }, (_, i) => polar(c, r, from + i * 60)))}Z`;
/** 中心へ向かう水蒸気の矢印。from・to は中心からの距離 */
const inflow = (c: XY, deg: number, from: number, to: number, h: number): string => {
  const [x, y] = polar(c, to, deg),
    a = polar([x, y], h, deg + 28),
    b = polar([x, y], h, deg - 28);
  return `<path class="sn-vp" d="${line([polar(c, from, deg), polar(c, to + h * 0.7, deg)])}"/><path class="sn-vh" d="${line([[x, y], a, b])}Z"/>`;
};

/* 1: 氷の結晶を真上から見た分子の並び。六角の輪を中心から 1・7・19 個と足し、外まわりが六角形になる */
function lattice(): string {
  const S = 7,
    C: XY = [80, 43],
    W = Math.sqrt(3) * S,
    shells: { atoms: XY[]; bonds: string }[] = [0, 1, 2].map(() => ({ atoms: [], bonds: '' })),
    seen = new Set<string>(),
    key = ([x, y]: XY): string => `${f(x)},${f(y)}`,
    rings: [d: number, c: XY][] = [];
  for (let q = -2; q <= 2; q++)
    for (let r = -2; r <= 2; r++) {
      const d = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if (d <= 2) rings.push([d, [C[0] + W * (q + r / 2), C[1] + 1.5 * S * r]]);
    }
  for (const [d, c] of rings.sort((a, b) => a[0] - b[0])) {
    const v = Array.from({ length: 6 }, (_, i) => polar(c, S, 30 + i * 60));
    v.forEach((p, i) => {
      const n = v[(i + 1) % 6],
        e = [key(p), key(n)].sort().join(' ');
      if (!seen.has(e)) shells[d].bonds += line([p, n]);
      seen.add(e);
      if (!seen.has(key(p))) shells[d].atoms.push(p);
      seen.add(key(p));
    });
  }
  return (
    k('sn-k-rim', `<path class="sn-ol" d="${hex(C, 39.5)}"/>`) +
    shells
      .map(({ atoms, bonds }, i) =>
        k(
          `sn-k-s${i}`,
          `<path class="sn-bd" d="${bonds}"/>${atoms.map(([x, y]) => `<circle class="sn-at" cx="${f(x)}" cy="${f(y)}" r="1.9"/>`).join('')}`,
        ),
      )
      .join('')
  );
}

/* 2: 六角の板の角から枝が伸びる。先端へ届く水蒸気は多く（太い矢印）、枝の間のくぼみへは少ない（細い矢印） */
function branches(): string {
  const C: XY = [80, 43],
    R = 13;
  let s = '';
  for (let i = 0; i < 6; i++) {
    const a = i * 60,
      side = (at: number, len: number): string => {
        const p = polar(C, at, a);
        return line([polar(p, len, a - 60), p, polar(p, len, a + 60)]);
      };
    s += `<g transform="rotate(${a} 80 43)">${k(
      'sn-k-arm',
      `<path class="sn-ar" d="${line([
        [80 + R - 2, 43],
        [80 + 33, 43],
      ])}"/>`,
    )}${k('sn-k-tip', inflow(C, 0, 47, 36, 5))}</g>`;
    s += k('sn-k-side', `<path class="sn-ar sn-thin" d="${side(23, 7)}"/>`);
    s += k('sn-k-dip', `<g class="sn-few">${inflow(C, a + 30, 33, 26, 3.4)}</g>`);
  }
  return `${s}<path class="sn-ic" d="${hex(C, R)}"/><text class="sn-vt" x="115" y="20">水蒸気</text>`;
}

/** 六角柱。中心 (x, y)・横の半径 r・高さ h */
function prism(x: number, y: number, r: number, h: number): string {
  const e = r * 0.36,
    at = (i: number, v: number): XY => [x + r * Math.cos((i * Math.PI) / 3), v + e * Math.sin((i * Math.PI) / 3)],
    top = y - h / 2,
    low = y + h / 2,
    lid = `${line([0, 1, 2, 3, 4, 5].map((i) => at(i, top)))}Z`,
    body = `${line([at(3, top), at(3, low), at(2, low), at(1, low), at(0, low), at(0, top), at(1, top), at(2, top)])}Z`,
    edges = line([at(1, top), at(1, low)]) + line([at(2, top), at(2, low)]);
  return `<path class="sn-ic" d="${body}"/><path class="sn-ic sn-lid" d="${lid}"/><path class="sn-ln" d="${edges}"/>`;
}

/* 3: 温度ごとに、横へ広がる板と縦へ伸びる柱が入れ替わる。どれも同じ小さな角柱から育つ */
function habits(): string {
  /* 横の位置・横の半径・高さ・温度 */
  const L: readonly (readonly [number, number, number, string])[] = [
    [28, 18, 6, '−2'],
    [80, 7, 46, '−5'],
    [132, 21, 5, '−15'],
  ];
  return L.map(
    ([x, r, h, t]) =>
      `${k('sn-k-seed', prism(x, 35, 6, 8))}${k(h > r ? 'sn-k-tall' : 'sn-k-wide', prism(x, 35, r, h))}<text class="sn-tx" x="${x}" y="79" text-anchor="middle">${t} °C</text>`,
  ).join('');
}

/* 4: 水蒸気の少ない右下の枝は短く、右上の枝は先が折れて離れている */
function flaws(): string {
  const C: XY = [80, 43],
    WEAK = 1,
    SNAPPED = 5,
    LEN = [34, 22, 34, 34, 34, 20];
  let s = '';
  LEN.forEach((len, i) => {
    const a = i * 60;
    s += `<g transform="rotate(${a} 80 43)">${k(
      i === WEAK ? 'sn-k-weak' : 'sn-k-arm',
      `<path class="sn-ar" d="${line([
        [91, 43],
        [80 + len, 43],
      ])}"/>`,
    )}</g>`;
    for (const [at, l] of [
      [19, 6],
      [26, 7],
    ])
      if (at < len - 2) {
        const p = polar(C, at, a);
        s += k('sn-k-side', `<path class="sn-ar sn-thin" d="${line([polar(p, l, a - 60), p, polar(p, l, a + 60)])}"/>`);
      }
    const flow = inflow(C, a, i === WEAK ? 38 : 47, i === WEAK ? 28 : 37, i === WEAK ? 3.4 : 5);
    if (i !== SNAPPED) s += i === WEAK ? `<g class="sn-few">${flow}</g>` : flow;
  });
  /* 折れた先。枝の延長から外れて傾く */
  const p = polar(C, 27, -60),
    tip = line([polar(p, 5, 120), polar(p, 8, -60)]),
    twig = line([polar(p, 7, -120), p, polar(p, 7, 0)]);
  return `${s}<path class="sn-ic" d="${hex(C, 13)}"/><g transform="translate(9 -7) rotate(24 ${f(p[0])} ${f(p[1])})"><g class="sn-k-off" style="transform-origin:${f(p[0])}px ${f(p[1])}px"><path class="sn-ar" d="${tip}"/><path class="sn-ar sn-thin" d="${twig}"/></g></g>`;
}

const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '六角形の並び',
    fig: svg(lattice()),
    p: '氷の中では水の分子が六角形につながって並ぶため、結晶の外側も六角形になります。',
    anim: 4,
  },
  {
    h: '枝の伸び',
    fig: svg(branches()),
    p: 'まわりの水蒸気は突き出た角に多く届くので、角が先に伸びて 6 本の枝になります。',
    anim: 4,
  },
  {
    h: '板と柱',
    fig: svg(habits()),
    p: '横と縦のどちらに速く育つかは温度で変わり、薄い板にも細長い柱にもなります。',
    sub: '温度で変わる理由はまだ完全にはわかっていません。このページは観測された形に合わせて計算の係数を決めています。',
    anim: 4.5,
  },
  {
    h: '形の乱れ',
    fig: svg(flaws()),
    p: '枝ごとに届く水蒸気の量が違ったり枝が途中で折れたりすると、6 本の枝の形はそろいません。',
    anim: 4.5,
  },
];
