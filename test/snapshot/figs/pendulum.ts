import { Figure, type Target } from '../../../src/tools/pendulum/fig';
import { driveOf, type Plant, rodLen } from '../../../src/tools/pendulum/model';
import { DRIVE, PLANT, PRESETS } from '../../../src/tools/pendulum/params';
import { type FakeEl, roundNums, type Scenes, str } from '../support';

/* dumpEl は innerHTML と style を含まないので、この図に要る分を足して文字にする */
function dump(e: FakeEl): string {
  const attrs = [...e.attrs.entries()].map(([k, v]) => ` ${k}="${roundNums(v)}"`).join('');
  const st = Object.keys(e.style).length ? ` style=${JSON.stringify(e.style)}` : '';
  return `<${e.tag}${attrs}${st}>${roundNums(e.textContent)}${roundNums(e.innerHTML)}${e.children.map(dump).join('')}</${e.tag}>`;
}

/** client.ts の plant() と同じ単位の換算で、プリセットから台車と振子の値を組む */
const def = Object.fromEntries([...PLANT, ...DRIVE].map((d) => [d.k, d.v])) as Record<string, number>;
const plantOf = (id: string): Plant => {
  const p = PRESETS.find((x) => x.v === id);
  if (!p) throw new Error(id);
  const V = { ...def, ...p.vals } as Record<string, number>;
  return {
    M: V.M,
    m: V.m,
    l: V.l / 1000,
    J: V.J * 1e-4,
    bc: V.bc,
    fc: V.fc,
    bp: V.bp,
    rail: V.rail,
    drive: p.drive,
    umax: p.drive === 'motor' ? V.vmax : V.fmax,
    kt: V.kt / 1000,
    rm: V.rm,
    kg: V.kg,
    rp: V.rp / 1000,
    jm: V.jm * 1e-7,
  };
};

/** 4 つのプリセットの寸法で図を組み、状態を変えて描く。力の矢印・押した印・押す先の判定も */
export default (): Scenes => {
  const out: Scenes = {};
  for (const { v } of PRESETS) {
    out[v] = () => {
      const p = plantOf(v);
      const svg = document.createElementNS('', 'svg') as unknown as FakeEl;
      const pushes: [Target, number][] = [];
      const fig = new Figure(svg as unknown as SVGSVGElement, (t, dir) => pushes.push([t, dir]));
      fig.setGeo({ rail: p.rail, rod: rodLen(p), l: p.l, M: p.M });
      const fref = driveOf(p).alpha * p.umax;
      const sets = [dump(svg)];
      fig.draw(0, 0.3, 0.4 * fref, fref, 0);
      sets.push(dump(svg));
      fig.draw(0.15, Math.PI - 0.2, -1.2 * fref, fref, 0);
      sets.push(dump(svg));
      fig.draw(-0.1, 0.05, 0, fref, 0);
      sets.push(dump(svg));
      fig.showPush(fig.pushPoint({ cart: true }, 1), 1, 1000);
      fig.draw(-0.1, 0.05, 0, fref, 1100);
      sets.push(dump(svg));
      const point = fig.pushPoint({ cart: false, r: 0.1 }, -1);
      /* 押す先: 台車の手前の板・おもりのあたり・棒・離れた所 */
      const hits = [
        [330, 320],
        [355, 280],
        [360, 100],
        [60, 60],
      ].map(([x, y]) => fig.hit(x, y));
      return { svg: sets.map(str), point, hits, pushing: [fig.pushing(1200), fig.pushing(1500)] };
    };
  }
  return out;
};
