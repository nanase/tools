/** 家の中: 部屋・コンセントまでの線・幹線・分電盤・アース */
import { f1, type Iso, type Pt, type Vec3 } from '@lib/gfx/iso';
import { applianceArt, HEATER } from './appliances';
import { bodyCircuit } from './body-circuit';
import { APPLIANCE, LEAK_ROOM, MIS_ROOM, type RoomIndex } from './circuit';
import { line, pill, ring, text } from './draw';
import { bed, bench, hall, plant, rug, shelf, sofa, wallClock, windowOn } from './furniture';
import { type Net, WALL_X } from './layout';
import { rod, sourceEarthPath } from './outdoors';
import { faceOf, outletArt, plugEnd } from './outlet-art';
import { currentPath, person, puddle, reachArea, shocked, shockPath, tingle } from './person';
import { type Phasor, sum } from './phasor';
import type { Sheet } from './sheet';
import { amps, TRIPPED } from './words';

/** 部屋へ分かれる線の並び。slot はコンセントの中心からのずれ */
interface Strand {
  net: Net;
  slot: number;
  current: () => Phasor;
}
export function strandsOf({ c }: Sheet, i: RoomIndex): Strand[] {
  const r = c.rooms[i];
  if (r.appliance === 'fan')
    return (
      [
        ['L1', -1.35],
        ['L2', 0.45],
        ['L3', -0.45],
      ] as const
    ).map(([net, slot]) => ({ net, slot, current: () => c.motorCurrent(net) }));
  return [
    { net: r.hot, slot: 0, current: () => c.hotCurrent(i) },
    { net: c.backOf(i), slot: -1.1, current: () => c.backCurrent(i) },
  ];
}
/** アースの線の並びの位置。日本の電球のコンセントには接地極がないので、線を引かない */
const EARTH_SLOT = 1.1;
function earthSlot({ c }: Sheet, i: RoomIndex): number | null {
  if (!c.earth || (c.supply.toGround && i === 0)) return null;
  return c.rooms[i].appliance === 'fan' ? 1.35 : EARTH_SLOT;
}
/** 壁の中の線を、投影 I で描く。拡大図では k 倍の太さにする */
export function wallWires(sh: Sheet, i: RoomIndex, I: Iso, k = 1): string {
  const pe = earthSlot(sh, i),
    draw = (n: Net, slot: number) => sh.indoor(n, I.path(sh.L.branch(i, n, slot)), k);
  return (
    (pe === null ? '' : draw('E', pe)) +
    strandsOf(sh, i)
      .reverse()
      .map((s) => draw(s.net, s.slot))
      .join('')
  );
}

/** 建物の床と、分電盤のある壁 */
export function shell(sh: Sheet): void {
  const { L } = sh,
    { I, roomW, depth, roomH, endY, narrow } = L;
  if (narrow) {
    sh.put('outdoor', I.top('shg', -0.1, 0.3, depth + 0.5, roomW + 1.4));
    sh.put('shell', I.box('wh', -0.12, roomW, 0, 0, endY, L.wallTop));
    return;
  }
  sh.put('outdoor', I.top('shg', 0, endY + 0.2, depth + 0.45, 3 * roomW + 0.3));
  sh.put(
    'shell',
    slab(sh, endY, 0, 0),
    I.top('fo ft', 0, endY, depth, 0, 0),
    I.box('wh', -0.12, endY, 0, 0, 0, roomH),
    I.qX('hd', 0.005, endY, 0, 0, 0.1),
    hall(I, endY),
  );
}
const slab = ({ L: { I, depth } }: Sheet, y0: number, y1: number, z: number): string =>
  I.box('fh', -0.12, y0, z - 0.2, depth, y1, z);
