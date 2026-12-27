import { describe, expect, it } from 'vitest';
import { type Contour, contours, type LabelSpace, placeLabels } from '../src/tools/fm-radio/contour';
import { FieldMap } from '../src/tools/fm-radio/field-map';
import { Geometry } from '../src/tools/fm-radio/geometry';
import { LINK_DEFAULTS } from '../src/tools/fm-radio/link';
import { hear, measure } from '../src/tools/fm-radio/measure';
import { Phases } from '../src/tools/fm-radio/phase';
import { ANTENNAS, cnrOf, freeSpace, groundLoss, knifeEdge, pattern } from '../src/tools/fm-radio/propagation';
import { echoQuality, gradeOf, quality } from '../src/tools/fm-radio/quality';
import { CELLS, HereCell, rangeBand } from '../src/tools/fm-radio/range-band';
import { echoOf } from '../src/tools/fm-radio/readout';
import { linkParams, Reception } from '../src/tools/fm-radio/reception';
import { SCENES, type Setup, setupOf } from '../src/tools/fm-radio/scenes';
import { Sim } from '../src/tools/fm-radio/sim';
import { TERRAINS, Terrain, toMeters, toPx } from '../src/tools/fm-radio/terrain';

/* FM ラジオの地形・電波の強さ・地図。src/tools/fm-radio/reception.ts ほか */

/** 場面の条件。change で一部を替える */
function at(scene: number, change: (s: Setup) => void = () => undefined) {
  const s = SCENES[scene],
    terrain = new Terrain(TERRAINS[s.terrain]),
    setup = setupOf(s, terrain.def);
  change(setup);
  return { terrain, setup, r: new Reception(terrain, setup) };
}
const read = (a: ReturnType<typeof at>) => a.r.read(a.setup.rx.x, new Phases());

describe('伝搬の式', () => {
  it('自由空間の電界強度は、1 kW・1 km で 106.9 dBµV/m、距離 2 倍で 6 dB 下がる', () => {
    expect(freeSpace(1000, 1000)).toBeCloseTo(106.92, 2);
    expect(freeSpace(1000, 1000) - freeSpace(1000, 2000)).toBeCloseTo(6.02, 2);
  });

  it('見通し線にちょうど触れる頂の回折損失は約 6 dB', () => {
    expect(knifeEdge(80, 0, 5000, 5000)).toBeCloseTo(6.03, 1);
    expect(knifeEdge(80, -200, 5000, 5000)).toBe(0);
    expect(knifeEdge(80, 300, 5000, 5000)).toBeGreaterThan(15);
  });

  it('大地による増減は 0 以下で、見通しの外で急に大きくなる', () => {
    const l = [1, 10, 30, 60, 100].map((km) => groundLoss(80, km * 1000, 100, 10));
    for (let i = 0; i < l.length; i++) {
      expect(l[i]).toBeLessThanOrEqual(0);
      if (i) expect(l[i]).toBeLessThan(l[i - 1]);
    }
    expect(l[4]).toBeLessThan(-40);
  });

  it('大地による増減は、どの高さでも距離とともに強くならない', () => {
    for (const h1 of [10, 35, 100, 250, 400, 1300])
      for (const h2 of [1, 2, 10, 30]) {
        let prev = Number.POSITIVE_INFINITY;
        for (let km = 1; km <= 250; km += 0.5) {
          const E = freeSpace(1000, km * 1000) + groundLoss(80, km * 1000, h1, h2);
          expect(E, `${h1} m・${h2} m・${km} km`).toBeLessThanOrEqual(prev + 1e-9);
          prev = E;
        }
      }
  });

  it('見通しの外の遠くでは、対流圏散乱で回折だけより強く届く', () => {
    /* 回折だけなら 200 km 先は −71 dB ほど。散乱の式は自由空間より 47 dB ほど弱い */
    expect(groundLoss(80.4, 200e3, 270, 10)).toBeGreaterThan(-50);
    expect(groundLoss(80.4, 200e3, 270, 10)).toBeLessThan(-44);
    /* 低いアンテナでは散乱も弱まる。高さ 2 m は 10 m より 10 dB 余り弱い */
    expect(groundLoss(80.4, 200e3, 270, 10) - groundLoss(80.4, 200e3, 270, 2)).toBeGreaterThan(10);
    /* 見通しの中は変わらない */
    expect(groundLoss(80.4, 20e3, 270, 10)).toBeCloseTo(-6.9, 1);
  });

  it('都市は田園より雑音が多い', () => {
    expect(cnrOf(50, 0, 80, 'rural')).toBeGreaterThan(cnrOf(50, 0, 80, 'city') + 5);
  });

  it('八木アンテナは正面が 0 dB で、後ろは弱い', () => {
    expect(pattern(ANTENNAS.y8, 0)).toBeCloseTo(0, 10);
    expect(pattern(ANTENNAS.y8, 180)).toBeLessThan(-20);
    expect(pattern(ANTENNAS.dip, 90)).toBe(-20);
    expect(pattern(ANTENNAS.rod, 90)).toBe(0);
  });

  it('八木アンテナの半値幅は、3 素子で 60°、8 素子で 42°', () => {
    for (const [k, width] of [
      ['y3', 60],
      ['y8', 42],
    ] as const) {
      expect(pattern(ANTENNAS[k], width / 2)).toBeCloseTo(-3, 6);
      expect(pattern(ANTENNAS[k], -width / 2)).toBeCloseTo(-3, 6);
    }
  });
});

