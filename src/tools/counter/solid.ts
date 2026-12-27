/** 立体図の共通の部品: 正面の上から見下ろす透視投影・面・ランプ・線 */
export const rd = (v: number): number => Math.round(v * 10) / 10;

/* ---------- 7 セグメント ---------- */
export const SEG7 = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
/** 7 セグメントの 1 桁（幅 w・高さ h）。区画は data-g（桁）と data-c（区画の名前） */
export function digit7(x: number, y: number, w: number, h: number, g: number): string {
  const t = Math.max(3, w * 0.17),
    q = t * 0.35,
    m = h / 2;
  const hz = (k: string, yy: number) =>
    `<path class="seg7" data-g="${g}" data-c="${k}" d="M${rd(x + q + t / 2)} ${rd(yy)}l${rd(t / 2)} ${rd(-t / 2)}H${rd(x + w - q - t)}l${rd(t / 2)} ${rd(t / 2)}l${rd(-t / 2)} ${rd(t / 2)}H${rd(x + q + t)}Z"/>`;
  const vt = (k: string, xx: number, y0: number, y1: number) =>
    `<path class="seg7" data-g="${g}" data-c="${k}" d="M${rd(xx)} ${rd(y0 + q + t / 2)}l${rd(t / 2)} ${rd(t / 2)}V${rd(y1 - q - t)}l${rd(-t / 2)} ${rd(t / 2)}l${rd(-t / 2)} ${rd(-t / 2)}V${rd(y0 + q + t)}Z"/>`;
  return (
    hz('a', y + t / 2) +
    hz('g', y + m) +
    hz('d', y + h - t / 2) +
    vt('f', x + t / 2, y, y + m) +
    vt('b', x + w - t / 2, y, y + m) +
    vt('e', x + t / 2, y + m, y + h) +
    vt('c', x + w - t / 2, y + m, y + h)
  );
}

export type P2 = readonly [number, number];
export type V3 = readonly [number, number, number];
const pts = (ps: readonly P2[]): string => ps.map((p) => `${rd(p[0])} ${rd(p[1])}`).join('L');
export const poly = (ps: readonly P2[], fill: string, ex = ''): string =>
  `<path d="M${pts(ps)}Z" fill="${fill}"${ex ? ` ${ex}` : ''}/>`;
export const txt = (cls: string, x: number, y: number, t: string, anchor = 'middle', ex = ''): string =>
  `<text class="${cls}" x="${rd(x)}" y="${rd(y)}" text-anchor="${anchor}"${ex ? ` ${ex}` : ''}>${t}</text>`;

/** X は右、Y は上、Z は手前。正面の上から見下ろす角 phi [rad] で投影する。(0, 0, 0) が (cx, cy) に来る */
export class Cam {
  private readonly c: number;
  private readonly s: number;
  constructor(
    phi: number,
    private readonly D: number,
    private readonly cx: number,
    public cy: number,
  ) {
    this.c = Math.cos(phi);
    this.s = Math.sin(phi);
  }
  p = ([X, Y, Z]: V3): P2 => {
    const q = this.D / (this.D - (Z * this.c + Y * this.s));
    return [this.cx + X * q, this.cy + (Z * this.s - Y * this.c) * q];
  };
  face(fill: string, ps: readonly V3[], ex = ''): string {
    return poly(ps.map(this.p), fill, ex);
  }
  /** 上の面 */
  top(fill: string, x0: number, x1: number, y: number, z0: number, z1: number, ex = ''): string {
    return this.face(fill, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], ex); // biome-ignore format: 1 行で読む
  }
  /** 手前の面 */
  front(fill: string, x0: number, x1: number, y0: number, y1: number, z: number, ex = ''): string {
    return this.face(fill, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], ex); // biome-ignore format: 1 行で読む
  }
  /** 横の面 */
  side(fill: string, x: number, y0: number, y1: number, z0: number, z1: number, ex = ''): string {
    return this.face(fill, [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], ex); // biome-ignore format: 1 行で読む
  }
  /** 箱: 上・手前と、中央の側を向く横の面 */
  box(f: readonly [string, string, string], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    let s = '';
    if (x1 < 0) s += this.side(f[2], x1, y0, y1, z0, z1);
    if (x0 > 0) s += this.side(f[2], x0, y0, y1, z0, z1);
    return s + this.top(f[0], x0, x1, y1, z0, z1) + this.front(f[1], x0, x1, y0, y1, z1);
  }
  /** 高さ y の面の上の折れ線 */
  line(cls: string, y: number, ps: readonly P2[], ex = ''): string {
    return `<path class="${cls}" d="M${pts(ps.map(([x, z]) => this.p([x, y, z])))}"${ex ? ` ${ex}` : ''}/>`;
  }
}

