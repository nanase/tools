/** 変速機のページの図: ドラムの溝の展開とペダル */

import { type Colors, drawHL, HITS, type Hit, idOf, prep, TAU, text, type View } from './fig';
import { FC, FM, groove, POS, type Snap } from './model';

/* ============ ドラム: 溝の展開とペダル ============ */
export function drawDrum(cv: HTMLCanvasElement, f: Snap, C: Colors, o: View = {}): void {
  const { ctx, W, H } = prep(cv);
  const hits: Hit[] = [];
  HITS.set(cv, hits);
  const hit = (name: string, sub: string, x0: number, y0: number, x1: number, y1: number) =>
    hits.push({ id: idOf(name), name, sub, t: 'r', a: [x0, y0, x1, y1] });
  const short = W >= 300 && H < 330,
    L = 52,
    R = W - 12,
    T = 26,
    Hd = short ? Math.min(108, H * 0.46) : Math.min(170, H * 0.5),
    B = T + Hd;
  const xOf = (th: number) => L + ((R - L) * th) / 5;
  ctx.fillStyle = C.inset;
  ctx.strokeStyle = C.line2;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(L, T, R - L, Hd);
  ctx.fill();
  ctx.stroke();
  for (let k = 0; k <= 5; k++) {
    const x = xOf(k);
    ctx.strokeStyle = C.line;
    ctx.beginPath();
    ctx.moveTo(x, T);
    ctx.lineTo(x, B);
    ctx.stroke();
    text(ctx, POS[k], x, T - 11, {
      size: 15,
      w: 700,
      align: 'center',
      mono: true,
      C,
      col: Math.round(f.base) % 5 === k % 5 && f.pedDir === 0 ? C.ink : C.ink3,
    });
  }
  const lanes = [
      { tab: FM, y: T + Hd * 0.3, v: f.fm, n: 'M2' },
      { tab: FC, y: T + Hd * 0.72, v: f.fc, n: 'C3' },
    ],
    amp = Hd * 0.14;
  const thM = f.th < 0 ? f.th + 5 : f.th;
  for (const ln of lanes) {
    ctx.strokeStyle = C.surface;
    ctx.lineWidth = 9;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 200; i++) {
      const th = (i / 200) * 5,
        y = ln.y - amp * groove(ln.tab, th);
      if (i) ctx.lineTo(xOf(th), y);
      else ctx.moveTo(xOf(th), y);
    }
    ctx.stroke();
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(xOf(thM), ln.y - amp * ln.v, 5.5, 0, TAU);
    ctx.fill();
    text(ctx, ln.n, 8, ln.y, { size: 13, w: 700, C, mono: true });
    text(ctx, 'フォーク', 8, ln.y + 15, { size: 11, C, col: C.ink3 });
    hit(`シフトドラムの溝（${ln.n} 用）`, '溝の曲がりでフォークが横へ動く', L, ln.y - amp - 8, R, ln.y + amp + 8);
    hit(
      `シフトフォークのピン（${ln.n} 用）`,
      '溝に入って動く',
      xOf(thM) - 8,
      ln.y - amp * ln.v - 8,
      xOf(thM) + 8,
      ln.y - amp * ln.v + 8,
    );
  }
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(xOf(thM), T);
  ctx.lineTo(xOf(thM), B);
  ctx.stroke();
  ctx.setLineDash([]);
  const py = B + (short ? 24 : 34),
    pw = short ? (R - L) * 0.5 : R - L;
  text(ctx, 'ペダル', 8, py + 7, { size: 12, C, col: C.ink3 });
  ctx.fillStyle = C.inset;
  ctx.strokeStyle = C.line2;
  ctx.beginPath();
  ctx.rect(L, py, pw, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = f.pedDir ? C.ink : C.line2;
  ctx.beginPath();
  ctx.rect(L, py, pw * f.ped, 14);
  ctx.fill();
  ctx.strokeStyle = C.surface;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(L + pw * 0.33, py);
  ctx.lineTo(L + pw * 0.33, py + 14);
  ctx.stroke();
  text(ctx, 'クラッチの切断', L + pw * 0.165, py + 28, {
    size: 11,
    align: 'center',
    C,
    col: f.ped > 0.05 && f.ped < 0.35 ? C.ink : C.ink3,
  });
  text(ctx, 'ドラムの回転', L + pw * 0.66, py + 28, {
    size: 11,
    align: 'center',
    C,
    col: f.ped >= 0.35 ? C.ink : C.ink3,
  });
  hit('チェンジペダルの踏み込み', '遊びの間に多板クラッチを切断・その先でドラムを回転', L, py - 4, L + pw, py + 34);
  text(ctx, f.pedDir > 0 ? '▲ シフトアップ' : f.pedDir < 0 ? '▼ シフトダウン' : '', L + pw, py - 10, {
    size: 12,
    w: 700,
    align: 'right',
    C,
  });
  const cy = short ? py + 10 : py + 78,
    cx = short ? L + pw + 50 : L + 40,
    rr = short ? Math.min(28, H - cy - 8) : Math.min(34, H - cy - 8);
  if (rr > 16) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((-thM * TAU) / 5);
    ctx.fillStyle = C.surface;
    ctx.strokeStyle = C.ink2;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k * TAU) / 10 - Math.PI / 2,
        r2 = k % 2 ? rr * 0.62 : rr;
      if (k) ctx.lineTo(r2 * Math.cos(a), r2 * Math.sin(a));
      else ctx.moveTo(r2 * Math.cos(a), r2 * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    for (let k = 0; k < 5; k++) {
      const a = (k * TAU) / 5 - Math.PI / 2 + TAU / 10;
      ctx.fillStyle = C.ink3;
      ctx.beginPath();
      ctx.arc(rr * 0.45 * Math.cos(a), rr * 0.45 * Math.sin(a), 2.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    hit('シフトカム', '5 か所のくぼみで止まる', cx - rr, cy - rr, cx + rr, cy + rr);
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(cx, cy - rr * 0.62 - 5, 5, 0, TAU);
    ctx.fill();
    hit('ストッパー', 'ばねでくぼみに押しつける', cx - 8, cy - rr * 0.62 - 13, cx + 8, cy - rr * 0.62 + 3);
    text(ctx, 'ストッパー', cx + 14, cy - rr * 0.62 - 6, { size: 11, C, col: C.ink3 });
    const lock = f.blocked === 'lock',
      wide = !short && R - (cx + rr + 22) > 110,
      side = short && R - (cx + rr + 14) >= 100,
      lx = side ? cx + rr + 14 : short ? 14 : wide ? cx + rr + 22 : 14,
      ly = side ? cy - 4 : short ? py + 50 : wide ? cy + 8 : cy + rr + 14;
    ctx.fillStyle = lock ? C.accent : C.ledOff;
    ctx.beginPath();
    ctx.arc(lx, ly, 5, 0, TAU);
    ctx.fill();
    text(ctx, 'ドラムロック', lx + 10, ly, { size: 12, w: lock ? 700 : 500, C, col: lock ? C.ink : C.ink3 });
    text(ctx, '走行中の 4↔N', lx + 10, ly + 17, { size: 11, C, col: C.ink3 });
    hit('ドラムロックプレート', '走行中は 4 速と N の間を回らない', lx - 8, ly - 12, lx + 120, ly + 24);
  }
  drawHL(cv, ctx, o.hl, C);
}