describe('地形', () => {
  it('px と m の目盛りは往復できる', () => {
    for (const m of [0, 3, 120, 900]) expect(toMeters(toPx(m))).toBeCloseTo(m, 6);
  });

  it('塔は水の上に置かず、近い岸へ寄せる', () => {
    const t = new Terrain(TERRAINS[5]);
    for (let x = 0; x <= t.km; x += 0.5) expect(t.wet(t.ashore(x)), `${x} km`).toBe(false);
  });

  it('始めの位置は絵の中の陸にある', () => {
    for (const d of TERRAINS) {
      const t = new Terrain(d);
      for (const x of d.start) {
        expect(t.clampX(x), d.name).toBe(x);
        expect(t.wet(x), d.name).toBe(false);
      }
    }
  });

  it('場面の塔も陸にある', () => {
    for (const s of SCENES) expect(new Terrain(TERRAINS[s.terrain]).wet(s.tx.x), s.name).toBe(false);
  });
});

describe('受信点', () => {
  /* オーナーが選んだ試作の値。電界強度 [dBµV/m] と CNR [dB] */
  const want: readonly (readonly [number, number, 'A' | 'B'])[] = [
    [61.6, 48.6, 'A'],
    [17.4, 8, 'A'],
    [10.1, 0.7, 'A'],
    [-2.2, -15.1, 'A'],
    [2.9, -6.5, 'A'],
    [53, 36.4, 'A'],
    [54.4, 45, 'A'],
    [64.8, 51.8, 'A'],
    [64.8, 51.8, 'A'],
    [60.5, 47.6, 'A'],
    [26.9, 14, 'A'],
    [34.1, 27.8, 'A'],
  ];
  it.each(SCENES.map((s, i) => [s.name, i] as const))('%s の電界強度と CNR', (_, i) => {
    const o = read(at(i));
    expect(o.shownE).toBeCloseTo(want[i][0], 0);
    expect(o.shownCnr).toBeCloseTo(want[i][1], 0);
    expect(o.own ? 'B' : 'A').toBe(want[i][2]);
  });

  it('B 局に近づくと、B 局が聞こえる', () => {
    expect(read(at(7, (s) => (s.rx.x = 13.4))).own).toBe(true);
  });

  it('ビルの反射は、塔と同じ側にある壁からだけ届く', () => {
    const { tx, rx } = at(5).setup,
      walls = read(at(5)).rays.flatMap((p) => (p.building ? [p.building.x] : []));
    expect(walls.length).toBeGreaterThan(5);
    for (const x of walls) expect((tx.x - x) * (rx.x - x), `${x} km`).toBeGreaterThan(0);
  });

  it('八木アンテナを塔へ向けると CNR が上がり、反対へ向けると下がる', () => {
    const cnr = (dir: number) => read(at(1, (s) => Object.assign(s.rx, { ant: 'y8', dir }))).cnr;
    expect(cnr(180)).toBeGreaterThan(read(at(1)).cnr + 10);
    expect(cnr(0)).toBeLessThan(cnr(180) - 15);
  });

  it('電界強度は、アンテナの向きや種類で変わらない', () => {
    for (const i of [2, 5, 10]) {
      const e = read(at(i)).shownE;
      for (const ant of ['cord', 'dip', 'y3', 'y8'] as const)
        for (const dir of [0, 45, 90, 180])
          expect(read(at(i, (s) => Object.assign(s.rx, { ant, dir }))).shownE, `${ant} ${dir}°`).toBeCloseTo(e, 6);
    }
  });

  it('B 局の音の良さは、A 局の出力で変わらない', () => {
    const b = [10000, 20, 0.1].map((erp) => {
      const a = at(3, (s) => {
          s.tx.erp = erp;
          Object.assign(s.tx2, { on: true, erp: 0.1 });
          Object.assign(s.rx, { x: 39.6, indoor: true, ant: 'cord' });
        }),
        o = read(a);
      expect(o.own).toBe(true);
      return {
        cnr: o.shownCnr,
        sinad: hear({ p: { ...LINK_DEFAULTS, ...linkParams(a.setup, o) }, own: true }, null).sinad,
      };
    });
    for (const { cnr, sinad } of b) {
      expect(cnr).toBeCloseTo(b[0].cnr, 6);
      expect(Math.abs(sinad - b[0].sinad)).toBeLessThan(0.5);
    }
  });

  it('反射波の強さは、直接波を基準にする', () => {
    const { rays, best } = read(at(10)),
      echo = echoOf({ rays, best });
    /* 飛行機の反射が直接波より強い場面 */
    expect(best.kind).toBe('plane');
    expect(echo?.db).toBeCloseTo(best.R - rays[0].R, 9);
    expect(echo?.db).toBeGreaterThan(3);
    expect(echoOf(read(at(0)))?.db).toBeLessThan(-30);
    expect(echoOf({ rays: rays.slice(0, 1), best: rays[0] })).toBeNull();
  });

  it('屋内では 14 dB 弱くなる', () => {
    const d = read(at(0)).shownE - read(at(0, (s) => (s.rx.indoor = true))).shownE;
    expect(d).toBeCloseTo(14, 6);
  });
});