function roomShell(sh: Sheet, i: RoomIndex): string {
  const { I, depth, roomW, roomH, roomY, roomZ } = sh.L,
    y = roomY(i),
    z = roomZ(i);
  let planks = '';
  for (let k = 1; k < depth / 0.43; k++)
    planks += I.path([
      [k * 0.43, y, z],
      [k * 0.43, y + roomW, z],
    ]);
  return (
    slab(sh, y, y + roomW, z) +
    I.top('fo ft', 0, y, depth, y + roomW, z) +
    `<path class="ov-plank" d="${planks}"/>` +
    I.box(`w${i}`, -0.12, y, z, 0, y + roomW, z + roomH) +
    I.qX('hd', 0.005, y, y + roomW, z, z + 0.1)
  );
}

/** 家電の後ろに置く家具と、手前に置く家具 */
function furnish({ L, c }: Sheet, i: RoomIndex): { rear: string; back: string; front: string } {
  const { I, roomY, roomZ, narrow } = L,
    y = roomY(i),
    { system } = c,
    shop = system === 'v',
    none = { rear: '', back: '', front: '' };
  if (narrow) return i < 2 ? { ...none, rear: rug(I, 0.45, y + 0.4, roomZ(i), 1.1, 1.15) } : none;
  if (i === 0)
    return {
      rear: windowOn(I, y + 1.62, 1.62) + (shop ? '' : rug(I, 0.62, y + 1.25, 0, 1.55, 1.5)),
      back: shop ? shelf(I, 0.06, y + 2.42) : sofa(I, 0.1, y + 1.96),
      front: plant(I, 2.25, y + 3.15),
    };
  if (i === 1)
    return {
      ...none,
      rear: wallClock(I, y + 1.62, 1.32) + rug(I, 0.85, y + 1.35, 0, 1.3, 1.3),
      back: shelf(I, 0.06, y + 2.42),
    };
  if (shop) return { ...none, back: bench(I, 0.12, y + 2.2) };
  if (system === 'eu') return { ...none, back: plant(I, 0.35, y + 3.1) };
  return { ...none, rear: rug(I, 1.35, y + 0.5, 0, 0.9, 1.0), front: bed(I, 1.45, y + 1.45) };
}

/** プラグから家電までのコードの道筋 */
function cordPath({ L, c }: Sheet, i: RoomIndex, I: Iso): string {
  const a = c.rooms[i].appliance,
    [ax, ay, z] = L.applianceAt(i),
    y = L.outletY(i),
    { dir, s } = I,
    [px, py] = plugEnd(I, y, L.outletZ(i)),
    p = (...v: number[]) => v.map(f1).join(' ');
  if (a === 'aircon') {
    const [qx, qy] = I.pt(0.14, L.narrow ? 1.24 : L.roomY(i) + 1.55, z + 1.76);
    return `M${p(px, py)}C${p(px + dir * s * 0.1, py + s * 0.5, qx - (L.narrow ? 0.02 : 0.05) * s, qy + s * 1.15, qx, qy)}`;
  }
  const side = { lamp: 0.05, heater: 0.36, tv: 0.7, fan: 0.3 }[a],
    [qx, qy] = a === 'lamp' ? I.pt(ax + 0.05, ay - dir * side, z + 0.52) : I.pt(ax - 0.1, ay - dir * side, z + 0.12),
    [fx, fy] = I.pt(0.5, y + dir * 0.06, z);
  return `M${p(px, py)}C${p(px - s * 0.05, py + s * 0.35, fx - s * 0.1, fy, fx + s * 0.2, fy + s * 0.08)}S${p(qx - s * 0.25, qy + s * 0.12, qx, qy)}`;
}
export const cord = (sh: Sheet, i: RoomIndex, I: Iso, w: number): string =>
  `<g opacity="${sh.c.on[i] ? 1 : 0.5}">${line(cordPath(sh, i, I), 'var(--ov-cord)', w)}</g>`;

