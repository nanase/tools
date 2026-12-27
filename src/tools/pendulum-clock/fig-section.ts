/** 振り子時計の図: 展開図（軸を横に並べ、前板から裏板までの重なりを縦に見る） */

import { arborAng, type Colors, drawHL, fitBox, PERIOD, subOf, text } from './fig';
import { BLUED, metalOf, noShadow, SILVER, STEEL, shadow, side } from './metal';
import { type Snap, TAU, TYPES, W } from './model';

/* ===== 展開図: 軸を横に並べ、前板から裏板までの重なりを縦に見る（前板 z = 0、裏板 z = −26、文字盤 z = +9） ===== */
type Item = [
  'barrel' | 'wheel' | 'pin' | 'mwork' | 'hand' | 'escw' | 'anchor' | 'crutch' | 'cpin' | 'pins' | 'cam' | 'vane',
  number,
  number,
  number,
];
/** 板の上の面と下の面の色（明るい配色・暗い配色） */
const PLATE = [
  ['#e8ebec', '#9ea6ac'],
  ['#6b757e', '#343a40'],
] as const;
const SEC: Record<'go' | 'st', { id: string; name: string; items: Item[] }[]> = {
  go: [
    { id: 'bar', name: '香箱', items: [['barrel', -23, -4, 18]] },
    {
      id: 'wi',
      name: '中間車',
      items: [
        ['wheel', -20, -19, 10.8],
        ['pin', -21, -15, 3],
      ],
    },
    {
      id: 'w2',
      name: '2 番車',
      items: [
        ['wheel', -12, -11, 16],
        ['pin', -22, -18, 2.7],
        ['mwork', 1, 4, 1.9],
        ['hand', 6, 8, 0],
      ],
    },
    {
      id: 'w3',
      name: '3 番車',
      items: [
        ['wheel', -4.5, -3.5, 10.8],
        ['pin', -13, -10, 1.6],
      ],
    },
    {
      id: 'esc',
      name: 'がんぎ車',
      items: [
        ['escw', -9.5, -8.5, 12],
        ['pin', -5, -3, 0.9],
      ],
    },
    {
      id: 'anc',
      name: 'アンクル',
      items: [
        ['anchor', -7, -10, 6],
        ['crutch', -26.8, -28.6, 3],
      ],
    },
  ],
  st: [
    { id: 'sbar', name: '香箱', items: [['barrel', -23, -4, 18]] },
    {
      id: 'si',
      name: '中間車',
      items: [
        ['wheel', -20, -19, 9],
        ['pin', -21, -15, 2],
      ],
    },
    {
      id: 'pw',
      name: 'ピン車',
      items: [
        ['wheel', -16, -15, 9.6],
        ['pin', -20, -17, 3.6],
        ['cpin', -28, -26, 1.44],
        ['pins', -14.5, -13, 7.4],
      ],
    },
    {
      id: 'lw',
      name: '止め車',
      items: [
        ['wheel', -11, -10, 7],
        ['pin', -16, -14, 1.2],
        ['cam', -6, -4.5, 4],
      ],
    },
    {
      id: 'ww',
      name: '予告車',
      items: [
        ['wheel', -6.5, -5.5, 5.3],
        ['pin', -11, -9.5, 0.9],
      ],
    },
    {
      id: 'fly',
      name: '風切り',
      items: [
        ['vane', -24, -8, 6.5],
        ['pin', -7, -5.5, 0.66],
      ],
    },
  ],
};
export function drawSection(cv: HTMLCanvasElement, f: Snap, C: Colors, hl?: string | null): void {
  const wide = cv.clientWidth >= 700,
    s0 = (cv.clientHeight - 8) / 54,
    /* 軸の間隔は幅いっぱいに広げる。2 つの輪列のあいだは 0.75 本分あける */
    gap = Math.max(12, (cv.clientWidth - (wide ? 122 : 10)) / s0 / 12.71),
    margin = gap * 0.48 + (wide ? 56 / s0 : 0),
    cols: { id: string; name: string; items: Item[]; tr: 'go' | 'st'; x: number }[] = [];
  let x = 0;
  for (const tr of ['st', 'go'] as const) {
    for (const a of tr === 'st' ? [...SEC.st].reverse() : SEC.go) {
      cols.push({ ...a, tr, x });
      x += gap;
    }
    x += gap * 0.75;
  }
  const xmax = x - gap * 1.75,
    e = gap * 0.46,
    c = fitBox(cv, [-margin, -44, xmax + margin, 10], 4),
    { ctx, X, Y, s } = c;
  /* 文字盤と 2 枚の板 */
  for (const [z, h, name, hi, lo] of [
    [5.6, 1, '文字盤', '#fffef8', '#d8d3c4'],
    [0.8, 1.6, '前板', ...PLATE[C.dark ? 1 : 0]],
    [-25.2, 1.6, '裏板', ...PLATE[C.dark ? 1 : 0]],
  ] as const) {
    const y = Y(z),
      w = (xmax + e * 2) * s,
      g = ctx.createLinearGradient(0, y, 0, y + h * s);
    g.addColorStop(0, hi);
    g.addColorStop(1, lo);
    ctx.fillStyle = g;
    ctx.fillRect(X(-e), y, w, h * s);
    ctx.strokeStyle = C.dark ? '#0f1214' : '#6d767d';
    ctx.lineWidth = 1;
    ctx.strokeRect(X(-e), y, w, h * s);
    if (wide) text(ctx, name, X(-e) - 8, y + (h * s) / 2, { size: 12, C, align: 'right', col: C.ink3 });
  }
  for (const a of cols) {
    const m = metalOf(a.tr),
      anc = a.id === 'anc',
      ang = anc ? 0 : arborAng(f, a.id),
      aw = Math.max(1.4, 0.8 * s),
      top = a.id === 'w2' ? 8 : 0.8;
    ctx.fillStyle = side(ctx, X(a.x - 0.4), X(a.x + 0.4), STEEL);
    ctx.fillRect(X(a.x) - aw / 2, Y(top), aw, (top + 26.8) * s);
    for (const [k, z0, z1, r] of a.items) {
      const zt = Math.max(z0, z1),
        zb = Math.min(z0, z1);
      if (k === 'hand') {
        ctx.fillStyle = side(ctx, X(a.x - e), X(a.x + e), BLUED);
        ctx.fillRect(X(a.x - e), Y(zt), 2 * e * s, 0.8 * s);
        ctx.fillRect(X(a.x - e * 0.6), Y(zt - 1.4), 1.2 * e * s, 0.8 * s);
        continue;
      }
      const pin = k === 'pin' || k === 'cpin',
        km = pin || k === 'anchor' || k === 'crutch' ? STEEL : k === 'mwork' ? SILVER : m,
        hw = Math.min(r, pin ? 2.6 : e),
        x0 = X(a.x - hw),
        x1 = X(a.x + hw),
        y0 = Y(zt),
        y1 = Y(zb);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x0, y0, x1 - x0, y1 - y0, k === 'barrel' ? 0.8 * s : 1);
      shadow(ctx, s, 1.6, 0.3);
      ctx.fillStyle = side(ctx, x0, x1, km);
      ctx.fill();
      noShadow(ctx);
      ctx.strokeStyle = km[3];
      ctx.lineWidth = 0.8;
      ctx.stroke();
      /* 縁の筋: 手前の半周だけが左右に流れる */
      if (k === 'barrel' || k === 'wheel' || k === 'escw') {
        ctx.clip();
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1;
        for (let i = 0; i < 6; i++) {
          const t = ang + (i * TAU) / 6;
          if (Math.sin(t) <= 0) continue;
          const xx = X(a.x - hw * Math.cos(t));
          ctx.beginPath();
          ctx.moveTo(xx, y0);
          ctx.lineTo(xx, y1);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    /* 回転のマーク（白黒 4 分割の丸を軸と同じ角で回す）と 1 回転の長さ */
    const mx = X(a.x),
      my = Y(-31.4),
      ra = 2.4 * s,
      mark = m[C.dark ? 1 : 0];
    if (anc) {
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(-f.th * 6);
      ctx.strokeStyle = C.ink2;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-ra, 0);
      ctx.lineTo(ra, 0);
      ctx.stroke();
      ctx.restore();
    } else {
      for (let q = 0; q < 4; q++) {
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.arc(mx, my, ra, -ang + (q * Math.PI) / 2, -ang + ((q + 1) * Math.PI) / 2);
        ctx.closePath();
        ctx.fillStyle = q % 2 ? C.surface : mark;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(mx, my, ra, 0, TAU);
      ctx.strokeStyle = mark;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    const w = W[a.id];
    text(ctx, a.name, mx, Y(-37.4), { size: 12.5, w: 600, C, align: 'center', col: anc ? C.ink2 : m[C.dark ? 1 : 3] });
    text(ctx, PERIOD[a.id] ?? '', mx, Y(-41.2), { size: 12, mono: true, C, align: 'center', col: C.ink3 });
    c.hit(
      {
        id: a.id,
        name: anc ? 'アンクル' : w.name,
        sub: anc
          ? `${TYPES[f.type].name}・振り子と一緒に揺れる`
          : w.barrel
            ? `ゼンマイ 残り ${(a.id === 'bar' ? f.nT : f.nS).toFixed(1)} 回転`
            : subOf(w),
      },
      { box: [a.x - gap / 2, -43, a.x + gap / 2, 9] },
    );
  }
  drawHL(cv, ctx, hl, C);
}