describe('聞こえやすさの見積もり', () => {
  it('反射波が強く遅いほど悪い', () => {
    expect(echoQuality(-50, 10)).toBe(80);
    expect(echoQuality(-10, 10)).toBeGreaterThan(echoQuality(-3, 10));
    expect(echoQuality(-7, 2)).toBeGreaterThan(echoQuality(-7, 20));
  });

  it('聞こえる範囲のバーは、塔の近くで濃く、山の陰で薄い', () => {
    const a = at(2),
      cells = rangeBand(a.r),
      v = (km: number) => cells[Math.floor((km / a.terrain.km) * CELLS)].v;
    expect(cells).toHaveLength(CELLS);
    expect(v(8)).toBeGreaterThan(0.9);
    expect(v(23.4)).toBe(0);
  });

  it('B 局を出すと、B 局の近くは B 局の色になる', () => {
    const a = at(7),
      q = (x: number) => quality(a.setup, a.r.at(x));
    expect(q(4.5).b).toBe(false);
    expect(q(13.8).b).toBe(true);
  });

  it('飛行機が動くと、10 コマで帯の全体が今の位置の値になる', () => {
    const sim = new Sim(10, null);
    sim.rebuildBand();
    const before = [...sim.band];
    sim.s.plane.x = 8;
    for (let i = 0; i < 10; i++) sim.stepBand();
    expect(sim.band).toEqual(rangeBand(sim.reception));
    expect(sim.band).not.toEqual(before);
  });

  it('受信機の設定も入れる', () => {
    const q = (change: (s: Setup) => void, scene = 0) => {
        const a = at(scene, change);
        return quality(a.setup, a.r.at(a.setup.rx.x)).q;
      },
      usual = q(() => undefined);
    expect(q((s) => (s.ifbw = 80000))).toBeLessThan(25);
    expect(q((s) => (s.impulse = 50))).toBeLessThan(35);
    expect(q((s) => (s.impulse = 200))).toBeLessThan(q((s) => (s.impulse = 10)) - 8);
    expect(q((s) => (s.de = 0))).toBeLessThan(usual - 2);
    expect(q((s) => (s.limiter = false))).toBeLessThan(usual - 2);
    /* 帯域幅を狭めると、隣の周波数の局が聞こえなくなる */
    expect(q(() => undefined, 9)).toBeLessThan(14);
    expect(q((s) => (s.ifbw = 120000), 9)).toBeGreaterThan(20);
  });

  it('見積もりは、測った値から大きく外れない', () => {
    const cases: [string, number, (s: Setup) => void][] = [
      ['IF 120 kHz', 0, (s) => (s.ifbw = 120000)],
      ['IF 100 kHz', 1, (s) => (s.ifbw = 100000)],
      ['IF 300 kHz', 1, (s) => (s.ifbw = 300000)],
      ['雑音 50 回/秒', 0, (s) => (s.impulse = 50)],
      ['雑音 200 回/秒・モノラル', 1, (s) => Object.assign(s, { impulse: 200, mode: 'mono' })],
      ['ディエンファシスなし', 0, (s) => (s.de = 0)],
      ['振幅制限なし', 1, (s) => (s.limiter = false)],
    ];
    for (const [name, scene, change] of cases) {
      const a = at(scene, change),
        o = read(a),
        { sinad } = measure({ ...linkParams(a.setup, o), gain: 1, limit: true }, { sec: 2 });
      expect(Math.abs(quality(a.setup, o).q - sinad), name).toBeLessThan(6);
    }
  });

  it('評価は 15 dB と 40 dB で分ける', () => {
    expect([39.6, 39.4, 14.6, 14.4].map(gradeOf)).toEqual([0, 1, 1, 2]);
  });
});