/** 家電の明かりの広がり。部屋の壁と床の形に切り抜く */
const GLOW: Readonly<Record<string, { color: string; at: Vec3 }>> = {
  lamp: { color: 'var(--ov-glow)', at: [0, 0, 1.02] },
  heater: { color: '#ff8038', at: [0.3, 0, 0.3] },
  tv: { color: '#8fc6ea', at: [0.2, 0, 0.7] },
};
function glowArt(sh: Sheet, i: RoomIndex): string {
  const { L, c } = sh,
    { I, depth, roomW, roomH } = L,
    a = c.rooms[i].appliance,
    g = GLOW[a];
  if (!g) return '';
  const [ax, ay, z] = L.applianceAt(i),
    y0 = L.roomY(i),
    y1 = y0 + roomW,
    top = z + roomH,
    [gx, gy] = I.pt(ax + g.at[0], ay + g.at[1], z + g.at[2]),
    inside = I.path([
      [0, y0, top],
      [0, y1, top],
      [0, y1, z],
      [depth, y1, z],
      [depth, y0, z],
      [0, y0, z],
    ]),
    stop = (at: number, o: number) => `<stop offset="${at}" stop-color="${g.color}" stop-opacity="${o}"/>`;
  sh.defs.push(
    `<clipPath id="ov-room${i}"><path d="${inside}Z"/></clipPath>`,
    `<radialGradient id="ov-glow${i}">${stop(0, 0.9)}${stop(0.35, 0.45)}${stop(1, 0)}</radialGradient>`,
  );
  return `<g clip-path="url(#ov-room${i})"><ellipse data-fx="glow" data-room="${i}" data-r="${L.narrow ? 62 : 98}" cx="${f1(gx)}" cy="${f1(gy)}" fill="url(#ov-glow${i})" opacity="0"/></g>`;
}

export function room(sh: Sheet, i: RoomIndex, flash: boolean): void {
  const { L, c } = sh,
    { I } = L,
    { appliance } = c.rooms[i],
    pe = earthSlot(sh, i),
    f = furnish(sh, i);
  const branch = (net: Net, slot: number, current: () => Phasor) =>
    sh.branches.set(net, [...(sh.branches.get(net) ?? []), { room: i, slot, current }]);
  for (const { net, slot, current } of strandsOf(sh, i)) {
    branch(net, slot, current);
    sh.flow(net, I.path(L.branch(i, net, slot)), current);
  }
  if (pe !== null) branch('E', pe, () => [0, 0]);
  sh.put(
    'rooms',
    roomShell(sh, i),
    L.narrow ? '' : I.box('wh', 0, L.roomY(i) - 0.05, 0, L.depth, L.roomY(i) + 0.05, 0.26),
    f.rear,
    wallWires(sh, i, I),
    outletArt(I, L.outletY(i), L.outletZ(i), faceOf(c, i), c.on[i]),
    f.back,
    glowArt(sh, i),
    cord(sh, i, I, L.narrow ? 2 : 2.8),
    `<g class="ov-btn" data-appliance="${i}" role="button" tabindex="0" aria-pressed="${c.on[i]}" aria-label="${APPLIANCE[appliance]}${c.broken[i] ? 'を新しい物に替える' : 'の電源'}">${applianceArt(L, appliance, i, c.broken[i])}</g>`,
    f.front,
  );
  if (i === MIS_ROOM) {
    const wrong = c.fault === 'mis';
    sh.put(
      'lens',
      ring(
        sh.pt(L.tap(i, c.backOf(i), -1.1)),
        L.narrow ? 7 : 10,
        wrong ? 'var(--warn)' : 'var(--ink-2)',
        wrong ? 2.4 : 1.6,
      ),
    );
  }
  if (i === LEAK_ROOM) {
    const [ax, ay, z] = L.applianceAt(i);
    /* ストーブの前の面の、つまみの下を測る */
    sh.spots.set('case', I.on(ax + HEATER.depth, ay - (I.dir * HEATER.w) / 2, z + HEATER.h, 0.735, 0.2));
    if (c.fault === 'leak') victim(sh, flash);
  }
}

