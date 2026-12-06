import { CRYSTALS } from '../../../src/tools/crystal-oscillator/crystals';
import { drawMap, drawQ, type MapAxis, mapPick, stateColors } from '../../../src/tools/crystal-oscillator/fig';
import { type Parts, solve } from '../../../src/tools/crystal-oscillator/model';
import { canvas, type Scenes } from '../support';

/** 水晶ごとに、共振の鋭さ（Q）と、発振する範囲の 2 つの平面（C1×C2・Rd×C）を描く。既定の部品の値のまま、C1 を動かした場合も */
export default (): Scenes => {
  stateColors();
  const out: Scenes = {};
  for (const x of CRYSTALS)
    out[x.id] = () => {
      const p: Parts = { ...x.def },
        axes: MapAxis[] = ['c', 'rd'],
        maps = axes.map((a) => {
          const m = drawMap(canvas(360, 220), x, p, a);
          return { w: m.w, h: m.h, pick: mapPick(m, 100, 100).map((v) => v.toPrecision(9)) };
        });
      drawQ(canvas(360, 160), solve(x, p));
      return { st: solve(x, p).st, maps };
    };
  out['move-c1'] = () => {
    const x = CRYSTALS[0],
      p: Parts = { ...x.def, c1: x.def.c1 * 4, rd: x.def.rd * 5 },
      r = solve(x, p);
    drawMap(canvas(300, 200), x, p, 'c');
    drawMap(canvas(300, 200), x, p, 'rd');
    drawQ(canvas(300, 140), r);
    return { st: r.st };
  };
  return out;
};
