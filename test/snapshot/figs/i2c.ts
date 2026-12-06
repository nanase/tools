import { ABSENT, type Config, simulate } from '../../../src/tools/i2c/bus';
import { drawBus, drawWhole, drawZoom, readCols, roleColor, wholeAt, zoomWin } from '../../../src/tools/i2c/fig';
import { canvas, type Scenes } from '../support';

const BASE: Config = {
  mode: 'sm',
  rp: 4.7e3,
  cb: 100e-12,
  vdd: 3.3,
  op: 'w',
  addr: 0x48,
  data: [0x2a, 0x07],
  stretch: false,
  multi: false,
  sync: true,
};

/** 1 回の通信を模擬し、配線図・全体の波形・拡大の 3 つを、始め・半ば・終わりの位置で描く */
function draw(c: Partial<Config>) {
  const s = simulate({ ...BASE, ...c }),
    bus = canvas(640, 230),
    whole = canvas(640, 150),
    zoom = canvas(640, 250);
  for (const pt of [0, s.dur * 0.2, s.dur * 0.5, s.dur]) {
    drawBus(bus, s, pt);
    drawWhole(whole, s, pt, 640);
    drawZoom(zoom, s, pt);
  }
  return {
    res: s.res,
    frames: s.frames.length,
    dur: s.dur,
    period: s.period,
    win: zoomWin(s, s.dur * 0.5, 640),
    at: [0, 100, 320, 700].map((x) => wholeAt(whole, s, x)),
  };
}

/** 書き込み・読み出し・速度・宛先なし・クロックの引き延ばし・2 台目のマスタ・遅い立ち上がりを描く */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  return {
    write: () => draw({}),
    read: () => draw({ op: 'r', addr: 0x50 }),
    fast: () => draw({ mode: 'fm', rp: 2.2e3, addr: 0x68 }),
    plus: () => draw({ mode: 'fp', rp: 1e3, op: 'r', addr: 0x68 }),
    nack: () => draw({ addr: ABSENT }),
    stretch: () => draw({ stretch: true, op: 'r' }),
    multi: () => draw({ multi: true }),
    slow: () => draw({ mode: 'fm', rp: 10e3, cb: 400e-12, vdd: 5 }),
    colors: () => (['m', 'm2', 's', 'x', null] as const).map((r) => roleColor(r ?? 'x')),
  };
};
