/**
 * 回路図の動き: 配線と部品を電圧の色で塗り、電流を黄色い粒で流す。水晶発振・555・リレー回路のページで共有する。
 * - DotRun: 折れ線に沿って流れる粒の列（粒の作り方と置き方）。リレー回路は折れ線、ほかの 2 つは線分
 * - NetColors: 電圧 → 色（灰 → 黄緑）。色は CSS の変数から読み、配色の切り替えに追従する
 * - flowSpeed: 電流 → 粒の速さ
 * 粒の速さ・間隔・向きの決め方は、ページごとに違うので呼ぶ側に残す
 */
import { svgEl } from '@lib/ui/dom';

/** 図の上の点 */
type Pt = readonly [number, number];

/** 電流 [A] → 粒の速さ [図の単位/秒]。20 mA で 160、10 倍ごとに約 2.2 倍（0.35 乗）。cutoff 未満は止め、動くときは floor 以上 */
export function flowSpeed(i: number, cutoff: number, floor: number): number {
  const a = Math.abs(i);
  return a < cutoff ? 0 : Math.max(floor, 160 * (a / 0.02) ** 0.35);
}

/**
 * 折れ線に沿って流れる粒の列。長さに応じた数の粒を gap おきに並べる。
 * 長さ 0 の折れ線は粒を 1 つだけその点に置き、点が無ければ粒を作らない
 */
export class DotRun {
  readonly len: number;
  readonly dots: SVGCircleElement[] = [];
  /** 粒の間隔（折れ線の長さを粒の数で割ったもの） */
  readonly gap: number;
  /** 先頭の粒の進み。呼ぶ側が次の値を決めて show に渡すと、show が書き込む */
  ph = 0;
  private readonly seg: number[];
  private vis = false;

  /** gap は目標の間隔。cls は粒のクラス。粒は隠して作る */
  constructor(
    g: Element,
    readonly pts: readonly Pt[],
    gap: number,
    cls: string,
  ) {
    this.seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    this.len = this.seg.reduce((a, b) => a + b, 0);
    const n = pts.length ? Math.max(1, Math.round(this.len / gap)) : 0;
    for (let k = 0; k < n; k++) {
      const c = svgEl('circle');
      c.setAttribute('r', '2.6');
      c.setAttribute('class', cls);
      c.setAttribute('visibility', 'hidden');
      g.appendChild(c);
      this.dots.push(c);
    }
    this.gap = n ? this.len / n : 0;
  }

  /** 折れ線の上の距離 s の点 */
  private at(s: number): [number, number] {
    const { seg, pts } = this;
    let i = 0;
    while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
    const [x0, y0] = pts[i],
      [x1, y1] = pts[i + 1] ?? pts[i],
      f = seg[i] ? s / seg[i] : 0;
    return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
  }

  /** 粒を隠す（隠している間は何もしない） */
  hide(): void {
    if (!this.vis) return;
    for (const c of this.dots) c.setAttribute('visibility', 'hidden');
    this.vis = false;
  }

  /** 進みを ph にして、粒を置く。長さ 0 の折れ線では、渡された値を使わず進みを 0 にする */
  show(ph: number): void {
    const { len, gap } = this;
    /* 呼ぶ側は gap や len の剰余で進みを作るので、長さ 0 では NaN が届く */
    this.ph = len ? ph : 0;
    this.dots.forEach((c, k) => {
      const [x, y] = this.at(len ? (((ph + k * gap) % len) + len) % len : 0);
      c.setAttribute('cx', x.toFixed(1));
      c.setAttribute('cy', y.toFixed(1));
      if (!this.vis) c.setAttribute('visibility', 'visible');
    });
    this.vis = true;
  }
}

/** 色の文字列（#rrggbb・#rgb・rgb()）を [r, g, b] に */
function rgbOf(s: string): [number, number, number] {
  const h = s.trim();
  if (h.startsWith('#')) {
    const x = h.length === 4 ? [...h.slice(1)].map((c) => c + c).join('') : h.slice(1, 7);
    return [0, 2, 4].map((i) => Number.parseInt(x.slice(i, i + 2), 16) || 0) as [number, number, number];
  }
  const m = h.match(/[\d.]+/g) ?? ['0', '0', '0'];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}

/** 配線と極板（data-n）の色を、電圧に応じて灰 → 黄緑で塗る。色は svg の CSS 変数 v0（0 V）・v1（最大）から読む */
export class NetColors {
  private c0: [number, number, number] = [150, 150, 150];
  private c1: [number, number, number] = [100, 180, 40];
  private at = 0;

  /** v0・v1 は CSS 変数の名前、fallback は変数が無いときの色 */
  constructor(
    private readonly svg: Element,
    private readonly v0: string,
    private readonly v1: string,
    private readonly fallback: readonly [string, string],
  ) {}

  /** 次の tick で色を読み直す（図を差し替えたとき） */
  reset(): void {
    this.at = 0;
  }

  /** 色を読む（配色の切り替えのとき） */
  read(): void {
    const cs = getComputedStyle(this.svg);
    this.c0 = rgbOf(cs.getPropertyValue(this.v0) || this.fallback[0]);
    this.c1 = rgbOf(cs.getPropertyValue(this.v1) || this.fallback[1]);
  }

  /** 配色の切り替えに追従する（毎フレーム読むと重いので 0.5 秒ごと）。dt は経った秒数 */
  tick(dt: number): void {
    this.at -= dt;
    if (this.at > 0) return;
    this.read();
    this.at = 0.5;
  }

  /** 電圧 0 → vmax を灰 → 黄緑で */
  color(v: number, vmax: number): string {
    const t = vmax > 0 ? Math.max(0, Math.min(1, v / vmax)) : 0,
      a = this.c0,
      b = this.c1;
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
  }

  /** nets（data-n の要素）を塗る。volt は電圧の名前 → 電圧 */
  paint(nets: readonly Element[], volt: (name: string) => number, vmax: number): void {
    for (const el of nets) {
      const c = this.color(volt((el as HTMLElement).dataset.n as string), vmax);
      if (el.tagName === 'stop') el.setAttribute('stop-color', c);
      else (el as SVGElement).style.stroke = c;
    }
  }
}
