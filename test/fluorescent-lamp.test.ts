/** 蛍光灯のページの計算: 規格の値との一致、管の状態ごとの点き方、点灯の進み、明るさ、拡大、粒の動き */
import { describe, expect, it } from 'vitest';
import { CATHODE, camAt, RIN, stops } from '../src/tools/fluorescent-lamp/camera';
import { at, DT, type Phase, solve, wrap } from '../src/tools/fluorescent-lamp/circuit';
import { type Drive, Gas } from '../src/tools/fluorescent-lamp/gas';
import { brightness, FULL, level, shares, vapor } from '../src/tools/fluorescent-lamp/light';
import { Lighting } from '../src/tools/fluorescent-lamp/lighting';
import { length } from '../src/tools/fluorescent-lamp/notes';
import { rope } from '../src/tools/fluorescent-lamp/pen';
import { Powder } from '../src/tools/fluorescent-lamp/powder';
import { WEAR_NAMES, WEARS } from '../src/tools/fluorescent-lamp/wear';
import { VIA_STARTER, VIA_TUBE } from '../src/tools/fluorescent-lamp/wires';
import { explain, LONGEST, reading } from '../src/tools/fluorescent-lamp/words';

const fresh = solve('new'),
  old = solve('old'),
  failing = solve('failing'),
  cut = solve('cut');
const phases = (r: typeof fresh): Phase[] => r.marks.map((m) => m.p);

describe('点灯の回路', () => {
  /* 規格の値は SOURCES.md の「点灯の回路」 */
  it('点灯中の電圧と電流が、規格の値に近い', () => {
    expect(Math.abs(fresh.volts - 58)).toBeLessThan(1);
    expect(fresh.amps).toBeGreaterThan(0.32);
    expect(fresh.amps).toBeLessThan(0.4);
  });
  it('予熱の電流が規格の範囲に入る', () => {
    const m = fresh.marks.find((q) => q.p === 'heat');
    if (!m) throw new Error('予熱がない');
    let s = 0;
    const from = at(fresh, m.t1 - 0.4),
      n = Math.round(0.4 / DT);
    for (let j = from; j < from + n; j++) s += fresh.i[j] ** 2;
    const rms = Math.sqrt(s / n);
    expect(rms).toBeGreaterThan(0.45);
    expect(rms).toBeLessThan(0.61);
  });
  it('接点が開いたときの電圧は規格の 800 V 以上で、約 800 V になる', () => {
    expect(fresh.peak).toBeGreaterThanOrEqual(800);
    expect(Math.round(fresh.peak / 100)).toBe(8);
  });
  it('点灯管が放電している間の電流は、表示の約 0.02 A に合う', () => {
    const n = Math.round(0.6 / DT);
    let s = 0;
    for (let j = Math.round(0.1 / DT); j < n; j++) s += fresh.i[j] ** 2;
    expect(Math.sqrt(s / (n - Math.round(0.1 / DT)))).toBeCloseTo(0.02, 2);
  });
  it('放電・予熱・高い電圧・点灯の順に 1 回で点き、点いたままになる', () => {
    expect(phases(fresh)).toEqual(['glow', 'heat', 'kick', 'run']);
    expect(fresh.marks[3].t0).toBeLessThan(7);
    expect(fresh.lit.subarray(at(fresh, 2)).every((v) => v === 1)).toBe(true);
  });
  it('段のすき間がなく、記録の終わりまで続く', () => {
    for (const r of [fresh, old, failing, cut]) {
      expect(r.marks[0].t0).toBe(0);
      expect(r.marks.at(-1)?.t1).toBeCloseTo(r.n * DT, 6);
      for (let i = 1; i < r.marks.length; i++) expect(r.marks[i].t0).toBe(r.marks[i - 1].t1);
    }
  });
});

