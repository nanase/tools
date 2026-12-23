import { describe, expect, it } from 'vitest';
import { Circuit, type Fault, ROOMS, type Terminal } from '../src/tools/outlet-voltage/circuit';
import { instant, polar, rms } from '../src/tools/outlet-voltage/phasor';
import { sceneOf } from '../src/tools/outlet-voltage/scene';
import { SYSTEMS, type SystemKey } from '../src/tools/outlet-voltage/supply';
import { Trace } from '../src/tools/outlet-voltage/trace';
import {
  brief,
  FAULTS as FAULT_ITEMS,
  PLACES,
  situation,
  TRIPPED,
  terminalName,
} from '../src/tools/outlet-voltage/words';

const KEYS = Object.keys(SYSTEMS) as SystemKey[];
const FAULTS: readonly Fault[] = ['none', 'cut', 'mis', 'leak'];

/** 方式ともしもを選び、電圧が落ち着くまで進めた配線 */
function made(system: SystemKey, fault: Fault, set: (c: Circuit) => void = () => {}): Circuit {
  const c = new Circuit();
  c.system = system;
  set(c);
  c.settle();
  c.setFault(fault);
  c.recheck();
  run(c, 3);
  return c;
}
/** sec 秒進め、中性線欠相保護が切れたら true */
function run(c: Circuit, sec: number): boolean {
  let hit = false;
  for (let t = 0; t < sec; t += 0.02) hit = c.step(0.02) === 'trip' || hit;
  return hit;
}
const volts = (c: Circuit): number[] => ROOMS.map((i) => Math.round(rms(c.roomVoltage(i))));
/** 2 か所の間の電圧 */
const between = (c: Circuit, red: Terminal, black: Terminal): number => {
  Object.assign(c.probe, { red, black });
  return rms(c.measured);
};

describe('コンセントの電圧の計算', () => {
  it('ふだんは、どの部屋も定格の電圧になる', () => {
    expect(volts(made('jp', 'none'))).toEqual([100, 100, 200]);
    expect(volts(made('v', 'none'))).toEqual([100, 100, 200]);
    expect(volts(made('us', 'none'))).toEqual([120, 120, 240]);
    expect(volts(made('eu', 'none'))).toEqual([230, 230, 230]);
  });

  it('中性線が切れると、消費電力の小さい家電に高い電圧がかかる', () => {
    for (const k of ['jp', 'v'] as const) expect(volts(made(k, 'cut'))).toEqual([198, 2, 200]);
    expect(volts(made('us', 'cut'))).toEqual([238, 2, 240]);
    expect(volts(made('eu', 'cut'))).toEqual([372, 53, 345]);
  });

  it('中性線が切れたとき、2 つの部屋の電圧を足すと活線どうしの間の電圧になる', () => {
    for (const lamp of [true, false]) {
      const c = made('jp', 'cut', (q) => {
        q.on[0] = lamp;
      });
      expect(rms(c.roomVoltage(0)) + rms(c.roomVoltage(1))).toBeCloseTo(200, 6);
    }
  });

  it('つなぎ間違えると、家電の量によらず活線どうしの間の電圧になる', () => {
    for (const k of KEYS) expect(volts(made(k, 'mis'))[0], k).toBe(SYSTEMS[k].line === 400 ? 398 : SYSTEMS[k].line);
    const c = made('jp', 'mis');
    c.toggle(1);
    expect(volts(c)[0]).toBe(200);
  });

  it('三相の活線どうしの間は、どの 2 本も同じ電圧になる', () => {
    const c = made('v', 'none');
    for (const [a, b] of [
      ['tL1', 'tL2'],
      ['tL2', 'tL3'],
      ['tL3', 'tL1'],
    ] as const)
      expect(between(c, a, b)).toBeCloseTo(200, 6);
    expect(between(c, 'tL3', 'tN')).toBeCloseTo(173.2, 1);
    expect(between(c, 'tL1', 'ground')).toBeCloseTo(100, 6);
  });

  it('瞬時値の山は実効値の √2 倍で、位相の分だけずれる', () => {
    expect(instant(polar(100, 0), 0)).toBeCloseTo(141.42, 2);
    expect(instant(polar(100, 90), -Math.PI / 2)).toBeCloseTo(141.42, 2);
  });

  it('引き込み線の電流は、足すと 0 になる', () => {
    for (const k of KEYS)
      for (const f of ['none', 'cut', 'mis'] as const) {
        const c = made(k, f, (q) => {
            q.on[1] = false;
          }),
          list = c.supply.wires.map((w) => c.serviceCurrent(w));
        expect(Math.hypot(...[0, 1].map((n) => list.reduce((a, p) => a + p[n], 0))), `${k} ${f}`).toBeLessThan(1e-3);
      }
  });
});