/** 漏電のマークと、ストーブの横に立つ人。flash は、遮断器が切れるまでの一瞬の電撃を見せるか */
function victim(sh: Sheet, flash: boolean): void {
  const { L, c } = sh,
    { I, narrow } = L,
    [ax, ay, z] = L.applianceAt(LEAK_ROOM),
    [bx, by] = I.pt(ax, ay + I.dir * 0.1, z + 0.86),
    away = c.touch ? 0 : 1,
    foot: Vec3 = narrow ? [1.12, 2.02 + 0.16 * away, z] : [2.05, ay - 0.5 - 0.2 * away, z],
    hand = c.touch ? I.on(ax + HEATER.depth, ay - (I.dir * HEATER.w) / 2, z + HEATER.h, 0.03, 0.03) : null,
    live = !!hand && (!c.tripped || flash),
    /* 手が離せなくなる大きさから、強い電撃として描く */
    hit = live && c.leak.body >= 0.01;
  sh.put(
    'rooms',
    c.wet ? puddle(I, foot) : '',
    `<g transform="translate(${f1(bx)} ${f1(by - 8)}) scale(${narrow ? 0.8 : 1.05})"><path d="M5-13L-7 4h7l-4 14L10-1H3l3-12z" fill="var(--warn)" stroke="var(--w1-t)" stroke-width="1.4" stroke-linejoin="round"/></g>`,
    `<g class="ov-btn" data-person role="button" tabindex="0" aria-pressed="${c.touch}" aria-label="ストーブに触れる人">${reachArea(I, foot)}${
      hit ? shocked(I, foot, hand, !!c.tripped) : person(I, foot, hand)
    }</g>`,
    hand && live && !flash ? shockPath(I, foot, hand, !hit) + (hit ? '' : tingle(I, hand)) : '',
  );
  if (live && !flash) bodyReturn(sh, foot, !hit);
  wetButton(sh);
  if (c.touch) return;
  const [x, y] = I.pt(...foot);
  sh.put(
    'labels',
    `<g class="ov-btn" data-person>${sh.label([x, y + (narrow ? 15 : 22)], '押すと触れる', { anchor: 'middle', halo: 'var(--fo-t)' })}</g>`,
  );
}

/** 人の体を通った電流が、床と大地を通って変圧器の接地へ戻る道。faint は、感じる程度の小さい電流 */
function bodyReturn(sh: Sheet, foot: Vec3, faint: boolean): void {
  const { L, c } = sh,
    { narrow, depth, roomW, sourceRod: src } = L,
    way: Vec3[] = narrow
      ? [
          [foot[0], roomW, foot[2]],
          [WALL_X, roomW + 0.88, foot[2]],
          [WALL_X, roomW + 0.88, 0],
        ]
      : [
          [depth + 0.22, foot[1], 0],
          [depth + 0.22, 0.3, 0],
          [depth + 1.1, -0.5, 0],
        ],
    [x, y] = narrow ? [112, 612] : [150, 398];
  sh.put('earthing', currentPath(L.I.path([foot, ...way, src]), faint));
  sh.put('labels', narrow ? bodyCircuit(70, 392, c.wet, true) : bodyCircuit(204, 498, c.wet, false));
  sh.put(
    'labels',
    sh.label([x, y], `${narrow ? '人' : '人を通る電流'} ${amps(c.leak.body)}`, {
      anchor: 'middle',
      bold: true,
      fill: 'var(--warn)',
    }),
  );
}
/** 人の足もとの床をぬらす・拭くボタン */
function wetButton(sh: Sheet): void {
  const { L, c } = sh,
    { narrow } = L,
    name = c.wet ? '床を拭く' : '床をぬらす',
    at: Pt = narrow ? [212, 470] : [612, 566],
    to = L.I.pt(narrow ? 1.55 : 2.4, L.roomY(LEAK_ROOM) + (narrow ? 1.5 : 2.2), L.roomZ(LEAK_ROOM));
  sh.put(
    'controls',
    `<g class="ov-btn" data-wet role="button" tabindex="0" aria-label="${name}">${pill(at, name, narrow, to)}</g>`,
  );
}