describe('管の状態', () => {
  it('寿命が近い管は点くが、電圧が新品より高い', () => {
    expect(phases(old)).toEqual(['glow', 'heat', 'kick', 'run']);
    expect(old.volts).toBeGreaterThan(fresh.volts + 2);
  });
  it('切れかけの管は点いては消え、電圧が点灯管の働く高さまで上がる', () => {
    expect(failing.kicks.length).toBeGreaterThan(3);
    expect(phases(failing).filter((p) => p === 'run').length).toBeGreaterThan(3);
    expect(failing.volts).toBeGreaterThan(72);
  });
  it('切れかけの管が光るのは 1 秒に 1 回未満', () => {
    const starts = failing.marks.filter((m) => m.p === 'run').map((m) => m.t0);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThan(1);
  });
  it('くり返す区間は、消えた時に始まり消えた時に終わる', () => {
    const [a, b] = failing.loop,
      j = (t: number): number => Math.round(t / DT);
    for (const t of [a, b]) {
      expect(failing.lit[j(t) - 3]).toBe(1);
      expect(failing.lit[j(t) + 3]).toBe(0);
    }
    expect(wrap(failing, b + 0.5)).toBeCloseTo(a + 0.5, 6);
    expect(wrap(failing, b - 0.5)).toBe(b - 0.5);
  });
  it('電極が切れた管には電流が流れない', () => {
    expect(phases(cut)).toEqual(['open']);
    expect(cut.i.every((v) => v === 0)).toBe(true);
    expect(cut.lit.every((v) => v === 0)).toBe(true);
  });
});

describe('点灯の進み', () => {
  const run = (l: Lighting, s: number, dt = 1 / 60): (Phase | null)[] => {
    const seen: (Phase | null)[] = [l.phase];
    for (let t = 0; t < s; t += dt) {
      l.advance(dt);
      if (seen.at(-1) !== l.phase) seen.push(l.phase);
    }
    return seen;
  };
  it('ゆっくり見せるときも実際の速さでも、4 つの段を順に通る', () => {
    const slow = new Lighting();
    expect(run(slow, 20)).toEqual(['glow', 'heat', 'kick', 'run']);
    expect(slow.lit).toBeGreaterThan(0.99);
    const real = new Lighting();
    real.slow = false;
    const seen = run(real, 4);
    expect(seen[0]).toBe('glow');
    expect(seen.at(-1)).toBe('run');
  });
  it('コマの間が空いても、高い電圧の場面を飛ばさない', () => {
    expect(run(new Lighting(), 20, 0.05)).toContain('kick');
  });
  it('ゆっくり見せるとき、点灯管の放電と予熱は、説明を読める 4〜7 秒ずつ続く', () => {
    const l = new Lighting(),
      time: Partial<Record<Phase, number>> = {};
    for (let t = 0; t < 20; t += 1 / 60) {
      l.advance(1 / 60);
      if (l.phase) time[l.phase] = (time[l.phase] ?? 0) + 1 / 60;
    }
    for (const p of ['glow', 'heat'] as const) {
      expect(time[p]).toBeGreaterThan(4);
      expect(time[p]).toBeLessThan(7);
    }
  });
  it('電源を切ると消え、入れ直すと初めから始まる', () => {
    const l = new Lighting();
    l.jump('run');
    run(l, 1);
    l.power(false);
    run(l, 2);
    expect(l.phase).toBeNull();
    expect(l.lit).toBeLessThan(0.01);
    l.power(true);
    expect(l.phase).toBe('glow');
    expect(l.t).toBe(0);
  });
  it('段を選ぶと、その段へ移る', () => {
    const l = new Lighting();
    for (const p of ['heat', 'run', 'glow'] as const) {
      expect(l.jump(p)).toBe(true);
      expect(l.phase).toBe(p);
    }
    l.jump('kick');
    expect(run(l, 0.6)).toContain('kick');
  });
  it('電極が切れた管では、順番の段へ移れない', () => {
    const l = new Lighting();
    l.setWear('cut');
    expect(l.phase).toBe('open');
    expect(l.jump('run')).toBe(false);
    run(l, 3);
    expect(l.lit).toBe(0);
  });
  it('切れかけの管は、長く動かしても点滅をくり返す', () => {
    const l = new Lighting();
    l.setWear('failing');
    run(l, 60);
    const seen = run(l, 30);
    expect(seen).toContain('run');
    expect(seen).toContain('heat');
  });
  it('切れかけの管は、1 回目に点くまでは点灯の順番を説明し、点滅の間は説明を替えない', () => {
    const l = new Lighting();
    l.setWear('failing');
    expect(l.flickers).toBe(true);
    l.jump('glow');
    expect(l.flickers).toBe(false);
    run(l, 30);
    expect(l.flickers).toBe(true);
    const said = (['glow', 'heat', 'run'] as const).map((p) => explain('failing', p, true, true));
    expect(new Set(said).size).toBe(1);
    expect(explain('failing', 'glow', true)).toBe(explain('new', 'glow', true));
  });
});

