/** SPI のページの配線図（横に並べる形）: 上に線、下にマスタと 3 台の箱 */

import { mix } from '@lib/gfx/color';
import { DEVS, LEDS, modeFits, type Sim, stateAt } from './bus';
import { COL, font, type G, lineCol } from './paint';
import { flowPip, isSent, regDraw, regGeo } from './reg';
import {
  DIM,
  devBox,
  drawJoints,
  drawLanes,
  driving,
  faint,
  type Lane,
  lanesOf,
  laneUsed,
  masterInfo,
  masterPins,
  modeTag,
  type Pin,
  route,
} from './wiring';

function rowGeo(w: number, h: number, nLane: number) {
  const narrow = w < 560,
    ly = (k: number) => 14 + k * 14,
    x0 = narrow ? 34 : 40,
    lx = x0 + 6,
    sg = narrow ? 8 : 14;
  const bw = (w - 6 - lx - 3 * sg) / 4,
    by = ly(nLane - 1) + 16,
    bh = h - by - 6;
  const cs = Math.max(5, Math.min(17, (bw - 16) / 9.3)),
    gx = Math.max(1, cs * 0.12);
  /* レジスタは箱の上の縁から下げ、SCK・CS の端子が升に当たらないようにする */
  const boxes = [0, 1, 2, 3].map((k) => {
    const bx = lx + k * (bw + sg);
    return { bx, R: regGeo(bx + (bw - 9 * (cs + gx)) / 2 + 3, by + 22, cs) };
  });
  return { narrow, ly, x0, bw, by, bh, boxes };
}
type Geo = ReturnType<typeof rowGeo>;
function rowLabels(g: G, Gm: Geo, lanes: Lane[], pins: Pin[]): void {
  font(g, 11, 700, true);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  lanes.forEach((L, k) => {
    g.globalAlpha = laneUsed(pins, k) ? 1 : DIM;
    g.fillStyle = L.col;
    g.fillText(L.name, 4, Gm.ly(k));
  });
  g.globalAlpha = 1;
}
/** 端子の配線（横に並べる形）。縦の線分は、交わるだけの線の所を空ける */
function rowTaps(g: G, Gm: Geo, lanes: Lane[], pins: Pin[]): void {
  const ys = lanes.map((_, k) => Gm.ly(k));
  for (const p of pins) {
    const { R } = Gm.boxes[p.dev],
      L = lanes[p.lane],
      y = Gm.ly(p.lane);
    faint(g, p.on, () => {
      if (p.kind === 'stub')
        route(
          g,
          [
            [p.at, y],
            [p.at, Gm.by],
          ],
          mix(L.col, COL.screen, 0.4),
          ys,
          [],
          false,
          1.4,
        );
      else if (p.kind === 'in')
        route(
          g,
          [
            [p.at, y],
            [p.at, R.y - 2],
          ],
          L.col,
          ys,
          [],
          true,
        );
      else if (p.kind === 'out')
        route(
          g,
          [
            [p.at, R.y],
            [p.at, y + 2],
          ],
          L.col,
          ys,
          [],
          true,
        );
      else {
        /* 切り離された出口: 線の手前で開いたスイッチ */
        route(
          g,
          [
            [p.at, R.y],
            [p.at, Gm.by - 6],
          ],
          mix(L.col, COL.screen, 0.5),
          ys,
          [],
          false,
          1.6,
        );
        g.strokeStyle = COL.ink3;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(p.at, Gm.by - 6);
        g.lineTo(p.at + 6, y + 12);
        g.moveTo(p.at, y);
        g.lineTo(p.at, y + 6);
        g.stroke();
      }
    });
  }
}

/** 個別の CS: マスタと 3 台を横に並べ、上の 6 本の線でつなぐ */
export function busCS(g: G, s: Sim, pt: number, w: number, h: number): void {
  const Gm = rowGeo(w, h, 6),
    lanes = lanesOf(s, pt),
    MR = Gm.boxes[0].R;
  const pins: Pin[] = masterPins(s, [3, 4, 5], MR.out, MR.slot, (j, n) => MR.x + MR.w * ((j + 1) / (n + 1)));
  DEVS.forEach((_, k) => {
    const R = Gm.boxes[k + 1].R,
      on = s.sel.includes(k);
    pins.push(
      { lane: 2, at: R.out, on, kind: on && driving(s, pt, k + 1) ? 'out' : 'cut', dev: k + 1 },
      { lane: 0, at: R.x + R.w * 0.33, on, kind: 'stub', dev: k + 1 },
      { lane: 3 + k, at: R.x + R.w * 0.67, on, kind: 'stub', dev: k + 1 },
      { lane: 1, at: R.slot, on, kind: 'in', dev: k + 1 },
    );
  });
  /* 箱 → 線 → 端子の配線 → レジスタ → つながる点 → 進むビット */
  devBox(g, Gm.boxes[0].bx, Gm.by, Gm.bw, Gm.bh, {
    on: true,
    col: COL.m,
    icon: 'm',
    name: 'マスタ',
    tag: modeTag(s.c.mode, Gm.narrow),
    ty: MR.cs + 26,
  });
  DEVS.forEach((d, k) => {
    faint(g, s.sel.includes(k), () =>
      devBox(g, Gm.boxes[k + 1].bx, Gm.by, Gm.bw, Gm.bh, {
        on: s.sel.includes(k),
        col: COL.s,
        icon: d.k,
        name: d.name,
        tag: modeTag(d.mode, Gm.narrow),
        tagBad: !modeFits(d.mode, s.c.mode),
        ty: MR.cs + 26,
      }),
    );
  });
  drawLanes(g, lanes, pins, Gm.ly, Gm.x0, true);
  rowLabels(g, Gm, lanes, pins);
  rowTaps(g, Gm, lanes, pins);
  const stM = stateAt(s.devs[0], pt);
  regDraw(g, stM, MR, pt, s, isSent(stM));
  DEVS.forEach((_, k) => {
    const on = s.sel.includes(k),
      st = stateAt(s.devs[k + 1], pt);
    faint(g, on, () => regDraw(g, st, Gm.boxes[k + 1].R, pt, s, on && isSent(st)));
  });
  drawJoints(g, pins, (p) => [p.at, Gm.ly(p.lane)]);
  if (!Gm.narrow && Gm.bh > 100) masterInfo(g, s, pt, Gm.boxes[0].bx + 8, Gm.by + MR.cs + 26 + 52);
  const ly = Gm.ly,
    SR = Gm.boxes[s.sel[0] + 1].R;
  flowPip(
    g,
    s,
    pt,
    0,
    s.sel[0] + 1,
    [
      [MR.out, MR.mid],
      [MR.out, ly(1)],
      [SR.slot, ly(1)],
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
      [SR.out, ly(2)],
      [MR.slot, ly(2)],
      [MR.slot, MR.mid],
    ],
    MR.cs,
  );
}