/** 幹線。分電盤から出て、部屋ごとに線を分ける */
export function trunk(sh: Sheet): void {
  const { L } = sh,
    { I, narrow } = L,
    layer = narrow ? 'riser' : 'bus',
    along = (p: Vec3) => (narrow ? -p[2] : p[1]);
  for (const n of ['E', ...L.wires.toReversed()] as Net[]) {
    const list = (sh.branches.get(n) ?? [])
      .map((b) => ({ ...b, at: L.tap(b.room, n, b.slot) }))
      .sort((a, b) => along(a.at) - along(b.at));
    if (!list.length) continue;
    const pts = [n === 'E' ? L.earthBar : L.board(n), ...list.map((b) => b.at)];
    sh.put(layer, sh.indoor(n, I.path(pts)));
    list.forEach((b, k) => {
      sh.put('joints', sh.joint(sh.pt(b.at), n));
      /* この区間には、先の部屋すべての電流が流れる */
      if (n !== 'E') sh.flow(n, I.path([pts[k], pts[k + 1]]), () => sum(list.slice(k).map((q) => q.current())));
    });
  }
}

/** アース。日本では家の接地の棒へ、ほかでは分電盤で中性線へつなぐ */
export function earthing(sh: Sheet): void {
  const { L, c } = sh,
    { I, narrow, houseRod: rodAt, earthBar: bar } = L,
    x = WALL_X,
    join = (...ds: string[]) => ds.map((d, i) => (i ? d.replace('M', 'L') : d)).join('');
  if (!c.earth) return;
  /* 漏電したストーブから、アースの線をたどって分電盤まで戻る道筋 */
  const back = I.path(L.branch(LEAK_ROOM, 'E', EARTH_SLOT).reverse()),
    down: Vec3[] = narrow
      ? [[x, bar[1], 0.02]]
      : [
          [x, bar[1], 0.02],
          [L.depth + 0.03, bar[1], 0.02],
        ],
    head = (z: number): Vec3 => [rodAt[0], rodAt[1], z],
    leak = c.leak;
  if (!c.supply.toGround) {
    const n: Vec3 = narrow ? [x, L.riserY('N'), 11.05] : [x, L.endY + 0.25, L.busZ('N')],
      bond = I.path([n, narrow ? [x, bar[1], n[2]] : [x, n[1], bar[2]], bar]);
    sh.put(narrow ? 'riser' : 'earthing', sh.indoor('E', bond));
    sh.put('board', sh.joint(sh.pt(n), 'N'));
    return;
  }
  const start: Vec3 = narrow ? [x, bar[1], L.tap(2, 'E', 0)[2]] : bar;
  sh.put('earthing', rod(L, rodAt), sh.indoor('E', I.path([start, ...down, head(0.02), head(narrow ? 0.4 : 0.36)])));
  const [rx, ry] = sh.pt(rodAt);
  if (!narrow) sh.put('labels', sh.label([rx - 14, ry + 14], '家の接地', { anchor: 'end' }));
  if (!c.leaking) return;
  /* 大地を通って変圧器の接地へ戻る電流 */
  const src = L.sourceRod,
    up = sourceEarthPath(L).reverse(),
    tap = L.tap(LEAK_ROOM, 'E', EARTH_SLOT),
    [sx, sy] = sh.pt(src),
    mid: Pt = [(rx + sx) / 2, (ry + sy) / 2],
    a = amps(leak.amps);
  sh.put('outdoor', line(I.path([rodAt, src]), 'var(--warn)', narrow ? 6 : 9, 'opacity=".35"'));
  sh.flow(
    'E',
    join(back, I.path([tap, ...(narrow ? [] : [bar]), ...down, head(0)]), I.path([src, ...up.slice(1)])),
    () => c.leakCurrent,
  );
  sh.put(
    'labels',
    sh.label([mid[0] - (narrow ? 0 : 6), mid[1] + (narrow ? 16 : -15)], narrow ? `大地 ${a}` : `大地を通る電流 ${a}`, {
      anchor: 'middle',
      bold: true,
      fill: 'var(--warn)',
    }),
  );
}

