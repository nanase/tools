/** カイロの周り: 置き場所（ポケット・室内・雪の上）の背景と、密閉した袋。白金触媒カイロと使い捨てカイロの図で使う */
import { parkMiller } from '@lib/num/rng';
import { $$ } from '@lib/ui/dom';
import { f1 } from './paint';
import { type Bag, bagLeft, type Place } from './sim';

/** 背景の左右の端（カイロの図は x = 0〜220） */
const L = -70;
const RIGHT = 290;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

function pocket(): string {
  const edge = `V318Q${L} 346 ${L + 30} 346H${RIGHT - 30}Q${RIGHT} 346 ${RIGHT} 318V-40`;
  const weave = range(34)
    .map((i) => `M${f1(L + 4 + i * 10.6)} -18V${i < 2 || i > 31 ? 322 : 344}`)
    .join('');
  const seam = 'fill="none" stroke="var(--ink-3)" stroke-width="1.4" stroke-dasharray="6 4"';
  return (
    `<path d="M${L} -40${edge}Z" fill="var(--cw-cloth)"/>` +
    `<path d="${weave}" stroke="var(--cw-clothl)" stroke-width="1.5"/>` +
    `<path d="M${L} -40${edge}" fill="none" stroke="var(--line-2)" stroke-width="2"/>` +
    `<path d="M${L + 7} -18V316Q${L + 7} 339 ${L + 32} 339H${RIGHT - 32}Q${RIGHT - 7} 339 ${RIGHT - 7} 316V-18" ${seam}/>` +
    `<path d="M${L} -40H${RIGHT}V-18H${L}Z" fill="var(--cw-cloth)" stroke="var(--line-2)" stroke-width="1.5"/>` +
    `<path d="M${L + 4} -23H${RIGHT - 4}" ${seam}/>`
  );
}
function snow(): string {
  const flakes = range(18)
    .map((i) => [L + 6 + ((i * 97) % (RIGHT - L - 12)), -62 + ((i * 61) % 350)])
    .filter(([x, y]) => x <= -8 || x >= 228 || y <= -6)
    .map(
      ([x, y]) =>
        `<path data-snow="${x},${y}" d="M${x - 3} ${y}h6M${x - 1.5} ${y - 2.6}l3 5.2M${x + 1.5} ${y - 2.6}l-3 5.2" stroke="var(--cw-cool)" stroke-opacity=".55" stroke-width="1"/>`,
    )
    .join('');
  return (
    `<path d="M${L - 6} 312Q-30 296 20 310T130 312T220 308T${RIGHT + 6} 310V352H${L - 6}Z" fill="var(--cw-snow)" stroke="var(--cw-cool)" stroke-opacity=".45" stroke-width="1.5"/>` +
    '<path d="M-50 326q30 -9 58 0M150 334q34 -9 66 0M40 340q22 -6 40 0" fill="none" stroke="var(--cw-cool)" stroke-opacity=".35" stroke-width="2" stroke-linecap="round"/>' +
    flakes
  );
}
const room = (): string =>
  `<path d="M${L - 6} 326H${RIGHT + 6}V352H${L - 6}Z" fill="var(--cw-wood)"/>` +
  `<path d="M${L - 6} 326H${RIGHT + 6}" stroke="var(--cw-woodl)" stroke-width="2"/>` +
  `<path d="M${L - 6} 335q90 -5 180 0t190 -1M${L - 6} 344q70 5 170 0t200 2" fill="none" stroke="var(--cw-woodl)" stroke-width="1" opacity=".6"/>`;
const BACK: Record<Place, () => string> = { pocket, room, snow };

/** 袋の余白。残す空気 V [L] が多いほどふくらむ */
const margin = (V: number): number => 16 + 38 * Math.sqrt(V / 2);

/** 袋の中の酸素の粒の位置。本体を避け、できるだけ重ならないように置く */
function spots(V: number, x: number, w: number, top: number, bottom: number): [number, number][] {
  const max = Math.round(18 + 60 * Math.sqrt(V / 2)),
    r = parkMiller(91),
    out: [number, number][] = [];
  for (let i = 0; out.length < max && i < 4000; i++) {
    const px = x + 10 + r() * (w - 20),
      py = top + r() * (bottom - top);
    if (px > -7 && px < 227 && py > -7) continue;
    /* 置き場所が足りなければ、重なりを許す */
    if (i < 2500 && out.some(([a, b]) => Math.hypot(a - px, b - py) < 13)) continue;
    out.push([px, py]);
  }
  return out;
}

