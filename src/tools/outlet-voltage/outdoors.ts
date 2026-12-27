/** 家の外: 地面・電柱と変圧器・引き込み線・接地 */
import { f1, type Iso, type Pt, type Vec3 } from '@lib/gfx/iso';
import { line, nameColor } from './draw';
import { neighbor } from './furniture';
import type { Layout } from './layout';
import type { Sheet } from './sheet';

export function ground(sh: Sheet): void {
  const { L } = sh,
    { I, W, H, narrow } = L,
    joints = (ys: readonly number[], xs: readonly number[], x0: number, x1: number, y: number) =>
      `<path class="ov-tile" d="${ys
        .map((k) =>
          I.path([
            [x0, k, 0],
            [x1, k, 0],
          ]),
        )
        .join('')}${xs
        .map((x) =>
          I.path([
            [x, -y, 0],
            [x, y, 0],
          ]),
        )
        .join('')}"/>`,
    range = (a: number, b: number, step: number) =>
      Array.from({ length: Math.ceil((b - a) / step) }, (_, i) => a + i * step);
  sh.put('outdoor', `<path class="gr" d="M0 0H${W}V${H}H0z"/>`);
  if (narrow) {
    sh.put(
      'outdoor',
      I.box('hg', -2.6, -30, 0, -2.1, 30, 0.7),
      I.top('sw ft', -0.9, -30, 40, 30),
      joints(range(-12, 20, 1), range(0.6, 8, 1.5), -0.9, 20, 20),
    );
    return;
  }
  sh.put(
    'outdoor',
    /* 生け垣・歩道・縁石・車道 */
    I.box('hg', -3.3, -30, 0, -2.75, 30, 0.75),
    I.top('sw ft', -1.6, -30, 6.7, 30),
    I.top('sw fy', 6.7, -30, 6.85, 30),
    I.top('rd', 6.85, -30, 30, 30),
    I.top('mk', 7.15, -30, 7.29, 30),
    joints(range(-16, 24, 1), [0.4, 2.4, 4.4], -1.6, 6.7, 30),
    ...range(-8, 20, 3).map((k) => I.top('mk', 10.2, k, 10.35, k + 1.6)),
    neighbor(I, -9.1, 7.7, -4.2, 13.1, 2.7, 1.3),
  );
}

/** がいし */
const insulator = (I: Iso, x: number, y: number, z: number): string =>
  I.cyl('wh2', x, y, 0.05, z, z + 0.07) +
  I.cyl('wh2', x, y, 0.035, z + 0.07, z + 0.13) +
  I.cyl('wh2', x, y, 0.045, z + 0.13, z + 0.19);

/** 電柱に付ける、住所の表示板 */
const plateOn = (I: Iso, x: number, y: number): string =>
  `<g transform="${I.mX(x, y, 2.5)}"><rect class="pf" width=".2" height=".62"/><rect class="b2" x=".02" y=".03" width=".16" height=".16"/><path class="ov-ln" d="M.05 .27H.15M.05 .35H.15M.05 .43H.15M.05 .51H.12" stroke="var(--ho)" stroke-width=".018"/></g>`;

export function pole(sh: Sheet): void {
  const { L, c } = sh,
    { I, narrow, tank: t } = L,
    { x, y, h, r } = L.pole,
    arm = h - 0.45,
    armY = narrow ? [y - 1.5, y + 0.4] : [y - 0.9, y + 1.5],
    fins = Array.from(
      { length: 7 },
      (_, k) =>
        `<rect class="mt fy" x="${(0.12 + k * 0.125).toFixed(3)}" y=".2" width=".05" height="${(t.z1 - t.z0 - 0.45).toFixed(2)}"/>`,
    ).join(''),
    /* 高圧線は、三相の変圧器なら 3 本、単相なら 2 本 */
    highY = (c.supply.hot.L3 ? [0.12, 0.48, 0.84] : [0.2, 0.76]).map((k) => t.y0 + k * (t.y1 - t.y0));
  sh.put(
    'outdoor',
    I.top('shg', x - 0.1, y - 0.16, x + 0.5, y + 0.16),
    I.cyl('po', x, y, r, 0, h),
    narrow ? '' : plateOn(I, x + 0.155, y - 0.11),
    I.box('mt', t.x, t.y0, t.z0, t.x + t.depth, t.y1, t.z1),
    I.box('hs', t.x - 0.05, t.y0 - 0.05, t.z1, t.x + t.depth + 0.05, t.y1 + 0.05, t.z1 + 0.09),
    `<g transform="${I.mX(t.x + t.depth, narrow ? t.y1 : t.y0, t.z1)}">${fins}</g>`,
    I.box('po', x + 0.12, armY[0], arm, x + 0.24, armY[1], arm + 0.12),
    ...highY.map((hy, k) => {
      const [ax, ay] = I.pt(x + 0.18, hy, arm + 0.3),
        [bx, by] = I.pt(t.x + 0.3, hy, t.z1 + 0.27),
        far = I.pt(x - 0.1, hy, arm + 0.3)[1],
        [sag, rise, gap] = narrow ? [6, 14, 4] : [18, 70, 12];
      return (
        insulator(I, x + 0.18, hy, arm + 0.12) +
        insulator(I, t.x + 0.3, hy, t.z1 + 0.09) +
        line(
          `M${f1(ax)} ${f1(ay)}Q${f1(ax - 60)} ${f1(ay - sag + k * 2)} -20 ${f1(far - rise + k * gap)}M${f1(ax)} ${f1(ay)}Q${f1(ax + 8)} ${f1((ay + by) / 2)} ${f1(bx)} ${f1(by)}`,
          'var(--ink-2)',
          1.3,
        )
      );
    }),
  );
}

