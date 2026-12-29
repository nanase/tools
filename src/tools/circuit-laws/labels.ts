/** 図に重ねるラベルとボタンを、今の状態に合わせて並べる */
import { hue, sym } from './draw';
import { EDGES, type Edge, edgeName, partAt } from './edit';
import { amp, NAME, num } from './format';
import { at, half, mid, NODES, type Pt, pads, vert } from './geo';
import { colored } from './law-current';
import type { Loop } from './loops';
import { COLS, col, type Part, ROWS, row } from './net';
import { byId, currentOf, degreeOf, goal, S, target, visible, ways } from './state';
import type { Btn, Spot, Tags } from './tags';

/** 図の大きさと、回路図の座標から図の中の位置 [px] への変換 */
export interface Pane {
  tags: Tags;
  /** ラベルの下に重ねる線 */
  lines: SVGSVGElement;
  w: number;
  h: number;
  slim: boolean;
  /** 回路図の 1 の長さ [px] */
  unit: number;
  to(p: Pt, z?: number): Spot;
}
/** ラベルとボタンを押したときの動き */
export interface Acts {
  /** 値を変える部品を選ぶ */
  value(id: string): void;
  step(id: string, d: 1 | -1): void;
  resistor(id: string): void;
  wire(id: string): void;
  node(n: number): void;
  loop(i: number): void;
  /** 組み替える部品を選ぶ */
  hold(id: string): void;
  slot(e: Edge): void;
}

