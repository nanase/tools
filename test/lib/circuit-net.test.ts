/** 小さな回路の計算（lib/circuit/net.ts）を、答えの分かる回路で確認する */
import { describe, expect, it } from 'vitest';
import { ARC, Net } from '../../src/lib/circuit/net';

const run = (n: Net, sec: number, dt: number) => {
  for (let k = Math.round(sec / dt); k > 0; k--) n.step(dt);
  return n;
};

describe('回路の計算', () => {
  it('直列の抵抗で電圧を分け合い、電流は電源へ戻る', () => {
    const n = new Net(
      [
        { t: 'v', a: 1, b: 0, v: () => 9, rs: 10 },
        { t: 'r', a: 1, b: 2, r: 290 },
        { t: 'r', a: 2, b: 0, r: () => 600 },
      ],
      2,
    );
    n.step(1e-3);
    expect(n.x[2]).toBeCloseTo(6, 5);
    expect(n.i[1]).toBeCloseTo(0.01, 7);
    expect(n.i[0]).toBeCloseTo(-0.01, 7);
    expect(n.v(1)).toBeCloseTo(2.9, 5);
  });
  it('コンデンサの充電は、時定数で変化量の 63 % に達する', () => {
    const n = run(
      new Net(
        [
          { t: 'v', a: 1, b: 0, v: () => 10, rs: 1 },
          { t: 'r', a: 1, b: 2, r: 999 },
          { t: 'c', a: 2, b: 0, c: 1e-4 },
        ],
        2,
      ),
      0.1,
      1e-5,
    );
    expect(n.x[2]).toBeCloseTo(10 * (1 - Math.exp(-1)), 2);
  });
  it('コイルの電流は、時定数で最後の値の 63 % に達する', () => {
    const n = run(
      new Net(
        [
          { t: 'v', a: 1, b: 0, v: () => 10, rs: 100 },
          { t: 'l', a: 1, b: 0, l: 1 },
        ],
        1,
      ),
      0.01,
      1e-6,
    );
    expect(n.i[1]).toBeCloseTo(0.1 * (1 - Math.exp(-1)), 4);
  });
  it('電圧で電流が決まる部品は、渡した式の上で電流がつり合う', () => {
    const f = (u: number) => 0.01 * Math.max(0, u) ** 2,
      n = new Net(
        [
          { t: 'v', a: 1, b: 0, v: () => 5, rs: 1 },
          { t: 'r', a: 1, b: 2, r: 999 },
          { t: 'd', a: 2, b: 0, f },
        ],
        2,
      );
    n.step(1e-3);
    expect(f(n.v(2))).toBeCloseTo((5 - n.x[2]) / 1000, 6);
  });
  it('コイルの電流を接点で切ると、放電し始める電圧の近くで止まる', () => {
    let on = true;
    const n = new Net(
      [
        { t: 'v', a: 1, b: 0, v: () => 12, rs: 1 },
        { t: 's', a: 1, b: 2, on: () => on },
        { t: 'r', a: 2, b: 3, r: 100 },
        { t: 'l', a: 3, b: 0, l: 0.5 },
      ],
      3,
    );
    run(n, 0.1, 1e-4);
    on = false;
    n.step(1e-5);
    expect(Math.abs(n.v(1))).toBeGreaterThan(ARC * 0.95);
    expect(Math.abs(n.v(1))).toBeLessThan(ARC * 1.1);
  });
});
