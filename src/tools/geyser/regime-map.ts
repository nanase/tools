/** 熱と水の地図。温泉の種類を色で塗り分け、間欠泉の所は間隔の長さで色を変える。点をドラッグか矢印キーで動かす */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';
import { gapWords, KIND_WORDS } from './cases';
import { USUAL } from './model';
import { HEAT, INFLOW, KINDS, type Kind } from './range';
import { regimeAt, smoothGap } from './regimes';

type RGB = readonly [number, number, number];
/** 間欠泉の色。間隔の短い順 */
const RAMP: readonly RGB[] = [
  [244, 196, 92],
  [226, 140, 74],
  [170, 86, 84],
  [96, 58, 92],
];
const FLAT: Readonly<Record<Exclude<Kind, 'geyser'>, RGB>> = {
  pool: [62, 140, 166],
  steam: [150, 160, 170],
  spouter: [104, 158, 142],
};
const BORDER: RGB = [250, 248, 240];
/** 色の両端にする間隔 [分] */
const SHORT = 40,
  LONG = 900;
/** 図に重ねる文字の縁 */
const EDGE = 'rgb(20 24 28/.6)';
/** 塗り分けの絵の 1 辺 [px] */
const N = 240;
/** 間隔を書く場所: [間隔 分, 熱の割合] */
const GAPS = [
  [60, 0.86],
  [90, 0.72],
  [150, 0.5],
  [300, 0.36],
  [600, 0.2],
] as const;
/** 名前の文字の大きさ */
const NAME_PX: Readonly<Record<Kind, number>> = { pool: 14, geyser: 17, steam: 14, spouter: 12 };
/** 「噴き続ける泉」の名前の場所 */
const SPOUTER_AT = { u: INFLOW.share(0.52), v: HEAT.share(0.66e6) };
/** 矢印キー 1 回で変える割合 */
const STEP = 1.12;

function ramp(gap: number): RGB {
  const x = 3 * clamp(Math.log(gap / SHORT) / Math.log(LONG / SHORT), 0, 1),
    i = Math.min(2, Math.floor(x));
  return RAMP[i].map((v, k) => v + (RAMP[i + 1][k] - v) * (x - i)) as unknown as RGB;
}

function paint(): HTMLCanvasElement {
  const cv = document.createElement('canvas'),
    kinds: Kind[] = [];
  cv.width = cv.height = N;
  const c = cv.getContext('2d');
  if (!c) return cv;
  const d = c.createImageData(N, N),
    u = (x: number): number => x / (N - 1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) kinds.push(regimeAt(u(x), 1 - u(y)).kind);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const kind = kinds[y * N + x],
        border = kinds[Math.min(N - 1, y + 1) * N + x] !== kind || kinds[y * N + Math.min(N - 1, x + 1)] !== kind,
        color = border ? BORDER : kind === 'geyser' ? ramp(smoothGap(u(x), 1 - u(y))) : FLAT[kind];
      d.data.set([...color, 255], (y * N + x) * 4);
    }
  c.putImageData(d, 0, 0);
  return cv;
}

/** それぞれの種類の広がりの中心と広さ（調べた点の数） */
function centers(): Map<Kind, { u: number; v: number; size: number }> {
  const sum = new Map(KINDS.map((k) => [k, { u: 0, v: 0, size: 0 }]));
  for (let i = 0; i < 40; i++)
    for (let j = 0; j < 40; j++) {
      const m = sum.get(regimeAt(i / 39, j / 39).kind);
      if (!m) continue;
      m.u += i / 39;
      m.v += j / 39;
      m.size++;
    }
  for (const m of sum.values()) {
    m.u /= m.size || 1;
    m.v /= m.size || 1;
  }
  /* 細長く曲がった広がりなので、中心では境目に重なる */
  const spouter = sum.get('spouter');
  if (spouter) Object.assign(spouter, SPOUTER_AT);
  return sum;
}
/** 間隔を書く横の位置（水の割合）。その間隔になる所がなければ書かない */
const gapMarks = (): { gap: number; u: number; v: number }[] =>
  GAPS.flatMap(([gap, v]) => {
    for (let u = 0.02; u < 0.98; u += 0.004) {
      const r = regimeAt(u, v);
      if (r.sure > 0.98 && r.gap <= gap) return [{ gap, u, v }];
    }
    return [];
  });

export class RegimeMap {
  private picture: HTMLCanvasElement | null = null;
  private names = centers();
  private marks = gapMarks();
  private box = { x: 0, y: 0, w: 1, h: 1 };
  private dragging = false;

