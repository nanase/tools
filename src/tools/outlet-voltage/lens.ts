/** 図の上の拡大図: 部屋のコンセント・つなぎ間違いの所・変圧器の中 */
import { f1, type Iso, type Pt, type Vec3 } from '@lib/gfx/iso';
import { APPLIANCE, MIS_ROOM, type RoomIndex } from './circuit';
import { nameColor, ring, text } from './draw';
import { cord, strandsOf, wallWires } from './house';
import { toward } from './layout';
import { faceOf, holeAt, outletArt, UNIT } from './outlet-art';
import { type Sheet, zoomed } from './sheet';
import type { Wire } from './supply';
import { COIL_R, coils, coilsName } from './transformer';

/** 拡大した丸。inside は丸の中の絵で、center を原点にしない。from からの引き出し線を付ける */
function lens(
  sh: Sheet,
  id: string,
  center: Pt,
  r: number,
  inside: string,
  from: { at: Pt; r: number; exit?: Pt },
  o: { warn?: boolean } = {},
): string {
  const color = o.warn ? 'var(--warn)' : 'var(--ink-2)',
    a = from.exit ?? toward(center, from.at, r),
    b = toward(from.at, center, from.r);
  sh.defs.push(`<clipPath id="${id}"><circle cx="${f1(center[0])}" cy="${f1(center[1])}" r="${r}"/></clipPath>`);
  return (
    `<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" stroke="${color}" stroke-width="${o.warn ? 1.6 : 1.2}"/>` +
    (o.warn ? '' : ring(from.at, from.r, color, 1.6)) +
    `<g clip-path="url(#${id})">${inside}</g>${ring(center, r, color, o.warn ? 2.2 : 1.6)}`
  );
}
const backdrop = (cls: string, [x, y]: Pt, r: number): string =>
  `<rect class="${cls} fx" x="${f1(x - r)}" y="${f1(y - r)}" width="${r * 2}" height="${r * 2}"/>`;

/** 部屋のコンセントの拡大図と、家電の名前・電圧 */
export function roomLens(sh: Sheet, i: RoomIndex): void {
  const { L, c } = sh,
    { I, narrow } = L,
    { r, k } = L.lens,
    y0 = L.roomY(i),
    y = L.outletY(i),
    z = L.outletZ(i),
    face = faceOf(c, i),
    center: Pt = narrow
      ? [350, I.pt(0, 0, L.roomZ(i))[1] - 65]
      : [I.pt(0, y0 + 1.75, 0)[0] + 6, I.pt(0, y0 + 1.75, L.roomH)[1] - 84],
    J = zoomed(I, k, [0.04, y, z + 0.02], center),
    inside =
      backdrop(`w${i}`, center, r) +
      wallWires(sh, i, J, narrow ? 1.6 : 1.7) +
      outletArt(J, y, z, face, c.on[i]) +
      (narrow ? '' : holeNames(sh, i, J)) +
      cord(sh, i, J, narrow ? 5 : 7);
  sh.put(
    'lens',
    lens(sh, `ov-lens${i}`, center, r, inside, {
      at: I.pt(0.04, y, z),
      r: narrow ? 15 : 22,
      /* 広い画面では、引き出し線が窓や時計にかからない向きに出す */
      exit: narrow ? undefined : [center[0] - 0.64 * r, center[1] + 0.768 * r],
    }),
  );
  sh.spots.set(`o${i}L`, holeAt(J, y, z, face, 'hot'));
  sh.spots.set(`o${i}N`, holeAt(J, y, z, face, 'back'));

  const { appliance, watts } = c.rooms[i],
    p: Pt = narrow
      ? [396, I.pt(0, 0, L.roomZ(i))[1] + 53]
      : [I.pt(L.depth, y0 + 1.75, 0)[0] - 26, I.pt(L.depth, y0 + 1.75, 0)[1] + 56],
    o = { anchor: 'end', halo: narrow && i < 2 ? 'var(--gr)' : 'var(--sw-t)' } as const;
  sh.put(
    'labels',
    sh.label([p[0], narrow ? center[1] - r - 6 : p[1] - 32], `${APPLIANCE[appliance]} ${watts} W`, {
      ...o,
      halo: narrow ? 'var(--gr)' : o.halo,
      fill: 'var(--ink-2)',
    }),
    sh.label(p, '', { ...o, size: narrow ? 22 : 32, bold: true, attr: `data-volts="${i}"` }),
    sh.label([p[0], p[1] + (narrow ? 14 : 20)], '', { ...o, bold: true, attr: `data-state="${i}"` }),
  );
}
/** 上の口の両脇に、つながっている線の名前を書く */
function holeNames(sh: Sheet, i: RoomIndex, J: Iso): string {
  const { L } = sh,
    [a, b] = strandsOf(sh, i).map((s) => s.net as Wire),
    three = sh.c.rooms[i].appliance === 'fan',
    name = (w: Wire, x: number, y: number) =>
      `<text x="${x}" y="${y}" style="fill:color-mix(in srgb, ${w === 'N' ? '#5b6a72' : nameColor(w)} 62%, #10181c)">${w}</text>`;
  return `<g transform="${J.mX(0.045, L.outletY(i), L.outletZ(i), UNIT)}" font-size="10" font-weight="700" text-anchor="middle">${
    three ? name(a, -20, -44) + name(b, 20, -44) : name(b, -21, -46) + name(a, 21, -46)
  }</g>`;
}

