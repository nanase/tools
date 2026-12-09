/** 振り子時計の図: 展開図（軸を横に並べ、前板から裏板までの重なりを縦に見る） */

import { arborAng, type Colors, drawHL, fitBox, PERIOD, subOf, TR, text } from './fig';
import { type Snap, TAU, TYPES, W } from './model';

/* ===== 展開図: 軸を横に並べ、前板から裏板までの重なりを縦に見る（前板 z = 0、裏板 z = −26、文字盤 z = +9） ===== */
type Item = [
  'barrel' | 'wheel' | 'pin' | 'mwork' | 'hand' | 'escw' | 'anchor' | 'crutch' | 'cpin' | 'pins' | 'cam' | 'vane',
  number,
  number,
  number,
];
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
  const gap = 15,
    cols: { id: string; name: string; items: Item[]; tr: 'go' | 'st'; x: number }[] = [];
  let x = 0;
  for (const tr of ['st', 'go'] as const) {
    const list = tr === 'st' ? [...SEC.st].reverse() : SEC.go;
    for (const a of list) {
      cols.push({ ...a, tr, x });
      x += gap;
    }
    x += gap * 0.9;
  }
  const xmax = x - gap * 1.9,
    c = fitBox(cv, [-12, -53, xmax + 12, 14], 6),
    { ctx, X, Y, s } = c;
  ctx.fillStyle = C.inset;
  ctx.strokeStyle = C.line2;
  ctx.lineWidth = 1;
  for (const [z, name] of [
    [0, '前板'],
    [-26, '裏板'],
  ] as const) {
    ctx.fillRect(X(-6), Y(z + 0.8), (xmax + 12) * s, 1.6 * s);
    ctx.strokeRect(X(-6), Y(z + 0.8), (xmax + 12) * s, 1.6 * s);
    text(ctx, name, X(-7), Y(z), { size: 12, C, align: 'right', col: C.ink3 });
  }
  ctx.fillStyle = C.surface;
  ctx.fillRect(X(-6), Y(10), (xmax + 12) * s, 1.2 * s);
  ctx.strokeRect(X(-6), Y(10), (xmax + 12) * s, 1.2 * s);
  text(ctx, '文字盤', X(-7), Y(9.4), { size: 12, C, align: 'right', col: C.ink3 });
  cols.forEach((a, idx) => {
    const [col, bg] = TR(C, a.tr),
      ang = a.id === 'anc' ? 0 : arborAng(f, a.id);
    ctx.strokeStyle = C.steel;
    ctx.lineWidth = Math.max(1, 0.7 * s);
    ctx.beginPath();
    ctx.moveTo(X(a.x), Y(a.id === 'w2' ? 8 : 0.8));
    ctx.lineTo(X(a.x), Y(-26.8));
    ctx.stroke();
    for (const [k, z0, z1, r] of a.items) {
      const zt = Math.max(z0, z1),
        zb = Math.min(z0, z1),
        hw = Math.min(r, gap * 0.46);
      if (k === 'hand') {
        ctx.fillStyle = C.ink;
        ctx.fillRect(X(a.x - hw - 3), Y(zt), (2 * hw + 6) * s, 0.8 * s);
        ctx.fillRect(X(a.x - 3), Y(zt - 1.4), 6 * s, 0.8 * s);
        continue;
      }
      const steel = k === 'pin' || k === 'cpin',
        ww = steel ? Math.min(r, 2.4) : hw;
      ctx.fillStyle = steel ? C.steel : k === 'mwork' ? C.mwBg : k === 'anchor' || k === 'crutch' ? C.steel2 : bg;
      ctx.strokeStyle = steel ? C.steel : k === 'mwork' ? C.mw : k === 'anchor' || k === 'crutch' ? C.ink2 : col;
      ctx.lineWidth = 1;
      ctx.fillRect(X(a.x - ww), Y(zt), 2 * ww * s, (zt - zb) * s);
      ctx.strokeRect(X(a.x - ww), Y(zt), 2 * ww * s, (zt - zb) * s);
      if (k === 'barrel' || k === 'wheel' || k === 'escw') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(X(a.x - ww), Y(zt), 2 * ww * s, (zt - zb) * s);
        ctx.clip();
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.55;
        for (let i = 0; i < 6; i++) {
          const t = ang + (i * TAU) / 6;
          if (Math.sin(t) <= 0) continue;
          const xx = a.x - ww * Math.cos(t);
          ctx.beginPath();
          ctx.moveTo(X(xx), Y(zt));
          ctx.lineTo(X(xx), Y(zb));
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    /* 回転の印（白黒 4 分割の丸を軸と同じ角で回す）と 1 回転の長さ */
    const ly = idx % 2 ? -47 : -38.5,
      mx = X(a.x),
      my = Y(-31.5),
      ra = 2.3 * s;
    if (a.id !== 'anc') {
      for (let q = 0; q < 4; q++) {
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.arc(mx, my, ra, -ang + (q * Math.PI) / 2, -ang + ((q + 1) * Math.PI) / 2);
        ctx.closePath();
        ctx.fillStyle = q % 2 ? C.surface : col;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(mx, my, ra, 0, TAU);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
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
    }
    text(ctx, a.name, X(a.x), Y(ly), { size: 12, w: 600, C, align: 'center', col: a.id === 'anc' ? C.ink2 : col });
    text(ctx, PERIOD[a.id] ?? '', X(a.x), Y(ly - 3.6), { size: 12, mono: true, C, align: 'center', col: C.ink3 });
    const w = W[a.id];
    c.hit(
      {
        id: a.id,
        name: a.id === 'anc' ? 'アンクル' : w.name,
        sub:
          a.id === 'anc'
            ? `${TYPES[f.type].name}・振り子と一緒に揺れる`
            : w.barrel
              ? `ゼンマイ 残り ${(a.id === 'bar' ? f.nT : f.nS).toFixed(1)} 回転`
              : subOf(w),
      },
      { box: [a.x - gap / 2, -50, a.x + gap / 2, 9] },
    );
  });
  const anc = cols.find((q) => q.id === 'anc');
  if (anc) text(ctx, '↓ 振り子', X(anc.x + 4), Y(-29), { size: 12, C, col: C.ink3 });
  drawHL(cv, ctx, hl, C);
}