/** 値を変えるボタンの大きさ [px] */
const BTN = 44;
/** これより小さい電流は、表示すると 0.00 になる */
const SHOW = 5e-4;
export const valueText = (p: Part): string => (p.k === 'bat' ? `${goal(p)} V` : `${Number(goal(p).toFixed(2))} kΩ`);
const nameOf = (p: Part): string => (p.k === 'wire' ? NAME.wire : `${NAME[p.k]} ${p.id}`);
/** 値を書く側。縦の部品は左（右端の列だけ右）、横の部品は下（いちばん上の行だけ上） */
const side = (p: Part): -1 | 1 => (vert(p) ? (col(p.a) === COLS - 1 ? 1 : -1) : row(p.a) > 0 ? 1 : -1);
const lie = (p: { a: number; b: number }): string => (vert(p) ? 'ohm-up' : 'ohm-lie');
/** 電流の向きの矢印。流れていなければ空 */
function arrow(p: Part): string {
  const i = currentOf(p);
  if (Math.abs(i) < SHOW) return '';
  const [f, t] = i > 0 ? [p.a, p.b] : [p.b, p.a],
    turn = Math.round(Math.atan2(row(t) - row(f), col(t) - col(f)) / (Math.PI / 2));
  return `${'→↓←↑'[(turn + 4) % 4]} `;
}
/** (x, y) と、その周りの候補。上下と左右へ少しずつ離す */
function around(x: number, y: number, dx: number, dy: number): Spot[] {
  const o: Spot[] = [[x, y]];
  for (const k of [0.5, 1, 1.5, 2, 2.6])
    for (const [u, v] of [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
      [1, -1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ] as const)
      o.push([x + u * dx * k, y + v * dy * k]);
  return o;
}
const TURN =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.2-5.1"/><path d="M17.5 2.8v4.4h-4.4"/></svg>';
/** 1 周の向きの矢印。左回りなら裏返す */
const turnIcon = (l: Loop): string =>
  l.steps.reduce((q, { from: a, to: b }) => q + col(a) * row(b) - col(b) * row(a), 0) < 0
    ? TURN.replace('<svg', '<svg class="ohm-flip"')
    : TURN;

/** 電圧を測る 2 点。抵抗器を測っているときは、その抵抗器も返す */
export function probes(): [red: Pt, black: Pt, p?: Part] {
  const p = byId(S.pick);
  if (S.pins || !p) {
    const [a, b] = S.pins ?? [0, 1];
    return [at(S.geo, a), at(S.geo, b)];
  }
  const [a, b] = pads(target(p), S.geo);
  return currentOf(p) >= 0 ? [a, b, p] : [b, a, p];
}

/** 場所を探しながら置く値。ほかの値が動くと最良の場所も変わるので、まとめて何度か置き直す */
type Job = () => void;

/** 部品と ＋・− のマークを、値がよける範囲にする */
function cover({ tags, unit, to }: Pane, now: readonly Part[], lit: Loop | undefined): void {
  for (const p of now) {
    if (p.k === 'wire') continue;
    const h = half(target(p), S.geo) + 9,
      v = vert(p),
      [cx, cy] = mid(S.geo, p);
    tags.block(`p${p.id}`, ...to([cx, cy], 6), (v ? 15 : h) * unit, (v ? h : 15) * unit);
    if (p.k !== 'bat') continue;
    const w = lit?.steps.some((q) => q.p.id === p.id) ? 24 : 15;
    for (const e of [-1, 1])
      tags.block(`m${p.id}${e}`, ...to(v ? [cx + w, cy + e * h] : [cx + e * h, cy + w]), 6 * unit, 6 * unit);
  }
}
/** 部品の名前と値。値を変えるボタンも付ける */
function names({ tags, w: W, h: H, slim, to }: Pane, now: readonly Part[], act: Acts, jobs: Job[]): void {
  for (const p of now) {
    if (p.k === 'wire') continue;
    const v = vert(p),
      o = side(p),
      on = S.cur === p.id && !S.build,
      /* 組み替え中はボタンにしないので、別の要素にする */
      key = `${S.build ? 'u' : 'v'}${p.id}`,
      [mx, my] = to(mid(S.geo, p), 6),
      [x, y]: Spot = v
        ? [Math.min(mx + o * (slim ? (S.build ? 51 : 45) : 70), W - (slim ? 30 : 40)), my]
        : [mx, my + o * (slim ? 31 : 47)],
      cls = `ohm-t-name${v ? '' : ' ohm-t-row'}${on ? ' ohm-on' : ''}`,
      html = `<b>${sym(p.id)}</b><span>${valueText(p)}</span>`,
      btn: Btn = { label: `${nameOf(p)} の値、${valueText(p)}`, on, soft: true, go: () => act.value(p.id) };
    /* 真ん中の行の横の部品は、周りが込み合うので少しずらせるようにする */
    if (slim && !v && row(p.a) > 0 && !S.build) {
      const cand = [0, 6, -6, 12, -12].flatMap((k): Spot[] => [
        [x + k, y],
        [x + k, y + o * 5],
        [x + k, my - o * 31],
      ]);
      jobs.push(() => tags.fit(key, cls, html, cand, [W, H], { tall: 22, btn }));
      continue;
    }
    tags.put(key, cls, html, x, y, S.build ? undefined : btn);
    tags.keep(key, x, y, v ? undefined : slim ? 11 : 14);
    /* スマートフォンでは、図の下の行で値を変える */
    if (!on || slim) continue;
    /* 真ん中の行の横の部品は左右が込み合うので、値の下に並べる */
    const inner = row(p.a) > 0 && row(p.a) < ROWS - 1,
      [far, near] = [58 + BTN / 2, 32 + BTN / 2],
      [up, down]: [Spot, Spot] = v
        ? [
            [x, y - near],
            [x, y + near],
          ]
        : inner
          ? [
              [x + 24, y + 37],
              [x - 24, y + 37],
            ]
          : [
              [x + far, y],
              [x - far, y],
            ];
    for (const [k, s, label, q, d] of [
      ['more', '＋', '大きく', up, 1],
      ['less', '−', '小さく', down, -1],
    ] as const) {
      tags.put(k, 'ohm-t-step', `<span>${s}</span>`, ...q, {
        label: `${nameOf(p)} の値を${label}`,
        go: () => act.step(p.id, d),
      });
      tags.block(k, ...q, BTN / 2, BTN / 2);
    }
  }
}
/** 組み替え中の、部品と空いている場所 */
function editing({ tags, w: W, to }: Pane, now: readonly Part[], act: Acts): void {
  const { drag, hand } = S;
  for (const e of EDGES) {
    const p = partAt(now, e),
      own = partAt(S.parts, e),
      [x, y] = to(mid(S.geo, { a: e[0], b: e[1] }), p && p.k !== 'wire' ? 6 : 0),
      cls = lie({ a: e[0], b: e[1] });
    if (own && own.id === drag?.id)
      /* 動かしている部品の元の場所。ドラッグの始まりの要素なので、消さずに残す */
      tags.put(`h${own.id}`, `ohm-t-has ${cls} ohm-src`, '<span></span>', x, y, { label: nameOf(own), go: () => {} });
    else if (own)
      tags.put(`h${own.id}`, `ohm-t-has ${cls}${S.cur === own.id ? ' ohm-sel' : ''}`, '<span></span>', x, y, {
        label: `${nameOf(own)}（${edgeName(e)}）`,
        on: S.cur === own.id,
        go: () => act.hold(own.id),
      });
    else if (`${drag?.to}` !== `${e}`) {
      const move = !!drag || hand[0] === '@';
      tags.put(`e${e.join('-')}`, `ohm-t-add${move ? ' ohm-can' : ''}`, '<span>＋</span>', x, y, {
        label: `${edgeName(e)}に${hand[0] === '@' ? '移動' : '配置'}`,
        go: () => act.slot(e),
      });
    }
  }
  if (drag?.to) {
    const e = { a: drag.to[0], b: drag.to[1] };
    tags.put('to', `ohm-t-to ${lie(e)}`, '<span></span>', ...to(mid(S.geo, e), 6));
  }
  if (drag?.full) {
    const [x, y] = to(mid(S.geo, { a: drag.full[0], b: drag.full[1] }), 6);
    tags.put('full', 'ohm-t-num ohm-t-full', 'ほかの部品あり', Math.max(64, Math.min(W - 64, x)), y);
  }
}
/** 導線。押すと、その位置の電流と電圧を出す */
function wires({ tags, w: W, h: H, slim, unit, to }: Pane, act: Acts, jobs: Job[]): void {
  for (const p of S.parts) {
    if (p.k !== 'wire') continue;
    const v = vert(p),
      l = Math.max(BTN, (v ? S.geo.dy : S.geo.dx) * unit - (slim ? 40 : 52)),
      [x, y] = to(mid(S.geo, p));
    tags.area(`w${p.id}`, `ohm-t-wire ${lie(p)}`, x, y, v ? BTN : l, v ? l : BTN, {
      label: `導線（${edgeName([p.a, p.b])}）の電流と電圧`,
      on: S.spot === p.id,
      go: () => act.wire(p.id),
    });
  }
  const p = byId(S.spot);
  if (!p) return;
  const [x, y] = to(mid(S.geo, p)),
    v = vert(p),
    [ox, oy] = v ? [slim ? 62 : 84, 0] : [0, slim ? 34 : 42],
    away = (q: Spot) => Math.hypot(q[0] - x, q[1] - y);
  /* 縦の導線は、図の端で値を横に置く幅がないので、値が重なってもよいことにする */
  if (!v) tags.block('sp', x, y, (S.geo.dx * unit) / 2 - 8, 6);
  const cand = [1, -1]
    .flatMap((e) => around(x + ox * e, y + oy * e, slim ? 34 : 50, slim ? 20 : 28))
    .sort((a, b) => away(a) - away(b));
  const html = `<em>${arrow(p)}${amp(Math.abs(currentOf(p)))}</em><b><small>0 V との差</small> ${num(S.sol.v[p.a])} V</b>`;
  jobs.push(() => tags.fit('spot', 'ohm-t-num ohm-t-spot', html, cand, [W, H]));
}
/** 0 V の端子。つながっているまとまりごとに、電池の − を先に選ぶ */
function zeros({ tags, w: W, h: H, slim, to }: Pane, jobs: Job[]): void {
  const zero = new Map<number, number>();
  for (const n of [...S.parts.filter((p) => p.k === 'bat').map((p) => p.a), ...NODES])
    if (degreeOf(n) && S.sol.v[n] < 1e-6 && !zero.has(S.sol.comp[n])) zero.set(S.sol.comp[n], n);
  for (const [c, n] of zero) {
    const [x, y] = to(at(S.geo, n)),
      k = slim ? 17 : 22;
    /* 部品や導線が出ていない側に置く */
    const busy = (dx: number, dy: number): boolean =>
      S.parts.some((p) => {
        const o = p.a === n ? p.b : p.b === n ? p.a : n;
        return o !== n && Math.sign(col(o) - col(n)) === dx && Math.sign(row(o) - row(n)) === dy;
      });
    const open = (
      [
        [0, 1],
        [-1, 0],
        [1, 0],
        [0, -1],
      ] as const
    )
      .filter(([a, b]) => !busy(a, b))
      .map(([a, b]): Spot => [x + a * k * 1.6, y + b * k]);
    const corners = (
      [
        [-1, 1],
        [1, 1],
        [-1, -1],
        [1, -1],
      ] as const
    ).map(([a, b]): Spot => [x + a * k * 1.5, y + b * k * 0.95]);
    jobs.push(() => tags.fit(`z${c}`, 'ohm-t-zero', '0 V', [...open, ...corners], [W, H]));
  }
}
/** オームの法則: 測る 2 点と、抵抗器の電圧と電流。重ねる線を返す */
function ohmLabels({ tags, w: W, h: H, slim, to }: Pane, act: Acts, jobs: Job[]): string {
  const [thick, long] = slim ? [BTN, 74] : [56, 110];
  for (const p of S.parts) {
    if (p.k !== 'res') continue;
    const v = vert(p),
      [x, y] = to(mid(S.geo, p), 6);
    tags.area(`b${p.id}`, `ohm-t-body ${lie(p)}`, x, y, v ? thick : long, v ? long : thick, {
      label: `${nameOf(p)} の電圧と電流`,
      on: S.pick === p.id && !S.pins,
      go: () => act.resistor(p.id),
    });
  }
  if (!byId(S.pick)) return '';
  const [A, B, p] = probes(),
    [pa, pb] = [to(A), to(B)],
    o = p ? -side(p) * (slim ? 21 : 34) : 0,
    off = ([x, y]: Spot): Spot => (p && vert(p) ? [x + o, y] : [x, y + o]),
    [a, b] = [off(pa), off(pb)];
  for (const k of [0, 1] as const) {
    const q: Spot = S.hold?.k === k ? [S.hold.x, S.hold.y] : k ? b : a;
    tags.put(`pin${k}`, `ohm-t-pin ohm-t-pin${k}`, '<span></span>', ...q, {
      label: `電圧を測る${k ? '黒' : '赤'}の点。矢印キーで移動`,
      go: () => {},
    });
    tags.block(`pin${k}`, ...q, 9, 9);
  }
  if (!p) return `<path d="M${a}L${b}"/>`;
  const [cx, cy] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    dir = -side(p),
    [x, y]: Spot = vert(p) ? [cx + dir * (slim ? 38 : 66), cy] : [cx, cy + dir * (slim ? 25 : 36)],
    html = `${num(Math.abs(S.sol.v[p.a] - S.sol.v[p.b]))} V<em>${slim ? '' : arrow(p)}${amp(Math.abs(currentOf(p)))}</em>`;
  jobs.push(() => tags.fit('Volt', 'ohm-t-num ohm-t-meas', html, around(x, y, slim ? 40 : 60, slim ? 26 : 34), [W, H]));
  return `<path d="M${pa}L${a}L${b}L${pb}"/>`;
}
/** 電流則: 分岐点と、つながる線の電流。calm なら値を出さない */
function currentLabels({ tags, w: W, h: H, slim, unit, to }: Pane, act: Acts, jobs: Job[], calm: boolean): void {
  for (const n of NODES)
    if (degreeOf(n) > 2)
      tags.put(`n${n}`, 'ohm-t-node', '<span></span>', ...to(at(S.geo, n)), {
        label: `${['上', '中央', '下'][row(n)]}の行の${['左', '中央', '右'][col(n)]}の分岐点`,
        on: S.node === n,
        go: () => act.node(n),
      });
  if (calm || S.node < 0) return;
  const c = at(S.geo, S.node),
    [cx, cy] = to(c),
    live = ways(S.node).filter((w) => Math.abs(w.i) > SHOW),
    /* 流れの矢印をよける */
    fat =
      17 /
      Math.max(
        6,
        live.reduce((a, w) => a + Math.max(0, w.i), 0),
      );
  for (const w of live) {
    const l = Math.min(74, Math.hypot(w.path[1][0] - w.path[0][0], w.path[1][1] - w.path[0][1])) / 2,
      e = Math.abs(w.i) * fat + 3,
      q = to([c[0] + w.d[0] * l, c[1] + w.d[1] * l]);
    tags.block(`arm${w.d}`, ...q, (w.d[0] ? l : e) * unit, (w.d[0] ? e : l) * unit);
  }
  /* 分岐点から下へ部品が出ていれば、値を上に書く */
  const up = S.parts.some((p) => (p.a === S.node || p.b === S.node) && row(p.a) + row(p.b) > 2 * row(S.node)) ? -1 : 1,
    gaps = slim ? { h: [26, 38, 52], v: [38, 48, 60] } : { h: [38, 54, 72], v: [82, 96, 114] };
  for (const w of live) {
    const level = w.d[0] !== 0,
      l = Math.hypot(w.path[1][0] - w.path[0][0], w.path[1][1] - w.path[0][1]) * unit,
      cand: Spot[] = [];
    /* 線のすぐ横に置き、線に沿って少しずつずらす */
    for (const f of [0.62, 0.45, 0.8, 0.95, 1.15, 1.35, 1.6, 1.9])
      for (const e of [up, -up]) {
        const t = Math.max(slim ? 30 : 40, Math.min(l, slim ? 78 : 120) * f);
        for (const g of level ? gaps.h : gaps.v)
          cand.push(level ? [cx + w.d[0] * t, cy + e * g] : [cx - e * g, cy + w.d[1] * t]);
      }
    cand.push(...around(cx, cy, slim ? 44 : 60, slim ? 34 : 44));
    const mark = colored(live, w),
      word = slim && mark ? '' : w.i > 0 ? '入る' : '出る',
      i = Math.abs(w.i),
      html = `${mark ? `<i style="background:${hue(w.id)}"></i>` : ''}${word && `<em>${word}</em>`}${slim && i < 1000 ? num(i) : amp(i)}`;
    /* 線のどちら側でもよい */
    const near = [cand[0], cand[3]];
    jobs.push(() => tags.fit(`i${w.d}`, 'ohm-t-num', html, cand, [W, H], { near }));
  }
}
/** 電圧則: 閉回路のボタンと、見ている閉回路の部品ごとの電圧。calm なら出さない */
function voltageLabels({ tags, w: W, h: H, slim, to }: Pane, act: Acts, jobs: Job[], calm: boolean): void {
  if (calm) return;
  for (const [i, l] of S.rings.entries()) {
    const x = l.cells.reduce((q, [c]) => q + (c + 0.5) * S.geo.dx, 0) / l.cells.length,
      rows = l.steps.map((q) => row(q.from)),
      low = Math.max(...rows),
      /* 下の辺に部品があるときは、上の辺の近くに置く */
      raised = l.steps.some((q) => !vert(q.p) && row(q.from) === low && q.p.k !== 'wire'),
      [px, py] = to([x, (raised ? Math.min(...rows) : low) * S.geo.dy]),
      y = py + (raised ? (slim ? 38 : 46) : slim ? -22 : -46);
    /* スマートフォンでは、押せる範囲を導線から離れる側へ広げる */
    const out = slim ? (raised ? 'ohm-below' : 'ohm-above') : '';
    tags.put(`l${i}`, `ohm-t-loop ${out}`, `<span>${turnIcon(l)}1 周</span>`, px, y + (slim ? (raised ? 4 : -4) : 0), {
      label: `閉回路 ${i + 1} の電圧`,
      on: S.ring === i,
      go: () => act.loop(i),
    });
    tags.block(`l${i}`, px, y, slim ? 31 : 38, slim ? 16 : 19);
  }
  for (const q of S.rings[S.ring]?.steps ?? []) {
    if (q.p.k === 'wire') continue;
    const d = S.sol.v[q.to] - S.sol.v[q.from],
      o = -side(q.p),
      v = vert(q.p),
      [mx, my] = to(mid(S.geo, q.p), 6),
      [x, y]: Spot = v ? [mx + o * (slim ? 47 : 76), my] : [mx, my + o * (slim ? 33 : 46)],
      /* 端の列では、部品の値の下に置く */
      edge = v && (o < 0 || col(q.p.a) === 0),
      [ex, ey]: Spot = [mx - o * (slim ? 45 : 70), my + (slim ? 34 : 50)],
      cand: Spot[] = edge
        ? [[ex, ey], [ex, ey + BTN + 2], [ex, my - (slim ? 40 : 56)], ...around(x, y, 30, 24)]
        : around(x, y, slim ? 34 : 56, slim ? 24 : 34),
      way = Math.abs(d) < 5e-3 ? '' : d > 0 ? '▲' : '▼',
      html = `<b style="color:${hue(q.p.id)}">${way}${num(Math.abs(d))}${slim ? '' : ' V'}</b>`;
    jobs.push(() => tags.fit(`d${q.p.id}`, 'ohm-t-num', html, cand, [W, H]));
  }
}

/** 図の上のすべてを並べ直す */
export function label(pane: Pane, act: Acts): void {
  const { tags, slim, w, h, lines } = pane,
    now = visible(),
    jobs: Job[] = [];
  let g = '';
  tags.begin();
  cover(pane, now, S.law === 'kvl' && !S.build ? S.rings[S.ring] : undefined);
  /* 図の下端のメッセージ（style.css の .ohm-msg） */
  if (S.sol.hot.size && !S.build) tags.block('msg', w / 2, h - (slim ? 25 : 18), w / 2, slim ? 25 : 18);
  names(pane, now, act, jobs);
  if (S.build) editing(pane, now, act);
  else {
    /* スマートフォンで導線を見ている間は、法則の値をしまう。同じ値は法則の図にもある */
    const calm = slim && !!byId(S.spot);
    if (S.law === 'ohm') g = ohmLabels(pane, act, jobs);
    wires(pane, act, jobs);
    if (S.law === 'kcl') currentLabels(pane, act, jobs, calm);
    if (S.law === 'kvl') voltageLabels(pane, act, jobs, calm);
    /* 法則の値を先に置く。0 V が先だと、値の場所がなくなる回路がある */
    zeros(pane, jobs);
  }
  for (let k = 0; k < 3; k++) for (const f of jobs) f();
  if (!S.build) for (const k of slim ? ['i', 'd', 'V'] : ['i', 'd']) tags.yield(k);
  tags.end();
  tags.trim(S.hold ? `pin${S.hold.k}` : '');
  lines.innerHTML = g;
}
