/** SPI のページの配線図（縦に積む形）: 狭い画面で線を左に縦に並べ、箱を上から積む */

import { mix } from '@lib/gfx/color';
import { DEVS, LEDS, modeFits, type Sim, stateAt } from './bus';
import { drawIcon } from './icons';
import { COL, font, type G, lineCol } from './paint';
import { flowPip, isSent, regDraw, regGeo } from './reg';
import {
  type BoxOpt,
  DIM,
  drawJoints,
  drawLanes,
  driving,
  faint,
  type Lane,
  lanesOf,
  laneUsed,
  masterInfo,
  masterPins,
  type Pin,
  route,
} from './wiring';

/** 縦に積む配線図にする幅 */
export const COL_W = 520;
const COL_TOP = 38,
  COL_MH = 82,
  COL_GAP = 8;
const colBoxH = (chain: boolean) => (chain ? 72 : 64);
/** 縦に積んだときの高さ */
export const colHeight = (chain: boolean): number => COL_TOP + COL_MH + 3 * (colBoxH(chain) + COL_GAP) + 4;
function colGeo(w: number, nLane: number, chain: boolean) {
  const lxL = (k: number) => 12 + k * 13,
    lx = lxL(nLane - 1) + 16,
    bw = w - 6 - lx;
  const cs = Math.max(8, Math.min(20, (bw - 24) / 9.3));
  let y = COL_TOP;
  const boxes = [0, 1, 2, 3].map((k) => {
    const bh = k ? colBoxH(chain) : COL_MH,
      b = { by: y, bh, R: regGeo(lx + 12, y + 18, cs) };
    y += bh + COL_GAP;
    return b;
  });
  return { lxL, lx, bw, boxes };
}
type ColGeo = ReturnType<typeof colGeo>;
/** 縦の線の名前（上に縦書き） */
function colLabels(g: G, Q: ColGeo, lanes: Lane[], pins: Pin[]): void {
  font(g, 11, 700, true);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  lanes.forEach((L, i) => {
    g.save();
    g.globalAlpha = laneUsed(pins, i) ? 1 : DIM;
    g.translate(Q.lxL(i), COL_TOP - 4);
    g.rotate(-Math.PI / 2);
    g.fillStyle = L.col;
    g.fillText(L.name, 0, 0);
    g.restore();
  });
}
/** 箱と、図柄・名前・モードの 1 行（レジスタの下） */
function colBox(g: G, Q: ColGeo, k: number, o: Omit<BoxOpt, 'ty'>): void {
  const { by, bh, R } = Q.boxes[k],
    x = Q.lx,
    w = Q.bw,
    y = R.y + R.cs + (o.icon === 'led' ? 18 : 6);
  g.fillStyle = o.on ? mix(o.col, COL.screen, 0.86) : COL.screen;
  g.fillRect(x, by, w, bh);
  g.strokeStyle = o.on ? o.col : COL.grid2;
  g.lineWidth = o.on ? 2 : 1;
  g.strokeRect(x + 0.5, by + 0.5, w - 1, bh - 1);
  drawIcon(g, o.icon, x + 8, y + 1, 16, o.on ? o.col : COL.sink);
  font(g, 13, 700);
  g.fillStyle = o.on ? COL.ink : COL.sink;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(o.name, x + 30, y + 9);
  if (o.tag) {
    font(g, 12, 600, true);
    g.fillStyle = o.tagBad ? COL.warn : COL.ink3;
    g.textAlign = 'right';
    g.fillText(o.tag, x + w - 8, y + 9);
  }
}
/** 端子の配線（縦に積む形）。横の線分は、交わるだけの線の所を空ける */
function colTaps(g: G, Q: ColGeo, lanes: Lane[], pins: Pin[]): void {
  const xs = lanes.map((_, k) => Q.lxL(k));
  for (const p of pins) {
    const { R } = Q.boxes[p.dev],
      L = lanes[p.lane],
      x = Q.lxL(p.lane);
    faint(g, p.on, () => {
      if (p.kind === 'stub')
        route(
          g,
          [
            [x, p.at],
            [Q.lx, p.at],
          ],
          mix(L.col, COL.screen, 0.4),
          [],
          xs,
          false,
          1.4,
        );
      else if (p.kind === 'in')
        route(
          g,
          [
            [x, p.at],
            [R.slot, p.at],
            [R.slot, R.y - 2],
          ],
          L.col,
          [],
          xs,
          true,
        );
      else if (p.kind === 'out')
        route(
          g,
          [
            [R.out, R.y],
            [R.out, p.at],
            [x + 2, p.at],
          ],
          L.col,
          [],
          xs,
          true,
        );
      else {
        route(
          g,
          [
            [R.out, R.y],
            [R.out, p.at],
            [Q.lx - 4, p.at],
          ],
          mix(L.col, COL.screen, 0.5),
          [],
          xs,
          false,
          1.6,
        );
        g.strokeStyle = COL.ink3;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(Q.lx - 4, p.at);
        g.lineTo(x + 12, p.at - 6);
        g.moveTo(x, p.at);
        g.lineTo(x + 6, p.at);
        g.stroke();
      }
    });
  }
}
export function busCSCol(g: G, s: Sim, pt: number, w: number, _h: number): void {
  const Q = colGeo(w, 6, false),
    lanes = lanesOf(s, pt),
    MB = Q.boxes[0],
    MR = MB.R;
  const pins: Pin[] = masterPins(s, [3, 4, 5], MB.by + 11, MB.by + 5, (j, n) => MB.by + MB.bh - 8 - (n - 1 - j) * 7);
  DEVS.forEach((_, k) => {
    const B = Q.boxes[k + 1],
      on = s.sel.includes(k);
    pins.push(
      { lane: 2, at: B.by + 11, on, kind: on && driving(s, pt, k + 1) ? 'out' : 'cut', dev: k + 1 },
      { lane: 0, at: B.by + B.bh - 15, on, kind: 'stub', dev: k + 1 },
      { lane: 3 + k, at: B.by + B.bh - 8, on, kind: 'stub', dev: k + 1 },
      { lane: 1, at: B.by + 5, on, kind: 'in', dev: k + 1 },
    );
  });
  colBox(g, Q, 0, { on: true, col: COL.m, icon: 'm', name: 'マスタ', tag: `モード ${s.c.mode}` });
  DEVS.forEach((d, k) => {
    faint(g, s.sel.includes(k), () =>
      colBox(g, Q, k + 1, {
        on: s.sel.includes(k),
        col: COL.s,
        icon: d.k,
        name: d.name,
        tag: `モード ${d.mode}`,
        tagBad: !modeFits(d.mode, s.c.mode),
      }),
    );
  });
  drawLanes(g, lanes, pins, Q.lxL, COL_TOP, false);
  colLabels(g, Q, lanes, pins);
  colTaps(g, Q, lanes, pins);
  const stM = stateAt(s.devs[0], pt);
  regDraw(g, stM, MR, pt, s, isSent(stM));
  DEVS.forEach((_, k) => {
    const on = s.sel.includes(k),
      st = stateAt(s.devs[k + 1], pt);
    faint(g, on, () => regDraw(g, st, Q.boxes[k + 1].R, pt, s, on && isSent(st)));
  });
  drawJoints(g, pins, (p) => [Q.lxL(p.lane), p.at]);
  masterInfo(g, s, pt, Q.lx + 30, MB.by + MB.bh - 12);
  const SB = Q.boxes[s.sel[0] + 1],
    SR = SB.R;
  flowPip(
    g,
    s,
    pt,
    0,
    s.sel[0] + 1,
    [
      [MR.out, MR.mid],
      [MR.out, MB.by + 11],
      [Q.lxL(1), MB.by + 11],
      [Q.lxL(1), SB.by + 5],
      [SR.slot, SB.by + 5],
      [SR.slot, SR.mid],
    ],
    MR.cs,
  );
  flowPip(
    g,
    s,
    pt,
    s.sel[0] + 1,
    0,
    [
      [SR.out, SR.mid],
      [SR.out, SB.by + 11],
      [Q.lxL(2), SB.by + 11],
      [Q.lxL(2), MB.by + 5],
      [MR.slot, MB.by + 5],
      [MR.slot, MR.mid],
    ],
    MR.cs,
  );
}
export function busChainCol(g: G, s: Sim, pt: number, w: number, _h: number): void {
  const Q = colGeo(w, 4, true),
    lanes = lanesOf(s, pt),
    B = Q.boxes,
    MR = B[0].R,
    ch = Q.lx - 6;
  const pins: Pin[] = masterPins(s, [3], B[0].by + 11, B[0].by + 5, (j, n) => B[0].by + B[0].bh - 8 - (n - 1 - j) * 7);
  for (const i of [1, 2, 3]) {
    pins.push(
      { lane: 0, at: B[i].by + B[i].bh - 15, on: true, kind: 'stub', dev: i },
      { lane: 3, at: B[i].by + B[i].bh - 8, on: true, kind: 'stub', dev: i },
    );
    if (i === 1) pins.push({ lane: 1, at: B[i].by + 5, on: true, kind: 'in', dev: i });
    if (i === 3) pins.push({ lane: 2, at: B[i].by + 11, on: true, kind: 'out', dev: i });
  }
  colBox(g, Q, 0, { on: true, col: COL.m, icon: 'm', name: 'マスタ', tag: `モード ${s.c.mode}` });
  for (const i of [1, 2, 3]) {
    const { name, mode } = LEDS[i - 1];
    colBox(g, Q, i, {
      on: true,
      col: COL.s,
      icon: 'led',
      name,
      tag: `モード ${mode}`,
      tagBad: !modeFits(mode, s.c.mode),
    });
  }
  drawLanes(g, lanes, pins, Q.lxL, COL_TOP, false);
  colLabels(g, Q, lanes, pins);
  colTaps(g, Q, lanes, pins);
  /* LED どうしのつなぎ: 前の出口の上から箱の左を通って次の入口へ */
  for (const i of [2, 3]) {
    const P = B[i - 1].R,
      R = B[i].R;
    route(
      g,
      [
        [P.out, P.y],
        [P.out, B[i - 1].by + 11],
        [ch, B[i - 1].by + 11],
        [ch, B[i].by + 5],
        [R.slot, B[i].by + 5],
        [R.slot, R.y - 2],
      ],
      lineCol().miso,
      [],
      [],
      true,
    );
  }
  const stM = stateAt(s.devs[0], pt);
  regDraw(g, stM, MR, pt, s, isSent(stM));
  for (const i of [1, 2, 3]) {
    const R = B[i].R,
      dv = s.devs[i],
      st = stateAt(dv, pt);
    regDraw(g, st, R, pt, s, isSent(st));
    const lit = pt >= s.tUp ? (dv.got.at(-1) ?? 0) : 0;
    for (let j = 0; j < 8; j++) {
      const on = (lit >> (7 - j)) & 1;
      g.beginPath();
      g.arc(R.x + j * R.p + R.cs / 2, R.y + R.cs + 8, 4, 0, 7);
      g.fillStyle = on ? COL.ch1 : COL.screen;
      g.fill();
      g.strokeStyle = on ? COL.ch1 : COL.grid2;
      g.lineWidth = 1;
      g.stroke();
    }
  }
  drawJoints(g, pins, (p) => [Q.lxL(p.lane), p.at]);
  masterInfo(g, s, pt, Q.lx + 30, B[0].by + B[0].bh - 12);
  const R1 = B[1].R,
    R2 = B[2].R,
    R3 = B[3].R,
    sz = MR.cs;
  flowPip(
    g,
    s,
    pt,
    0,
    1,
    [
      [MR.out, MR.mid],
      [MR.out, B[0].by + 11],
      [Q.lxL(1), B[0].by + 11],
      [Q.lxL(1), B[1].by + 5],
      [R1.slot, B[1].by + 5],
      [R1.slot, R1.mid],
    ],
    sz,
  );
  flowPip(
    g,
    s,
    pt,
    1,
    2,
    [
      [R1.out, R1.mid],
      [R1.out, B[1].by + 11],
      [ch, B[1].by + 11],
      [ch, B[2].by + 5],
      [R2.slot, B[2].by + 5],
      [R2.slot, R2.mid],
    ],
    sz,
  );
  flowPip(
    g,
    s,
    pt,
    2,
    3,
    [
      [R2.out, R2.mid],
      [R2.out, B[2].by + 11],
      [ch, B[2].by + 11],
      [ch, B[3].by + 5],
      [R3.slot, B[3].by + 5],
      [R3.slot, R3.mid],
    ],
    sz,
  );
  flowPip(
    g,
    s,
    pt,
    3,
    0,
    [
      [R3.out, R3.mid],
      [R3.out, B[3].by + 11],
      [Q.lxL(2), B[3].by + 11],
      [Q.lxL(2), B[0].by + 5],
      [MR.slot, B[0].by + 5],
      [MR.slot, MR.mid],
    ],
    sz,
  );
}
