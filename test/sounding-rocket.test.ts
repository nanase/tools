/** 小型ロケット: 飛行の計算が控えた値・手計算・公表された到達高度と合うこと、出来事の順番、目盛り、音の届き方、条件の名前 */
import { describe, expect, it } from 'vitest';
import { Air, BASE, G0, RE } from '../src/tools/sounding-rocket/atmosphere';
import { autoCam } from '../src/tools/sounding-rocket/cams';
import { arrival, events } from '../src/tools/sounding-rocket/events';
import { fly, type Ground, KINDS, type Mark, type Setup, STD } from '../src/tools/sounding-rocket/flight';
import { range } from '../src/tools/sounding-rocket/graph';
import { EXT, HN, Relief } from '../src/tools/sounding-rocket/land';
import { clock, pull, Warp } from '../src/tools/sounding-rocket/line';
import { DEFS, EXAMPLES, nameOf, same } from '../src/tools/sounding-rocket/params';
import { arrive, levels, thumps } from '../src/tools/sounding-rocket/sound';
import { dangle, type Flight, readable, vapor } from '../src/tools/sounding-rocket/track';
import { len } from '../src/tools/sounding-rocket/vec';

type Check = Parameters<typeof fly>[2];
const run = (o: Partial<Setup> = {}, ground?: Ground, chk?: Check): Flight =>
  readable(fly({ ...STD, ...o }, ground, chk));
const mark = (f: Flight, k: Mark['k']): number => f.marks.find((m) => m.k === k)?.t ?? Number.NaN;
/** 値 v が、控えた値 want から割合 r より離れていない */
const near = (v: number, want: number, r = 0.005): void => {
  expect(Math.abs(v / want - 1), `${v} と ${want}`).toBeLessThan(r);
};

/** 着くまでの、いちばん低い高さ [m]。発射台と同じ高さの地面から測る */
const lowest = (f: Flight): number => {
  let h = Infinity;
  for (let t = 0.05; t < f.land; t += 0.05) {
    const [x, y, z] = f.at(t).pos;
    h = Math.min(h, y + (x * x + z * z) / (2 * RE));
  }
  return h;
};

const std = run();

