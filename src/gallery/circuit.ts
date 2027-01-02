/** 部品の見本の、立体の回路図。lib/circuit/board/kit.ts の部品を向き・種類・状態ごとに並べる */
import { Kit } from '@lib/circuit/board/kit';
import { Rig } from '@lib/circuit/board/rig';
import type { Now } from '@lib/circuit/board/stage';
import type { Frame } from '@lib/circuit/board/view';
import { $ } from '@lib/ui/dom';

const V = 6;
/** 線の電圧: 正・0 V・負 */
const NOW: Omit<Now, 'dt'> = {
  n: { p: V, g: 0, m: -V },
  I: { a: 1 },
  vmax: V,
  down: {},
  lit: { on: 1, 'on-glass': 0.75, fl: 1 },
  off: [],
  turn: { bat: Math.PI, sw: Math.PI / 2, needle: 0.5 },
};

/** 上の段は縦向き、中の段は横向き、下の段は向きが決まっている部品 */
function parts(f: Frame): Kit {
  const b = new Kit(f);
  b.wire('p', 'M20 20H440').wire('g', 'M20 160H640').wire('m', 'M20 330H620');
  b.battery('v', 40, 90, 45, 1, { n: 2 }).battery('v', 95, 90, 45, 1, { n: 2, name: 'bat' });
  b.supply('dc', 'v', 165, 90, 40, -1).supply('ac', 'v', 235, 90, 40, 1, true);
  b.resistor('v', 290, 90, 30, 'p', 'g', 1000).resistor('v', 325, 90, 45, 'p', 'm', 4700);
  b.bulb('on', 375, 90, 'p', 'g').bulb('off', 420, 90, 'p', 'g');
  b.turnDiode('d1', 'pn', 'v', 480, 90, 'p', 'g', 1).turnDiode('d2', 'zd', 'v', 545, 90, 'p', 'g', -1);
  b.turnDiode('d3', 'ph', 'v', 610, 90, 'p', 'g', 1);
  b.battery('h', 75, 225, 45, 1, { n: 2 }).battery('h', 75, 280, 45, -1, { marks: false });
  b.supply('dch', 'h', 200, 215, 45, 1).supply('ach', 'h', 200, 280, 45, 1, true);
  b.resistor('h', 310, 215, 30, 'g', 'm', 220).resistor('h', 310, 280, 40, 'g', 'm', 330, {
    body: 24,
    R: 9.2,
    bare: true,
  });
  b.turnDiode('e1', 'sb', 'h', 405, 225, 'g', 'm', 1).turnDiode('e2', 'vc', 'h', 490, 225, 'g', 'm', -1);
  b.turnDiode('e3', 'ph', 'h', 580, 225, 'g', 'm', 1);
  b.wire('p', 'M55 400H120').wire('g', 'M55 430V372').wire('m', 'M200 400H280');
  b.lever('sw', 55, 400, 34, '切り替えスイッチ').meter('needle', 160, 400, 40);
  b.speaker(320, 400, 32, 'p', 'g').flash('fl', 400, 400, 'p', 'g').hole(450, 400);
  b.ear(505, 400, 'p', 'g', 20).can(580, 400, 'p', 'g', 10e-6);
  b.read(405, 265, '電圧', '−6.0 V').hue('m').read(490, 265, '電流', '12.0 mA').tint('#ffd84a');
  return b;
}
/** 電池と抵抗器の、閉じた回路 */
function loop(f: Frame): Kit {
  const b = new Kit(f);
  b.wire('p', 'M20 35V10H140V35').wire('g', 'M20 85V110H140V85');
  b.battery('v', 20, 60, 15, -1).resistor('v', 140, 60, 25, 'p', 'g', 470);
  return b.flow([
    {
      k: 'a',
      p: [
        [
          [20, 35],
          [20, 10],
          [140, 10],
          [140, 110],
          [20, 110],
          [20, 35],
        ],
      ],
    },
  ]);
}

function open(id: string, f: Frame, make: (f: Frame) => Kit): void {
  const box = $(id),
    rig = new Rig(box, f, {
      speed: () => 1,
      ready() {
        const b = make(f);
        rig.show(id, () => b);
        const draw = () => {
          rig.update({ ...NOW, turn: { ...NOW.turn, ...b.turned }, dt: 0 });
          requestAnimationFrame(draw);
        };
        draw();
      },
      lost() {},
      fail: (e) => {
        box.textContent = String(e);
      },
    });
}
export function drawBoards(): void {
  open('#board', { cx: 330, cy: 220, hw: 330, hh: 225, fit: [0, 0, 660, 440], board: [-200, -100, 860, 540] }, parts);
  open('#fixed', { cx: 80, cy: 60, hw: 80, hh: 70, fit: [0, 0, 160, 120], board: [-900, -40, 1060, 160] }, loop);
}
