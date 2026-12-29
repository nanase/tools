/**
 * 「しくみ」パネルの工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .pen-how にある。
 * 押すと動く部品には pen-k-* を付ける。keyframes は始まりの姿しか持たないので、途中の動きは進み方（linear()）で作る
 */
import type { HowStep } from '@lib/ui/how';
import { Cam, CLAW, OUT, rib, teeth } from './cam';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 100) / 100);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const shape = (ps: readonly XY[]): string => `${line(ps)}Z`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const disc = (cls: string, [x, y]: XY, r: number, more = ''): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="pen-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
/** 筆で引くように現れる線 */
const drawn = (cls: string, d: string): string => path(`${cls} pen-k-draw`, d, ' pathLength="1"');
/** (x, y) だけずれた所から、止まった絵の位置へ動く部品 */
const slide = (x: number, y: number, body: string): string =>
  `<g class="pen-k-move" style="--pen-x:${f(x)}px;--pen-y:${f(y)}px">${body}</g>`;
/** 中心 o のまわりに deg だけ戻した向きから回る部品 */
const turn = (o: XY, deg: number, body: string): string =>
  `<g class="pen-k-turn" style="--pen-a:${f(deg)}deg;transform-origin:${f(o[0])}px ${f(o[1])}px">${body}</g>`;
/** 中心 o のまわりに、k 倍の大きさから変わる部品 */
const grow = (o: XY, k: number, body: string): string =>
  `<g class="pen-k-grow" style="--pen-s:${k};transform-origin:${f(o[0])}px ${f(o[1])}px">${body}</g>`;
const paper = (y: number, x0 = 4, x1 = 146): string =>
  `<rect class="pen-pp" x="${x0}" y="${y}" width="${x1 - x0}" height="${84 - y - 3}"/>`;

/* ---------- 縦に切ったチップ ---------- */

/** チップの壁と、中のインクの輪郭（横、軸に沿う位置）。ボールの半径を 1 とし、右半分だけを書く */
const WALL: readonly XY[] = [
  [0.985, -0.27],
  [1.045, -0.1],
  [1.045, 0.62],
  [0.62, 0.98],
  [0.4, 1.12],
  [0.4, 2.1],
  [1.35, 2.9],
];
const OUTER: readonly XY[] = [
  [2.6, 5.4],
  [1.075, -0.27],
];
interface Tip {
  /** ボールの中心と半径 */
  o: XY;
  r: number;
  /** 紙となす角 [°]。負なら上向きのペン */
  tilt: number;
  /** 軸の長さ（半径を 1 とする） */
  long: number;
}
/** 横 b、軸に沿う位置 s の点 */
const at = ({ o, r, tilt }: Tip, b: number, s: number): XY => {
  const a = (tilt * Math.PI) / 180;
  return [o[0] + r * (s * Math.cos(a) + b * Math.sin(a)), o[1] - r * (s * Math.sin(a) - b * Math.cos(a))];
};
const inside = (t: Tip): string => {
  const half: XY[] = [...WALL, [1.35, t.long]];
  return shape([...half.map(([b, s]) => at(t, b, s)), ...half.reverse().map(([b, s]) => at(t, -b, s))]);
};
const walls = (t: Tip): string =>
  [1, -1]
    .map((k) => {
      const w = 1.075 + ((2.6 - 1.075) * (t.long + 0.27)) / 5.67;
      return path(
        'pen-mt',
        shape([...WALL, [1.35, t.long] as XY, [w, t.long] as XY, OUTER[1]].map(([b, s]) => at(t, k * b, s))),
      );
    })
    .join('');
/** 向きの分かる目印を付けたボール */
const ball = (t: Tip): string =>
  disc('pen-ball', t.o, t.r) +
  [0, 120, 240]
    .map((d) => {
      const a = (d * Math.PI) / 180,
        q = (r: number, da: number): XY => [t.o[0] + r * t.r * Math.cos(a + da), t.o[1] + r * t.r * Math.sin(a + da)];
      return path('pen-mk', line([q(0.45, 0), q(0.8, 0)]));
    })
    .join('');

