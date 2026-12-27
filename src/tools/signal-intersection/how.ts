/**
 * 「しくみ」の工程。図は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .sig-how にある:
 * sig-rd 車道、sig-mk 路面の白線、sig-c1・sig-c2 車、sig-hg・sig-hy・sig-hr 信号の青・黄・赤、sig-hx 消えた灯、
 * sig-gp 全部を止める間、sig-ax・sig-cv グラフの軸・曲線、sig-pt 点、sig-tx 文字。
 * 押すと動く部品には sig-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (p: readonly XY[]): string => `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="sig-tx" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const group = (c: string, s: string): string => `<g class="${c}">${s}</g>`;

/* 交差点。中心 C、車道の幅の半分 HALF、車線の中心 LANE */
const C: XY = [80, 43],
  HALF = 14,
  LANE = 7;
/** 車。向き deg は画面の時計回りで、0 が右 */
const car = (cls: string, x: number, y: number, deg: number): string =>
  `<rect class="${cls}" x="-8" y="-3.8" width="16" height="7.6" rx="2.2" transform="translate(${f(x)} ${f(y)}) rotate(${deg})"/>`;
const GROUND =
  path('sig-rd', `M0 ${C[1] - HALF}H160V${C[1] + HALF}H0ZM${C[0] - HALF} 0H${C[0] + HALF}V86H${C[0] - HALF}Z`) +
  path('sig-mk', `M0 43H61M99 43H160M80 0V24M80 62V86`);

/** 停止線。左側通行で、左から・下から・右から・上からの順 */
const STOPS = ['M62 30V42', 'M67 61H79', 'M98 44V56', 'M81 25H93'];

/* 1: 横の車が通ってから、縦の車が通る。止まった絵は縦が青 */
function turns(): string {
  const [w, s, e, n] = STOPS,
    side = w + e,
    up = s + n;
  return (
    GROUND +
    path('sig-hr', side) +
    path('sig-hg', up) +
    group('sig-k-was', path('sig-hg', side) + path('sig-hr', up)) +
    group('sig-k-side', car('sig-c1', 138, C[1] - LANE, 0)) +
    group('sig-k-side2', car('sig-c1', 22, C[1] + LANE, 180)) +
    group('sig-k-up', car('sig-c2', C[0] - LANE, 34, 270)) +
    group('sig-k-up', car('sig-c2', C[0] + LANE, 52, 90))
  );
}

/* 2: 東西の青が終わってから、南北の青が始まるまで。黄と全方向の赤の間を塗る */
function gap(): string {
  const X = (t: number): number => 34 + t * 2,
    bar = (cls: string, t0: number, t1: number, y: number): string => path(cls, `M${X(t0)} ${y}H${X(t1)}`);
  return (
    path('sig-gp', `M${X(26)} 12H${X(37)}V62H${X(26)}Z`) +
    text(28, 28.4, '東西', 'end') +
    text(28, 51.4, '南北', 'end') +
    bar('sig-bg', 0, 26, 25) +
    bar('sig-by', 26, 31, 25) +
    bar('sig-br', 31, 60, 25) +
    bar('sig-br', 0, 37, 48) +
    bar('sig-bg', 37, 60, 48) +
    text(X(31.5), 78, '残った車が出る時間') +
    group('sig-k-now', path('sig-ln', `M${X(37)} 9V65`))
  );
}

/* 3: 右折車が、対向車の通る間は中央で待ち、右折矢印で曲がる。静止画は曲がり終えた場面 */
const R = 22;
function rightTurn(): string {
  const x = C[0] - LANE,
    y = C[1] - LANE + R,
    lamp = (cls: string, i: number): string => `<circle class="${cls}" cx="${14 + i * 12}" cy="12" r="4.4"/>`,
    head = (on: number): string =>
      ['sig-hg', 'sig-hy', 'sig-hr'].map((c, i) => lamp(i === on ? c : 'sig-hx', i)).join(''),
    arrow = 'M32 25.4H38V22.4L43.4 27L38 31.6V28.6H32Z';
  return (
    GROUND +
    path('sig-mk sig-da', `M${x - 5.4} 65V50M${x + 5.4} 65V50`) +
    path('sig-mk', `M${x - 5.4} 49H${x + 5.4}`) +
    path('sig-ca', 'M6 6.5H46V17.5H6ZM30.5 17.5H46V34H30.5Z') +
    head(2) +
    path('sig-hg', arrow) +
    group('sig-k-lamp', path('sig-ca', 'M6 6.5H46V17.5H6ZM30.5 17.5H46V34H30.5Z') + head(0) + path('sig-hx', arrow)) +
    group('sig-k-on1', car('sig-c1', C[0] + LANE, 78, 90)) +
    group('sig-k-turn', group('sig-k-in', car('sig-c2', x + R, y - R, 0)))
  );
}

/* 4: 1 周の長さと、車の待ち時間の平均。通れる台数の 0.28 倍の車が、2 つの向きから来るときの値 */
const Y = 0.28,
  LOST = 8,
  FLOW = 0.139;
function delay(c: number): number {
  const g = (c - LOST) / 2 / c,
    x = Y / g;
  return (c * (1 - g) ** 2) / (2 * (1 - Y)) + x ** 2 / (2 * FLOW * (1 - x));
}
function cycle(): string {
  const X0 = 24,
    Y0 = 70,
    X = (c: number): number => X0 + (c - 14) * 1.03,
    at = (c: number): XY => [X(c), Y0 - delay(c) * 1.55],
    curve = Array.from({ length: 235 }, (_, i) => 21.5 + i * 0.5).filter((c) => delay(c) < 37),
    [px, py] = at(38);
  return (
    path('sig-cv', line(curve.map(at))) +
    path('sig-ax', `M${X0} 8V${Y0}H152`) +
    text(88, 81.5, '1 周の長さ') +
    `<text class="sig-tx" x="14" y="40" text-anchor="middle" transform="rotate(-90 14 40)">待ち時間</text>` +
    text(41, 17, '切り替えが多い', 'start') +
    text(150, 60, '赤が長い', 'end') +
    group('sig-k-dot', `<circle class="sig-pt" cx="${f(px)}" cy="${f(py)}" r="4"/>`)
  );
}

const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '時間を分けて交代',
    fig: svg(turns()),
    p: '信号は向きごとに順番に青になり、交わる向きの車が同時に進まないようにします。',
    anim: 4,
  },
  {
    h: '切り替え中の赤',
    fig: svg(gap()),
    p: '青が終わると黄と全方向の赤を挟み、交差点に残った車が出るのを待ちます。',
    anim: 4,
  },
  {
    h: '右折の待ち方',
    fig: svg(rightTurn()),
    p: '右折車は交差点の中央で対向車を待ち、右折矢印が出ると続けて曲がります。',
    anim: 5,
  },
  {
    h: '1 周の長さ',
    fig: svg(cycle()),
    p: '1 周が短いと切り替えに時間を取られ、長いと赤で待つ時間が増えます。',
    anim: 4,
  },
];