/** デイジーチェーン: マスタ・LED 3・2・1 と並べ、右の LED 1 から左へ押し出す */
export function busChain(g: G, s: Sim, pt: number, w: number, h: number): void {
  const Gm = rowGeo(w, h, 4),
    lanes = lanesOf(s, pt),
    MR = Gm.boxes[0].R,
    at = (i: number) => Gm.boxes[4 - i];
  const pins: Pin[] = masterPins(s, [3], MR.out, MR.slot, (j, n) => MR.x + MR.w * ((j + 1) / (n + 1)));
  for (const i of [1, 2, 3]) {
    const R = at(i).R,
      dev = 4 - i;
    pins.push(
      { lane: 0, at: R.x + R.w * 0.33, on: true, kind: 'stub', dev },
      { lane: 3, at: R.x + R.w * 0.67, on: true, kind: 'stub', dev },
    );
    if (i === 1) pins.push({ lane: 1, at: R.slot, on: true, kind: 'in', dev });
    if (i === 3) pins.push({ lane: 2, at: R.out, on: true, kind: 'out', dev });
  }
  devBox(g, Gm.boxes[0].bx, Gm.by, Gm.bw, Gm.bh, {
    on: true,
    col: COL.m,
    icon: 'm',
    name: 'マスタ',
    tag: modeTag(s.c.mode, Gm.narrow),
    ty: MR.cs + 26,
  });
  for (const i of [1, 2, 3]) {
    const { name, mode } = LEDS[i - 1];
    devBox(g, at(i).bx, Gm.by, Gm.bw, Gm.bh, {
      on: true,
      col: COL.s,
      icon: 'led',
      name,
      tag: modeTag(mode, Gm.narrow),
      tagBad: !modeFits(mode, s.c.mode),
      ty: MR.cs + 36,
    });
  }
  drawLanes(g, lanes, pins, Gm.ly, Gm.x0, true);
  rowLabels(g, Gm, lanes, pins);
  rowTaps(g, Gm, lanes, pins);
  /* LED どうしのつなぎ: 前の出口から次の入口へ、箱のすぐ上を通る */
  for (const i of [2, 3]) {
    const P = at(i - 1).R,
      R = at(i).R;
    route(
      g,
      [
        [P.out, P.y],
        [P.out, Gm.by - 7],
        [R.slot, Gm.by - 7],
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
    const R = at(i).R,
      dv = s.devs[i],
      st = stateAt(dv, pt);
    regDraw(g, st, R, pt, s, isSent(st));
    /* 8 個の LED。CS が上がると受け取った値で光る */
    const lit = pt >= s.tUp ? (dv.got.at(-1) ?? 0) : 0,
      r = Math.max(2, Math.min(4.5, R.p * 0.3));
    for (let j = 0; j < 8; j++) {
      const on = (lit >> (7 - j)) & 1;
      g.beginPath();
      g.arc(R.x + j * R.p + R.cs / 2, R.y + R.cs + 9, r, 0, 7);
      g.fillStyle = on ? COL.ch1 : COL.screen;
      g.fill();
      g.strokeStyle = on ? COL.ch1 : COL.grid2;
      g.lineWidth = 1;
      g.stroke();
    }
  }
  drawJoints(g, pins, (p) => [p.at, Gm.ly(p.lane)]);
  if (!Gm.narrow && Gm.bh > 100) masterInfo(g, s, pt, Gm.boxes[0].bx + 8, Gm.by + MR.cs + 26 + 52);
  const ly = Gm.ly,
    R1 = at(1).R,
    R2 = at(2).R,
    R3 = at(3).R,
    sz = MR.cs,
    yl = Gm.by - 7;
  flowPip(
    g,
    s,
    pt,
    0,
    1,
    [
      [MR.out, MR.mid],
      [MR.out, ly(1)],
      [R1.slot, ly(1)],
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
      [R1.out, yl],
      [R2.slot, yl],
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
      [R2.out, yl],
      [R3.slot, yl],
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
      [R3.out, ly(2)],
      [MR.slot, ly(2)],
      [MR.slot, MR.mid],
    ],
    sz,
  );
}