/* 1: ボールが転がり、後ろに線が残る */
const RUN = 62;
const rolling = (() => {
  const t: Tip = { o: [104, 53], r: 15, tilt: 66, long: 3.4 };
  return (
    paper(68) +
    drawn(
      'pen-line',
      line([
        [t.o[0] - RUN, 67.4],
        [t.o[0], 67.4],
      ]),
    ) +
    slide(
      -RUN,
      0,
      path('pen-ink', inside(t)) +
        walls(t) +
        turn(t.o, (-RUN / t.r) * (180 / Math.PI), ball(t)) +
        disc('pen-film', t.o, t.r),
    )
  );
})();

/* 2: インクが自分の重みで下がる */
const feeding = (() => {
  const t: Tip = { o: [75, 64], r: 9, tilt: 90, long: 7.2 },
    drops: XY[] = [
      [71, 34],
      [79, 38],
      [75, 42],
      [76, 50],
      [74, 30],
    ];
  return (
    paper(73) +
    drawn(
      'pen-line',
      line([
        [14, 72.4],
        [75, 72.4],
      ]),
    ) +
    `<clipPath id="pen-h2"><path d="${inside(t)}"/></clipPath>` +
    path('pen-air', inside(t)) +
    `<g clip-path="url(#pen-h2)">${slide(0, -16, '<rect class="pen-ink" x="50" y="22" width="50" height="60"/>')}${slide(0, -9, drops.map((p) => disc('pen-dot', p, 1.2)).join(''))}</g>` +
    walls(t) +
    turn(t.o, (-61 / t.r) * (180 / Math.PI), ball(t)) +
    path('pen-ar', 'M116 24V44M116 50l-4-7h8z') +
    text(121, 40, '重み', 'pen-st')
  );
})();

/* 3: 油性は紙の表面に残り、水性は繊維の間へ広がる */
const fibre = (x: number): string =>
  Array.from({ length: 5 }, (_, i) => path('pen-fb', `M${x - 28} ${46 + i * 8}q14 ${i % 2 ? 6 : -6} 28 0t28 0`)).join(
    '',
  );
const soaking =
  paper(42, 6, 70) +
  paper(42, 80, 144) +
  fibre(38) +
  fibre(112) +
  grow([38, 42], 0.88, path('pen-ink', 'M24 43C26 33 50 33 52 43C48 47 28 47 24 43Z')) +
  grow([112, 42], 0.45, path('pen-ink pen-wet', 'M90 41C96 38 128 38 134 41C134 50 126 62 112 62C98 62 90 50 90 41Z')) +
  text(38, 20, '油性') +
  text(112, 20, '水性');

/* 4: 網目がほどけ、紙の上で戻る */
const NODES: readonly XY[] = [
  [-13, -11],
  [1, -14],
  [13, -8],
  [-15, 3],
  [-3, -2],
  [9, 4],
  [-9, 13],
  [4, 14],
  [15, 13],
];
const LINKS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 2],
  [0, 3],
  [0, 4],
  [1, 4],
  [2, 5],
  [4, 5],
  [3, 4],
  [3, 6],
  [4, 6],
  [4, 7],
  [5, 7],
  [5, 8],
  [6, 7],
  [7, 8],
];
const mesh = (x: number, cls = ''): string =>
  path(
    `pen-net${cls}`,
    LINKS.map(([a, b]) => line([a, b].map((i): XY => [x + NODES[i][0], 40 + NODES[i][1]]))).join(''),
  ) + NODES.map(([a, b]) => disc('pen-dot', [x + a, 40 + b], 1.7)).join('');
const gel =
  [26, 75, 124].map((x) => `<rect class="pen-ink" x="${x - 21}" y="19" width="42" height="42" rx="4"/>`).join('') +
  mesh(26) +
  NODES.map(([a, b], i) =>
    slide(-(i % 3) * 3 - 5, ((i * 5) % 7) - 3, disc('pen-dot', [75 + a * 1.1 + (i % 2) * 3, 40 + b * 1.05], 1.7)),
  ).join('') +
  mesh(124, ' pen-k-fade') +
  path('pen-ar', 'M49 40h2M54 40l-4-3v6zM98 40h2M103 40l-4-3v6z') +
  text(26, 13, '止まる') +
  text(75, 13, '回る') +
  text(124, 13, '紙の上') +
  text(75, 74, '粘度が低い');

