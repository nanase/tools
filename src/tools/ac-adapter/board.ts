/** 基板とケースの立体: circuit.ts の回路から、部品と配線を組む */
import { NETS, pin } from './circuit';
import { rotZ } from './matrix';
import { at, diode, dip, elcap, fuse, Kit, mosfet, pads, plug, resistor, trace, transformer, tray, usb } from './parts';
import { linesOf } from './route';
import { box, cyl, Shape, slab, tube } from './shape';
import type { Stage } from './stage';

const mid = (a: string, b: string): readonly [number, number] => {
  const [p, q] = [pin(a), pin(b)];
  return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
};
/** はんだの小さい部品 */
const FINE = /^(U1|U2|C2|J1|Q1|R2)/;
export function buildBoard(st: Stage): Kit {
  const k = new Kit(st);
  tray(k, -57, 81, 25, -6.5, 2.5, 'case', 3);
  plug(k, 'plug', -56, -1.2, 3);
  /* 刃から基板へ立ち上がる足 */
  const legs = new Shape();
  for (const q of [pin('PL.L'), pin('PL.N')])
    legs.add(box(q[0] - 0.35, q[0] + 0.35, -2, 1.5, q[1] - 1, q[1] + 1, 0.05));
  k.put('plug', 'brass', legs);
  k.put('pcb', 'pcb', slab(-55, 78, -1.6, 0, -18.6, 24.6, 1, 0.1));
  for (const [n, d] of Object.entries(NETS)) {
    const s = new Shape();
    for (const { ps, w } of linesOf(n)) s.add(trace(ps, w));
    k.put(d.id, d.mat, s);
    /* はんだは配線の組の名前で置き、選んだ段と一緒に明るくする */
    for (const [fine, r] of [
      [true, 0.85],
      [false, 1.25],
    ] as const) {
      const q = d.pins.filter((v) => FINE.test(v) === fine).map(pin);
      if (q.length) k.put(d.id, 'tin', pads(q, r));
    }
  }
  fuse(k, 'fuse', ...mid('F1.1', 'F1.2'), 11.2);
  for (const r of ['D1', 'D2', 'D3', 'D4'] as const) {
    const [x, z] = mid(`${r}.A`, `${r}.K`);
    diode(k, 'di', x, z, pin(`${r}.K`)[0] > pin(`${r}.A`)[0] ? 1 : -1, 5.6, 1.7, 5.5);
  }
  elcap(k, 'cin', ...mid('C1.+', 'C1.-'), 6.4, 19, 'sleeve', 1.35);
  mosfet(k, 'fet', pin('Q1.D')[0], pin('Q1.D')[1] - 4.9, 16.6, 5.5, 3);
  dip(k, 'ic', -8, 12, 9.8, 6.4, 4, 0, [1]);
  elcap(k, 'ic2', ...mid('C2.+', 'C2.-'), 2.2, 6.4, 'sleeve2', 2.6);
  resistor(k, 'ic2', ...mid('R1.1', 'R1.2'), 0, 3.8);
  resistor(k, 'rg', ...mid('R2.1', 'R2.2'), 0, 2.83);
  resistor(k, 'rs', ...mid('R3.1', 'R3.2'), 0, 4);
  transformer(
    k,
    'tr',
    20,
    18.5,
    14,
    at(25, 0, 0),
    ['P1', 'P2', 'S1', 'S2'].map((n) => [pin(`T1.${n}`)[0] - 25, pin(`T1.${n}`)[1]] as const),
  );
  diode(k, 'd2', ...mid('D5.A', 'D5.K'), 1, 6.2, 2.2, 5);
  elcap(k, 'cout', ...mid('C3.+', 'C3.-'), 4.2, 12, 'sleeve2', 1.35);
  usb(k, 'usb', 68, 0);
  /* USB の口の後ろから下りる足 */
  const l = new Shape();
  for (const n of ['1', '2', '3', '4']) {
    const [x, z] = pin(`J1.${n}`);
    l.add(
      tube(
        [
          [x, 0, z],
          [x, 2.6, z],
          [x + 0.6, 3.3, z],
          [x + 2.4, 3.4, z],
        ],
        0.32,
        8,
        3,
      ),
    );
  }
  k.put('usb', 'tin', l);
  resistor(k, 'r4', ...mid('R4.1', 'R4.2'), Math.PI / 2, 4.2);
  dip(k, 'pc', 25, 19, 4.8, 6.4, 2, Math.PI / 2, [], false);
  zener(k, 'zd', ...mid('Z1.K', 'Z1.A'), 4.5);
  k.put('floor', 'floor', cyl(260, -7.6, -6.6, 64, 0.1));
  return k;
}
/** ガラスの小さなダイオード。線のある側（カソード）が左 */
function zener(k: Kit, id: string, x: number, z: number, half: number): void {
  const y = 1.5,
    q = rotZ(-Math.PI / 2);
  k.put(id, 'amber', cyl(1.05, -2.2, 2.2, 24, 0.5), at(x, y, z, q));
  k.put(id, 'black', cyl(1.1, -1.7, -1, 24, 0.03), at(x, y, z, q));
  k.put(
    id,
    'tin',
    tube(
      [
        [x - half, 0, z],
        [x - half, y - 0.4, z],
        [x - half + 0.4, y, z],
        [x + half - 0.4, y, z],
        [x + half, y - 0.4, z],
        [x + half, 0, z],
      ],
      0.3,
      6,
      3,
    ),
  );
}