describe('漏電と、事故を防ぐしくみ', () => {
  it('日本ではアースがあっても外箱に電圧が残り、ブレーカは切れない', () => {
    const c = made('jp', 'leak');
    expect(c.tripped).toBe('');
    expect(between(c, 'case', 'ground')).toBeCloseTo(71.1, 1);
    c.touch = true;
    c.wet = true;
    c.recheck();
    expect(c.leak.body * 1000).toBeCloseTo(70.1, 1);
  });

  it('アースがなければ外箱は電源の電圧になり、触れた人に電流が流れる', () => {
    const c = made('jp', 'leak', (q) => {
      q.earth = false;
    });
    expect(between(c, 'case', 'ground')).toBeCloseTo(100, 1);
    c.touch = true;
    c.wet = true;
    expect(c.leak.body * 1000).toBeCloseTo(98, 0);
  });

  it('乾いた床では、触れても感じる程度の電流で、漏電遮断器は切れない', () => {
    const c = made('jp', 'leak', (q) => {
      q.earth = false;
      q.elb = true;
    });
    c.touch = true;
    c.recheck();
    expect(c.leak.body * 1000).toBeCloseTo(0.99, 2);
    expect(c.tripped).toBe('');
    expect(brief(c)).toContain('30 mA 未満で遮断せず');
    c.wet = true;
    c.recheck();
    expect(c.tripped).toBe('elb');
  });

  it('漏電遮断器は、アースがあれば触れる前に、なければぬれた床で触れたときに切れる', () => {
    const elb = (earth: boolean) =>
      made('jp', 'leak', (q) => {
        q.earth = earth;
        q.elb = true;
      });
    expect(elb(true).tripped).toBe('elb');
    const c = elb(false);
    expect(c.tripped).toBe('');
    c.touch = true;
    c.wet = true;
    c.recheck();
    expect(c.tripped).toBe('elb');
    expect(volts(c)).toEqual([0, 0, 0]);
  });

  it('漏電遮断器が切れた後は、床を拭いても人が離れても、入れ直すまで電気が戻らない', () => {
    const c = made('jp', 'leak', (q) => {
      q.earth = false;
      q.elb = true;
    });
    c.touch = true;
    c.wet = true;
    expect(c.recheck()).toBe(true);
    c.wet = false;
    c.touch = false;
    expect(c.recheck()).toBe(false);
    expect(c.tripped).toBe('elb');
    expect(brief(c)).toContain('遮断');
    c.tripped = '';
    c.recheck();
    expect(c.tripped).toBe('');
  });

  it('アースを中性線につなぐ方式では、ふつうのブレーカが切れる', () => {
    for (const k of ['us', 'eu'] as const) {
      const c = made(k, 'leak');
      expect(c.tripped, k).toBe('mcb');
      /* 切れる前の外箱の電圧は、電線の抵抗 0.3・0.4・0.2 Ω で分けた値になる */
      expect(c.leak.volts, k).toBeCloseTo((SYSTEMS[k].nominal * 0.6) / 0.9, 6);
    }
  });

  it('大地へ漏れた電流が、変圧器の接地にも電圧を出す', () => {
    const c = made('jp', 'leak');
    expect(rms(c.neutralToGround)).toBeCloseTo(c.leak.amps * 20, 6);
    expect(between(c, 'case', 'tN')).toBeCloseTo(100 - 0.3 * c.leak.amps, 6);
  });

  it('中性線が切れても、漏電遮断器は切れない', () => {
    const c = made('jp', 'cut', (q) => {
      q.elb = true;
    });
    expect(run(c, 3)).toBe(false);
    expect(c.tripped).toBe('');
  });

  it('中性線欠相保護は、過電圧が 1 秒続くと切れる', () => {
    const guarded = (set: (c: Circuit) => void = () => {}) =>
      made('jp', 'none', (q) => {
        q.guard = true;
        set(q);
      });
    const c = guarded();
    c.setFault('cut');
    expect(run(c, 0.8)).toBe(false);
    expect(run(c, 0.6)).toBe(true);
    expect(c.tripped).toBe('guard');
    /* 2 つの部屋の家電が釣り合っていれば、過電圧にならない */
    const even = guarded((q) => {
      q.on[0] = false;
      q.on[1] = false;
    });
    even.setFault('cut');
    expect(run(even, 3)).toBe(false);
  });

  it('中性線欠相保護で切れた後は、ほかの設定を変えても電気が戻らない', () => {
    const c = made('jp', 'cut', (v) => {
      v.guard = true;
    });
    expect(c.tripped).toBe('guard');
    c.earth = false;
    c.elb = true;
    expect(c.recheck()).toBe(false);
    expect(c.tripped).toBe('guard');
    c.guard = false;
    expect(c.recheck()).toBe(true);
    expect(c.tripped).toBe('');
  });

  it('アースを中性線につなぐ方式では、中性線が切れると外箱に電圧が出る', () => {
    expect(between(made('us', 'cut'), 'case', 'ground')).toBeGreaterThan(100);
    expect(between(made('jp', 'cut'), 'case', 'ground')).toBe(0);
  });

  it('漏電を選ぶと外箱と大地の間を測り、戻すとコンセントを測る', () => {
    const c = made('jp', 'leak');
    expect(c.probe).toEqual({ red: 'case', black: 'ground' });
    c.setFault('none');
    expect(c.probe).toEqual({ red: 'o0L', black: 'o0N' });
  });
});

