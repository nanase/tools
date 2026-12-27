/** 図を描く。エッジ・パケット・ノード・イベントのマークの順に重ねる */
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { fade, palette, ttlColor } from './colors';
import type { Mark } from './live';
import type { Edge, XY } from './net';
import type { Cond } from './sim';
import type { View } from './view';

const TAU = 2 * Math.PI;
/** エッジがこれより多いグラフは線を細く薄くする */
const DENSE = 100;
/** パケットの跡の長さ [ホップの時間] と、折れ線の区間の数 */
const TAIL_T = 0.4;
const TAIL_N = 8;
/** マークが広がって消えるまでの時間 */
const MARK_T = 1.1;

type G = CanvasRenderingContext2D;
const circle = (g: G, [x, y]: XY, r: number): void => {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
};
const path = (g: G, pts: readonly XY[]): void => {
  g.beginPath();
  for (const p of pts) g.lineTo(...p);
};
const cross = (g: G, [x, y]: XY, r: number): void => {
  g.beginPath();
  g.moveTo(x - r, y - r);
  g.lineTo(x + r, y + r);
  g.moveTo(x + r, y - r);
  g.lineTo(x - r, y + r);
  g.stroke();
};

export function makePaint(c: Cond): (g: G, v: View) => void {
  const css = cssVars(),
    mono = css('--mono'),
    sans = css('--sans');
  let C = palette();
  onThemeChange(() => {
    C = palette();
  });

  function edges(g: G, v: View): void {
    const { net, live, sel, hov } = v,
      dense = net.edges.length > DENSE,
      touches = (e: Edge): boolean =>
        sel?.k === 'e' ? sel.e === e : sel?.k === 'n' && (e.a === sel.i || e.b === sel.i);
    for (const e of net.edges) {
      path(g, v.line(e));
      if (!live.upE(e)) {
        /* 手で故障させたものは太くして、自然の故障と見分ける */
        const hand = live.downE.has(e);
        g.setLineDash([3, 6]);
        g.strokeStyle = hand ? C.down : C.edgeDown;
        g.lineWidth = hand ? 3 : 1.4;
      } else {
        const heat = live.heat(e),
          on = touches(e);
        g.setLineDash([]);
        g.lineWidth = (dense ? 0.7 : 1.3) + Math.min(dense ? 1 : 2.2, heat * 0.16) + (on ? 1 : 0);
        if (hov?.k === 'e' && hov.e === e) g.strokeStyle = v.tool === 'del' ? C.down : C.edgeHover;
        else if (on) g.strokeStyle = C.edgeSel;
        else g.strokeStyle = fade(dense ? C.edgeDense : C.edge, Math.min(1, (dense ? 0.45 : 0.75) + heat * 0.04));
      }
      g.stroke();
    }
    g.setLineDash([]);
  }

  function packets(g: G, v: View): void {
    const { live } = v;
    g.save();
    if (C.glow) g.globalCompositeOperation = 'lighter';
    g.lineCap = g.lineJoin = 'round';
    for (const p of live.packets) {
      const t0 = Math.max(p.t0, live.t - TAIL_T),
        tail = Array.from({ length: TAIL_N + 1 }, (_, i) => v.toScreen(live.at(p, t0 + ((live.t - t0) * i) / TAIL_N))),
        tip = tail[TAIL_N],
        col = ttlColor(C, p.ttl / c.ttl),
        gr = g.createLinearGradient(...tail[0], ...tip);
      gr.addColorStop(0, fade(col, 0));
      gr.addColorStop(1, col);
      g.lineWidth = C.glow ? 2.6 : 3.6;
      g.strokeStyle = gr;
      path(g, tail);
      g.stroke();
      if (C.glow) {
        g.fillStyle = fade(col, 0.25);
        circle(g, tip, 8);
        g.fill();
        g.fillStyle = col;
        circle(g, tip, 3.7);
        g.fill();
      } else {
        /* 明るい地では光らせず、白い縁の付いた粒にする */
        g.fillStyle = col;
        g.lineWidth = 1.6;
        g.strokeStyle = C.node;
        circle(g, tip, 5.2);
        g.fill();
        g.stroke();
      }
    }
    g.restore();
  }

  function nodes(g: G, v: View): void {
    const { net, live, sel, hov, r } = v,
      center = sel?.k === 'n' ? sel.i : -1;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `600 ${Math.round(r * 0.95)}px ${mono}`;
    net.pos.forEach((p, i) => {
      const at = v.toScreen(p),
        up = live.upN(i),
        on = i === center,
        d = center < 0 ? -1 : net.dist[center][i],
        known = d > 0 && d <= c.k,
        hand = live.downN.has(i),
        bright = on || (hov?.k === 'n' && hov.i === i);
      circle(g, at, r);
      g.fillStyle = hand ? C.down : !up ? C.downFill : on ? C.me : known ? C.known[Math.min(3, d) - 1] : C.node;
      g.fill();
      g.lineWidth = bright ? 2.4 : 1.5;
      g.strokeStyle = !up ? C.down : bright ? C.strong : known ? C.knownLine : C.nodeLine;
      g.stroke();
      if (!up) {
        if (hand) g.strokeStyle = C.downInk;
        g.lineWidth = hand ? 2.4 : 1.8;
        cross(g, at, r * 0.38);
      } else if (r > 7.5) {
        g.fillStyle = on ? C.meInk : C.ink;
        g.fillText(String(i), at[0], at[1] + 0.5);
      }
    });
  }

  /** 受領は広がる輪、TTL 切れは散る点、故障と経路なしは × */
  function mark(g: G, v: View, m: Mark): void {
    const a = (v.live.t - m.t) / MARK_T;
    if (a > 1) return;
    const [x, y] = v.toScreen([m.x, m.y]),
      { r } = v;
    g.globalAlpha = 1 - a;
    if (m.k === 'ok') {
      g.lineWidth = 2;
      g.strokeStyle = C.ok;
      circle(g, [x, y], r + 2 + a * 13);
      g.stroke();
    } else if (m.k === 'lt') {
      g.fillStyle = C.lt;
      for (let i = 0; i < 8; i++) {
        const q = (i / 8) * TAU,
          d = r + 2 + a * 15;
        circle(g, [x + Math.cos(q) * d, y + Math.sin(q) * d], 2.1 * (1 - a) + 0.4);
        g.fill();
      }
    } else {
      g.lineWidth = 2.6;
      g.strokeStyle = C.down;
      cross(g, [x + r * 0.9, y - r * 0.9], 5 + a * 4);
    }
    g.globalAlpha = 1;
  }

  function pair(g: G, v: View, ends: readonly [number, number]): void {
    g.lineWidth = 3.5;
    g.strokeStyle = g.fillStyle = C.strong;
    g.font = `600 12px ${sans}`;
    ends.forEach((i, k) => {
      const at = v.toScreen(v.net.pos[i]);
      circle(g, at, v.r + 6);
      g.stroke();
      g.fillText(k ? '宛先' : '送信元', at[0], at[1] - v.r - 16);
    });
  }

  function rubber(g: G, v: View): void {
    const b = v.rubber;
    if (!b) return;
    const from = v.toScreen(v.net.pos[b.from]),
      end = b.target < 0 ? null : v.toScreen(v.net.pos[b.target]);
    g.strokeStyle = b.ok ? C.accent : C.down;
    g.lineWidth = 2;
    circle(g, from, v.r + 5);
    g.stroke();
    if (end) {
      circle(g, end, v.r + 5);
      g.stroke();
    }
    if (!b.to) return;
    g.setLineDash([5, 4]);
    path(g, [from, end ?? b.to]);
    g.stroke();
    g.setLineDash([]);
  }

  return (g, v) => {
    edges(g, v);
    packets(g, v);
    nodes(g, v);
    for (const m of v.live.marks) mark(g, v, m);
    if (v.pair) pair(g, v, v.pair);
    rubber(g, v);
  };
}