/** コンセントの線のつなぎ目の拡大図。つなぎ間違いでは、本来のつなぎ先（中性線）を破線の輪で示す */
export function tapLens(sh: Sheet): void {
  const { L, c } = sh,
    mis = c.fault === 'mis',
    back = c.backOf(MIS_ROOM),
    { I, narrow, wires, tap, branch } = L,
    neutralLast = wires[wires.length - 1] === 'N',
    center: Pt = narrow ? [114, neutralLast ? 269 : 250] : [392, 63],
    r = narrow ? 38 : 60,
    wrong = tap(MIS_ROOM, 'L2', -1.1),
    right: Vec3 = narrow ? [wrong[0], L.riserY('N'), wrong[2]] : [wrong[0], wrong[1], L.busZ('N')],
    J = zoomed(
      I,
      narrow ? 2.5 : 2.9,
      /* つなぎ間違いでは 2 つのつなぎ先の間を、ふだんは中性線のつなぎ目を真ん中にする */
      mis ? [wrong[0], (wrong[1] + right[1]) / 2, (wrong[2] + right[2]) / 2 - (narrow ? 0 : 0.03)] : right,
      center,
    ),
    /** 幹線の、つなぎ目から a〜b [m] の範囲 */
    along = (w: Wire, a: number, b: number): Vec3[] =>
      narrow
        ? [
            [wrong[0], L.riserY(w), wrong[2] + a],
            [wrong[0], L.riserY(w), wrong[2] + b],
          ]
        : [
            [wrong[0], wrong[1] + a, L.busZ(w)],
            [wrong[0], wrong[1] + b, L.busZ(w)],
          ],
    draw = (w: Wire, ps: readonly Vec3[]) => sh.indoor(w, J.path(ps), narrow ? 1.7 : 1.9),
    a = J.pt(...wrong),
    /* 中性線がいちばん下の方式では、破線の輪がコンセントへ下りる線に重ならないよう横へずらす */
    b = J.pt(right[0], right[1] - (!narrow && neutralLast ? 0.12 : 0), right[2]),
    [big, small] = narrow ? [10, 8] : [15, 12],
    nameAt = (w: Wire): Vec3 =>
      narrow
        ? [wrong[0], L.riserY(w), wrong[2] - 0.2]
        : [wrong[0], wrong[1] + (neutralLast ? (w === 'N' ? -0.29 : -0.19) : w === 'N' ? 0.3 : -0.31), L.busZ(w)],
    inside =
      backdrop(narrow ? 'wh' : 'w0', center, r) +
      wires
        .toReversed()
        .map((w) => draw(w, along(w, -1.4, !narrow && w === 'L1' ? 0.143 : 1.4)))
        .join('') +
      draw('L1', branch(MIS_ROOM, 'L1', 0)) +
      draw(back, branch(MIS_ROOM, back, -1.1)) +
      (mis
        ? sh.joint(a, 'L2', narrow ? 5 : 8) +
          ring(a, big, 'var(--warn)', 2.6) +
          ring(b, small, 'var(--surface)', 4.6) +
          ring(b, small, 'var(--ink)', 2.2, 'stroke-dasharray="3.5 3"')
        : sh.joint(J.pt(...right), 'N', narrow ? 5 : 8) + ring(J.pt(...right), big, 'var(--ink)', 2)) +
      wires
        .map((w) => {
          const [x, y] = J.pt(...nameAt(w));
          /* 丸の縁で切れる名前は書かない */
          if (Math.hypot(x - center[0], y - center[1]) > r - (narrow ? 7 : 12)) return '';
          return text([x, y + 3], w, {
            size: narrow ? 8.5 : 11,
            bold: true,
            anchor: 'middle',
            fill: nameColor(w),
            halo: 'var(--surface)',
          });
        })
        .join('');
  sh.put(
    'lens',
    lens(sh, 'ov-lens-tap', center, r, inside, { at: sh.pt(mis ? wrong : right), r: narrow ? 7 : 10 }, { warn: mis }),
  );
  const [x, y] = center,
    title = mis ? { bold: true, fill: 'var(--warn)' } : { bold: true },
    name = '電球の線のつなぎ目',
    /* 中性線が切れているときに、家の配線の全体が正しいと読ませない */
    state = mis ? 'つなぎ間違い' : c.fault === 'cut' ? 'つなぎ目は正しい' : '正しい配線',
    note = mis ? '破線が正しい位置' : '';
  const [tx, ty, gap] = narrow ? [x + 8, y + r + 13, 12.5] : [x - r - 12, 48, 18],
    o = narrow ? ({ anchor: 'middle', halo: 'var(--gr)' } as const) : ({ anchor: 'end' } as const);
  sh.put(
    'labels',
    sh.label([tx, ty], name, narrow ? { ...o, size: 9.5 } : o),
    sh.label([tx, ty + gap], state, { ...o, ...title, size: narrow ? 10.5 : L.font }),
    note && sh.label([tx, ty + gap * 2], note, narrow ? { ...o, size: 9 } : o),
  );
}

/** 変圧器の中の巻線 */
export function coilLens(sh: Sheet): void {
  const { L, c } = sh,
    { I, narrow, tank: t } = L,
    center: Pt = narrow ? [44, 330] : [98, 548],
    r = narrow ? 40 : COIL_R,
    [tx, ty] = I.pt(t.x + t.depth, (t.y0 + t.y1) / 2 - (narrow ? 0 : 0.24), (t.z0 + t.z1) / 2),
    /* 狭い画面では、端子の名前にかからない所へ寄せる */
    at: Pt = narrow ? [tx - 26, ty + 4] : [tx, ty];
  sh.put(
    'lens',
    lens(
      sh,
      'ov-lens-coil',
      center,
      r,
      `<g transform="translate(${center.join(' ')}) scale(${(r / COIL_R).toFixed(3)})"><circle class="hs fy" r="${COIL_R}"/>${coils(c.system, !narrow)}</g>`,
      { at, r: narrow ? 15 : 22 },
    ),
  );
  sh.put(
    'labels',
    sh.label([center[0], center[1] - r - 8], narrow ? '巻線' : coilsName(c.system), {
      anchor: 'middle',
      halo: narrow ? 'var(--gr)' : undefined,
    }),
  );
}
