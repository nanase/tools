/** 大きな地図。動きのたびに描き直す範囲を減らすため、5 枚の canvas を重ねる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { $ } from '@lib/ui/dom';
import { drawNames } from './names';
import {
  type Colors,
  drawClosed,
  drawGround,
  drawOneWay,
  drawOpen,
  drawRoute,
  type G2,
  type Scale,
  Spread,
  type SpreadInput,
} from './paint';
import type { Town } from './places';

/** 下から、地図・調べた範囲の面・調べた道・候補と見つけた道・名前 */
const LAYERS = ['ground', 'area', 'road', 'over', 'names'] as const;
type Layer = (typeof LAYERS)[number];
/** 地図に重ねた部品。この下には名前を書かない */
const OVERLAYS = '.pk-b, #rtf-how, .rtf-num, .rtf-osm, .rtf-scale, #rtf-play';
/** 数値のパネルが、「最短より 19.1 % 長い」を出したときに広がる幅 [px]。狭い図では出さない */
const EXCESS_PX = 130;
/** 縮尺の長さ [m] */
const SCALE_M = 500;

export class MapView {
  z: Scale = { k: 1, w: 1 };
  private readonly root = $('#rtf-map');
  private town: Town | null = null;
  private colors: Colors | null = null;

  /** 縦横の大きさ [px] とコンテキストを合わせ、下地と名前を描く。pins は 2 つのピンのある交差点（names も同じ） */
  fit(town: Town, C: Colors, pins: readonly number[]): void {
    this.town = town;
    this.colors = C;
    const { net, ground } = town,
      { W } = this.size;
    this.z = { k: W / net.W, w: Math.max(0.62, Math.min(1.1, W / 1150)) };
    const g = this.clear('ground');
    drawGround(g, net, ground, C, this.z);
    /* 縦長の図ではマークが小さすぎて読めない。凡例も style.css で隠す */
    if (net.W > net.H) drawOneWay(g, net, C, this.z);
    $('#rtf-bar').style.width = `${SCALE_M * this.z.k}px`;
    this.names(pins);
  }

  /** 名前を、重ねた部品と 2 つのピンを避けて書き直す */
  names(pins: readonly number[]): void {
    const { town, colors: C } = this;
    if (!town || !C) return;
    const { W, H } = this.size,
      at = this.root.getBoundingClientRect(),
      keep = [...(this.root.parentElement as HTMLElement).querySelectorAll(OVERLAYS)].map((e) => {
        const b = e.getBoundingClientRect(),
          grow = e.matches('.rtf-num') && W > EXCESS_PX * 4 ? EXCESS_PX : 0;
        return {
          x0: b.left - at.left - 6,
          x1: b.right - at.left + 6 + grow,
          y0: b.top - at.top - 6,
          y1: b.bottom - at.top + 6,
        };
      });
    for (const v of pins) {
      const [x, y] = this.toPx(v);
      keep.push({ x0: x - 30, x1: x + 30, y0: y - 50, y1: y + 22 });
    }
    const g = this.context('names');
    g.clearRect(0, 0, W, H);
    drawNames(g, town.ground, C, { W, H, k: this.z.k, font: getComputedStyle(document.body).fontFamily, keep });
  }

  /** 調べた範囲を消し、描き足す用意をする */
  spread(q: Omit<SpreadInput, 'z'>): Spread {
    return new Spread(this.clear('area'), this.clear('road'), { ...q, z: this.z });
  }

  /** 候補・見つけた道・通行止めを描き直す。u は道を描く割合 */
  over(open: Iterable<number>, line: readonly number[], u: number, closed: Iterable<number>): void {
    const { town, colors: C, z } = this;
    if (!town || !C) return;
    const g = this.clear('over');
    drawOpen(g, town.net, open, C, z);
    if (u > 0) drawRoute(g, line, C, z, u);
    drawClosed(g, town.net, closed, C, z);
  }

  /** 交差点の位置 [px] */
  toPx(v: number): [number, number] {
    const { xs, ys } = (this.town as Town).net;
    return [xs[v] * this.z.k, ys[v] * this.z.k];
  }

  /** 画面の位置 [px] を地図の位置 [m] にする */
  toMap(x: number, y: number): [number, number] {
    const at = this.root.getBoundingClientRect();
    return [(x - at.left) / this.z.k, (y - at.top) / this.z.k];
  }

  private get size(): { W: number; H: number } {
    return { W: this.root.clientWidth, H: this.root.clientHeight };
  }

  /** px で描く文脈 */
  private context(layer: Layer): G2 {
    const { W, H } = this.size;
    return fitContext($<HTMLCanvasElement>(`#rtf-${layer}`), W, H, pixelRatio(2)) as G2;
  }

  /** 消してから、m で描く文脈 */
  private clear(layer: Layer): G2 {
    const g = this.context(layer),
      { W, H } = this.size;
    g.clearRect(0, 0, W, H);
    g.scale(this.z.k, this.z.k);
    return g;
  }
}
