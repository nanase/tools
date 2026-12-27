/** 探し方の比較の縮小図。5 つとも、同じ 2 地点を最後まで探した結果 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { commaJa } from '@lib/num/format';
import { $, setText } from '@lib/ui/dom';
import type { Metric } from './network';
import { type Colors, drawGround, drawRoute, type G2, routeLine, Spread } from './paint';
import type { Town } from './places';
import { METHODS, type Method, type Result } from './search';
import { isLonger, showCost } from './words';

const ROAD_W = 0.34;
const ROUTE_W = 0.5;
const PIN_R = 4.5;

export interface ThumbInput {
  town: Town;
  C: Colors;
  results: Readonly<Record<Method, Result>>;
  far: (how: Method) => number;
  start: number;
  goal: number;
  metric: Metric;
  closed: ReadonlySet<number>;
}

const layer = (w: number, h: number, d: number): G2 => fitContext(document.createElement('canvas'), w, h, d) as G2;

export class Thumbs {
  /** 5 つに共通の下地。街・配色・大きさが変わったら描き直す */
  private base: { g: G2; key: string; town: Town; C: Colors } | null = null;

  draw(q: ThumbInput): void {
    for (const [how] of METHODS) this.one(how, q);
  }

  private ground(town: Town, C: Colors, w: number, h: number, d: number): HTMLCanvasElement {
    const key = `${w} ${h} ${d}`;
    let { base } = this;
    if (base?.key !== key || base.town !== town || base.C !== C) {
      const g = layer(w, h, d),
        k = w / town.net.W;
      g.scale(k, k);
      drawGround(g, town.net, town.ground, C, { k, w: ROAD_W });
      base = { g, key, town, C };
      this.base = base;
    }
    return base.g.canvas;
  }

  private one(how: Method, { town, C, results, far, start, goal, metric, closed }: ThumbInput): void {
    const el = $(`#rtf-t-${how}`),
      cv = $<HTMLCanvasElement>('canvas', el),
      w = cv.clientWidth,
      h = cv.clientHeight,
      d = pixelRatio(2),
      r = results[how],
      n = town.net,
      k = w / n.W,
      z = { k, w: ROAD_W };
    if (w && h) {
      const g = fitContext(cv, w, h, d) as G2;
      g.drawImage(this.ground(town, C, w, h, d), 0, 0, w, h);
      /* 重なった所が濃くならないように、別の canvas に描いてから重ねる */
      const area = layer(w, h, d);
      area.scale(k, k);
      new Spread(area, area, { n, r, C, z, closed, far: far(how) }).to(Infinity);
      g.globalAlpha = 0.8;
      g.drawImage(area.canvas, 0, 0, w, h);
      g.globalAlpha = 1;
      g.scale(k, k);
      drawRoute(g, routeLine(n, r), C, { k, w: ROUTE_W });
      for (const [v, color] of [
        [start, C.start],
        [goal, C.goal],
      ] as const) {
        g.beginPath();
        g.arc(n.xs[v], n.ys[v], PIN_R / k, 0, 7);
        g.fillStyle = color;
        g.fill();
        g.lineWidth = 1.5 / k;
        g.strokeStyle = '#fff';
        g.stroke();
      }
    }
    setText($('.rtf-th-n', el), commaJa(r.order.length));
    const cost = $('.rtf-th-c', el);
    setText(cost, showCost(r.cost, metric));
    cost.classList.toggle('rtf-long', isLonger(r, results.dijkstra));
  }

  /** 選んでいる探し方のマーク */
  select(how: Method): void {
    for (const [m] of METHODS) $(`#rtf-t-${m}`).setAttribute('aria-pressed', String(m === how));
  }
}