describe('帯の、人のいる 1 マス', () => {
  it('測った値がなければ出さず、最初は測った値で塗る', () => {
    const h = new HereCell();
    expect(h.step(10, 40, null, 0.03)).toBeNull();
    expect(h.step(10, 40, 27, 0.03)).toEqual({ cell: 70, v: 0.5 });
  });

  it('同じ所で測った値が揺れても、1 コマで少ししか変わらない', () => {
    const h = new HereCell();
    h.step(10, 40, 27, 0.03);
    const a = h.step(10, 40, 40, 0.03);
    expect(a?.v).toBeGreaterThan(0.5);
    expect(a?.v).toBeLessThan(0.55);
  });

  it('別のマスへ動いたら、すぐその値にする', () => {
    const h = new HereCell();
    h.step(10, 40, 27, 0.03);
    expect(h.step(30, 40, 40, 0.03)?.v).toBe(1);
  });
});

describe('経路の位相', () => {
  const ray = (us: number) => {
    const r = at(5);
    return { ...r.r.at(r.setup.rx.x).rays[1], us };
  };

  it('止まっているときは、遅れと周波数で決まる', () => {
    const p = new Phases();
    p.begin(0);
    expect(p.of(ray(1))).toBeCloseTo(-2 * Math.PI * 0.4 - Math.PI, 6);
  });

  it('再生中は、毎秒 6 回りより速く回らない', () => {
    const p = new Phases();
    p.begin(0.01);
    const a = p.of(ray(1));
    p.begin(0.01);
    const b = p.of(ray(1.005));
    expect(Math.abs(b - a)).toBeCloseTo(2 * Math.PI * 6 * 0.01, 6);
    expect(p.turning).toBe(true);
  });
});

