import {
  drawBox,
  drawLedger,
  drawTape,
  drawTemp,
  fitBox,
  kelvin,
  readCols,
} from '../../../src/tools/maxwell-demon/fig';
import { Gas, type Mode } from '../../../src/tools/maxwell-demon/gas';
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