/** 地面に打ち込んだ接地の棒 */
export const rod = ({ I, narrow }: Layout, [x, y]: Vec3): string =>
  I.top('shg', x - 0.05, y - 0.1, x + 0.3, y + 0.1) + I.cyl('cu', x, y, narrow ? 0.06 : 0.055, 0, 0.42);

/** 変圧器の中性線から接地の棒までの線の道筋。棒の頭の高さで終わる */
export function sourceEarthPath({ terminal, sourceRod: [x, y], tank, narrow }: Layout): Vec3[] {
  const [tx, ty, tz] = terminal('N'),
    a: Vec3 = [tx + 0.02, ty + (narrow ? -0.12 : 0.16), tz - 0.03],
    z = tank.z0 - 0.18;
  return [a, [a[0], a[1], z], [x, a[1], z], [x, y, z], [x, y, 0.4]];
}

/** 引き込み線と変圧器の端子。戻り値は中性線の真ん中の点で、切るボタンをつなぐ */
export function service(sh: Sheet): Pt {
  const { L, c } = sh,
    { I, narrow } = L;
  sh.put('service', sh.outdoor('E', I.path(sourceEarthPath(L))));
  let middle: Pt = [0, 0];
  for (const w of L.wires) {
    const a = I.pt(...L.terminal(w)),
      e = L.entry(w),
      b = I.pt(...e),
      sag = narrow ? 5 : 16,
      q: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + sag * 2],
      mid: Pt = [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4],
      /* 壁に着いてから分電盤まで */
      tail = I.path([e, ...(narrow ? [[e[0], L.riserY(w), e[2]] as Vec3] : []), L.board(w)]).replace('M', 'L'),
      from = `M${f1(a[0])} ${f1(a[1])}`,
      to = `${f1(b[0])} ${f1(b[1])}${tail}`;
    if (w === 'N') middle = mid;
    if (w === 'N' && c.fault === 'cut') sh.put('service', cutWire(sh, a, b, mid, sag, from, to));
    else {
      const d = `${from}Q${f1(q[0])} ${f1(q[1])} ${to}`;
      sh.put('service', sh.outdoor(w, d));
      sh.flow(w, d, () => c.serviceCurrent(w));
    }
    sh.spots.set(`t${w}`, a);
    sh.put(
      'joints',
      bushing(a, narrow ? 0.7 : 1),
      sh.joint(a, w),
      sh.label([a[0] - (narrow ? 9 : 12), a[1] + (narrow ? 4 : 5)], w, {
        size: narrow ? 10.5 : L.font,
        bold: true,
        anchor: 'end',
        fill: nameColor(w),
        halo: 'var(--surface)',
      }),
    );
  }
  sh.put('joints', rod(L, L.sourceRod));
  if (!narrow) {
    const [x, y] = sh.pt(L.sourceRod);
    sh.put('labels', sh.label([x - 36, y + 20], '変圧器の接地'));
  }
  return middle;
}
/** 途中で切れた中性線。電柱の側と家の側に分け、切り口に銅の線を見せる */
function cutWire(sh: Sheet, a: Pt, b: Pt, mid: Pt, sag: number, from: string, to: string): string {
  const [gap, drop, tip, w] = sh.L.narrow ? [8, 5, 3, 2] : [14, 6, 4, 3],
    slope = (b[1] - a[1]) / (b[0] - a[0]),
    l: Pt = [mid[0] - gap, mid[1] - gap * slope],
    r: Pt = [mid[0] + gap, mid[1] + gap * slope],
    bend = (p: Pt) => `Q${f1((p[0] + mid[0]) / 2)} ${f1((p[1] + mid[1]) / 2 + sag / 2)}`,
    copper = (x: number, y: number, dir: number) => `M${f1(x)} ${f1(y + drop)}l${dir * 2} ${tip}`;
  return (
    sh.outdoor('N', `${from}${bend(a)} ${f1(l[0])} ${f1(l[1])}l-1 ${drop}`) +
    sh.indoor('N', `M${f1(r[0])} ${f1(r[1] + drop)}l-1 ${-drop}${bend(b)} ${to}`) +
    line(copper(l[0] - 1, l[1], -1) + copper(r[0], r[1], 1), 'var(--cu-t)', w)
  );
}
/** 変圧器の端子のがいし */
const bushing = (p: Pt, k: number): string =>
  `<g transform="translate(${f1(p[0])} ${f1(p[1])}) scale(${k})"><rect class="wh2 fx" x="-7" y="-5" width="4" height="10" rx="1"/><rect class="wh2 fy" x="-3.5" y="-6.5" width="4" height="13" rx="1"/></g>`;

/** 大地の電圧を測る点 */
export function groundSpot(sh: Sheet): void {
  const { L } = sh,
    { I, narrow } = L,
    [x, y] = L.ground,
    p = I.pt(x, y, 0),
    soil = (rx: number, ry: number, c: string) =>
      `<ellipse cx="${f1(p[0])}" cy="${f1(p[1])}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
  sh.put(
    'outdoor',
    ...(narrow
      ? [soil(13, 6.5, '#8a6446'), soil(8.5, 4, '#6d4c34')]
      : [soil(19, 9.5, '#8a6446'), soil(13, 6.2, '#6d4c34')]),
    I.cyl('po', x, y, narrow ? 0.06 : 0.065, 0, 0.38),
  );
  sh.put(
    'labels',
    sh.label([p[0] - (narrow ? 22 : 30), p[1] + 2], narrow ? '大地' : '大地（測定点）', { anchor: 'end' }),
  );
  sh.spots.set('ground', I.pt(x, y, 0.36));
}