describe('過電圧で壊れる家電', () => {
  it('過電圧が続くと電球が壊れ、電流を通さなくなる', () => {
    const c = made('jp', 'cut');
    expect(c.broken).toEqual([false, false, false]);
    expect(c.damage(0)).toBeGreaterThan(0.5);
    run(c, 3);
    expect(c.broken).toEqual([true, false, false]);
    expect(volts(c)).toEqual([200, 0, 200]);
    expect(brief(c)).toContain('電球が故障');
  });

  it('ヨーロッパでは電球とテレビが壊れ、ストーブは壊れない', () => {
    const c = made('eu', 'cut');
    run(c, 6);
    expect(c.broken).toEqual([true, false, true]);
  });

  it('つなぎ間違いでも電球が壊れ、ほかの部屋は変わらない', () => {
    const c = made('jp', 'mis');
    run(c, 3);
    expect(c.broken).toEqual([true, false, false]);
    expect(volts(c)).toEqual([200, 100, 200]);
  });

  it('中性線欠相保護があれば、壊れる前に切れる', () => {
    const c = made('jp', 'cut', (q) => {
      q.guard = true;
    });
    run(c, 6);
    expect(c.broken).toEqual([false, false, false]);
  });

  it('押すと新しい物に替わり、「もしも」を変えるとすべて元に戻る', () => {
    const c = made('jp', 'cut');
    run(c, 3);
    c.toggle(0);
    expect(c.works(0)).toBe(true);
    expect(c.damage(0)).toBe(0);
    run(c, 6);
    expect(c.broken[0]).toBe(true);
    c.setFault('none');
    expect(c.broken).toEqual([false, false, false]);
  });

  it('切ってある家電は、過電圧でも壊れない', () => {
    const c = made('jp', 'cut', (q) => {
      q.on[0] = false;
    });
    run(c, 6);
    expect(c.broken).toEqual([false, false, false]);
  });
});

describe('棒の位置', () => {
  it('漏電のほかに切り替えても、置いた棒は動かない', () => {
    const c = made('jp', 'none');
    Object.assign(c.probe, { red: 'tL1', black: 'tL2' });
    for (const f of ['cut', 'mis', 'none'] as const) {
      c.setFault(f);
      expect(c.probe).toEqual({ red: 'tL1', black: 'tL2' });
    }
  });
});

