import { drawBoard } from '../../../src/tools/uart/board';
import { readCols, sayColor } from '../../../src/tools/uart/paint';
import { type Config, simulate } from '../../../src/tools/uart/sim';
import { drawWhole, drawZoom, wholeAt, zoomWin } from '../../../src/tools/uart/waveform';
import { canvas, type Scenes } from '../support';

/** 1 回の通信を模擬し、配線図（広い・狭い）・拡大・全体の波形を、始め・読み取りの途中・終わりの位置で描く */
function draw(c: Partial<Config>) {
  const s = simulate({
      text: 'Hi',
      baud: 9600,
      err: 0,
      noise: false,
      f: { data: 8, parity: 'n', stop: 1 },
      ...c,
    }),
    wide = canvas(740, 214),
    narrow = canvas(330, 214),
    zoom = canvas(710, 150),
    whole = canvas(710, 104);
  for (const pt of [0, s.dur * 0.2, s.dur * 0.47, s.dur]) {
    drawBoard(wide, s, pt);
    drawBoard(narrow, s, pt);
    drawZoom(zoom, s, pt);
    drawWhole(whole, s, pt, 710);
  }
  return {
    dur: s.dur,
    win: zoomWin(s, s.dur * 0.5, 710),
    at: [0, 100, 320, 700].map((x) => wholeAt(whole, s, x)),
  };
}

/** 標準・ずれによるエラー・パリティと雑音・7 ビットとストップ 2 ビット・文字なしを描く */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  return {
    plain: () => draw({}),
    fast: () => draw({ err: 7 }),
    slow: () => draw({ err: -8 }),
    parity: () => draw({ noise: true, f: { data: 8, parity: 'e', stop: 1 } }),
    seven: () => draw({ baud: 115200, f: { data: 7, parity: 'o', stop: 2 } }),
    utf8: () => draw({ text: 'あ ' }),
    empty: () => draw({ text: '' }),
    colors: () => (['s', 'x', null] as const).map(sayColor),
  };
};