function bagShape(V: number): string {
  const m = margin(V),
    x = 5 - m,
    y = -14 - m * 0.9,
    w = 210 + 2 * m,
    h = 336 + m * 1.25,
    b = y + h,
    r = x + w,
    mid = y + h * 0.5,
    /* 口のチャック */
    z = y + 13;
  const line = (d: string, more: string) => `<path d="${d}" fill="none" ${more}/>`;
  return (
    `<path d="M${x} ${y}H${r}V${z + 8}Q${r + 5} ${mid} ${r} ${b - 5}Q${r} ${b} ${r - 5} ${b}H${x + 5}Q${x} ${b} ${x} ${b - 5}Q${x - 5} ${mid} ${x} ${z + 8}Z" fill="var(--cw-bagf)" stroke="var(--cw-bagl)" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<path d="M${x} ${z}H${r}V${z + 7}H${x}Z" fill="var(--cw-bagl)" fill-opacity=".35"/>` +
    line(`M${x} ${z}H${r}M${x} ${z + 3.5}H${r}M${x} ${z + 7}H${r}`, 'stroke="var(--cw-bagl)" stroke-width="1.1"') +
    line(
      `M${x + 5} ${z + 12}Q${x + 1} ${mid} ${x + 5} ${b - 6}M${r - 5} ${z + 12}Q${r - 1} ${mid} ${r - 5} ${b - 6}`,
      'stroke="var(--cw-bagl)" stroke-opacity=".6" stroke-width="1"',
    ) +
    line(
      `M${x + 11} ${z + 22}Q${x + 8} ${z + 70} ${x + 11} ${z + 120}M${r - 12} ${b - 110}Q${r - 9} ${b - 60} ${r - 13} ${b - 22}`,
      'stroke="#fff" stroke-opacity=".75" stroke-width="3" stroke-linecap="round"',
    ) +
    spots(V, x, w, z + 16, b - 10)
      .map(
        ([a, c]) =>
          `<g data-gas transform="translate(${f1(a)} ${f1(c)})"><circle cx="-2.9" r="3.3"/><circle cx="2.9" r="3.3"/></g>`,
      )
      .join('')
  );
}

export class Scene {
  private place = '';
  private bagV = 0;
  private gas: SVGElement[] = [];

  /** @param iron 使い捨てカイロの図。使った酸素の粒を、水や二酸化炭素に変えずに消す */
  constructor(
    private readonly back: SVGElement,
    private readonly front: SVGElement,
    private readonly iron = false,
  ) {}

  draw(place: Place, bag: Bag | null): void {
    const V = bag?.V ?? 0;
    if (place !== this.place || V !== this.bagV) {
      if (place !== this.place) this.back.innerHTML = BACK[place]();
      if (V !== this.bagV) {
        this.front.innerHTML = V ? bagShape(V) : '';
        this.gas = $$<SVGElement>('[data-gas]', this.front);
      }
      this.place = place;
      this.bagV = V;
      this.hideSnow();
    }
    if (!bag) return;
    const left = bagLeft(bag) * this.gas.length;
    this.gas.forEach((d, i) => {
      const used = i >= left,
        made = this.iron ? '' : i % 15 < 8 ? 'h2o' : 'co2';
      d.setAttribute('opacity', used && !made ? '0' : '.85');
      d.setAttribute('fill', `var(--cw-${used && made ? made : 'o2'})`);
    });
  }

  /** 袋の中に雪を降らせない */
  private hideSnow(): void {
    const m = this.bagV ? margin(this.bagV) : Number.NEGATIVE_INFINITY;
    for (const p of $$<SVGElement>('[data-snow]', this.back)) {
      const [x, y] = (p.dataset.snow ?? '').split(',').map(Number);
      p.style.display = x > -m - 3 && x < 223 + m && y > -20 - m * 0.9 ? 'none' : '';
    }
  }
}
