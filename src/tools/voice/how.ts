/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG で、口の断面・声帯の音・響き・声の高さは、ページの計算と同じ関数で求める。
 * 線と塗りの class は style.css の vo-h-*、押すと動く部品は vo-k-*（動きも style.css）
 */
import type { HowStep } from '@lib/ui/how';
import { at } from './acoustic';
import { pulse } from './glottis';
import { facePath, type Head, headOf, type Pen, tonguePath, tractPath, type View, wayPath } from './head';
import { parse } from './kana';
import { Plan, type Pose, shapeOf } from './plan';
import { area } from './tract';
import { formOf, WHO } from './vowels';

const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (c: string, d: string, ex = ''): string => `<path class="${c}" d="${d}"${ex}/>`;
const text = (x: number, y: number, s: string, c = 'vo-h-tx', anchor = 'middle'): string =>
  `<text class="${c}" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${s}</text>`;
const svg = (label: string, s: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${s}</svg>`;
const line = (p: readonly (readonly [number, number])[]): string =>
  `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
/** 左から順に描く線（pathLength を 1 にそろえ、破線をずらして見せる） */
const draw = (c: string, d: string): string => path(`${c} vo-k-draw`, d, ' pathLength="1"');
/** 順に現れる部品の時刻（i 番目） */
const turn = (i: number, n: number): string => {
  const a = Math.round((60 * i) / n);
  return ` style="--how-e:linear(0,0 ${a}%,1 ${a + 5}%,1)"`;
};

/** 線を SVG の d にする */
class Svg implements Pen {
  d = '';
  constructor(private readonly v: View) {}
  private p(...a: number[]): string {
    return a.map((n, i) => f(i % 2 ? this.v.y - n * this.v.k : this.v.x + n * this.v.k)).join(' ');
  }
  moveTo(x: number, y: number): void {
    this.d += `M${this.p(x, y)}`;
  }
  lineTo(x: number, y: number): void {
    this.d += `L${this.p(x, y)}`;
  }
  bezierCurveTo(...a: [number, number, number, number, number, number]): void {
    this.d += `C${this.p(...a)}`;
  }
  closePath(): void {
    this.d += 'Z';
  }
}
let ids = 0;
/** 横顔の断面。図面の上下の端まで描く。nose は鼻への道の開き（0〜1）、from は動きの始まりの舌のずれ */
function face(h: Head, v: View, nose = 0, from = ''): string {
  const id = `vo-h-${ids++}`,
    g = (): Svg => new Svg(v),
    outer = facePath(h, g()).d,
    hole = tractPath(h, g()).d,
    p = (x: number, y: number): string => `${f(v.x + x * v.k)} ${f(v.y - y * v.k)}`;
  return `<clipPath id="${id}"><path d="${outer}"/></clipPath>${path('vo-h-body', outer)}<g clip-path="url(#${id})">${path(
    'vo-h-way',
    wayPath(g()).d,
    ` style="stroke-width:${f(0.78 * v.k)}"`,
  )}${path(
    'vo-h-flap',
    `M${p(2.3, 2.25)}Q${p(1.45, 1.95)} ${p(0.42 + 0.62 * nose, 0.72 - 0.62 * nose)}`,
    ` style="stroke-width:${f(0.62 * v.k)}"`,
  )}${path('vo-h-hole', hole)}${path(`vo-h-tongue${from && ' vo-k-tongue'}`, tonguePath(h, g()).d, from && ` style="${from}"`)}</g>${path('vo-h-gap', `M${p(...h.out[44])}L${p(...h.inn[44])}`)}`;
}
/** 話している途中の、子音がいちばん深い時刻の口 */
function mouth(kana: string): { h: Head; p: Pose } {
  const { len, f0, rd } = WHO.m,
    plan = new Plan(parse(kana).list, { len, f0, rd, rate: 1 }),
    deep = (p: Pose): number => Math.max(0, ...p.nar.map((n) => n.m)) + p.nose / 9;
  let p = plan.pose(plan.at[0]);
  for (let s = plan.at[0]; s < plan.at[1]; s += 0.004) {
    const q = plan.pose(s);
    if (deep(q) > deep(p)) p = q;
  }
  const { a, form } = shapeOf(p, len);
  return {
    h: headOf(
      { ...form, len },
      Float64Array.from(a, (x) => Math.sqrt((4 * x) / Math.PI)),
    ),
    p,
  };
}

/* 1: 声帯が開いたり閉じたりして、息の流れを区切る */
const P = pulse(WHO.m.rd),
  CYCLE = 44;
const folds = (x: number, open: boolean): string => {
  const g = open ? 3.4 : 0.4;
  return `${path('vo-h-fold', `M${f(x - g - 6)} 16h6v7h-6zM${f(x + g)} 16h6v7h-6z`)}${open ? path('vo-h-air', `M${f(x)} 31V8m-3 4l3 -4l3 4`) : ''}`;
};
const flow = Array.from({ length: 281 }, (_, i): [number, number] => {
  const u = i / 280;
  return [12 + 140 * u, 74 - 26 * P.u((140 * u) / CYCLE)];
});
const source = svg(
  '声帯が開閉を繰り返し、息の流れが山の形に区切られる様子',
  [0, 1, 2]
    .flatMap((n) => [[12 + CYCLE * (n + P.tp), 1], ...(n < 3 ? [[12 + CYCLE * (n + 0.97), 0]] : [])])
    .map(([x, o], i) => `<g class="vo-k-in"${turn(i, 6)}>${folds(x, !!o)}</g>`)
    .join('') +
    path('vo-h-ax', 'M12 74.5H152') +
    draw('vo-h-flow', line(flow)) +
    text(0, 22.8, '声帯', 'vo-h-tx', 'start') +
    text(12, 83.5, '息の流れ', 'vo-h-tx', 'start') +
    text(152, 83.5, '時間 →', 'vo-h-tx', 'end'),
);

/* 2: 声帯の音の高さごとの強さと、「あ」の口で響いたあとの強さ */
const A = { a: area({ ...formOf('a'), len: WHO.m.len }), len: WHO.m.len },
  db = (v: number): number => 20 * Math.log10(v),
  gain = (hz: number): number => db(Math.hypot(...at(A, hz).h)),
  /** 声帯の音は、高い成分ほど弱い（1 オクターブで 6 dB。口から出るときに強まる分を引いた値） */
  tilt = (hz: number): number => -6 * Math.log2(hz / 125),
  high = (d: number): number => Math.max(3, 41 + d * 1.15),
  X = (hz: number): number => 8 + (146 * hz) / 3300;
const bars = Array.from({ length: 26 }, (_, i) => {
  const hz = 125 * (i + 1),
    y = high(tilt(hz) + gain(hz)),
    s = high(tilt(hz)) / y;
  return path('vo-h-bar vo-k-bar', `M${f(X(hz) - 1.7)} 72v${f(-y)}h3.4v${f(y)}z`, ` style="--s:${s.toFixed(2)}"`);
}).join('');
const ring = svg(
  '声帯の音の成分のうち、管の共鳴周波数の近くだけが強くなる様子',
  bars +
    path(
      'vo-h-env',
      line(
        Array.from({ length: 120 }, (_, i): [number, number] => {
          const hz = 125 + (i / 119) * 3125;
          return [X(hz), 72 - high(tilt(hz) + gain(hz)) - 2.5];
        }),
      ),
    ) +
    path('vo-h-ax', 'M8 72.5H154') +
    text(8, 82.5, '低い', 'vo-h-tx', 'start') +
    text(154, 82.5, '高い', 'vo-h-tx', 'end'),
);

/* 3: 「あ」と「い」の口 */
/** 2 つの口を左右に並べる。右の図は、左の図にかからない所だけを見せる */
const pair = (a: (v: View) => string, b: (v: View) => string): string => {
  const id = `vo-h-${ids++}`;
  return `${a({ k: 6.6, x: 2, y: 38 })}<clipPath id="${id}"><path d="M80 -30H190V120H80Z"/></clipPath><g clip-path="url(#${id})">${path('vo-h-side', 'M80 -30H190V120H80Z')}${b({ k: 6.6, x: 87, y: 38 })}${path('vo-h-ax', 'M80 -30V120')}</g>`;
};
const still = (v: string): Head => headOf({ ...formOf(v), len: WHO.m.len });
const vowels = svg(
  '「あ」は舌が低く口が大きく開き、「い」は舌が前で高く上がる様子',
  pair(
    (v) => face(still('a'), v, 0, '--y:-7px'),
    (v) => face(still('i'), v, 0, '--y:9px'),
  ) +
    text(68, 80, 'あ', 'vo-h-ka') +
    text(149, 80, 'い', 'vo-h-ka'),
);

/* 4: 「た」は舌の先で閉じ、「さ」はすき間に息を通す */
const ta = mouth('た').h,
  sa = mouth('さ').h;
const streak = (v: View, y0: number): string =>
  [0, 1, 2]
    .map((i) =>
      path(
        'vo-h-wind vo-k-wind',
        `M${f(v.x + 7.1 * v.k)} ${f(v.y - (y0 + 0.12 * (i - 1)) * v.k)}q${f(1.4 * v.k)} ${f((i - 1) * 2)} ${f(3.4 * v.k)} ${f((i - 1) * 6)}`,
        ' pathLength="1"',
      ),
    )
    .join('');
const cons = svg(
  '「た」は舌の先で道を閉じ、「さ」は細いすき間から息が出る様子',
  pair(
    (v) => face(ta, v, 0, '--y:6px'),
    (v) => face(sa, v, 0, '--y:6px') + streak(v, (sa.out[44][1] + sa.inn[44][1]) / 2),
  ) +
    text(68, 80, 'た', 'vo-h-ka') +
    text(149, 80, 'さ', 'vo-h-ka'),
);

/* 5: 「ま」は唇を閉じ、軟口蓋を下げて鼻から出す */
const ma = mouth('ま'),
  VN: View = { k: 7.6, x: 34, y: 46 };
const nose = svg(
  '唇を閉じて軟口蓋を下げ、鼻の穴から音が出る様子',
  face(ma.h, VN, 1) +
    [7, 13, 19, 25]
      .map((r, i) => {
        const x = VN.x + 8.85 * VN.k,
          y = VN.y - 1.95 * VN.k,
          at = (a: number): string => `${f(x + r * Math.cos(a))} ${f(y + r * Math.sin(a))}`;
        return path('vo-h-wave vo-k-in', `M${at(0.35)}A${r} ${r} 0 0 1 ${at(1.75)}`, turn(i + 1, 5));
      })
      .join('') +
    text(134, 22, '鼻の穴から') +
    text(28, 16, '軟口蓋') +
    path('vo-h-ax', `M30 19L${f(VN.x + 0.9 * VN.k)} ${f(VN.y - 0.9 * VN.k)}`),
);

/* 6: 「雨」は 1 拍目が高く、「飴」は 2 拍目が高い */
const tone = (high1: string, x0: number, name: string): string => {
  const { len, f0, rd } = WHO.m,
    p = new Plan(parse('あめ', high1).list, { len, f0, rd, rate: 1 }),
    a = p.at[0] + 0.02,
    b = p.at[2],
    y = (s: number): number => 32 - 46 * Math.log2(p.pose(s).f0 / f0),
    mid = (i: number): number => (p.at[i] + p.at[i + 1]) / 2,
    x = (s: number): number => x0 + 4 + (56 * (s - a)) / (b - a);
  return (
    draw(
      'vo-h-tone',
      line(
        Array.from({ length: 40 }, (_, i): [number, number] => [x(a + ((b - a) * i) / 39), y(a + ((b - a) * i) / 39)]),
      ),
    ) +
    text(x(mid(0)), 63, 'あ', 'vo-h-ka') +
    text(x(mid(1)), 63, 'め', 'vo-h-ka') +
    text(x0 + 32, 80, name)
  );
};
const pitch = svg(
  '「雨」は声の高さが下がり、「飴」は上がる様子',
  tone('10', 6, '雨') + tone('01', 90, '飴') + path('vo-h-ax', 'M80 12V74'),
);

export const STEPS: readonly HowStep[] = [
  {
    h: '声帯が息を区切る',
    fig: source,
    p: '声帯が 1 秒に 100 回以上も開閉して息を区切り、声のもとになる音を作ります。',
    anim: 4,
  },
  {
    h: 'のどと口で響く',
    fig: ring,
    p: 'のどから唇までは 1 本の管で、管の形で決まる高さの音だけが強く響きます。',
    anim: 4,
  },
  {
    h: '舌と唇で母音を変える',
    fig: vowels,
    p: '舌と唇を動かすと管の中で強く響く音の高さが変わり、「あ」や「い」に聞こえます。',
    anim: 4,
  },
  {
    h: '道を狭めて子音を作る',
    fig: cons,
    p: '息の道を閉じてから開くか、細いすき間に息を通すと子音になります。',
    anim: 4,
  },
  {
    h: '鼻からも音を出す',
    fig: nose,
    p: '口を閉じて軟口蓋を下げると音が鼻へ抜け、「ま」や「な」の子音になります。',
    anim: 4,
  },
  {
    h: '声の高さで言葉を分ける',
    fig: pitch,
    p: '声帯が速く開閉するほど声は高くなります。高低の並びで「雨」と「飴」を言い分けます。',
    anim: 4,
  },
];
