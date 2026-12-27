/** 家の図と時間の図の SVG。画面には触れず、計算の途中の姿（View）から文字列を作る */
import { f1, isoAt } from '@lib/gfx/iso';
import { mulberry32 } from '@lib/num/rng';
import { apArt, burst, device, HUE, KINDS, pill, poly, ring, sceneCss } from './art';
import { AP, FLOOR, H, HOME, NB, NB_AP, room, W, WALLS } from './house';
import { type LaneBox, lanes, scale } from './lanes';
import { average, Mac, type World } from './mac';
import { type Pos, reach, world } from './radio';
import { CH, NEXT_CH, type Next, type Scene } from './scenes';

export const I = isoAt(442, 122, 46);
/** 端末の絵は原点に描き、置く所へ動かす */
const O = isoAt(0, 0, 46);
const NB_HUE = 'var(--wi-nb)';
const shift = (p: Pos): string => `translate(${I.pt(p.x, p.y).map(f1).join(' ')})`;

/** 端末の数・場所と、隣の家のチャンネル */
export interface Cond {
  n: number;
  pos: Pos[];
  next: Next;
}
export const condOf = (s: Scene): Cond => ({
  n: s.n,
  next: s.next,
  pos: HOME.map((p, i) => ({ ...(s.pos?.[i] ?? p) })),
});
/** 条件から計算の世界を作る。隣の家の端末は、自分の家の端末の後ろに並べる */
export function worldOf({ n, pos, next }: Cond): World & { dbm: number[] } {
  const sta = pos.slice(0, n).map((p) => ({ ...p, ap: 0 })),
    aps = [{ ...AP, ch: CH }];
  if (next !== 'no') {
    sta.push({ ...NB, ap: 1 });
    aps.push({ ...NB_AP, ch: NEXT_CH[next] });
  }
  return world(sta, aps, WALLS);
}
/** 時間の図が送信で埋まった所から始める。乱数のシードは、初めの画面に待ちと送信の両方が見える値にした */
export function begin(w: World): Mac {
  const m = new Mac(w, mulberry32(5), undefined, 9000);
  m.run(2600);
  return m;
}

/** 表に出す平均の値 */
export interface Stat {
  /** 端末ごとの速さ [Mbps]。隣の家があれば最後に入る */
  mbps: number[];
  /** 自分の家の合計 [Mbps] */
  sum: number;
  /** 自分の家の、ぶつかった送信の割合 */
  loss: number;
}
export function stat(w: World, n: number, sec: number): Stat {
  const r = average(w, mulberry32(11), sec),
    sum = (a: number[]): number => a.slice(0, n).reduce((x, y) => x + y, 0),
    bad = sum(r.bad);
  return { mbps: r.mbps, sum: sum(r.mbps), loss: bad / Math.max(1, bad + sum(r.ok)) };
}

export interface View {
  c: Cond;
  w: World & { dbm: number[] };
  mac: Mac;
  st: Stat;
  /** 電波の届く範囲の形。端末・隣の家・親機の順 */
  zones: string[];
  /** 狭い幅。端末と文字を大きく描く */
  nar: boolean;
  /** つかんでいる端末。なければ -1 */
  drag: number;
}
export const zonesOf = ({ n, pos, next }: Cond): string[] =>
  [...pos.slice(0, n), ...(next === 'no' ? [] : [NB]), AP].map((p) => poly(I, reach(p, WALLS)));
export const clips = (zones: readonly string[]): string =>
  zones.map((d, i) => `<clipPath id="wi-c${i}"><path d="${d}"/></clipPath>`).join('');

/** 図の見える範囲。狭い幅では、家のまわりだけを大きく見せる */
export const viewBox = (nar: boolean): readonly [x: number, y: number, w: number, h: number] =>
  nar ? [105, 0, 950, 690] : [0, 0, W, H];
