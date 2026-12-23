/**
 * 線路と台車の図。上が景色と台車、下が位置を読む目盛りと、推定・観測の印。
 * 距離計は左端に固定し、台車との間の線路は省略の印で縮める。
 * 毎コマ変えるのは transform と印の座標だけで、景色は描き直さない
 */
import { f1 } from '@lib/gfx/view3d';
import { minus } from '@lib/num/format';
import { widthQuery } from '@lib/ui/breakpoints';
import { svgEl } from '@lib/ui/dom';
import {
  BACK,
  BEAM,
  CART,
  CUT,
  FACE,
  FAR,
  FAR_L,
  FAR_RATE,
  ground,
  H,
  L,
  SKY,
  station,
  WHEEL,
  WHEEL_R,
  WHEELS,
} from './scenery';

export interface TrackState {
  /** 図の中央の位置 [m] */
  cam: number;
  /** 本当の位置、推定（予測の段では予測）とその標準偏差、直近の観測 [m] */
  tru: number;
  est: number;
  sd: number;
  zs: readonly number[];
  /** まだ更新していない（est と sd は予測） */
  pred: boolean;
}

const f2 = (v: number) => String(Math.round(v * 100) / 100);
/** 図の中央から端までの長さ [m] */
const SPAN = 6;
/** 幅の広い画面と狭い画面の、図の幅、距離計の側の幅、目盛りの行の高さ、数字の y、数字の 1 文字の幅 */
const WIDE = { W: 800, sx: 96, lane: 50, ty: 18, cw: 6.9 };
const SMALL = { W: 480, sx: 78, lane: 58, ty: 23, cw: 9 };
/** 目盛りの線の y と、本当の位置と推定の線の上の端 */
const YR = H + 29;
const Y1 = H - 42;
/** 推定の ±2σ の線の y */
const YS = H + 9;
/** 省略の印の波の間のすき間 */
const GAP = 7;

/** 省略の印: 縦に波打つ線 */
function wave(x: number, h: number): string {
  const n = Math.round(h / 22) * 2,
    q = (h + 4) / n;
  let d = `M${f1(x)} -2`;
  for (let i = 0; i < n; i++) d += `q${i % 2 ? -6.4 : 6.4} ${f1(q / 2)} 0 ${f1(q)}`;
  return d;
}
const twice = (s: string, w: number) => `<g>${s}</g><g transform="translate(${w} 0)">${s}</g>`;

export class Track {
  private readonly mq = widthQuery('--max-559');
  private readonly ground: SVGElement;
  private readonly far: SVGElement;
  private readonly back: SVGElement;
  private readonly beam: SVGElement;
  private readonly cart: SVGElement;
  private readonly wheels: readonly SVGElement[];
  private readonly lane: SVGElement;
  private readonly ticks: SVGElement;
  private readonly nums: readonly SVGElement[];
  private readonly marks: SVGElement;
  private readonly zs: SVGElement;
  private readonly halo: SVGElement;
  private readonly tru: SVGElement;
  private readonly wid: SVGElement;
  private readonly est: SVGElement;
  private readonly obs: SVGElement[] = [];
  private readonly station: SVGElement;
  private size = WIDE;
  private last: TrackState | null = null;

  constructor(private readonly svg: SVGSVGElement) {
    const g = (html = '') => {
      const e = svgEl('g', {}, svg);
      e.innerHTML = html;
      return e;
    };
    this.ground = g();
    this.far = g(twice(FAR, FAR_L));
    this.back = g(twice(BACK, L));
    this.beam = svgEl('path', { class: 'kl-beam' }, svg);
    this.cart = g(CART);
    this.wheels = WHEELS.map(() => {
      const e = svgEl('g', {}, this.cart);
      e.innerHTML = WHEEL;
      return e;
    });
    this.lane = g();
    this.ticks = svgEl('path', { class: 'kl-ruler' }, svg);
    /* 数字は 2 m ごと */
    this.nums = Array.from({ length: SPAN + 1 }, () =>
      svgEl('text', { class: 'kl-num', 'text-anchor': 'middle' }, svg),
    );
    this.marks = g();
    /* 観測は線より奥に置き、推定の線が目盛りを指す所を隠さない */
    this.zs = svgEl('g', {}, this.marks);
    this.halo = svgEl('path', { class: 'kl-halo' }, this.marks);
    this.tru = svgEl('path', { class: 'kl-tru' }, this.marks);
    this.wid = svgEl('path', {}, this.marks);
    this.est = svgEl('path', {}, this.marks);
    this.station = g();
    this.build();
    this.mq.addEventListener('change', () => {
      this.build();
      if (this.last) this.draw(this.last);
    });
  }