describe('飛行の計算', () => {
  /* 平らな地面での値。最高高度 [km]・最高点の時刻 [s]・最高速度 [m/s]・マッハ・最大動圧 [kPa]・着地点 [km]・着地速度 [m/s]・着地の時刻 [s] */
  const TABLE: [string, Partial<Setup>, number[]][] = [
    ['標準', {}, [66.97, 129.3, 1110, 3.76, 161.4, 13.63, 6.3, 683.7]],
    ['推進薬 30 kg', { fuel: 30 }, [16.35, 65.6, 523, 1.69, 69, 4.46, 6.3, 476.6]],
    ['推進薬 100 kg', { fuel: 100 }, [185.74, 213, 1816, 6.13, 251.2, 40.77, 6.3, 853.9]],
    ['機体 110 kg', { dry: 110 }, [26.17, 83.4, 661, 2.19, 95.6, 5.56, 8.3, 429.5]],
    ['燃焼 5 秒', { burn: 5 }, [50.17, 100.1, 1409, 4.28, 753.1, 14.72, 6.3, 632.8]],
    ['発射角 70°', { elev: 70 }, [47.71, 109.5, 1103, 3.71, 180.2, 82.03, 6.3, 646]],
    ['向かい風 10 m/s', { wind: -10 }, [47.53, 109.1, 1091, 3.78, 186.4, 63.74, 9.6, 636.8]],
    ['追い風 10 m/s', { wind: 10 }, [62.84, 125.3, 1103, 3.77, 166.9, 33.01, 9.6, 672.6]],
    ['気温 −10 ℃', { temp: -10 }, [69.99, 132.3, 1127, 3.82, 151.3, 13.89, 6, 689]],
    ['固体（低煙）', { kind: 'low', burn: KINDS.low.burn }, [51.7, 111.4, 1065, 3.59, 214.1, 10.91, 6.3, 646.3]],
    ['ハイブリッド', { kind: 'hyb', burn: KINDS.hyb.burn }, [54.04, 113.5, 932, 3.16, 208.6, 12.26, 6.3, 651.9]],
    ['液体', { kind: 'liq', burn: KINDS.liq.burn }, [59.6, 126.5, 1033, 3.5, 127.7, 8.93, 6.3, 672.2]],
    ['パラシュートなし', { chute: false }, [66.97, 129.3, 1110, 3.76, 161.4, 11.3, 513.3, 254]],
  ];
  it.each(TABLE)('%s で、控えた値になる', (_, o, want) => {
    const f = run(o),
      got = [f.top / 1e3, f.topT, f.vmax, f.mach, f.qmax / 1e3, f.range / 1e3, f.hit, f.land];
    /* 着地点は、小さな差が落ちるまで積み重なる。マッハ数と着地速度は、控えた値の桁が少ない */
    got.forEach((v, i) => {
      near(v, want[i], [0.003, 0.003, 0.003, 0.005, 0.003, 0.02, 0.012, 0.003][i]);
    });
  });
  it('標準の条件で、燃焼終了から着地までの時刻が控えた値になる', () => {
    const want = { burn: 25, top: 129.3, sep: 131.3, dro: 428.9, main: 529.9, land: 683.7 };
    expect(std.marks.map((m) => m.k)).toEqual(Object.keys(want));
    for (const [k, t] of Object.entries(want)) near(mark(std, k as Mark['k']), t, 0.003);
    near(std.gmax, 6.5, 0.01);
    near(std.tsmax - 273.15, 196, 0.01);
  });
  it('空気がなければ、燃え終わりの速度と最高点が手計算と合う', () => {
    const f = run({ elev: 90, wind: 0, chute: false }, undefined, { vac: true }),
      b = f.at(STD.burn),
      /* ツィオルコフスキーの式から、重力で失う分を引く。燃えている間の重力は 1〜20 km の平均 */
      v = KINDS.al.isp * G0 * Math.log((STD.fuel + STD.dry) / STD.dry) - 9.787 * STD.burn,
      R = RE + BASE,
      r = R + b.pos[1],
      top = 1 / (1 / r - b.vel[1] ** 2 / 2 / (G0 * RE * RE)) - R;
    near(b.vel[1], v, 0.001);
    near(f.top, top, 0.001);
  });
  it('Aftershock II と同じ条件で、公表された海抜 143.4 km の近くまで上がる', () => {
    const f = run({ fuel: 90.7, dry: 57, burn: 16.3, elev: 85, temp: 20 }, undefined, { size: [0.218, 4.27] });
    near(f.top + BASE, 143.4e3, 0.01);
  });
  it('刻みを半分にしても、最高高度が 0.1 % も変わらない', () => {
    near(run({}, undefined, { dt: 0.004 }).top, std.top, 0.001);
  });
  it('メインパラシュートで、重さと空気抵抗がつり合う速さになる', () => {
    const s = std.at(std.land - 1),
      { r } = new Air(STD.temp + 273.15 - (288.15 - 0.0065 * BASE)).at(BASE);
    near(-s.vel[1], Math.sqrt((2 * s.mass * 9.8) / (r * (0.34 + 0.86 + 32))), 0.03);
  });
  it('推力が足りなければ、発射台を離れない', () => {
    const f = run({ fuel: 10, dry: 150, burn: 45 });
    expect(f.stuck).toBe(true);
    expect(f.top).toBeLessThan(1);
    expect(events(f).map((e) => e.name)).toEqual(['燃焼終了']);
  });
  it('推力が弱くて燃えている間に落ちても、地面で止まり、先端を分けずに「地面に到達」になる', () => {
    for (const o of [
      { fuel: 20, burn: 45, elev: 60, wind: 0 },
      { fuel: 20, burn: 45, wind: -10 },
      { fuel: 40, dry: 150, burn: 45, elev: 60, wind: 0 },
    ]) {
      const f = run(o),
        sea = run(o, (x, z) => (Math.hypot(x, z) > 50 ? -BASE : 0));
      expect(f.marks.map((m) => m.k)).toEqual(['top', 'burn', 'land']);
      expect(mark(f, 'burn')).toBe(f.land);
      expect(lowest(f)).toBeGreaterThan(-5);
      expect(arrival(f)).toBe('地面に到達');
      expect(arrival(sea)).toBe('海面に到達');
      /* 燃え終わりは着いた時刻と同じなので、目盛りには出さない */
      expect(events(f).filter((e) => e.big)).toMatchObject([{ name: '最高点' }, { name: '地面に到達' }]);
    }
  });
  it('最高点を過ぎてから燃え終わるときは、燃焼終了の 2 秒後に先端を分け、傘は順に開く', () => {
    for (const [o, kinds, name] of [
      [{ fuel: 20, burn: 35, dry: 40, elev: 60, wind: 0 }, 'top burn sep dro main land', '着地'],
      [{ fuel: 10, dry: 80, burn: 15, elev: 60, wind: 0 }, 'top burn sep dro main land', '地面に到達'],
      [{ fuel: 60, dry: 110, burn: 45, elev: 70, wind: 0 }, 'top burn sep dro land', '地面に到達'],
      [{ fuel: 20, burn: 25, elev: 60, wind: -10 }, 'top burn sep land', '地面に到達'],
    ] as const) {
      const f = run(o);
      expect(f.marks.map((m) => m.k).join(' ')).toBe(kinds);
      expect(mark(f, 'sep') - mark(f, 'burn')).toBeCloseTo(2, 1);
      expect(f.marks.every((m, i) => !i || m.t >= f.marks[i - 1].t)).toBe(true);
      expect(lowest(f)).toBeGreaterThan(-5);
      expect(arrival(f)).toBe(name);
    }
  });
  it('発射台の途中までしか上がれないと、滑り下りて離陸できなかった扱いになる', () => {
    const f = run({ fuel: 20, dry: 110, burn: 45 });
    expect(f.stuck).toBe(true);
    expect(f.end).toBeLessThan(STD.burn * 3);
    expect(len(f.at(f.end).pos)).toBeLessThan(0.5);
  });
  it('選べる条件の端でも計算が終わり、記録に数でない値が混ざらない', () => {
    const [fuel, dry, burn, elev, wind, temp] = DEFS;
    for (const o of [
      { fuel: fuel.max, dry: dry.min, burn: burn.min, elev: elev.max, wind: wind.max, temp: temp.max },
      { fuel: fuel.max, dry: dry.min, burn: burn.max, elev: elev.min, wind: wind.min, temp: temp.min },
      { fuel: fuel.min, dry: dry.min, burn: burn.min, elev: elev.min, wind: wind.max, temp: temp.min },
    ])
      for (const chute of [true, false]) {
        const f = run({ ...o, chute });
        expect(f.rec.every(Number.isFinite)).toBe(true);
        expect(f.land).toBeLessThan(3000);
      }
  });
  it('海に落ちると着水になり、地面の高さが違えば高度をそこから測る', () => {
    const sea = run({}, (x, z) => (Math.hypot(x, z) > 5e3 ? -BASE : 0)),
      hill = run({}, (x, z) => (Math.hypot(x, z) > 5e3 ? 400 : 0));
    expect([sea.sea, arrival(sea)]).toEqual([true, '着水']);
    expect([hill.sea, arrival(hill)]).toEqual([false, '着地']);
    expect(hill.at(hill.land - 0.1).alt).toBeLessThan(5);
    /* 着地した後は、その場の地面に横たわる */
    expect(hill.at(hill.end).ax[1]).toBeLessThan(0.1);
    near(hill.spot[1], 400, 0.1);
  });
  it('標準大気の気温と気圧が、公表された値と合う', () => {
    const air = new Air(0);
    for (const [h, T, p] of [
      [0, 288.15, 101325],
      [10e3, 223.25, 26500],
      [20e3, 216.65, 5529.3],
      [50e3, 270.65, 79.78],
      [70e3, 219.59, 5.221],
    ]) {
      /* 公表の値は重力の変化を入れた高さで層を分けるので、高い所ほど差が出る */
      near(air.at(h).T, T, 0.012);
      near(air.at(h).p, p, 0.015);
    }
  });
});