/** 切れた物の名前のラベル。分電盤と合わせて、押すと入れ直すボタンにする。狭い画面では p が左の端、広い画面では真ん中 */
function trippedTag([x, y]: Pt, box: Pt, name: string, narrow: boolean): string {
  const [size, sub, h] = narrow ? [13, 11.5, 38] : [14, 12, 44],
    lines = narrow ? [name, '遮断・押すと復帰'] : [`${name}が遮断`, '押すと復帰'],
    w = Math.max(lines[0].length * size, lines[1].length * sub) + (narrow ? 12 : 22),
    left = narrow ? x : x - w / 2,
    row = (dy: number, s: string, px: number, bold: boolean) =>
      text([left + w / 2, y + dy], s, { size: px, bold, anchor: 'middle', fill: 'var(--surface)' });
  return (
    `<g class="ov-btn" data-reset role="button" tabindex="0" aria-label="${name}を入れ直す"><circle cx="${f1(box[0])}" cy="${f1(box[1])}" r="${narrow ? 26 : 32}" fill="transparent"/>` +
    `<rect class="ov-tag" x="${f1(left)}" y="${f1(y - h / 2)}" width="${f1(w)}" height="${h}" rx="5"/>` +
    `${row(-4, lines[0], size, true)}${row(narrow ? 12 : 14, lines[1], sub, false)}</g>`
  );
}
export function breaker(sh: Sheet): void {
  const { L, c } = sh,
    { I, narrow, wires } = L,
    off = !!c.tripped,
    z1 = narrow ? 12.85 : L.busZ('L1') + 0.17,
    z0 = narrow ? 12.02 : L.busZ(wires[wires.length - 1]) - 0.17,
    h = z1 - z0,
    right = narrow ? L.roomW + 0.06 : -0.72,
    w = narrow ? L.riserY('L1') + 0.12 - right : 0.6,
    /* 画面の左の端 */
    left = narrow ? right + w : right - w,
    [y0, y1] = narrow ? [right, left] : [left, right],
    r2 = (v: number) => v.toFixed(3),
    p = narrow ? I.pt(0, L.roomW - 0.08, z1) : I.pt(0, -1.0, z0),
    [cx, cy] = I.pt(0.12, (y0 + y1) / 2, (z0 + z1) / 2);
  sh.put(
    'board',
    /* 切れたときは、分電盤のまわりを赤く光らせ、切れた物の名前をラベルで出す */
    off
      ? `<ellipse class="ov-alarm" cx="${f1(cx)}" cy="${f1(cy)}" rx="${narrow ? 34 : 42}" ry="${narrow ? 38 : 48}"/>`
      : '',
    I.box('mt', 0, y0, z0, 0.12, y1, z1) +
      `<g transform="${I.mX(0.12, left, z1)}"><rect class="dk fx" x=".1" y=".08" width="${r2(w - 0.2)}" height="${r2(h - 0.16)}" rx=".03"/><rect class="ho" x="${r2(w / 2 - 0.08)}" y="${r2(h * 0.2)}" width=".16" height="${r2(h * 0.6)}" rx=".02"/><rect ${
        off ? 'fill="var(--warn)"' : 'class="hd"'
      } x="${r2(w / 2 - 0.1)}" y="${r2(h * (off ? 0.55 : 0.22))}" width=".2" height="${r2(h * 0.26)}" rx=".02"/></g>`,
  );
  if (c.tripped)
    sh.put(
      'controls',
      trippedTag(narrow ? [p[0] - 2, p[1] + 14] : [p[0], p[1] + 24], [cx, cy], TRIPPED[c.tripped], narrow),
    );
  else
    sh.put(
      'labels',
      sh.label([p[0], p[1] + (narrow ? 12 : 20)], '分電盤', {
        size: narrow ? 10 : L.font,
        anchor: narrow ? undefined : 'middle',
        halo: 'var(--wh-x)',
      }),
    );
}
