/**
 * 「しくみ」の小さな図（ビルド時に SVG にする）。輪郭線を使わず、面ごとの明るさで描く。左耳は青、右耳は黄。
 * 押すと動く部品には sa-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const r1 = (v: number) => Math.round(v * 10) / 10;
type P = readonly [number, number];
const C = {
  hair: '#5a4a40',
  hair2: '#6d5a4e',
  hair3: '#4a3c34',
  skin: '#dfb18a',
  skin2: '#c9986f',
  skin3: '#ecc6a3',
  wear: '#64748a',
  wear2: '#526074',
  box: '#8b6444',
  box2: '#a67c57',
  cone: '#30343a',
  cone2: '#6e757c',
  floor: '#b98f63',
  floor2: '#ad8359',
  cut: '#6a675f',
};
const el = (x: number, y: number, a: number, b: number, f: string, x2 = '') =>
  `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(a)}" ry="${r1(b)}" fill="${f}"${x2}/>`;
const poly = (ps: readonly P[], f: string, x2 = '') =>
  `<path d="M${ps.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z" fill="${f}"${x2}/>`;
const SH = ' fill-opacity=".22"';

/** 真上から見た頭と肩。鼻は上向き */
const head = (x: number, y: number, r: number) =>
  el(x + 2, y + r * 0.35, r * 1.75, r * 0.72, '#000', SH) +
  el(x, y + r * 0.22, r * 1.7, r * 0.66, C.wear2) +
  el(x, y + r * 0.14, r * 1.6, r * 0.55, C.wear) +
  poly(
    [
      [x - r * 0.24, y - r * 0.9],
      [x, y - r * 1.34],
      [x + r * 0.24, y - r * 0.9],
    ],
    C.skin2,
  ) +
  `<ellipse class="le" cx="${x - r - 1.5}" cy="${y}" rx="3.4" ry="6.4"/><ellipse class="ri" cx="${x + r + 1.5}" cy="${y}" rx="3.4" ry="6.4"/>` +
  el(x, y, r, r * 1.03, C.skin) +
  el(x, y + r * 0.13, r * 0.99, r * 0.92, C.hair) +
  el(x - r * 0.16, y + r * 0.02, r * 0.66, r * 0.6, C.hair2);