describe('図と、状態を言う 1 句', () => {
  it('中性線が切れたときの 1 句は、入っている家電と図の電圧に合う', () => {
    const c = made('jp', 'cut', (v) => {
      v.on[1] = false;
    });
    expect(volts(c)).toEqual([0, 200, 200]);
    expect(brief(c)).toBe('電球に電流が流れず、ストーブのコンセントに 200 V');
    c.toggle(0);
    run(c, 3);
    expect(volts(c)).toEqual([100, 100, 200]);
    expect(brief(c)).toContain('片寄りなし');
    const eu = made('eu', 'cut', (v) => {
      v.on[0] = false;
    });
    expect(brief(eu)).toContain('ストーブとテレビで約 400 V を分け合い、テレビが過電圧');
  });

  it('家電が壊れた後に中性線を使う家電がなくなれば、外箱に電圧が出ると言わない', () => {
    const c = made('us', 'cut');
    run(c, 6);
    expect(c.broken).toEqual([true, false, false]);
    expect(brief(c)).toContain('外箱にも電圧');
    c.toggle(1);
    run(c, 3);
    expect(between(c, 'case', 'ground')).toBeCloseTo(0, 1);
    expect(brief(c)).toContain('電球が故障');
    expect(brief(c)).not.toContain('外箱');
  });

  it('アースがあるときの遮断は、触れている間は「人が触れる前」と言わない', () => {
    const c = made('jp', 'leak');
    c.elb = true;
    c.recheck();
    expect(brief(c)).toBe('アースへ漏れた電流を見つけ、人が触れる前に遮断');
    c.touch = true;
    expect(brief(c)).toBe('アースへ漏れた電流を見つけ、0.1 秒以内に遮断');
  });

  it('どの状態の 1 句も、図の中の 4 行に収まる長さで、句点で終わらない', () => {
    for (const k of KEYS)
      for (const f of FAULTS)
        for (const [elb, earth, touch, guard] of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) =>
          [1, 2, 4, 8].map((b) => !!(n & b)),
        )) {
          const c = made(k, f, (q) => Object.assign(q, { elb, earth, guard }));
          c.touch = touch;
          c.recheck();
          for (const sec of [0, 6]) {
            run(c, sec);
            expect(brief(c), `${k} ${f}`).toMatch(/^.{5,48}[^。]$/);
          }
        }
  });

  it('1 句は、図の家電の状態と食い違わない', () => {
    for (const k of KEYS)
      for (const off of [-1, 0, 1, 2]) {
        const c = made(k, 'cut', (q) => {
          if (off >= 0) q.on[off] = false;
        });
        const over = ROOMS.filter((i) => c.works(i) && c.roomGrade(i) === 'over');
        for (const i of over)
          expect(brief(c), `${k} ${off}`).toMatch(i === 0 ? /電球(とテレビ)?が過電圧/ : /テレビが過電圧/);
      }
  });

  it('メニューの項目から、選んでいる場面と「もしも」の名前を作る', () => {
    expect(PLACES.map((p) => p.v).sort()).toEqual([...KEYS].sort());
    expect(FAULT_ITEMS.map((p) => p.v)).toEqual(FAULTS);
    expect(situation(made('jp', 'none'))).toBe('日本の家');
    expect(situation(made('eu', 'cut'))).toBe('ヨーロッパ・中性線が切れる');
  });

  it('触れている間だけ回路図を出し、乾いた床では床の抵抗と静電容量を並べる', () => {
    for (const narrow of [true, false]) {
      const svg = (touch: boolean, wet: boolean) => {
        const c = made('jp', 'leak');
        Object.assign(c, { touch, wet });
        return sceneOf(c, { narrow, flash: false, hint: false }).svg;
      };
      expect(svg(false, false)).not.toContain('>外箱<');
      expect(svg(true, false)).toMatch(/>(静電)?容量</);
      expect(svg(true, true)).toContain('>外箱<');
      expect(svg(true, true)).not.toContain('容量<');
    }
  });

  it('遮断したときだけ、分電盤を光らせて切れた物の名前を出す', () => {
    const svg = (c: Circuit, narrow: boolean) => sceneOf(c, { narrow, flash: false, hint: false }).svg;
    const cases = [
      [made('us', 'leak'), 'mcb'],
      [made('jp', 'leak', (q) => Object.assign(q, { elb: true })), 'elb'],
      [made('jp', 'cut', (q) => Object.assign(q, { guard: true })), 'guard'],
    ] as const;
    for (const narrow of [true, false]) {
      for (const [c, name] of cases) {
        expect(svg(c, narrow)).toContain('ov-alarm');
        expect(svg(c, narrow)).toContain(`${TRIPPED[name]}を入れ直す`);
      }
      expect(svg(made('jp', 'cut'), narrow)).not.toContain('ov-alarm');
    }
  });

  it('どの状態の図にも崩れた数がなく、棒を置ける所に名前がある', () => {
    for (const k of KEYS)
      for (const f of FAULTS)
        for (const narrow of [true, false])
          for (const touch of [true, false]) {
            const c = made(k, f);
            c.touch = touch;
            const s = sceneOf(c, { narrow, flash: touch, hint: true });
            expect(s.svg).not.toMatch(/NaN|undefined|null|Infinity/);
            expect(s.spots.size).toBe(c.supply.wires.length + 8);
            for (const [t, [x, y]] of s.spots) {
              expect(terminalName(c, t)).not.toContain('undefined');
              expect(x >= 0 && x <= s.W && y >= 0 && y <= s.H, `${k} ${t}`).toBe(true);
            }
            expect(s.svg.split('ov-flow').length - 1).toBe(s.flows.length);
          }
  });

  it('波形の記録は、決めた長さより古い点を捨てる', () => {
    const t = new Trace(2);
    t.fill(0, () => 1);
    expect(t.samples[0].th).toBeCloseTo(-4 * Math.PI, 6);
    t.mark(0, '遮断');
    for (let th = 0.1; th < 20; th += 0.1) t.push(th, 0);
    expect(t.samples[1].th).toBeGreaterThanOrEqual(20 - 0.2 - 4 * Math.PI);
    expect(t.marks).toEqual([]);
    const n = t.samples.length,
      last = t.samples[n - 1];
    t.push(last.th, 5);
    expect(t.samples).toHaveLength(n);
    expect(last.v).toBe(5);
  });
});
