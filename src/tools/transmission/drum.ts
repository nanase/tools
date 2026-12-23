/**
 * 変速機のページの図: 上に歯車の横の動きの簡略図（slide.ts）、下にシフトドラムの溝とペダル。
 * 溝は、厚みのある鋼の板に彫った形で描く
 */

import { type Colors, drawHL, newHits, prep, TAU, text, type View } from './fig';
import { clamp, FC, FM, groove, POS, type Snap } from './model';
import { drawSlide } from './slide';
import { lit, mats, polyP, ringP, slab } from './solid';

/** 左の見出しの幅と、右のシフトカムの幅 */
const L = 78,
  CAM_W = 112;

export function drawDrum(cv: HTMLCanvasElement, f: Snap, C: Colors, o: View = {}): void {
  const { ctx, W, H } = prep(cv),
    M = mats(C),
    hit = newHits(cv);
  /* ふつうの画面ではドラムを小さくし、歯車に高さを回す。全画面で余る高さはドラムへ回し、右下の操作盤が歯車にかからないようにする */
  const drumH = clamp(H - 136, 100, 200),
    top = H - drumH;
  drawSlide(ctx, { x: L - 7, y: 3, w: W - L + 4, h: top - 8 }, f, C, M, o.path !== false, hit);

  const R = W - CAM_W - 9,
    T = top + 17,
    Hd = drumH - 57,
    B = T + Hd,
    xOf = (th: number) => L + ((R - L) * th) / 5,
    met = M.stop,
    pinC = M.pin;
  /* 板。両端は半歯分だけ外へ出し、N の線を端に隠さない */
  const face = ctx.createLinearGradient(0, T, 0, B);
  face.addColorStop(0, lit(met, 1.06));
  face.addColorStop(1, lit(met, 0.82));
  const box = (x: number, y: number, w: number, h: number, r: number) => () => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };
  slab(ctx, box(L - 7, T, R - L + 14, Hd, 4), 4, lit(met, 0.5), face);
  for (let k = 0; k <= 5; k++) {
    const x = xOf(k),
      now = Math.round(f.base) % 5 === k % 5 && f.pedDir === 0;
    ctx.fillStyle = lit(met, 0.66);
    ctx.fillRect(x - 0.8, T + 1, 1.6, Hd - 2);
    text(ctx, POS[k], x, T - 9, { size: 13, w: 700, align: 'center', mono: true, C, col: now ? C.ink : C.ink3 });
  }
  const lanes = [
      { tab: FM, y: T + Hd * 0.28, v: f.fm, n: 'M2' },
      { tab: FC, y: T + Hd * 0.72, v: f.fc, n: 'C3' },
    ],
    amp = Hd * 0.13,
    gw = clamp(Hd * 0.17, 7, 12),
    thM = f.th < 0 ? f.th + 5 : f.th;
  ctx.save();
  box(L - 7, T, R - L + 14, Hd, 4)();
  ctx.clip();
  ctx.lineJoin = 'round';
  for (const ln of lanes) {
    const run = (dy: number) => {
      ctx.beginPath();
      ctx.moveTo(L - 8, ln.y - amp * groove(ln.tab, 0) + dy);
      for (let i = 0; i <= 100; i++) ctx.lineTo(xOf(i / 20), ln.y - amp * groove(ln.tab, i / 20) + dy);
      ctx.lineTo(R + 8, ln.y - amp * groove(ln.tab, 5) + dy);
    };
    /* 溝: 下の縁の光・壁・底の順に重ねる */
    for (const [dy, w, l] of [
      [1.2, gw, M.dark ? 1.22 : 1.7],
      [0, gw, 0.32],
      [1.4, gw * 0.7, 0.56],
    ]) {
      run(dy);
      ctx.strokeStyle = lit(met, l);
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(xOf(thM), T);
  ctx.lineTo(xOf(thM), B);
  ctx.stroke();
  ctx.setLineDash([]);
  const peg = (x: number, y: number, r: number, d: number) =>
    slab(
      ctx,
      () => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
      },
      d,
      lit(pinC, 0.5),
      lit(pinC, 1),
    );
  const pegR = gw * 0.55;
  for (const ln of lanes) {
    const x = xOf(thM),
      y = ln.y - amp * ln.v;
    peg(x - 1, y - 1.5, pegR, 4);
    text(ctx, ln.n, 4, ln.y, { size: 12, w: 700, C, mono: true });
    text(ctx, 'フォーク', L - 9, ln.y, { size: 11, C, col: C.ink3, align: 'right' });
    /* 溝の形: 中心の線を上下へ溝の幅の半分だけずらした 2 本で囲む */
    const line = (dy: number) =>
      Array.from({ length: 101 }, (_, i): [number, number] => [
        i === 0 ? L - 7 : i === 100 ? R + 7 : xOf(i / 20),
        ln.y - amp * groove(ln.tab, i / 20) + dy,
      ]);
    hit(
      `シフトドラムの溝（${ln.n} 用）`,
      '溝の曲がりでフォークが横へ動く',
      polyP([...line(-gw / 2), ...line(gw / 2 + 1).reverse()]),
    );
    hit(`シフトフォークのピン（${ln.n} 用）`, '溝に入って動く', ringP(x - 1, y - 1.5, pegR + 1));
  }
  /* ペダルの踏み込み */
  const py = B + 14,
    pw = R - L + 14,
    px = L - 7;
  text(ctx, 'ペダル', L - 9, py + 5, { size: 11, C, col: C.ink3, align: 'right' });
  ctx.fillStyle = lit(met, 0.4);
  box(px, py, pw, 11, 3)();
  ctx.fill();
  ctx.fillStyle = lit(met, 0.62);
  box(px, py + 2, pw, 9, 3)();
  ctx.fill();
  if (f.ped > 0.01) {
    const g = ctx.createLinearGradient(0, py, 0, py + 11);
    g.addColorStop(0, lit(pinC, 1));
    g.addColorStop(1, lit(pinC, 0.7));
    ctx.fillStyle = f.pedDir ? g : lit(met, 0.9);
    box(px, py, pw * f.ped, 11, 3)();
    ctx.fill();
  }
  ctx.fillStyle = C.surface;
  ctx.fillRect(px + pw * 0.33 - 1, py - 1, 2, 13);
  hit('チェンジペダルの踏み込み', '遊びの間に多板クラッチを切断・その先でドラムを回転', (g) =>
    g.roundRect(px, py, pw, 11, 3),
  );
  const ty = py + 20;
  text(ctx, 'クラッチの切断', px, ty, { size: 11, C, col: f.ped > 0.05 && f.ped < 0.35 ? C.ink : C.ink3 });
  text(ctx, 'ドラムの回転', px + pw, ty, {
    size: 11,
    align: 'right',
    C,
    col: f.ped >= 0.35 ? C.ink : C.ink3,
  });
  if (f.pedDir) text(ctx, f.pedDir > 0 ? '▲ アップ' : '▼ ダウン', L - 14, ty, { size: 11, w: 700, align: 'right', C });
  /* シフトカムとストッパー */
  const rr = clamp((drumH - 100) * 0.4 + 22, 22, 32),
    cx = R + 14 + rr,
    cy = T + Hd / 2 + 4,
    a0 = (-thM * TAU) / 5;
  /* 5 つの山と、ストッパーのころが収まる丸い谷 */
  const rim = Array.from({ length: 100 }, (_, i): [number, number] => {
    const a = a0 - Math.PI / 2 + (i * TAU) / 100,
      u = Math.abs(((i / 20 + 0.5) % 1) - 0.5) * 2,
      r = rr * (0.62 + 0.36 * u ** 1.15);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  const cam = polyP(rim),
    g = ctx.createLinearGradient(cx - rr, cy - rr, cx + rr, cy + rr);
  g.addColorStop(0, lit(M.spin, 1.08));
  g.addColorStop(1, lit(M.spin, 0.74));
  slab(
    ctx,
    () => {
      ctx.beginPath();
      cam(ctx);
    },
    4,
    lit(M.spin, 0.42),
    g,
  );
  for (let k = 0; k < 5; k++) {
    const a = a0 + (k * TAU) / 5 - Math.PI / 2 + TAU / 10;
    peg(cx + rr * 0.5 * Math.cos(a), cy + rr * 0.5 * Math.sin(a), 1.9, 1.4);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, rr * 0.2, 0, TAU);
  ctx.fillStyle = lit(M.spin, 0.5);
  ctx.fill();
  hit('シフトカム', '5 か所のくぼみで止まる', cam);
  /* ころは谷の底に触れる。山を越える間は持ち上がる */
  const off = Math.abs(thM - Math.round(thM)) * 2,
    ry = cy - rr * (0.62 + 0.36 * off ** 1.15) - 4.5;
  peg(cx, ry, 4.5, 2.5);
  hit('ストッパー', 'ばねでくぼみに押しつける', ringP(cx, ry, 5.5));
  text(ctx, 'ストッパー', W - 2, cy - rr * 0.62 - 6, { size: 11, C, col: C.ink3, align: 'right' });
  const lock = f.blocked === 'lock',
    lx = R + 18,
    ly = py + 5;
  ctx.fillStyle = lock ? C.accent : C.ledOff;
  ctx.beginPath();
  ctx.arc(lx, ly, 4.5, 0, TAU);
  ctx.fill();
  text(ctx, 'ドラムロック', lx + 9, ly, { size: 11, w: lock ? 700 : 500, C, col: lock ? C.ink : C.ink3 });
  text(ctx, '走行中の 4↔N', lx + 9, ty, { size: 11, C, col: C.ink3 });
  hit('ドラムロックプレート', '走行中は 4 速と N の間を回らない', (q) => q.roundRect(lx - 8, ly - 9, 100, 34, 4));
  drawHL(cv, ctx, o.hl, C);
}