/** 動かない部分。#wi-wv に電波、#wi-up に端末の上の表示を入れる */
export function mapSvg(root: string): string {
  const next = `<g id="wi-nb">${apArt(I, NB_AP.x, NB_AP.y, 0, 1.05)}<g transform="${shift(NB)}">${device(O, 'pc', NB_HUE)}</g></g>`,
    [floor, upper] = room(I, next),
    dev = KINDS.map(
      (k, i) =>
        `<g class="wi-d" data-i="${i}" tabindex="0" role="button" aria-label="${k.name}。矢印キーで移動">${ring(O, 0, 0, 0.95, 'class="wi-hit"')}${device(O, k.k, HUE[i])}</g>`,
    ).join('');
  return (
    `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="マンションの部屋に置いた親機と端末。電波を出している端末から輪が広がる"><style>${sceneCss(root)}</style>` +
    `<rect class="gr" y="-60" width="${W}" height="${H + 160}"/>${floor}<clipPath id="wi-fl"><path d="${poly(I, FLOOR)}"/></clipPath><defs id="wi-df"></defs>` +
    `<g clip-path="url(#wi-fl)" id="wi-wv"></g>${upper}${dev}<g id="wi-up"></g></svg>`
  );
}
export const devAt = (p: Pos, nar: boolean): string => `${shift(p)}${nar ? ' scale(1.45)' : ''}`;
/** 図の上の点 [px] を、床の上の場所にする */
export function floorAt(px: number, py: number): Pos {
  const [x0, y0] = I.pt(0, 0),
    a = (px - x0) / -I.cx,
    b = (py - y0) / I.cy;
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

const spot = (v: View, i: number): Pos => (i < v.c.n ? v.c.pos[i] : NB);
const hue = (v: View, i: number): string => (i < v.c.n ? HUE[i] : NB_HUE);
const nameOf = (v: View, i: number): string => (i < v.c.n ? KINDS[i].name : '隣の家');

/** 床の上を広がる電波。届く範囲を塗り、その中に輪を描く */
export function waves(v: View): string {
  const { mac, zones } = v,
    zone = (i: number, col: string, o: number): string =>
      `<path d="${zones[i]}" fill="${col}" opacity="${o}"/><path d="${zones[i]}" fill="none" stroke="${col}" stroke-width="2.5" stroke-dasharray="7 6"/>`,
    rings = (p: Pos, t0: number, clip: number, col: string): string => {
      let s = '';
      for (let r = ((mac.t - t0) / 60) % 1.5; r < 16; r += 1.5)
        s += ring(
          I,
          p.x,
          p.y,
          r,
          `fill="none" stroke="${col}" stroke-width="3" opacity="${(0.95 - r * 0.045).toFixed(2)}"`,
        );
      return `<g clip-path="url(#wi-c${clip})">${s}</g>`;
    };
  let s = v.drag < 0 ? '' : zone(v.drag, HUE[v.drag], 0.2);
  for (const f of mac.live) {
    if (!f.ack) s += zone(f.src, hue(v, f.src), 0.24) + rings(spot(v, f.src), f.t0, f.src, hue(v, f.src));
    else if (f.src < v.c.n) s += rings(AP, f.t0, zones.length - 1, 'var(--wi-ok)');
  }
  return s;
}

/** 電波の強さを示す 4 本の縦棒 */
const bars = (dbm: number): string => {
  const k = [-65, -72, -78, -82].filter((v) => dbm >= v).length;
  return [0, 1, 2, 3]
    .map(
      (i) =>
        `<rect x="${i * 5}" y="${-4 - i * 3}" width="3.6" height="${4 + i * 3}" rx=".8" fill="${i < k ? 'var(--ink)' : 'var(--line-2)'}"/>`,
    )
    .join('');
};
/** (x, y) を中心に k 倍に広げる */
const big = (nar: boolean, x: number, y: number, k: number, s: string): string =>
  nar && s ? `<g transform="translate(${f1(x)} ${f1(y)}) scale(${k}) translate(${f1(-x)} ${f1(-y)})">${s}</g>` : s;

/** 端末の上に出す、いまの状態か残りの数 */
function badge(v: View, i: number, x: number, y: number): string {
  const { mac, w } = v,
    st = mac.st[i],
    c = mac.count(i, mac.t),
    col = hue(v, i),
    tag = (wd: number, fill: string, s: string): string => pill(x, y - 10, wd, 24, fill, s);
  if (!w.rate[i]) return tag(56, 'var(--ink-3)', '圏外');
  if (st.tx) return st.tx.bad >= 0 ? tag(90, 'var(--wi-bad)', '衝突') : tag(62, col, '送信中');
  if (mac.live.some((f) => f.ack && f.src === i)) return tag(74, 'var(--wi-ok)', '届いた');
  if (st.hold) return tag(62, col, '送信中');
  if (!c) return '';
  const k = c.idle ? col : 'var(--ink-3)';
  return `<g opacity="${c.idle ? 1 : 0.75}"><path d="M${f1(x - 5)} ${f1(y + 3)}l5 6l5 -6z" fill="${k}"/>${pill(x, y - 10, c.b > 99 ? 46 : 38, 26, 'var(--surface)', String(c.b), 'wi-num', k)}</g>`;
}
/** 端末の名前と状態、親機の確認応答や衝突のマーク */
export function labels(v: View): string {
  const { mac, nar, w } = v,
    { n } = v.c;
  let s = '';
  mac.st.forEach((_, i) => {
    const p = spot(v, i),
      [x, y] = I.pt(p.x, p.y, 1.15),
      [bx, by] = I.pt(p.x, p.y),
      name = nameOf(v, i);
    s += big(nar, x, y + 6.5, 1.95, badge(v, i, x, y));
    /* 狭い幅で台数が多いときは重なるので、名前は時間の図だけに出す */
    if (nar && n > 4) return;
    s +=
      `<g class="wi-nm" transform="translate(${f1(bx)} ${f1(by + (nar ? 66 : 40))})${nar ? ' scale(1.9)' : ''}"><text text-anchor="middle" x="${i < n ? -10 : 0}">${name}</text>` +
      `${i < n ? `<g transform="translate(${f1(name.length * 6.6 - 4)} 0)">${bars(w.dbm[i])}</g>` : ''}</g>`;
  });
  const own = mac.live.filter((f) => f.src < n),
    clash = Math.max(...own.map((f) => f.bad), -1),
    [ax, ay] = I.pt(AP.x, AP.y, 1.6);
  if (clash >= 0)
    s += big(
      nar,
      ax,
      ay,
      1.8,
      burst([ax, ay + 14], 40, Math.min(1, (mac.t - clash) / 60)) +
        pill(ax, ay - 30, 132, 26, 'var(--wi-bad)', '重なって読めない'),
    );
  else if (own.some((f) => f.ack)) s += big(nar, ax, ay, 1.8, pill(ax, ay - 26, 110, 26, 'var(--wi-ok)', '確認応答'));
  else
    s += `<g class="wi-nm" transform="translate(${f1(ax)} ${f1(ay - (nar ? 18 : 12))})${nar ? ' scale(1.9)' : ''}"><text text-anchor="middle">親機</text></g>`;
  if (v.c.next === 'no') {
    const [x, y] = I.pt(-3.9, 4.1);
    s += `<text class="wi-rm" transform="matrix(.866 .5 -.866 .5 ${f1(x)} ${f1(y)})" y="14">隣の家</text>`;
  }
  return s;
}

/** 速さのバーの右端 [Mbps]。1 台だけで送ったときの速さより少し上 */
const TOP = 31;
/** 時間の図。cw は図の幅 [px] */
export function timeSvg(v: View, cw: number): string {
  const { mac, nar, st } = v,
    rows = mac.st.map((_, i) => ({ name: nameOf(v, i), hue: hue(v, i) })),
    h = nar ? 26 : 30,
    gap = nar ? 25 : 8,
    b: LaneBox = {
      x: nar ? 0 : 118,
      w: nar ? cw : cw - 308,
      y: nar ? 50 : 34,
      h,
      gap,
      span: nar ? 1100 : 2300,
      now: 0.86,
      head: nar ? 27 : 6,
    },
    /* 台数を 4 台まで変えても、図の高さは変えない */
    height = b.y + Math.max(4, rows.length) * (h + gap) + 4;
  let s = lanes(mac, rows, b) + scale(b, nar ? 200 : 500, nar ? 14 : 16);
  if (!nar) s += `<text class="wi-l-nt" x="${cw - 178}" y="20">通信速度（平均）</text>`;
  rows.forEach((r, i) => {
    const y = b.y + i * (h + gap),
      val = st.mbps[i];
    s += nar
      ? `<rect y="${y - 15}" width="10" height="10" rx="2" fill="${r.hue}"/><text class="wi-l-nm" x="15" y="${y - 6}">${r.name}</text><text class="wi-l-v" x="${f1(cw * 0.86 - 48)}" y="${y - 6}" text-anchor="end">${val.toFixed(1)}</text><text class="wi-l-u" x="${f1(cw * 0.86 - 44)}" y="${y - 6}">Mbps</text>`
      : `<rect y="${y + h / 2 - 6}" width="12" height="12" rx="2.5" fill="${r.hue}"/><text class="wi-l-nm" x="19" y="${y + h / 2 + 5}">${r.name}</text>` +
        `<g transform="translate(${cw - 178} ${y})"><rect class="wi-l-bg" y="${h / 2 - 7}" width="86" height="14" rx="3"/><rect y="${h / 2 - 7}" width="${f1(86 * Math.min(1, val / TOP))}" height="14" rx="3" fill="${r.hue}"/><text class="wi-l-v" x="138" y="${h / 2 + 6}" text-anchor="end">${val.toFixed(1)}</text><text class="wi-l-u" x="143" y="${h / 2 + 5}">Mbps</text></g>`;
  });
  return `<svg width="${cw}" height="${height}" viewBox="0 0 ${cw} ${height}" role="img" aria-label="端末ごとの、待ちと送信の時間">${s}</svg>`;
}