/** 真上から見たスピーカ。向き a（右が 0） */
const speaker = (x: number, y: number, a: number, k = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${r1((a * 180) / Math.PI)}) scale(${k})"><rect x="-10" y="-8" width="15" height="19" rx="1.5" fill="#000"${SH}/><rect x="-11" y="-10" width="14" height="20" rx="1.5" fill="${C.box}"/><rect x="-11" y="-10" width="10.5" height="20" rx="1.5" fill="${C.box2}"/><path d="M3 -7.5L7 -5.5V5.5L3 7.5Z" fill="${C.cone2}"/><rect x="2.4" y="-8" width="1.6" height="16" fill="${C.cone}"/></g>`;
/** 音の道すじ。k は図ごとの sa-k-*（どの道も同じ速さで音源から引かれる） */
const way = (c: string, d: string, k: string) => `<path class="${c} ${k}" d="${d}"/>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, cls: string, s = 6) => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  return `<path class="${cls}" d="M${r1(x2)} ${r1(y2)}L${r1(x2 - s * Math.cos(a - 0.45))} ${r1(y2 - s * Math.sin(a - 0.45))}L${r1(x2 - s * Math.cos(a + 0.45))} ${r1(y2 - s * Math.sin(a + 0.45))}Z"/>`;
};
const svg = (body: string) => `<svg class="sa-mini" viewBox="0 0 200 110" aria-hidden="true">${body}</svg>`;

/* 1 両耳間時間差: 音源は頭の真横に置く（前を回る道と後ろを回る道が同じ長さで、遅れが最大になる向き）。
   近い耳へはまっすぐ、遠い耳へは頭の後ろを回り込む。押すと両方の道を同じ速さで引き、遠い耳に遅れて着く */
const ITD = (() => {
  const cx = 130,
    cy = 58,
    r = 20,
    sx = 26,
    ar = r + 5,
    tp = Math.PI - Math.acos(ar / (cx - sx)),
    te = Math.asin(8.5 / ar),
    at = (a: number): P => [cx + ar * Math.cos(a), cy + ar * Math.sin(a)];
  let d = `M${sx + 6} ${cy}`;
  for (let i = 0; i <= 20; i++) {
    const p = at(tp + ((te - tp) * i) / 20);
    d += `L${r1(p[0])} ${r1(p[1])}`;
  }
  const e = at(te),
    e0 = at(te + 0.3);
  return svg(
    head(cx, cy, r) +
      way('pr', d, 'sa-k-itd') +
      arrow(e0[0], e0[1], e[0], e[1], 'ah-r sa-k-ah sa-e-a2', 7) +
      way('pl', `M${sx + 6} ${cy}L${cx - r - 7} ${cy}`, 'sa-k-itd') +
      arrow(sx, cy, cx - r - 5, cy, 'ah-l sa-k-ah sa-e-a1', 7) +
      speaker(sx, cy, 0),
  );
})();

/* 2 頭の陰: 音源と反対の側にできる陰。押すと波面が音源から順に出て頭の手前まで進み、届いてから陰が現れる */
const ILD = (() => {
  const cx = 130,
    cy = 58;
  const wave = [0, 1, 2]
    .map((k) => {
      const x = 50 + k * 19,
        h = 24 + k * 9;
      return `<path class="sa-wv sa-k-w${k}" d="M${x} ${cy - h}Q${x + 11} ${cy} ${x} ${cy + h}" stroke-width="${3.4 - k * 0.4}"/>`;
    })
    .join('');
  return svg(
    `<defs><pattern id="sa-ht" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="sa-hl" d="M0 2.5H5"/></pattern></defs><path class="sa-k-sh" fill="url(#sa-ht)" d="M${cx} ${cy - 20}L200 ${cy - 34}V${cy + 34}L${cx} ${cy + 20}Z"/>` +
      wave +
      head(cx, cy, 20) +
      speaker(24, cy, 0) +
      '<text class="sa-k-sh" x="196" y="104" text-anchor="end">高い音の陰</text>',
  );
})();

const FACE =
  'M92 108C92 100 90 95 82 88C68 78 62 60 66 44C71 22 94 10 118 13C140 16 151 29 152 45C153 51 161 60 163 65C163 68 157 68 156 70C157 73 158 75 156 77C158 80 156 82 155 84C155 91 150 95 139 94C133 94 130 97 130 108Z';
const EAR =
  'M113 76C108 86 98 85 98 76C98 71 92 66 92 56C92 43 103 37 113 40C122 43 125 53 120 61C117 66 116 70 113 76Z';
/** 横から見た頭と右の耳 */
const PROFILE =
  `<path d="${FACE}" fill="${C.skin}"/>` +
  `<path d="M82 88C68 78 62 60 66 44C71 22 94 10 118 13C137 15 148 25 151 38C142 34 132 36 128 42C126 50 126 56 124 62L92 90C89 92 86 91 82 88Z" fill="${C.hair}"/>` +
  `<path d="M74 40C80 25 98 16 116 18C126 19 134 22 139 27C124 25 104 28 94 38C86 46 82 58 82 68C74 60 71 50 74 40Z" fill="${C.hair2}"/>` +
  `<path d="M140 50q5 -3 9 0" stroke="${C.hair3}" stroke-width="2" fill="none"/>${el(145, 56, 1.8, 2.4, C.hair3)}` +
  `<path transform="translate(-2 2)" d="${EAR}" fill="#000"${SH}/><path d="${EAR}" fill="${C.skin3}"/>` +
  /* 耳甲介のくぼみと、対耳輪の折れ */
  `<path d="M114 64C113 74 101 76 101 67C101 62 97 60 98 54C99 47 107 44 113 47C117 50 117 55 114 57Z" fill="${C.skin2}"/>` +
  `<path d="M112 63C111 71 104 72 104 66C104 60 107 57 113 57Z" fill="#a87650"/>` +
  `<path d="M97 58C95 48 104 42 112 44" stroke="${C.skin}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` +
  el(111, 63, 2.6, 2.8, '#4d3426');

