import { drawBox, fitBox } from '../../../src/tools/maxwell-demon/box';
import { drawLedger, drawTape, drawTemp, kelvin, readCols } from '../../../src/tools/maxwell-demon/fig';
import { Gas, type Mode } from '../../../src/tools/maxwell-demon/gas';
import type { RoomSpec } from '../../../src/tools/maxwell-demon/rooms';
import { canvas, type Scenes } from '../support';

/** 悪魔 4 種を、client.ts と同じ Gas(20) で一定の秒数進めて描く。収支と記憶の枠は消去の前後も */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  const out: Scenes = {};
  const modes: Mode[] = ['temp', 'press', 'none', 'hand'];
  for (const m of modes) {
    out[m] = () => {
      const gas = new Gas(20);
      gas.mode = m;
      const cvBox = canvas(420, 260),
        cvTemp = canvas(300, 160),
        cvLed = canvas(300, 160),
        cvTape = canvas(300, 60);
      const draw = (): void => {
        fitBox(cvBox, 440);
        drawBox(cvBox, gas);
        drawTemp(cvTemp, gas);
        drawLedger(cvLed, gas);
        drawTape(cvTape, gas);
      };
      draw();
      gas.run(0.5);
      draw();
      if (m === 'hand') {
        gas.setHand(true);
        gas.run(0.3);
        draw();
      }
      gas.run(2);
      draw();
      const { N, T } = gas.stats();
      return { N, T: T.map(kelvin), meas: gas.meas, tape: gas.tape.length };
    };
  }
  const rooms: [string, RoomSpec, Mode][] = [
    ['扉 3 枚', { layout: 'half', doors: 3, gap: 0.2, len: 0 }, 'temp'],
    ['通路', { layout: 'half', doors: 1, gap: 0.2, len: 0.3 }, 'rule'],
    ['真ん中の部屋', { layout: 'core', doors: 4, gap: 0.2, len: 0 }, 'slow'],
    ['真ん中の部屋と通路', { layout: 'core', doors: 2, gap: 0.2, len: 0.2 }, 'press'],
  ];
  for (const [nm, spec, m] of rooms)
    out[nm] = () => {
      const gas = new Gas(40);
      gas.setRooms(spec);
      gas.mode = m;
      gas.reset(40);
      const cvBox = canvas(420, 260),
        cvTemp = canvas(300, 160),
        cvTape = canvas(300, 60);
      gas.run(1);
      fitBox(cvBox, 440);
      drawBox(cvBox, gas);
      drawTemp(cvTemp, gas);
      drawTape(cvTape, gas);
      return { N: gas.stats().N, meas: gas.meas };
    };
  out.erase = () => {
    const gas = new Gas(20);
    gas.cap = 16;
    const cvLed = canvas(300, 160),
      cvTape = canvas(300, 60);
    gas.run(3);
    drawLedger(cvLed, gas);
    drawTape(cvTape, gas);
    gas.erase();
    gas.run(0.2);
    drawLedger(cvLed, gas);
    drawTape(cvTape, gas);
    return { erased: gas.erased, tape: gas.tape.length };
  };
  return out;
};