describe('明るさとエネルギー', () => {
  it('40 °C でいちばん明るく、離れるほど暗い', () => {
    expect(vapor(40)).toBe(1);
    expect(brightness(40)).toBe(1);
    for (let t = 0; t < 40; t += 5) expect(brightness(t)).toBeLessThan(brightness(t + 5));
    for (let t = 40; t < 80; t += 5) expect(brightness(t)).toBeGreaterThan(brightness(t + 5));
  });
  /* 値は SOURCES.md の「明るさとエネルギー」の表。管のいちばん冷たい所を、周囲より 17 °C 高いとみなす */
  it.each([
    [5, 0.72, 0.03],
    [10, 0.895, 0.06],
    [40, 0.82, 0.08],
  ])('周囲が %d °C のときの明るさが、資料の値に近い', (room, want, tol) => {
    expect(Math.abs(brightness(room + 17) - want)).toBeLessThan(tol);
  });
  it('エネルギーの割合の合計が 100 % になる', () => {
    for (const temp of [0, 25, 40, 80])
      for (const coat of [true, false]) {
        const s = shares(temp, coat);
        expect(s.uv + s.direct + s.warm).toBeCloseTo(100, 9);
        expect(s.glow).toBeLessThan(s.uv);
      }
  });
  it('明るさは、目に見える光の割合から求めた値と合う', () => {
    expect(level(40, true, 1)).toBeCloseTo(100, 9);
    expect(level(40, false, 1)).toBeCloseTo(10, 9);
    for (const temp of [0, 40, 80])
      for (const worn of [1, 0.82, 0.7]) {
        const s = shares(temp, true, worn);
        expect(level(temp, true, worn)).toBeCloseTo((100 * (s.glow + s.direct)) / FULL, 9);
        expect(level(temp, true, worn)).toBeCloseTo(100 * brightness(temp) * worn, 9);
      }
  });
});

describe('説明と計算結果', () => {
  const base = { wear: 'new', temp: 40, coat: true } as const;
  it('点灯した新品の管は 100 % で、規格に近い値を出す', () => {
    expect(reading(fresh, 'run', base)).toEqual({ bright: '100', amps: '0.35 A', volts: '58 V' });
    expect(reading(fresh, 'run', { ...base, coat: false }).bright).toBe('10');
    expect(reading(fresh, null, base).bright).toBe('0');
    expect(reading(fresh, 'kick', base).volts).toBe('最大 約 800 V');
  });
  it('いちばん長い説明で高さを取っている', () => {
    for (const [w] of WEAR_NAMES)
      for (const p of ['glow', 'heat', 'kick', 'run', 'open', null] as const)
        for (const coat of [true, false])
          for (const flickers of [true, false])
            expect(explain(w, p, coat, flickers).length).toBeLessThanOrEqual(LONGEST.length);
  });
  it('蛍光体がないときは、蛍光体が光るとは説明しない', () => {
    expect(explain('new', 'run', true)).toContain('紫外線が蛍光体を光らせる');
    expect(explain('new', 'run', false)).toContain('蛍光体がないので');
  });
  it('弱った管ほど暗く、電極の物質が少ない', () => {
    expect(WEARS.new.light).toBeGreaterThan(WEARS.old.light);
    expect(WEARS.old.light).toBeGreaterThan(WEARS.failing.light);
    expect(WEARS.failing.left).toBeLessThan(WEARS.failing.right);
  });
});

describe('拡大', () => {
  it.each([
    [1104, 580],
    [380, 500],
  ])('幅 %d の図で、3 か所の倍率と位置を通り、倍率は増え続ける', (w, h) => {
    const s = stops(w, h);
    for (const z of [0, 1, 2]) {
      const c = camAt(z, w, h);
      for (const k of ['x', 'y', 's'] as const) expect(c[k]).toBeCloseTo(s[z][k], 6);
    }
    for (let z = 0; z < 2; z += 0.05) expect(camAt(z + 0.05, w, h).s).toBeGreaterThan(camAt(z, w, h).s);
  });
  it('物差しの長さを、mm と µm で書く', () => {
    expect([100, 5, 0.5, 0.05, 0.01].map(length)).toEqual(['100 mm', '5 mm', '0.5 mm', '50 µm', '10 µm']);
  });
});

