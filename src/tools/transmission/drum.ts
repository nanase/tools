/** 変速機のページの図: シフトドラムの溝とペダルを、厚みのある鋼の板に彫った溝として描く */

import { type Colors, drawHL, HITS, type Hit, idOf, prep, TAU, text, type View } from './fig';
import { FC, FM, groove, POS, type Snap } from './model';
import { lit, mats, slab } from './solid';

export function drawDrum(cv: HTMLCanvasElement, f: Snap, C: Colors, o: View = {}): void {
  const { ctx, W, H } = prep(cv),
    M = mats(C),
    hits: Hit[] = [];
  HITS.set(cv, hits);
  const hit = (name: string, sub: string, x0: number, y0: number, x1: number, y1: number) =>
    hits.push({ id: idOf(name), name, sub, t: 'r', a: [x0, y0, x1, y1] });
  const short = W >= 300 && H < 330,
    L = 58,
    R = W - 16,
    T = 26,
    Hd = short ? Math.min(108, H * 0.46) : Math.min(170, H * 0.5),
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
  slab(ctx, box(L - 7, T, R - L + 14, Hd, 4), 5, lit(met, 0.5), face);
  for (let k = 0; k <= 5; k++) {
    const x = xOf(k),
      now = Math.round(f.base) % 5 === k % 5 && f.pedDir === 0;
    ctx.fillStyle = lit(met, 0.66);
    ctx.fillRect(x - 0.8, T + 1, 1.6, Hd - 2);
    text(ctx, POS[k], x, T - 12, { size: 15, w: 700, align: 'center', mono: true, C, col: now ? C.ink : C.ink3 });
  }
  const lanes = [
      { tab: FM, y: T + Hd * 0.3, v: f.fm, n: 'M2' },
      { tab: FC, y: T + Hd * 0.72, v: f.fc, n: 'C3' },
    ],
    amp = Hd * 0.14,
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
      [1.4, 13, M.dark ? 1.22 : 1.7],
      [0, 13, 0.32],
      [2, 9, 0.56],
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
  for (const ln of lanes) {
    const x = xOf(thM),
      y = ln.y - amp * ln.v;
    peg(x - 1.5, y - 2, 6, 5);
    text(ctx, ln.n, 6, ln.y - 2, { size: 13, w: 700, C, mono: true });
    text(ctx, 'フォーク', 4, ln.y + 13, { size: 11, C, col: C.ink3 });
    hit(`シフトドラムの溝（${ln.n} 用）`, '溝の曲がりでフォークが横へ動く', L, ln.y - amp - 8, R, ln.y + amp + 8);
    hit(`シフトフォークのピン（${ln.n} 用）`, '溝に入って動く', x - 8, y - 8, x + 8, y + 8);
  }
  /* ペダルの踏み込み */
  const py = B + (short ? 27 : 36),
    pw = short ? (R - L) * 0.5 : R - L;
  text(ctx, 'ペダル', 8, py + 7, { size: 12, C, col: C.ink3 });
  ctx.fillStyle = lit(met, 0.4);
  box(L, py, pw, 14, 3)();
  ctx.fill();
  ctx.fillStyle = lit(met, 0.62);
  box(L, py + 3, pw, 11, 3)();
  ctx.fill();

  if (f.ped > 0.01) {
    const g = ctx.createLinearGradient(0, py, 0, py + 14);
    g.addColorStop(0, lit(M.pin, 1));
    g.addColorStop(1, lit(M.pin, 0.7));
    ctx.fillStyle = f.pedDir ? g : lit(met, 0.9);
    box(L, py, pw * f.ped, 14, 3)();
    ctx.fill();
  }
  ctx.fillStyle = C.surface;
  ctx.fillRect(L + pw * 0.33 - 1, py - 1, 2, 16);
  /* 狭い画面では 2 つの札が重なるので、左右へ離す */
  const tight = pw < 160;
  text(ctx, 'クラッチの切断', tight ? L - 28 : L + pw * 0.165, py + 28, {
    size: 11,
    align: tight ? 'left' : 'center',
    C,
    col: f.ped > 0.05 && f.ped < 0.35 ? C.ink : C.ink3,
  });
  text(ctx, 'ドラムの回転', tight ? L + pw + 8 : L + pw * 0.7, py + 28, {
    size: 11,
    align: tight ? 'right' : 'center',
    C,
    col: f.ped >= 0.35 ? C.ink : C.ink3,
  });
  hit('チェンジペダルの踏み込み', '遊びの間に多板クラッチを切断・その先でドラムを回転', L, py - 4, L + pw, py + 34);
  text(ctx, f.pedDir > 0 ? '▲ シフトアップ' : f.pedDir < 0 ? '▼ シフトダウン' : '', L + pw, py - 11, {
    size: 12,
    w: 700,
    align: 'right',
    C,
  });
  /* シフトカムとストッパー */
  const cy = short ? py + 12 : py + 78,
    cx = short ? L + pw + 50 : L + 40,
    rr = short ? Math.min(28, H - cy - 8) : Math.min(34, H - cy - 8);
  if (rr > 16) {
    const a0 = (-thM * TAU) / 5,
      cam = () => {
        ctx.beginPath();
        /* 5 つの山と、ストッパーのころが収まる丸い谷 */
        for (let i = 0; i <= 100; i++) {
          const a = a0 - Math.PI / 2 + (i * TAU) / 100,
            u = Math.abs(((i / 20 + 0.5) % 1) - 0.5) * 2,
            r = rr * (0.62 + 0.36 * u ** 1.15);
          ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
        }
        ctx.closePath();
      };
    const g = ctx.createLinearGradient(cx - rr, cy - rr, cx + rr, cy + rr);
    g.addColorStop(0, lit(M.spin, 1.08));
    g.addColorStop(1, lit(M.spin, 0.74));
    slab(ctx, cam, 5, lit(M.spin, 0.42), g);
    for (let k = 0; k < 5; k++) {
      const a = a0 + (k * TAU) / 5 - Math.PI / 2 + TAU / 10;
      peg(cx + rr * 0.5 * Math.cos(a), cy + rr * 0.5 * Math.sin(a), 2.4, 1.6);
    }
    ctx.beginPath();
    ctx.arc(cx, cy, rr * 0.2, 0, TAU);
    ctx.fillStyle = lit(M.spin, 0.5);
    ctx.fill();
    hit('シフトカム', '5 か所のくぼみで止まる', cx - rr, cy - rr, cx + rr, cy + rr);
    /* ころは谷の底に触れる。山を越える間は持ち上がる */
    const off = Math.abs(thM - Math.round(thM)) * 2,
      ry = cy - rr * (0.62 + 0.36 * off ** 1.15) - 5.5;
    peg(cx, ry, 5.5, 3);
    hit('ストッパー', 'ばねでくぼみに押しつける', cx - 8, ry - 8, cx + 8, ry + 8);
    text(ctx, 'ストッパー', cx + rr * 0.85 + 2, cy - rr * 0.62 - 5, { size: 11, C, col: C.ink3 });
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