/* 5: 寝かせると、チップの縁が紙に当たる */
const leaning = (() => {
  const ok: Tip = { o: [34, 57], r: 11, tilt: 75, long: 3.8 },
    low: Tip = { o: [96, 57], r: 11, tilt: 30, long: 3.8 },
    pen = (t: Tip): string => path('pen-ink', inside(t)) + walls(t);
  return (
    paper(68) +
    pen(ok) +
    disc('pen-ball', ok.o, ok.r) +
    turn(low.o, -45, pen(low)) +
    disc('pen-ball', low.o, low.r) +
    `<circle class="pen-warm pen-k-fade" cx="${f(at(low, 1.03, -0.27)[0])}" cy="67" r="6"/>` +
    text(60, 78, '75°') +
    text(134, 78, '30°')
  );
})();

/* 6: 上向きでは、すき間から空気が入ってインクが下がる */
const upward = (() => {
  const t: Tip = { o: [75, 27], r: 10, tilt: -90, long: 5.6 },
    holes: XY[] = [
      [70, 45],
      [79, 50],
      [73, 56],
      [66, 40],
    ];
  return (
    '<rect class="pen-pp" x="4" y="3" width="142" height="14"/>' +
    `<clipPath id="pen-h6"><path d="${inside(t)}"/></clipPath>` +
    path('pen-air', inside(t)) +
    `<g clip-path="url(#pen-h6)">${slide(0, -40, '<rect class="pen-ink" x="40" y="62" width="70" height="60"/>')}${holes
      .map((p, i) => slide(i % 2 ? 10 : -6, -22, disc('pen-bub', p, 2.4 - (i % 2) * 0.6)))
      .join('')}</g>` +
    walls(t) +
    disc('pen-ball', t.o, t.r) +
    text(121, 32, '空気', 'pen-st') +
    path('pen-ar', 'M117 29H98M90 29l8-4v8z') +
    path('pen-ar', 'M126 50V68M126 75l-4-8h8z') +
    text(131, 66, '重力', 'pen-st')
  );
})();

/* ---------- カムの展開図 ---------- */

/** 1° と 1 mm の長さ */
const KX = 0.62,
  KY = 4.4;