describe('記録の読み出し', () => {
  it('位置と速度が途切れずにつながる', () => {
    let a = std.at(0);
    for (let t = 0.01; t < std.end; t += 0.01) {
      const b = std.at(t),
        v = Math.max(len(a.vel), len(b.vel));
      /* 記録の時刻は、計算の刻みの分だけ前後する */
      expect(Math.hypot(...b.pos.map((q, i) => q - a.pos[i]))).toBeLessThan(v * 0.012 + 0.05);
      a = b;
    }
  });
  it('つり下がった機体の揺れは、パラシュートが開いている間だけ加わる', () => {
    expect(dangle(std.at(20), 3, std)).toEqual(std.at(20));
    const s = std.at(600);
    expect(dangle(s, 3, std).ax).not.toEqual(s.ax);
    expect(dangle(s, 3, std).calm).toEqual(s.pos);
  });
  it('ベイパーコーンは音速の前後だけに出て、−10 ℃では出ない', () => {
    const seen = (f: Flight): number[] =>
        Array.from({ length: 2500 }, (_, i) => i / 100).filter((t) => vapor(f.at(t), f.set) > 0.05),
      ts = seen(std);
    expect(ts.length).toBeGreaterThan(50);
    for (const t of ts) expect(Math.abs(std.at(t).mach - 1)).toBeLessThan(0.1);
    expect(seen(run({ temp: -10 }))).toEqual([]);
  });
});