  /** onPick は、点を動かすたびに新しい水 [kg/s] と熱 [W] を渡す */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly now: () => { inflow: number; heat: number },
    private readonly onPick: (inflow: number, heat: number) => void,
  ) {
    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      canvas.setPointerCapture(e.pointerId);
      this.pick(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.dragging) this.pick(e);
    });
    for (const k of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(k, () => {
        this.dragging = false;
      });
    canvas.addEventListener('keydown', (e) => {
      const by = { ArrowLeft: [1 / STEP, 1], ArrowRight: [STEP, 1], ArrowUp: [1, STEP], ArrowDown: [1, 1 / STEP] }[
        e.key
      ];
      if (!by) return;
      e.preventDefault();
      const { inflow, heat } = this.now();
      this.set(inflow * by[0], heat * by[1]);
    });
  }

  private pick(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect(),
      { x, y, w, h } = this.box;
    this.set(
      INFLOW.value(clamp((e.clientX - r.left - x) / w, 0, 1)),
      HEAT.value(clamp(1 - (e.clientY - r.top - y) / h, 0, 1)),
    );
  }
  private set(inflow: number, heat: number): void {
    this.onPick(clamp(inflow, INFLOW.min, INFLOW.max), clamp(heat, HEAT.min, HEAT.max));
  }

  draw(): void {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (w < 80) return;
    const c = fitContext(this.canvas, w, h, pixelRatio(2));
    if (!c) return;
    this.picture ??= paint();
    const css = cssVars(),
      sans = css('--sans'),
      b = { x: 40, y: 26, w: w - 48, h: h - 64 },
      X = (u: number): number => b.x + u * b.w,
      Y = (v: number): number => b.y + (1 - v) * b.h;
    this.box = b;
    c.clearRect(0, 0, w, h);
    c.drawImage(this.picture, b.x, b.y, b.w, b.h);
    c.font = `11px ${css('--mono')}`;
    c.fillStyle = css('--ink-3');
    c.textAlign = 'center';
    c.textBaseline = 'top';
    for (const v of [0.25, 0.5, 1, 2, 4, 8, 16])
      c.fillText(String(v), clamp(X(INFLOW.share(v)), b.x + 10, w - 16), b.y + b.h + 5);
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    for (const v of [0.1, 0.2, 0.4, 0.8, 1.5]) c.fillText(String(v), b.x - 6, Y(HEAT.share(v * 1e6)));
    c.font = `11px ${sans}`;
    c.fillText('流れ込む水 kg/s', w - 8, h - 8);
    c.textAlign = 'left';
    c.fillText('地下の熱 MW', 2, 12);

    const { inflow, heat } = this.now(),
      px = X(INFLOW.share(inflow)),
      py = Y(HEAT.share(heat)),
      label = (text: string, x: number, y: number, size: number): void => {
        c.font = `700 ${size}px ${sans}`;
        c.strokeText(text, x, y);
        c.fillText(text, x, y);
      };
    c.textAlign = 'center';
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.strokeStyle = EDGE;
    c.fillStyle = '#fff';
    for (const [kind, m] of this.names) {
      if (m.size < 20) continue;
      c.font = `700 ${NAME_PX[kind]}px ${sans}`;
      const half = c.measureText(KIND_WORDS[kind].name).width / 2,
        x = Math.max(X(m.u), b.x + 5 + half),
        y = Y(m.v) - (kind === 'geyser' ? 34 : 0),
        /* 点と重なるときは、点の反対側へよける。上の端に近い「蒸気」は右へよける */
        near = Math.hypot((px - x) * 0.6, py - y) < 22;
      if (near && kind === 'steam') label(KIND_WORDS[kind].name, px + 16 + half, y, NAME_PX[kind]);
      else label(KIND_WORDS[kind].name, x, y + (near ? (py > y ? -17 : 17) : 0), NAME_PX[kind]);
    }
    for (const m of this.marks) label(gapWords(m.gap).replace('.0', ''), clamp(X(m.u), b.x + 22, w - 30), Y(m.v), 11);

    /* ふだんの条件の小さな点と、いまの条件の点 */
    const ring = (x: number, y: number, r: number, line: number): void => {
      c.beginPath();
      c.arc(x, y, r, 0, 2 * Math.PI);
      c.strokeStyle = EDGE;
      c.lineWidth = line;
      c.stroke();
    };
    ring(X(INFLOW.share(USUAL.inflow)), Y(HEAT.share(USUAL.heat)), 3.5, 3);
    c.fill();
    ring(px, py, 9, 6);
    c.strokeStyle = '#fff';
    c.lineWidth = 3;
    c.stroke();
    c.beginPath();
    c.arc(px, py, 2.5, 0, 2 * Math.PI);
    c.fill();
  }
}