/** 動きに使う割合 [%]。残りは止まった絵で見せる */
const DONE = 70;
/** 時刻ごとのずれから、部品の動きを作る。axis の向きへ、最後が 0 になるずれだけ動く */
function follow(axis: 'x' | 'y', by: readonly number[], body: string): string {
  const top = by.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
  if (Math.abs(top) < 0.01) return body;
  const e = by.map((v, i) => `${f(1 - v / top)} ${f((i / (by.length - 1)) * DONE)}%`).join(',');
  return `<g class="pen-k-move" style="--pen-${axis}:${f(top)}px;--how-e:linear(${e},1)">${body}</g>`;
}
interface Shot {
  th: number;
  u: number;
  p: number;
}
/** 実際のカムの計算を動かし、位置を n 回記録する。press は初めの何秒押すか */
function record(cam: Cam, press: number, long: number, n = 44): Shot[] {
  const out: Shot[] = [];
  let t = 0;
  if (press > 0) cam.press();
  for (let i = 0; i <= n; i++) {
    out.push({ th: cam.th, u: cam.u, p: cam.p });
    for (let j = 0; j < 4; j++) {
      cam.step(long / n / 4);
      t += long / n / 4;
      if (cam.held && t >= press) cam.release();
    }
  }
  return out;
}
/** 展開図。x は中央の位置、half は横幅の半分、mid は中央の角度、u0 は中央の高さの位置 */
function unrolled(x: number, half: number, mid: number, shots: readonly Shot[], id: string): string {
  const end = shots[shots.length - 1],
    X = (a: number): number => x + (a - mid) * KX,
    Y = (u: number): number => 50 - (u - 1.2) * KY,
    a0 = mid - half / KX,
    a1 = mid + half / KX,
    edge = (g: (a: number) => number): string => {
      const pts: XY[] = [[X(a0), -40]];
      for (let a = a0; a <= a1; a += 1) pts.push([X(a), Y(g(a))]);
      return shape([...pts, [X(a1), -40]]);
    },
    by = (g: (s: Shot) => number): number[] => shots.map((s) => g(s) - g(end)),
    claws = [-240, -120, 0, 120, 240]
      .map((d) => {
        const a = end.th + d;
        return path(
          d ? 'pen-cl' : 'pen-cl pen-on',
          shape([
            [X(a - CLAW), Y(end.u - 3.4)],
            [X(a - CLAW), Y(end.u - (CLAW / 60) * OUT)],
            [X(a), Y(end.u)],
            [X(a), Y(end.u - 3.4)],
          ]),
        );
      })
      .join('');
  return (
    `<clipPath id="${id}"><rect x="${x - half}" y="4" width="${2 * half}" height="76" rx="3"/></clipPath><g clip-path="url(#${id})">` +
    `<rect class="pen-air" x="${x - half}" y="4" width="${2 * half}" height="76"/>` +
    path('pen-rib', edge(rib)) +
    follow(
      'y',
      by((s) => -s.u * KY),
      `<rect class="pen-ro" x="${x - half - 4}" y="${f(Y(end.u - 3.4))}" width="${2 * half + 8}" height="80"/>${follow(
        'x',
        by((s) => s.th * KX),
        claws,
      )}`,
    ) +
    follow(
      'y',
      by((s) => -s.p * KY),
      path(
        'pen-rod',
        edge((a) => end.p + teeth(a)),
      ),
    ) +
    '</g>'
  );
}
/** 突起に掛かるまでの 1 回分 */
const once = (): Shot[] => record(new Cam(), 0.14, 0.36);
/** 押し切った所から手を離した後だけ。knocks は、その前にノックした回数 */
function letGo(knocks: number): Shot[] {
  const cam = new Cam();
  for (let i = 0; i < knocks; i++) record(cam, 0.14, 0.5);
  cam.press();
  for (let i = 0; i < 120; i++) cam.step(1 / 240);
  cam.release();
  return record(cam, 0, 0.2);
}
const ratchet =
  unrolled(75, 71, 38, once(), 'pen-h7') +
  text(110, 15, 'ノック棒') +
  text(26, 74, '回転子', 'pen-dk') +
  /* 1 回で進む角度 */
  path('pen-go', `M${f(75 - 46 * KX)} 77H${f(75 + 14 * KX - 4)}M${f(75 + 14 * KX)} 77l-6-3.5v7z`) +
  text(75 - 16 * KX, 72, '60°', 'pen-dk');
const stops =
  unrolled(39, 34, 56, letGo(0), 'pen-h8') +
  unrolled(111, 34, 116, letGo(1), 'pen-h9') +
  text(39, 15, '出たまま') +
  text(111, 15, '戻る');

export const HOW: readonly HowStep[] = [
  {
    h: 'ボールの回転',
    fig: svg(rolling),
    p: '線を書くとボールが紙の上で回り、上側に付いたインクが紙へ移ります。',
    anim: 3.5,
  },
  {
    h: 'インクの補給',
    fig: svg(feeding),
    p: 'インクは自身の重みで下がり、使った分だけボールへ届きます。',
    anim: 4,
  },
  {
    h: '油性と水性',
    fig: svg(soaking),
    p: '油性は粘度が高くにじみにくいインクで、水性は軽い筆圧でも書けます。',
    anim: 4,
  },
  {
    h: 'ゲル',
    fig: svg(gel),
    p: 'ゲルはボールが回ると水のようになり、紙の上では粘度が戻ります。',
    anim: 4,
  },
  {
    h: 'ペンの傾き',
    fig: svg(leaning),
    p: '寝かせすぎるとチップの縁が紙に当たるので、60〜90° が適しています。',
    anim: 4,
  },
  {
    h: '上向きの筆記',
    fig: svg(upward),
    p: 'ペン先を上へ向けるとインクが戻り、ボールのすき間から空気が入ります。',
    anim: 4,
  },
  {
    h: 'ノック棒と回転子',
    fig: svg(ratchet),
    p: 'ノック棒を押して離すたびに、回転子が斜面を滑って 60° 回ります。',
    anim: 5,
  },
  {
    h: '2 つの位置',
    fig: svg(stops),
    p: '回転子の爪が突起に掛かると先端が出たまま止まり、溝に入ると戻ります。',
    anim: 4,
  },
];
