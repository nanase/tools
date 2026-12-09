import { type Config, simulate } from '../../../src/tools/spi/bus';
import { COL_W, colHeight } from '../../../src/tools/spi/column';
import { drawBus } from '../../../src/tools/spi/fig';
import { readCols, sayColor } from '../../../src/tools/spi/paint';
import { drawWhole, drawZoom, wholeAt, zoomWin } from '../../../src/tools/spi/waveform';
import { canvas, type Scenes } from '../support';

const BASE: Config = {
  mode: 0,
  order: 'msb',
  f: 1e6,
  len: 0.1,
  conn: 'cs',
  dest: 0,
  both: false,
  data: [0x2a, 0x07, 0x5a],
};

/** 1 回の通信を模擬し、配線図（広い・狭い）・全体の波形・拡大を、始め・半ば・終わりの位置で描く */
function draw(c: Partial<Config>) {
  const s = simulate({ ...BASE, ...c }),
    wide = canvas(640, 240),
    narrow = canvas(COL_W - 100, colHeight(s.chain)),
    whole = canvas(640, 150),
    zoom = canvas(640, 250);
  for (const pt of [0, s.dur * 0.25, s.dur * 0.6, s.dur]) {
    drawBus(wide, s, pt);
    drawBus(narrow, s, pt);
    drawWhole(whole, s, pt, 640);
    drawZoom(zoom, s, pt);
  }
  return {
    dur: s.dur,
    chain: s.chain,
    samples: s.samples.length,
    win: zoomWin(s, s.dur * 0.5, 640),
    at: [0, 100, 320, 700].map((x) => wholeAt(whole, s, x)),
    h: colHeight(s.chain),
  };
}

/** 4 つのモード・個別の CS の宛先・デイジーチェーン・同時選択・LSB・遅い配線を描く */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  return {
    mode0: () => draw({}),
    mode1: () => draw({ mode: 1, dest: 2 }),
    mode2: () => draw({ mode: 2, dest: 1 }),
    mode3: () => draw({ mode: 3, dest: 1, order: 'lsb' }),
    both: () => draw({ both: true }),
    chain: () => draw({ conn: 'chain' }),
    chain3: () => draw({ conn: 'chain', mode: 2, data: [0xff, 0x00, 0xa5] }),
    fast: () => draw({ f: 20e6, len: 0.5, dest: 1, mode: 3 }),
    colors: () => (['m', 's', 'x', null] as const).map(sayColor),
    colW: () => COL_W,
  };
};