/* 3 耳介: 横から見た頭と、耳介で跳ね返る道すじ。見えているのは右の耳なので、音の線も右の耳の色にする。押すとまっすぐの音と跳ね返った音を同じ速さで引く */
const PINNA = svg(
  PROFILE +
    way('pr', 'M181 16L115 61', 'sa-k-pin') +
    arrow(181, 16, 113, 62, 'ah-r sa-k-ah sa-e-a3', 7) +
    way('sa-ud', 'M180 9L99 55L108 63', 'sa-k-pind') +
    way('sa-rf', 'M180 9L99 55L108 63', 'sa-k-pind') +
    arrow(99, 55, 109, 63.5, 'sa-rh sa-k-ah sa-e-a4', 5.5) +
    speaker(186, 13, Math.PI - 0.6, 0.85) +
    '<text x="4" y="12">横から見た頭</text>',
);

/* 4 反射と残響: 部屋の壁で跳ね返る道すじ。跳ね返る点は着く点の鏡像へ引いた線と壁の交点で、右の壁からは右耳へ届く。
   矢じりが重ならないよう、跳ね返った音は耳のまわりの別々の点（左耳の上・横・下と右耳の上）に着く。
   押すとすべての道を同じ速さで引き、まっすぐの音の後に、跳ね返った音が別々の向きから遅れて着く */
const ROOM = (() => {
  const hx = 140,
    hy = 68,
    sx = 48,
    sy = 38;
  const planks = Array.from(
    { length: 9 },
    (_, i) =>
      `<rect x="12" y="${10 + i * 10}" width="176" height="10" class="sa-fl" fill="${i % 2 ? C.floor : C.floor2}"/>`,
  ).join('');
  const go: readonly (readonly [number, number, number, number, string])[] = [
    [75.6, 10, 126, 61, 'sa-e-a6'],
    [12, 46.1, 122.5, 71, 'sa-e-a7'],
    [103.5, 100, 125, 76, 'sa-e-a8'],
    [188, 57.8, 155, 62.5, 'sa-e-a9'],
  ];
  return svg(
    `<rect x="6" y="4" width="188" height="102" rx="1.5" fill="${C.cut}"/>${planks}<path d="M12 10H188V15H17V100H12Z" fill="#000" fill-opacity=".16"/>` +
      go
        .map(
          ([wx, wy, tx, ty, e]) =>
            way('sa-rf', `M${sx} ${sy}L${wx} ${wy}L${tx} ${ty}`, 'sa-k-roomd') +
            arrow(wx, wy, tx, ty, `sa-rh sa-k-ah ${e}`, 5),
        )
        .join('') +
      way('pl', `M${sx} ${sy}L124 65.5`, 'sa-k-room') +
      arrow(sx, sy, 125, 66, 'ah-l sa-k-ah sa-e-a5', 7) +
      head(hx, hy, 11.5) +
      speaker(sx - 4, sy - 2, 0.32, 0.8),
  );
})();

export const HOW: readonly HowStep[] = [
  {
    h: '両耳間時間差',
    fig: ITD,
    p: '遠い側の耳には、頭を回り込む分だけ音が遅れて届きます。この時間の差は真横からの音で最も大きく、約 0.66 ms です。',
    anim: 4,
  },
  {
    h: '頭の陰',
    fig: ILD,
    p: '遠い側の耳では頭に遮られて高い音が弱まり、低い音は回り込むので差が小さくなります。',
    anim: 4,
  },
  {
    h: '耳介',
    fig: PINNA,
    p: '耳介（外から見える耳）で反射した音が重なると、特定の高さの音が弱まります。その高さは音の来る向きで変わり、上下と前後の手がかりになります。',
    anim: 4,
  },
  {
    h: '反射と残響',
    fig: ROOM,
    p: '壁・床・天井で反射し別の向きから遅れて届く音と残響が、広さと距離の手がかりになります。',
    anim: 4.5,
  },
];