describe('出来事と時間の目盛り', () => {
  const evs = events(std),
    names = evs.map((e) => e.name);
  it('打ち上げから着地まで、時刻の順に並ぶ', () => {
    expect(evs.map((e) => e.t)).toEqual(evs.map((e) => e.t).sort((a, b) => a - b));
    const order = [
      '発射台を離れる',
      '音速を超える',
      '最大動圧',
      '燃焼終了',
      '最高点',
      '先端を分離',
      /* 落ちるときにもう一度超える */
      '音速を超える',
      'ドローグシュート',
      'メインパラシュート',
      '着地',
    ];
    expect(names.filter((n) => order.includes(n))).toEqual(order);
  });
  it('同じ高さを下りで 2 回出さない', () => {
    const down = evs.filter((e) => e.t > std.topT && / k?m$/.test(e.name)).map((e) => e.name);
    expect(new Set(down).size).toBe(down.length);
    expect(down.slice(-9)).toEqual(Array.from({ length: 9 }, (_, i) => `${900 - i * 100} m`));
  });
  it('目盛りの位置と時刻が、互いに戻せる', () => {
    const w = new Warp(evs, std.end);
    for (let t = 0; t < std.end - 1; t += 7.3) expect(w.back(w.at(t))).toBeCloseTo(t, 6);
    expect(pull(w, 100, 0, 1)).toBeCloseTo(100, 6);
    expect(pull(w, 100, -50, 1)).toBeGreaterThan(100);
  });
  it('時刻を分と秒で表す', () => {
    expect([0, 9.9, 65, 683.7].map(clock)).toEqual(['0:00', '0:09', '1:05', '11:23']);
  });
});

describe('視点と音', () => {
  it('「自動」は、地上・下向き・横向き・機体の外の順に切り替わる', () => {
    expect(autoCam(std, 0, true)).toBe('chase');
    expect([1, 15, 60, 120, 300, 500, 600].map((t) => autoCam(std, t, false))).toEqual([
      'ground',
      'down',
      'side',
      'chase',
      'chase',
      'side',
      'chase',
    ]);
    const free = run({ chute: false });
    expect(autoCam(free, 200, false)).toBe('chase');
  });
  it('地上には、音が距離の分だけ遅れて届く', () => {
    const l = (t: number) => levels(std, std.at(t), 'ground').roar;
    expect(arrive(std, 0)).toBeGreaterThan(1);
    expect(l(arrive(std, 0) - 0.1)).toBe(0);
    expect(l(arrive(std, 0.5) + 0.1)).toBeGreaterThan(0.3);
    /* 高く上がった後の音は届かない */
    expect(l(120)).toBe(0);
    expect(thumps(std, 'ground', 0, std.end)).toEqual([]);
  });
  it('機体の視点では、切り離し・2 つのパラシュート・着地の音を 1 回ずつ鳴らす', () => {
    expect(thumps(std, 'chase', 0, std.end)).toHaveLength(4);
    expect(thumps(std, 'chase', 200, 300)).toEqual([]);
  });
});

describe('条件とグラフ', () => {
  it('例には別々の名前があり、標準と違う条件だけを並べる', () => {
    const names = EXAMPLES.map((e) => nameOf({ ...STD, ...e.set }));
    expect(new Set(names).size).toBe(EXAMPLES.length);
    expect(names[0]).toBe('標準');
    expect(nameOf({ ...STD, fuel: 80, wind: -5, chute: false })).toBe(
      '推進薬 80 kg・向かい風 5\u00a0m/s・パラシュートなし',
    );
    expect(same(STD, { ...STD })).toBe(true);
    expect(same(STD, { ...STD, temp: 0 })).toBe(false);
  });
  it('例の条件は、どれも選べる範囲に入る', () => {
    for (const e of EXAMPLES)
      for (const d of DEFS) {
        const v = { ...STD, ...e.set }[d.k];
        expect(v >= d.min && v <= d.max, `${e.name} ${d.k}`).toBe(true);
      }
  });
  it('縦軸の範囲に、値がすべて入る', () => {
    for (const [a, b] of [
      [0, 66970],
      [-51.2, 196],
      [3.1, 3.2],
      [0, 0],
    ]) {
      const r = range(a, b, 2);
      expect(r.lo).toBeLessThanOrEqual(a);
      expect(r.hi).toBeGreaterThanOrEqual(b);
    }
  });
});

describe('地面の高さ', () => {
  it('狭い範囲の標高から順に使い、画素の間を直線でつなぐ', () => {
    const r = new Relief(
      EXT.map((e, l) => Float32Array.from({ length: HN * HN }, (_, i) => l * 100 + ((i % HN) / HN) * e)),
    );
    expect(r.at(0, 0)).toBeCloseTo((255.5 / 512) * EXT[0], 1);
    expect(r.at(3000, 0)).toBeGreaterThan(100);
    expect(r.at(10, 0) - r.at(0, 0)).toBeCloseTo(5, 1);
  });
});