/** ランプ: 消えた玉の上に、点いた玉と広がる光を重ねる（on・blur で濃さを変える） */
export function lamp(x: number, y: number, r: number, attr: string, ry = r): string {
  const e = (c: string, k: number, dy = 0) =>
    `<ellipse class="${c}" cx="${rd(x)}" cy="${rd(y + dy)}" rx="${rd(r * k)}" ry="${rd(ry * k)}"/>`;
  return `<g class="ct-lp" ${attr}>${e('ct-lp-g', 2.7)}${e('ct-lp-r', 1.22)}${e('ct-lp-0', 1)}${e('ct-lp-1', 1)}</g>`;
}

export const LAMP_DEFS =
  '<radialGradient id="ct-gl"><stop offset=".3" stop-color="#ff7a35" stop-opacity=".6"/><stop offset="1" stop-color="#ff7a35" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="ct-of" cx=".4" cy=".32" r=".75"><stop offset="0" stop-color="#8a5a48"/><stop offset="1" stop-color="#3d2620"/></radialGradient>' +
  '<radialGradient id="ct-ln" cx=".45" cy=".42" r=".62"><stop offset="0" stop-color="#ffc08a"/><stop offset=".55" stop-color="#ff8240"/><stop offset="1" stop-color="#e2591c"/></radialGradient>';
export const lin = (
  id: string,
  st: readonly (readonly [number, string])[],
  d = 'x1="0" y1="0" x2="0" y2="1"',
): string =>
  `<linearGradient id="${id}" ${d}>${st.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;

/** 段を押す所: 波形を表示中の地・押す範囲・押した段の囲み。中身は inner */
export function stage(i: number, wt: number, area: readonly P2[], inner: string): string {
  const d = `d="M${pts(area)}Z"`;
  return (
    (i >= wt && i < wt + 6 ? `<path class="mk" ${d}/>` : '') +
    `<g class="ct-st" data-st="${i}" role="button" tabindex="0" aria-label="${i ? `${i} 段目` : '水晶発振'}の波形を表示"><path class="hit" ${d}/><path class="hl" data-hl="${i}" ${d}/>${inner}</g>`
  );
}
/** 投影の面に載せる 7 セグメントの行列（原点 o、右へ 1、下へ 1 の点） */
export const plane = (o: P2, u: P2, v: P2): string =>
  `matrix(${[u[0] - o[0], u[1] - o[1], v[0] - o[0], v[1] - o[1], o[0], o[1]].map((n) => Math.round(n * 1e4) / 1e4).join(' ')})`;
/** 矢じり（先端・向き） */
export const arrow = ([x, y]: P2, t: number, cls = 'ct-aah'): string => {
  const c = Math.cos(t),
    n = Math.sin(t),
    k = 7;
  return `<path class="${cls}" d="M${rd(x)} ${rd(y)}L${rd(x - c * k - n * 3.6)} ${rd(y - n * k + c * 3.6)}L${rd(x - c * k + n * 3.6)} ${rd(y - n * k - c * 3.6)}Z"/>`;
};