  /** 図の幅で変わる所を作る */
  private build(): void {
    this.size = this.mq.matches ? SMALL : WIDE;
    const { W, sx, lane } = this.size,
      h = H + lane,
      ppm = this.ppm();
    this.svg.setAttribute('viewBox', `0 0 ${W} ${h}`);
    this.ground.innerHTML = SKY + ground(W);
    this.lane.innerHTML = `<rect class="kl-lane" x="0" y="${H}" width="${W}" height="${lane}"/><path class="kl-ruler" d="M0 ${YR}H${W}"/>`;
    /* 目盛りは 5 m ごとに同じ形になる。ずらす分の 5 m を足した長さまで引く */
    let d = '';
    for (let i = 0; i <= 2 * SPAN + 6; i++) d += `M${f1(i * ppm)} ${YR}v${i % 5 ? 5 : 8}`;
    this.ticks.setAttribute('d', d);
    for (const e of this.nums) e.setAttribute('y', String(YR + this.size.ty));
    /* 距離計の側は、省略の印まで不透明に重ねる */
    const w = wave(sx, h),
      cut = `<g transform="translate(${-CUT} 0)">${BACK}</g>`;
    this.station.innerHTML =
      `<defs><clipPath id="kl-st"><path d="${w}H-2V-2Z"/></clipPath></defs>` +
      `<g clip-path="url(#kl-st)">${ground(sx + 6)}${FAR}${cut}${station(sx)}<rect class="kl-lane" x="0" y="${H}" width="${sx + 6}" height="${lane}"/></g>` +
      `<path class="kl-gap" d="${w}"/><path class="kl-cut" d="${wave(sx - GAP / 2, h)}${wave(sx + GAP / 2, h)}"/>` +
      `<text class="kl-name" x="${f1((sx - GAP) / 2)}" y="${H + 21}" text-anchor="middle">距離計</text>`;
  }
  /** 1 m の図の上の長さ */
  private ppm(): number {
    return (this.size.W - this.size.sx) / (2 * SPAN);
  }

  draw(o: TrackState): void {
    this.last = o;
    const { W, sx, cw } = this.size,
      ppm = this.ppm(),
      mid = (W + sx) / 2,
      X = (p: number) => mid + (p - o.cam) * ppm,
      move = (e: SVGElement, x: number) => e.setAttribute('transform', `translate(${f2(x)} 0)`),
      /* 長さ w の絵の繰り返しを、左の端が 0 か、その左に来るまで戻す */
      slide = (e: SVGElement, w: number, rate: number) => {
        const x = mid - o.cam * ppm * rate;
        move(e, x - Math.ceil(x / w) * w);
      };
    slide(this.far, FAR_L, FAR_RATE);
    slide(this.back, L, 1);
    /* 台車と、転がった分の車輪の回転。光・本当の位置の線・台車の中央は同じ x */
    const c = X(o.tru),
      cx = f1(c),
      turn = ((o.tru * ppm) / WHEEL_R) * (180 / Math.PI);
    move(this.cart, c);
    this.wheels.forEach((e, i) => {
      const [x, y] = WHEELS[i];
      e.setAttribute('transform', `translate(${f2(x)} ${f2(y)}) rotate(${f2(turn % 360)})`);
    });
    this.beam.setAttribute('d', `M${sx} ${f1(BEAM)}H${f1(c + FACE)}`);
    /* 目盛りと数字。端で切れる数字は出さない */
    move(this.ticks, X(5 * Math.floor((o.cam - SPAN) / 5)));
    const p0 = 2 * Math.ceil((o.cam - SPAN) / 2);
    this.nums.forEach((e, i) => {
      const p = p0 + 2 * i,
        x = X(p),
        s = `${minus(String(p))} m`,
        half = (s.length * cw) / 2 + 2;
      if (e.textContent !== s) e.textContent = s;
      e.setAttribute('x', f1(x));
      e.setAttribute('visibility', x - half > sx + GAP && x + half < W ? 'visible' : 'hidden');
    });
    /* 観測。古いものほど薄くする */
    const n = o.zs.length;
    while (this.obs.length < n)
      this.obs.push(svgEl('path', { class: 'kl-obs', d: `M-4.6 ${YR - 9.5}h9.2l-4.6 8.5z` }, this.zs));
    this.obs.forEach((e, i) => {
      e.setAttribute('visibility', i < n ? 'visible' : 'hidden');
      if (i >= n) return;
      move(e, X(o.zs[i]));
      e.setAttribute('opacity', f2(0.32 + (0.68 * (i + 1)) / n));
    });
    /* 本当の位置と、推定（予測の段では予測）とその幅 */
    const e = f1(X(o.est)),
      a = f1(X(o.est - 2 * o.sd)),
      b = f1(X(o.est + 2 * o.sd));
    this.halo.setAttribute('d', `M${e} ${Y1}V${H}M${cx} ${Y1}V${H}`);
    this.tru.setAttribute('d', `M${cx} ${Y1}V${YR}`);
    this.wid.setAttribute('d', `M${a} ${YS}H${b}M${a} ${YS - 5}v10M${b} ${YS - 5}v10`);
    this.wid.setAttribute('class', o.pred ? 'kl-w kl-wp' : 'kl-w');
    this.est.setAttribute('d', `M${e} ${Y1}V${YR}`);
    this.est.setAttribute('class', o.pred ? 'kl-pri' : 'kl-est');
  }
}