describe('電線', () => {
  it('電流の道が、途中で切れずにつながる', () => {
    for (const p of [...VIA_STARTER, ...VIA_TUBE])
      for (let i = 1; i < p.p.length; i++)
        expect(Math.hypot(p.p[i][0] - p.p[i - 1][0], p.p[i][1] - p.p[i - 1][1])).toBeLessThan(460);
    expect(
      rope(
        [
          [0, 0],
          [10, 0],
          [10, 10],
        ],
        2,
      ).at(0),
    ).toEqual([0, 0]);
  });
});

describe('管の中の粒', () => {
  const drive = (p: Partial<Drive> = {}): Drive => ({ run: 0.9, heat: 0.6, dir: 1, weak: false, coat: true, ...p });
  const play = (d: Drive, s = 12): { gas: Gas; uv: number; light: number; spots: number } => {
    const gas = new Gas();
    let uv = 0,
      light = 0,
      spots = 0;
    for (let t = 0; t < s; t += 1 / 60) {
      gas.step(1 / 60, d);
      uv = Math.max(uv, gas.uv.length);
      light = Math.max(light, gas.light.length);
      spots = Math.max(spots, gas.spots.length);
    }
    return { gas, uv, light, spots };
  };
  it('放電していると、水銀が紫外線を出し、蛍光体が光る', () => {
    const r = play(drive());
    expect(r.uv).toBeGreaterThan(0);
    expect(r.light).toBeGreaterThan(0);
  });
  it('蛍光体がないと、紫外線は壁に着いても光にならない', () => {
    const r = play(drive({ coat: false }));
    expect(r.spots).toBeGreaterThan(0);
    expect(r.light).toBe(0);
  });
  it('放電していなければ紫外線は出ない', () => {
    const r = play(drive({ run: 0, heat: 0 }));
    expect(r.uv).toBe(0);
    expect(r.gas.electrons.length).toBe(0);
  });
  it('放電が消えると、励起した水銀と紫外線が残らない', () => {
    const { gas } = play(drive());
    gas.step(1 / 60, drive({ run: 0, heat: 0 }));
    expect(gas.uv.length).toBe(0);
    expect(gas.mercury.every((a) => a.excited <= 0)).toBe(true);
  });
  it('図の幅が狭いと、原子も見える範囲に詰める', () => {
    const gas = new Gas();
    gas.fit(-221);
    for (const a of [...gas.argon, ...gas.mercury]) expect(a.x).toBeLessThanOrEqual(-221);
  });
  it('左の電極が弱ると、出てくる電子が減る', () => {
    expect(play(drive({ weak: true })).gas.electrons.length).toBeLessThan(play(drive()).gas.electrons.length);
  });
  it('原子は管の中にとどまる', () => {
    const { gas } = play(drive());
    for (const a of [...gas.argon, ...gas.mercury]) {
      expect(Math.abs(a.y)).toBeLessThan(RIN);
      expect(a.x).toBeGreaterThan(CATHODE);
    }
  });
});

describe('蛍光体の粉', () => {
  const win = { x: -240, y: RIN - 0.006, w: 0.1, h: 0.05 };
  const play = (coat: boolean): { seen: number; heats: number } => {
    const p = new Powder();
    let seen = 0,
      heats = 0;
    for (let t = 0; t < 12; t += 1 / 60) {
      p.step(1 / 60, win, 4, coat);
      seen = Math.max(seen, p.rays.filter((r) => r.k >= 0).length);
      heats = Math.max(heats, p.heats.length);
    }
    return { seen, heats };
  };
  it('紫外線を受けると見える光を出す', () => {
    expect(play(true).seen).toBeGreaterThan(0);
  });
  it('塗っていなければ、紫外線はガラスで熱になる', () => {
    expect(play(false).seen).toBe(0);
    expect(play(false).heats).toBeGreaterThan(0);
  });
});
