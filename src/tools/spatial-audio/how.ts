/**
 * 「しくみ」の小さな図（ビルド時に SVG にする）。上から見た頭は左耳を青、右耳を黄で描く。
 * 押すと動く部品には sa-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const svg = (body: string) => `<svg class="sa-mini" viewBox="0 0 200 110" aria-hidden="true">${body}</svg>`;
const r1 = (v: number) => Math.round(v * 10) / 10;
/** 上から見た頭（中心・半径） */
const head = (x: number, y: number, r: number) =>
  `<path class="hd" d="M${x - r * 0.3} ${y - r * 0.93}L${x} ${y - r * 1.35}L${x + r * 0.3} ${y - r * 0.93}Z"/>` +
  `<circle class="hd" cx="${x}" cy="${y}" r="${r}"/>` +
  `<ellipse class="le" cx="${x - r - 2}" cy="${y}" rx="3" ry="6"/><ellipse class="ri" cx="${x + r + 2}" cy="${y}" rx="3" ry="6"/>`;
const src = (x: number, y: number) =>
  `<circle class="src" cx="${x}" cy="${y}" r="7"/><path d="M${x - 3.5} ${y - 1.8}h2.3l2.8-2.4v8.4l-2.8-2.4h-2.3z" fill="var(--surface)"/>`;
/** 音の道すじ。k は図ごとの sa-k-*（どの道も同じ速さで音源から引かれる） */
const way = (c: string, d: string, k: string, extra = '') => `<path class="${c} ${k}" d="${d}"${extra}/>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, cls: string, s = 6) => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  return `<path class="${cls}" d="M${r1(x2)} ${r1(y2)}L${r1(x2 - s * Math.cos(a - 0.45))} ${r1(y2 - s * Math.sin(a - 0.45))}L${r1(x2 - s * Math.cos(a + 0.45))} ${r1(y2 - s * Math.sin(a + 0.45))}Z"/>`;
};

/* 1 両耳間時間差: 音源は頭の真横に置く（前を回る道と後ろを回る道が同じ長さで、遅れが最大になる向き）。
   近い耳へはまっすぐ、遠い耳へは頭の後ろを回り込む。押すと両方の道を同じ速さで引き、遠い耳に遅れて着く */
const ITD = (() => {
  const cx = 130,
    cy = 62,
    r = 20,
    sx = 28,
    sy = cy,
    ar = r + 4,
    /* 音源から頭への接点（下側）から、頭の後ろの弧をたどって右耳の手前（耳の下端より 2.5 下）まで */
    tp = Math.PI - Math.acos(ar / (cx - sx)),
    te = Math.asin((6 + 2.5) / ar);
  let d = `M${sx} ${sy}`;
  for (let i = 0; i <= 20; i++) {
    const a = tp + ((te - tp) * i) / 20;
    d += `L${r1(cx + ar * Math.cos(a))} ${r1(cy + ar * Math.sin(a))}`;
  }
  return svg(
    way('pl', `M${sx} ${sy}L${cx - r - 6} ${cy}`, 'sa-k-itd') +
      arrow(sx, sy, cx - r - 5, cy, 'ah-l sa-k-ah sa-e-a1') +
      way('pr', d, 'sa-k-itd') +
      arrow(
        cx + ar * Math.cos(te + 0.3),
        cy + ar * Math.sin(te + 0.3),
        cx + ar * Math.cos(te),
        cy + ar * Math.sin(te),
        'ah-r sa-k-ah sa-e-a2',
      ) +
      head(cx, cy, r) +
      src(sx, sy),
  );
})();

/* 2 頭の陰: 音源と反対の側にできる陰。押すと波面が音源から順に出て頭の手前まで進み、届いてから陰が現れる */
const ILD = svg(
  `<path class="sh sa-k-sh" d="M130 40L200 30V94L130 84Z"/>` +
    [0, 1, 2]
      .map((k) => `<path class="ln sa-k-w${k}" d="M${58 + k * 18} 20Q${70 + k * 18} 62 ${58 + k * 18} 104"/>`)
      .join('') +
    head(130, 62, 20) +
    src(22, 62) +
    '<text class="sa-k-sh" x="196" y="106" text-anchor="end">高い音の陰</text>',
);

/* 3 耳介: 横から見た頭と、耳介で跳ね返る道すじ（跳ね返った音は 4 と同じ灰色の破線）。押すとまっすぐの音と跳ね返った音を同じ速さで引く */
const PINNA = svg(
  '<path class="hd" d="M86 104C60 90 58 40 92 26C120 16 150 24 156 50L164 62L156 66C156 82 148 90 132 92L130 104Z"/>' +
    '<path class="ln" d="M112 48C102 48 100 72 112 74" stroke-width="2"/><circle class="src" cx="116" cy="62" r="2.5"/>' +
    way('pl', 'M182 14L120 58', 'sa-k-pin') +
    arrow(182, 14, 119, 59, 'ah-l sa-k-ah sa-e-a3') +
    way('dl', 'M180 18L103 54L114 62', 'sa-k-pind') +
    arrow(103, 54, 114, 62, 'sa-ahg sa-k-ah sa-e-a4', 4) +
    src(184, 12) +
    '<text x="4" y="12">横から見た頭</text>',
);

/* 4 反射と残響: 部屋の壁で跳ね返る道すじ。跳ね返る点は着く点の鏡像へ引いた線と壁の交点で、右の壁からは右耳へ届く。
   矢じりが重ならないよう、跳ね返った音は耳のまわりの別々の点（左耳の上・横・下と右耳の上）に着く。
   押すとすべての道を同じ速さで引き、まっすぐの音の後に、跳ね返った音が別々の向きから遅れて着く */
const REFL: readonly (readonly [number, number, number, number, string])[] = [
  [78.7, 8, 128.5, 63.5, 'sa-e-a6'],
  [10, 48.5, 124.5, 73, 'sa-e-a7'],
  [104.5, 102, 126.5, 77, 'sa-e-a8'],
  [190, 58.7, 154, 63.5, 'sa-e-a9'],
];
const ROOM = svg(
  '<rect class="wl" x="10" y="8" width="180" height="94"/>' +
    way('pl', 'M50 40L128 66', 'sa-k-room') +
    arrow(50, 40, 125, 65, 'ah-l sa-k-ah sa-e-a5') +
    REFL.map(
      ([wx, wy, tx, ty, e]) =>
        way('dl', `M50 40L${wx} ${wy}L${tx} ${ty}`, 'sa-k-roomd') + arrow(wx, wy, tx, ty, `sa-ahg sa-k-ah ${e}`, 4),
    ).join('') +
    head(140, 70, 11) +
    src(50, 40),
);

export const HOW: readonly HowStep[] = [
  {
    h: '両耳間時間差',
    fig: ITD,
    p: '遠い側の耳の音は頭を回り込む分だけ遅れ、遅れは真横からの音で最大の約 0.66 ms です。',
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
    p: '耳介で跳ね返った音が作る谷（ノッチ）は音の来る高さで動き、上下と前後の手がかりになります。',
    anim: 4,
  },
  {
    h: '反射と残響',
    fig: ROOM,
    p: '壁・床・天井で跳ね返って別の向きから遅れて届く音と残響が、広さと距離の手がかりになります。',
    anim: 4.5,
  },
];
