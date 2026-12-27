/** 動く絵: 送れる数のます・パケット・待ち行列の棚・消えた箱・届いたという確認・名前と、説明が指す線 */
import type { Pt } from '@lib/gfx/iso';
import { type Faces, facesOf, GREY } from './colors';
import { along, cross, cube, dot, type G, line, poly, slot, step } from './draw';
import type { Lay } from './scene';
import { D_ACK, D_LINK, D_OUT, type Pkt, type Sim } from './sim';
import { FADE, FALL, type Watch } from './watch';

const WARN = '#d23b2f',
  /** 着いた箱を棚へ上げる・減らした数を出しておく時間 [画面の秒] */
  LIFT = 0.4,
  TOLD = 6;
export interface View {
  dark: boolean;
  /** 画面の 1 秒に進む時間 [s] と、画面の時刻 [秒] */
  speed: number;
  clock: number;
  /** 図の座標での説明の箱の左端と下端。図の外に出ているときは null */
  note: Pt | null;
}

export function drawFigure(g: G, l: Lay, sim: Sim, watch: Watch, v: View): void {
  const { dark, speed, clock } = v,
    { acts, cuts, lost } = watch,
    faces = facesOf(dark),
    grey = GREY(dark),
    t = sim.now,
    { I } = l,
    c = l.cell,
    s = c * 0.86,
    { cap } = sim.c,
    dz = step(cap, c),
    bh = dz * 0.86,
    lift = LIFT * speed,
    P = (x: number, y: number, z: number): Pt => I.pt(x, y, z),
    col = (p: Pkt): Faces => (sim.flow(p).stopped ? grey : faces[sim.flow(p).slot]);
  /* 庭のます。1 ますが送れる数 1 個。減らした分は赤くして消す */
  for (const f of sim.slots) {
    if (!f) continue;
    const [hx] = l.home[f.slot],
      cw = f.cc.cwnd,
      max = l.cols * l.rows,
      n = Math.min(max, Math.ceil(cw)),
      cut = cuts.get(f),
      age = clock - (cut?.at ?? -99),
      gone = age < TOLD * 0.7 ? Math.min(max, cut?.from ?? 0) : 0,
      a = l.tile * 0.43;
    for (let i = 0; i < Math.max(n, gone); i++) {
      /* 1 列ごとに折り返して並べ、増減するますが離れないようにする */
      const row = Math.floor(i / l.cols),
        u = row % 2 ? l.cols - 1 - (i % l.cols) : i % l.cols,
        x = hx + (u - (l.cols - 1) / 2) * l.tile,
        y = l.yf - 0.1 - (row + 0.5) * l.tile,
        dead = i >= n,
        k = dead ? 1 : Math.min(1, cw - i);
      /* 育っている途中のますは薄くする */
      g.globalAlpha = dead ? 1 - (age / (TOLD * 0.7)) ** 2 : k < 1 ? 0.4 : 1;
      poly(
        g,
        [
          P(x - a, y + a - 2 * a * k, 0.105),
          P(x + a, y + a - 2 * a * k, 0.105),
          P(x + a, y + a, 0.105),
          P(x - a, y + a, 0.105),
        ],
        dead ? WARN : faces[f.slot][0],
      );
      g.globalAlpha = 1;
    }
  }
  /* 回線 */
  const r = 0.2 + 0.03 * sim.c.mbps,
    yOf = (k: number): number => l.l0 + (l.l1 - l.l0) * k;
  poly(g, [P(-r, l.l0, 0.04), P(r, l.l0, 0.04), P(r, l.l1, 0.04), P(-r, l.l1, 0.04)], dark ? '#1d2a33' : '#5f6f7a');
  const items: [number, () => void][] = [];
  const box = (p: Pkt, x: number, y: number, z: number, d = x + y + z * 0.01, h = s): void => {
    items.push([
      d,
      () => {
        cube(g, I, x, y, z, s, col(p), h);
        if (p.re) dot(g, I, x, y, z + h, s * 0.26, '#fff');
      },
    ]);
  };
  const frac = sim.busy ? Math.min(1, (t - sim.busy.t0) / (sim.busy.t1 - sim.busy.t0)) : 0,
    qi = new Map(sim.queue.map((p, i) => [p, i]));
  for (const p of sim.live) {
    if (p.drop) continue;
    if (t < p.atQ) {
      const [x, y] = along(l.way[sim.flow(p).slot], (t - p.sent) / Math.max(1e-6, p.atQ - p.sent));
      box(p, x, y, 0.1);
    } else if (p.got && t >= p.t1 && t < p.got) {
      const f = t - p.t1;
      if (f < D_LINK) box(p, 0, yOf(f / D_LINK), 0.06);
      else box(p, 0, l.l1 + (l.sv - 0.9 - l.l1) * ((f - D_LINK) / D_OUT), 0.1);
    } else if (p === sim.busy || qi.has(p)) {
      const i = p === sim.busy ? -frac : (qi.get(p) as number) + 1 - frac;
      let [y, z] = slot(i, l.out, c, dz);
      if (i < 0) y = l.out + (l.l0 - l.out) * -i;
      const k = Math.min(1, (t - p.atQ) / lift);
      z += 0.1;
      if (k < 1) {
        const top = Math.max(z, 0.4) + 0.5;
        y = l.rt + (y - l.rt) * k;
        z = (1 - k) * (1 - k) * 0.4 + 2 * k * (1 - k) * top + k * k * z;
      }
      box(p, 0, y, z, z * 0.01 + (y - l.out) * 1e-4 - 3, s + (bh - s) * k);
    }
  }
  /* 棚 */
  const lv = Math.max(1, cap / 10),
    len = Math.min(10, cap),
    y1 = l.out + c * 0.62,
    y0 = l.out - c * (len - 0.38),
    w = c * 0.62,
    Z = 0.1 + lv * dz,
    ink = dark ? 'rgb(205 215 222 / .75)' : 'rgb(48 58 66 / .72)',
    thin = dark ? 'rgb(205 215 222 / .28)' : 'rgb(48 58 66 / .24)';
  poly(
    g,
    [P(-w, y0, 0.1), P(-w, y1, 0.1), P(-w, y1, Z), P(-w, y0, Z)],
    dark ? 'rgb(20 26 30 / .5)' : 'rgb(255 255 255 / .5)',
  );
  for (const y of [y0, y1]) line(g, [P(-w, y, 0.1), P(-w, y, Z)], thin, 2);
  items.sort((a, b) => a[0] - b[0]);
  for (const [, f] of items) f();
  for (let k = 1; k < lv; k++) line(g, [P(w, y0, 0.1 + k * dz), P(w, y1, 0.1 + k * dz)], thin, 1);
  const last = sim.live.reduce((m, p) => Math.max(m, p.drop), 0),
    hot = acts.act.k === 'drop' || (last && t - last < 1.4 * speed);
  for (const y of [y0, y1]) line(g, [P(w, y, 0.1), P(w, y, Z)], ink, 2.4);
  line(g, [P(-w, y0, Z), P(w, y0, Z), P(w, y1, Z), P(-w, y1, Z), P(-w, y0, Z)], hot ? WARN : ink, hot ? 3.4 : 2.4);
  /* 管の手前の面 */
  poly(
    g,
    [P(r, l.l0, 0.04), P(r, l.l1, 0.04), P(r, l.l1, 0.46), P(r, l.l0, 0.46)],
    dark ? 'rgb(150 190 215 / .16)' : 'rgb(255 255 255 / .28)',
  );
  for (const [x, z] of [
    [r, 0.46],
    [-r, 0.46],
    [r, 0.04],
  ])
    line(g, [P(x, l.l0, z), P(x, l.l1, z)], dark ? 'rgb(190 215 230 / .55)' : 'rgb(255 255 255 / .85)', 1.4);
  /* あふれた箱。破棄されたパケットの置き場所に落ち、輪郭と × になって、送り手が気づくまで残る */
  const B = l.pit.c;
  let far: Pt | undefined;
  for (const [p, b] of lost) {
    if (b.i >= 15) continue;
    const k = Math.min(1, (clock - b.at) / FALL),
      m = k * k * (3 - 2 * k),
      tx = l.pit.x + ([1, 2, 0][Math.floor(b.i / 5)] + 0.5) * B,
      ty = l.pit.y + ([1, 2, 3, 0, 4][b.i % 5] + 0.5) * B,
      x = tx * m,
      y = y0 + 0.2 + (ty - y0 - 0.2) * m,
      z = 0.05 + (Z + 0.25) * (1 - m) + 1.1 * 4 * m * (1 - m) * 0.5,
      ghost = Math.max(0, Math.min(1, (clock - b.at - FALL) / 0.6)),
      mid = P(x, y, z + s / 2);
    const show = b.end ? Math.max(0, 1 - Math.max(0, clock - b.end) / FADE) : 1;
    g.globalAlpha = show * (1 - 0.72 * ghost);
    cube(g, I, x, y, z, s, col(p));
    g.globalAlpha = show;
    if (ghost > 0) shell(g, l, x, y, z, s, col(p)[2]);
    cross(g, mid, l.narrow ? 3.6 : 7);
    g.globalAlpha = 1;
    if (!b.end) far = mid;
  }
  /* 届いたという確認。別の道を戻る、✓ の付いた丸 */
  for (const p of sim.live) {
    if (!p.got || t < p.got) continue;
    const [x, y] = along([...l.back, ...[...l.way[sim.flow(p).slot]].reverse()], (t - p.got) / D_ACK);
    tick(g, P(x, y, 0.3), l.narrow ? 5 : 9, col(p)[1]);
  }
  /* 説明の箱から、いま見る所へ引く線と輪。名前の字に掛かっても読めるように、名前より先に描く */
  const { k: kind } = acts.act,
    now = [...acts.who.values()].filter((f) => !f.stopped),
    /* BBR と一緒に気づいたときは、送れる数を減らした送り手を指す */
    who = (now.find((f) => f.algo !== 'bbr') ?? now[0])?.slot ?? sim.slots.findIndex((f) => !!f),
    yard = (i: number): Pt => {
      const [x, y] = P(l.home[i][0], l.yf - l.tile * 1.1, 0.1);
      return [x, y + (l.narrow ? 3 : 7)];
    },
    to =
      kind === 'queue'
        ? P(0, l.out - c * 4.5, Z)
        : kind === 'drop'
          ? P(w, l.out - c * 6.5, Z)
          : who >= 0 && kind !== 'none'
            ? yard(who)
            : undefined;
  if (kind === 'drop' && far) ring(g, l, far, l.narrow ? 11 : 22, WARN);
  if (to)
    aim(
      g,
      l,
      v.note,
      to,
      kind === 'drop' ? 0 : l.narrow ? 24 : 50,
      kind === 'drop' || kind === 'cut' ? WARN : dark ? '#e6e8e4' : '#15191c',
    );
  /* 名前 */
  const name = (tx: string, p: Pt, an: CanvasTextAlign, c1 = dark ? '#e6e8e4' : '#15191c'): void => {
    g.font = `700 ${l.narrow ? 11 : 14}px system-ui, sans-serif`;
    g.textAlign = an;
    g.lineJoin = 'round';
    g.lineWidth = 5;
    g.strokeStyle = dark ? '#22302a' : '#b9cd9a';
    g.strokeText(tx, ...p);
    g.fillStyle = c1;
    g.fillText(tx, ...p);
  };
  for (const f of sim.slots) {
    if (!f) continue;
    const [x, y] = P(l.home[f.slot][0], l.yb + l.tile * 1.7, 0.1),
      cut = cuts.get(f),
      n = Math.floor(f.cc.cwnd),
      told = cut && clock - cut.at < TOLD && cut.from > n;
    name(
      `${l.narrow && f !== sim.slots.find((q) => q) ? '' : '送れる数 '}${told ? `${cut.from} → ` : ''}${n} 個`,
      [x, y + 4],
      'center',
      told ? (dark ? '#ff9a8c' : '#a81f14') : undefined,
    );
  }
  const [qx, qy] = P(w, l.out + c * 0.2, 0);
  name(
    `待ち行列 ${Math.min(cap, sim.queue.length + (sim.busy && frac < 0.5 ? 1 : 0))} / ${cap}`,
    [qx - (l.narrow ? -4 : 8), qy + (l.narrow ? 21 : 26)],
    'end',
  );
  const [ax, ay] = P(0, (l.l0 + l.l1) / 2, 0);
  name(`細い回線 ${sim.c.mbps} Mbps`, [ax - (l.narrow ? 18 : 36), ay + (l.narrow ? 24 : 42)], 'end');
  const [px, py] = P(l.pit.x + B * 3, l.pit.y + B * 2.5, 0);
  if (lost.size)
    name(
      '破棄されたパケット',
      [px - (l.narrow ? 3 : 6), py + (l.narrow ? 11 : 20)],
      'end',
      dark ? '#ff9a8c' : '#a81f14',
    );
  const [bx, by] = P(l.back[0][0], (l.l0 + l.l1) / 2 + 0.4, 0);
  if (l.narrow) name('確認応答（ACK）', [l.W - 5, by - 24], 'end');
  else name('確認応答（ACK）', [bx + 20, by - 14], 'start');
}
/** 消えた箱の輪郭 */
function shell(g: G, l: Lay, x: number, y: number, z: number, s: number, c: string): void {
  const a = s / 2,
    p = (u: number, v: number, w: number): Pt => l.I.pt(x + u * a, y + v * a, z + w * s),
    w = l.narrow ? 0.8 : 1.4;
  line(g, [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), p(-1, -1, 1)], c, w);
  line(g, [p(1, -1, 1), p(1, -1, 0), p(1, 1, 0), p(-1, 1, 0), p(-1, 1, 1)], c, w);
  line(g, [p(1, 1, 1), p(1, 1, 0)], c, w);
}
function tick(g: G, [x, y]: Pt, r: number, c: string): void {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = c;
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = r * 0.18;
  g.stroke();
  line(
    g,
    [
      [x - r * 0.46, y + r * 0.04],
      [x - r * 0.1, y + r * 0.4],
      [x + r * 0.5, y - r * 0.34],
    ],
    '#fff',
    r * 0.3,
  );
}
function ring(g: G, l: Lay, [x, y]: Pt, r: number, c: string): void {
  g.beginPath();
  g.ellipse(x, y, r, r * 0.62, 0, 0, 7);
  g.strokeStyle = c;
  g.lineWidth = l.narrow ? 1.5 : 2;
  g.stroke();
}
/** 説明の箱から (x, y) へ線を引き、r が 0 でなければ輪で囲む */
function aim(g: G, l: Lay, note: Pt | null, [x, y]: Pt, r: number, c: string): void {
  if (r) ring(g, l, [x, y], r, c);
  if (!note) return;
  const [bx, by] = note,
    from: Pt = y > by ? [bx + 26, by] : [bx, Math.max(40, Math.min(by - 24, y))],
    d = r ? Math.hypot((from[0] - x) / r, (from[1] - y) / (r * 0.62)) : Number.POSITIVE_INFINITY;
  if (d > 1) line(g, [from, [x + (from[0] - x) / d, y + (from[1] - y) / d]], c, 2);
}
