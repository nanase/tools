/** 発熱の曲線と放熱の直線のグラフ（SVG）。2 本の交わる所が、温度の落ち着く点と、越えないと冷める境目になる */
import { clamp } from '@lib/num/clamp';
import { f1, label } from './paint';
import type { Session } from './session';
import { balances, heatGen, heatLoss, ironGen, ironLoss } from './sim';

export type Kind = 'pt' | 'fe';

/** 折れ線の区間の数 */
const N = 230;
/** 横軸の左端 [℃] */
const T0 = -10;
/** 軸の範囲と目盛り。gen・loss は線の名前を置く温度の候補で、前から順に、重ならない所を選ぶ */
const AXIS = {
  pt: { T: 450, Q: 14, dT: 50, dQ: 2, gen: [225, 415], loss: [275, 385, 330, 420, 220, 170, 120], name: '触媒' },
  fe: { T: 100, Q: 6, dT: 20, dQ: 1, gen: [26, 85], loss: [75, 60, 50, 40], name: 'カイロ' },
} as const;
const PAD = { l: 40, r: 14, t: 38, b: 62 };

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 幅 W・高さ H のグラフの中身 */
export function balanceSvg(s: Session, kind: Kind, W: number, H: number): string {
  const ax = AXIS[kind],
    { w, iron } = s,
    narrow = W < 560,
    bottom = H - PAD.b,
    right = W - PAD.r,
    X = (T: number) => PAD.l + ((T - T0) / (ax.T - T0)) * (right - PAD.l),
    Y = (q: number) => PAD.t + (1 - q / ax.Q) * (bottom - PAD.t),
    /* 塗りとマークはグラフの範囲に収める */
    Yc = (q: number) => Y(clamp(q, 0, ax.Q)),
    gen = (T: number) => (kind === 'fe' ? ironGen(T, iron.x, iron.left) : heatGen(T, w.Tb, w.x, w.fuel)),
    loss = (T: number) => (kind === 'fe' ? ironLoss(T, w.place) : heatLoss(T, w.Tb, w.place)),
    now = kind === 'fe' ? iron.T : w.T;
  const ts = Array.from({ length: N + 1 }, (_, i) => T0 + ((ax.T - T0) * i) / N),
    g = ts.map(gen),
    l = ts.map(loss),
    eq = balances(ts, g, l);

  let o = '';
  /* 目盛り */
  for (let q = 0; q <= ax.Q; q += ax.dQ)
    o +=
      `<path d="M${PAD.l} ${f1(Y(q))}H${right}" stroke="var(--line)"/>` +
      label(PAD.l - 6, Y(q) + 4, String(q), { cls: 'cw-tick', anchor: 'end' });
  for (let T = 0; T <= ax.T; T += kind === 'pt' && narrow ? 100 : ax.dT)
    o +=
      `<path d="M${f1(X(T))} ${PAD.t}V${bottom}" stroke="var(--line)"/>` +
      label(X(T), bottom + 17, String(T), { cls: 'cw-tick', anchor: 'middle' });
  o += label(4, 12, '熱の出入り W', { cls: 'cw-tick' });
  o += label(right, bottom + 33, `${ax.name}の温度 ℃`, { cls: 'cw-tick', anchor: 'end' });

  /* 差の塗り: 発熱が多い所は温まる色、放熱が多い所は冷める色 */
  for (let i = 0; i < N; i++)
    o += `<path d="M${f1(X(ts[i]))} ${f1(Yc(g[i]))}L${f1(X(ts[i + 1]))} ${f1(Yc(g[i + 1]))}V${f1(Yc(l[i + 1]))}L${f1(X(ts[i]))} ${f1(Yc(l[i]))}Z" fill="var(--cw-${g[i] > l[i] ? 'hot' : 'cool'})" opacity=".15"/>`;
  const line = (v: number[], c: string) =>
    `<path d="${v.map((q, i) => `${i ? 'L' : 'M'}${f1(X(ts[i]))} ${f1(Y(Math.max(0, q)))}`).join('')}" clip-path="url(#cw-plot)" fill="none" stroke="var(--cw-${c})" stroke-width="3" stroke-linejoin="round"/>`;
  o += `<defs><clipPath id="cw-plot"><rect x="${PAD.l}" y="${PAD.t}" width="${right - PAD.l}" height="${bottom - PAD.t + 4}"/></clipPath></defs>${line(l, 'cool')}${line(g, 'hot')}`;

  /* 横軸の下に、温度の動く向き */
  const ya = H - 10,
    ends = [T0, ...eq.map((e) => e.T), ax.T];
  for (let i = 0; i + 1 < ends.length; i++) {
    const a = X(ends[i]),
      b = X(ends[i + 1]);
    if (b - a < 16) continue;
    const mid = (ends[i] + ends[i + 1]) / 2,
      up = gen(mid) > loss(mid),
      c = up ? 'hot' : 'cool',
      [tip, back] = up ? [b - 5, b - 12] : [a + 5, a + 12];
    o += `<path d="M${f1(a + 5)} ${ya}H${f1(b - 5)}M${f1(back)} ${ya - 5}L${f1(tip)} ${ya}L${f1(back)} ${ya + 5}" fill="none" stroke="var(--cw-${c})" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (b - a > 90) o += label((a + b) / 2, ya + 4, up ? '温まる' : '冷める', { anchor: 'middle', color: `--cw-${c}` });
  }

  /* 釣り合う点: 塗った丸は落ち着く点、白い丸は境目 */
  let limit = '';
  for (const { T, stable } of eq) {
    const x = X(T);
    if (!stable) {
      const end = T > 250;
      o += `<path d="M${f1(x)} ${PAD.t + 26}V${bottom}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 4"/>`;
      /* 文字は今の温度の線より上に描く */
      limit = label(
        x + (end ? -6 : 6),
        PAD.t + 38,
        narrow ? `${Math.round(T)} ℃ から温まる` : `ここを超えると温まる ${Math.round(T)} ℃`,
        { anchor: end ? 'end' : 'start', size: 13, bold: true },
      );
    }
    o += `<circle cx="${f1(x)}" cy="${f1(Yc(loss(T)))}" r="6" fill="var(--${stable ? 'ink' : 'surface'})" stroke="var(--ink)" stroke-width="2.2"/>`;
  }

  /* 今の温度 */
  const xn = X(clamp(now, T0, ax.T));
  o +=
    `<path d="M${f1(xn)} ${PAD.t}V${bottom}" stroke="var(--accent)" stroke-width="2"/>` +
    `<circle cx="${f1(xn)}" cy="${f1(Yc(gen(clamp(now, T0, ax.T))))}" r="9" fill="var(--accent)" stroke="var(--surface)" stroke-width="2.5"/>` +
    `<g transform="translate(${f1(clamp(xn, PAD.l + 34, right - 34))} ${PAD.t - 6})"><rect x="-34" y="-14" width="68" height="22" rx="6" fill="var(--accent)"/><text class="cw-now" text-anchor="middle" y="2" font-size="14">${Math.round(now)} ℃</text></g>`;

  o += limit;
  const inPlot = (y: number) => clamp(y, PAD.t + 14, bottom - 8);
  /* 線の名前は、先に置いた名前とも線とも重ならない所に置く */
  const boxes: Box[] = [],
    put = (x: number, y: number, text: string, size: number): Box => ({
      x,
      y: y - size,
      w: text.length * size,
      h: size + 4,
    }),
    clear = (b: Box) => boxes.every((a) => b.x > a.x + a.w || a.x > b.x + b.w || b.y > a.y + a.h || a.y > b.y + b.h);
  const settle = eq.filter((e) => e.stable).at(-1);
  if (settle && settle.T > (kind === 'fe' ? 30 : 120)) {
    const x = X(settle.T) + 10,
      y = Yc(loss(settle.T)) + 26,
      text = narrow ? '落ち着く' : '今ならここで落ち着く';
    boxes.push(put(x, y, text, 13));
    o += label(x, y, text, { size: 13, bold: true });
  }
  const crossed = Math.abs(Y(loss(ax.gen[0])) - Y(gen(ax.gen[0])) + 15) < 22,
    genT = ax.gen[crossed ? 1 : 0],
    yg = inPlot(Y(gen(genT)) - 11);
  boxes.push(put(X(genT) - 14, yg, '発熱', 14));
  o += label(X(genT), yg, '発熱', { anchor: 'middle', size: 14, bold: true, color: '--cw-hot' });
  /* 放熱の線がグラフの上へ抜けるときは、抜ける手前に置く */
  const top = ts.findLast((T) => loss(T) <= ax.Q * 0.85) ?? ax.T,
    spots = [...ax.loss.filter((T) => T <= top), top].map((T) => [X(T) + 8, inPlot(Y(loss(T)) + 20)] as const),
    [xl, yl] = spots.find(([x, y]) => clear(put(x, y, '放熱', 14))) ?? spots[0];
  o += label(xl, yl, '放熱', { size: 14, bold: true, color: '--cw-cool' });
  return o;
}