describe('電波の強さの地図', () => {
  const size = { w: 1146, h: 358 };

  /** 細かい格子まで作り終えた地図 */
  function mapOf(scene: number) {
    const a = at(scene),
      g = new Geometry(size.w, size.h, a.terrain),
      m = new FieldMap();
    m.step(0, a.r, g);
    for (let i = 0; i < 1000 && m.grid.step !== 6; i++) m.step(1000, a.r, g);
    return { ...a, g, m };
  }

  it('受信アンテナの先の値が、表示の電界強度と合う', () => {
    /* 多重経路の少ない場面。地図は経路を電力で足すので、干渉の分だけ違う */
    for (const i of [0, 1, 6]) {
      const { g, m, setup, r } = mapOf(i),
        tip = g.poleTip(setup.rx);
      expect(m.grid.step).toBe(6);
      const E = r.read(setup.rx.x, new Phases()).shownE;
      expect(Math.abs(m.atA(tip.x, tip.y) - E), SCENES[i].name).toBeLessThan(2);
    }
  });

  it('絵の点の高さは、受信アンテナの先でアンテナの海抜になる', () => {
    for (const i of [0, 3, 4]) {
      const a = at(i),
        g = new Geometry(size.w, size.h, a.terrain),
        tip = g.poleTip(a.setup.rx);
      expect(g.altitude(a.setup.rx.x, tip.y, 2)).toBeCloseTo(a.terrain.height(a.setup.rx.x) + 2, 6);
    }
  });

  it('飛行機を消すと、飛行機で反射した分が消える', () => {
    const { m, r, g, setup } = mapOf(10);
    for (let i = 0; i < 50; i++) m.step(2000, r, g);
    const tip = g.mastTip(setup.tx),
      p = { x: g.x(30), y: g.ground - 12 },
      lit = m.atA(p.x, p.y);
    setup.plane.on = false;
    m.step(3000, r, g);
    expect(m.atA(p.x, p.y)).toBeLessThan(lit);
    expect(m.atA(tip.x, tip.y)).toBeGreaterThan(90);
  });
});

describe('等高線', () => {
  it('傾いた面からは、まっすぐな線ができる', () => {
    const grid = { step: 10, w: 11, h: 5 },
      v = new Float32Array(55).map((_, i) => (i % 11) * 4),
      c = contours(v, grid, 0);
    expect(c.map((x) => x.level)).toEqual([0, 10, 20, 30, 40].filter((l) => c.some((x) => x.level === l)));
    const at20 = c.find((x) => x.level === 20);
    for (let i = 0; i < (at20?.segs.length ?? 0); i += 2) expect(at20?.segs[i]).toBeCloseTo(50, 5);
  });

  const line = (level: number, y: number): Contour => ({
    station: 0,
    level,
    segs: Array.from({ length: 100 }, (_, i) => [i * 10, y, i * 10 + 10, y]).flat(),
  });
  const space: LabelSpace = {
    w: 1000,
    ground: 290,
    tip: { x: 400, y: 260 },
    landY: () => 290,
    blocked: () => false,
    skip: () => false,
  };

  it('人の近くを通る線は、地面に近くても人の近くに値を置く', () => {
    const near = placeLabels([line(50, 270), line(40, 284)], [], space).filter((v) => v.near);
    expect(near.map((v) => v.level)).toEqual([50, 40]);
    for (const v of near) expect(Math.abs(v.x - 400)).toBeLessThan(131);
  });

  it('前の場所が使えるうちは動かさない', () => {
    const lines = [line(50, 100)],
      old = [{ station: 0 as const, level: 50, x: 705, y: 100, near: false }];
    expect(placeLabels(lines, old, space)).toEqual(old);
  });

  it('値どうしと、塞がった所に重ねない', () => {
    const out = placeLabels([line(50, 270), line(40, 276), line(30, 282)], [], {
      ...space,
      blocked: (x) => x < 450 && x + 24 > 350,
    });
    for (const a of out) {
      expect(a.x + 12 <= 350 || a.x - 12 >= 450).toBe(true);
      for (const b of out) if (a !== b) expect(Math.abs(a.x - b.x) >= 27 || Math.abs(a.y - b.y) >= 16).toBe(true);
    }
  });
});
