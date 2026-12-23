import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hex } from '../src/lib/bus/format';
import { ON } from '../src/lib/gfx/board-parts';
import { drawBoard } from '../src/tools/spi/board';
import {
  type Config,
  DEVS,
  LEDS,
  resultOf,
  type Sim,
  sameReadEdge,
  sampleRising,
  shownSlaves,
  simulate,
  stateAt,
  TSU,
  unsureBits,
  VP,
  valAt,
} from '../src/tools/spi/bus';
import { fmtMargin, fmtUnsure, unsureNote } from '../src/tools/spi/format';
import { say } from '../src/tools/spi/story';
import { busView } from '../src/tools/spi/view';

const base: Config = {
  mode: 0,
  order: 'msb',
  f: 1e6,
  len: 0.1,
  conn: 'cs',
  dest: 0,
  both: false,
  data: [0x2a, 0x07, 0x5a],
};
const run = (c: Partial<Config> = {}) => simulate({ ...base, ...c });
const hx = (a: readonly number[]) => a.map(hex).join(' ');
/** SCK の各エッジの時刻の一言 */
const says = (s: Sim) => s.edges.map((e) => say(s, e.t).t);
/** 機器の番号（DEVS） */
const MEM = DEVS.findIndex((d) => d.mode === 0),
  M3 = DEVS.findIndex((d) => d.mode === 3),
  M1 = DEVS.findIndex((d) => d.mode === 1);

describe('モード', () => {
  it('モード 0・3 は立ち上がり、1・2 は立ち下がりで読む', () => {
    expect([0, 1, 2, 3].map((m) => sampleRising(m as 0 | 1 | 2 | 3))).toEqual([true, false, false, true]);
  });
  it('SCK の待機の向きは CPOL', () => {
    expect(run({ mode: 0 }).lines.sck[0].v).toBe(0);
    expect(run({ mode: 2 }).lines.sck[0].v).toBe(1);
    expect(run({ mode: 3 }).lines.sck[0].v).toBe(1);
  });
  it('2 バイトで SCK のエッジは 32 個、読み取りは 16 回', () => {
    const s = run();
    expect(s.edges).toHaveLength(32);
    expect(s.samples.filter((x) => x.i === 0)).toHaveLength(16);
  });
});

describe('交換', () => {
  it('モードがそろえば、マスタとスレーブのバイトが入れ替わる', () => {
    for (const k of [0, 1, 2]) {
      const s = run({ dest: k, mode: DEVS[k].mode });
      expect(resultOf(s)).toBe('ok');
      expect(hx(s.devs[0].got)).toBe(hx(DEVS[k].rep));
      expect(hx(s.devs[k + 1].got)).toBe('0x2A 0x07');
    }
  });
  it('8 クロック後、マスタのレジスタはすべてスレーブから届いたビット', () => {
    const s = run(),
      t = s.samples.filter((x) => x.i === 0)[7].t;
    /* 8 回目の読み取りの直前は 1 個だけマスタのビットが残る */
    expect(stateAt(s.devs[0], t - 1e-12).reg.filter((b) => b.src === 0)).toHaveLength(1);
    /* 読み取ると次のバイトを積むので、受け取った 8 ビットは gotBits に残る */
    expect(s.devs[0].gotBits[0].every((b) => b.src === MEM + 1)).toBe(true);
    expect(s.devs[MEM + 1].gotBits[0].every((b) => b.src === 0)).toBe(true);
  });
  it('モード 3 のマスタはモード 0 の機器とも交換できる（どちらも立ち上がりで読む）', () => {
    expect(resultOf(run({ mode: 3, dest: MEM }))).toBe('ok');
  });
  it('読むエッジが逆なら同じエッジで変わり、値は不定', () => {
    const s = run({ mode: 0, dest: M1 });
    expect(resultOf(s)).toBe('mode');
    expect(s.samples.some((x) => x.b.why === 'race')).toBe(true);
  });
  it('CPHA 1 の機器をモード 0 で読むと、最初のビットはまだ出ていない', () => {
    const s = run({ mode: 0, dest: M3 });
    expect(s.samples.find((x) => x.i === 0)?.b.why).toBe('idle');
  });
  it('LSB からにすると、ビットが逆の順に届く', () => {
    const s = run({ order: 'lsb' });
    expect(resultOf(s)).toBe('order');
    expect(hx(s.devs[MEM + 1].got)).toBe('0x54 0xE0');
  });
  it('2 台を同時に選ぶと MISO が衝突する', () => {
    const s = run({ both: true });
    expect(resultOf(s)).toBe('both');
    expect(s.lines.miso.some((x) => x.v === 'x')).toBe(true);
  });
});

describe('MISO の遅れ', () => {
  it('余裕は半周期から往復の遅れとセットアップ時間を引いた値', () => {
    const s = run({ f: 20e6, len: 1 });
    expect(s.rt).toBeCloseTo(2 * VP + DEVS[MEM].tv, 15);
    expect(s.margin).toBeCloseTo(25e-9 - s.rt - TSU, 15);
  });
  it('遅れが半周期を超えるとマスタは読み違え、MOSI は届く', () => {
    const s = run({ f: 20e6, len: 2 });
    expect(s.margin).toBeLessThan(0);
    expect(resultOf(s)).toBe('late');
    expect(s.errS).toBe(false);
  });
});

describe('MISO の波形', () => {
  const cases: [string, Partial<Config>][] = [
    ['個別の CS', { f: 20e6, len: 3 }],
    ['デイジーチェーン', { conn: 'chain', f: 20e6, len: 3 }],
    ['2 台の同時選択', { both: true, len: 3 }],
  ];
  it.each(cases)('%s: 機器の出力の変化から片道の遅れの後に変わる', (_, c) => {
    const s = run(c),
      src = s.chain ? [3] : s.sel.map((k) => k + 1),
      want = [...new Set(src.flatMap((k) => s.out[k].map((x) => x.t + s.d)))].sort((a, b) => a - b);
    expect(s.lines.miso.map((x) => x.t)).toEqual(want);
  });
  it.each(cases)('%s: 読み取りの時刻の波形は、マスタが読んだ値と同じ', (_, c) => {
    const s = run(c),
      read = s.samples.filter((x) => x.i === 0 && !x.b.why);
    expect(read.length).toBeGreaterThan(0);
    expect(read.map((x) => valAt(s.lines.miso, x.t).v)).toEqual(read.map((x) => x.b.v));
  });
});

describe('デイジーチェーン', () => {
  it('最初に送ったバイトが最後の LED に、LED の値はマスタへ押し出される', () => {
    const s = run({ conn: 'chain' });
    expect(resultOf(s)).toBe('ok');
    expect([1, 2, 3].map((i) => hex(s.devs[i].got.at(-1) ?? 0))).toEqual(['0x5A', '0x07', '0x2A']);
    expect(hx(s.devs[0].got)).toBe(hx([LEDS[2].init, LEDS[1].init, LEDS[0].init]));
  });
  it('往復の遅れに入る出力の遅れは、MISO へ出す LED 3 の 1 台分', () => {
    const s = run({ conn: 'chain' }),
      fall = s.edges.find((e) => !e.rise);
    expect(s.rt).toBeCloseTo(2 * s.d + LEDS[2].tv, 15);
    /* 模擬でも、LED 3 の出力の変化は立ち下がりからこの遅れの後にマスタへ届く */
    expect(s.out[3].some((x) => Math.abs(x.t + s.d - (fall?.t ?? 0) - s.rt) < 1e-15)).toBe(true);
  });
  it('8・10・12・15 MHz は読み取りが間に合い、20 MHz は間に合わない', () => {
    for (const f of [8e6, 10e6, 12e6, 15e6]) {
      const s = run({ conn: 'chain', f });
      expect(resultOf(s)).toBe('ok');
      expect(s.margin).toBeGreaterThan(0);
    }
    const s = run({ conn: 'chain', f: 20e6 });
    expect(s.margin).toBeLessThan(0);
    expect(resultOf(s)).toBe('late-hop');
  });
  it('17 MHz は MISO だけが間に合わず、18 MHz からは LED 間の受け渡しも間に合わない', () => {
    const a = run({ conn: 'chain', f: 17e6 });
    expect(resultOf(a)).toBe('late');
    expect(a.errS).toBe(false);
    for (const f of [18e6, 20e6, 30e6, 50e6]) {
      const b = run({ conn: 'chain', f });
      expect(resultOf(b)).toBe('late-hop');
      expect(b.errS).toBe(true);
    }
  });
  it('遅れが間に合う速さで LSB からにすると、失敗の理由はビットの順', () => {
    expect(resultOf(run({ conn: 'chain', order: 'lsb', f: 10e6 }))).toBe('order');
  });
});

describe('語り', () => {
  it('待機・選択・終了', () => {
    const s = run();
    expect(say(s, 0).t).toMatch(/^待機/);
    expect(say(s, s.tCs + s.h * 0.5).t).toBe(`CS1 ↓ ― ${DEVS[MEM].name}を選択`);
    expect(say(s, s.tUp + 1e-9).t).toMatch(/^CS1 ↑ 終了/);
  });
  it('MISO の遅れで読み取りと重なるときは、同じエッジではなく遅れを理由にする', () => {
    /* 余裕が約 −4 ns で、MISO の変化が読み取りの前後に入る */
    const s = run({ f: 30e6, len: 1 });
    expect(resultOf(s)).toBe('late');
    const x = s.samples.find((v) => v.i === 0 && v.b.why === 'race');
    expect(x && say(s, x.e.t).t).toBe('SCK ↑ 読み取り ― MISO の遅れで読み取りと重なり、値は不定');
    expect(says(s).some((t) => t.includes('同じエッジ'))).toBe(false);
  });
  it('読むエッジが逆のモードの不一致では、余裕が負でも MISO の遅れを理由にしない', () => {
    const s = run({ mode: 0, dest: M1, f: 20e6, len: 3 });
    expect(s.margin).toBeLessThan(0);
    expect(resultOf(s)).toBe('mode');
    expect(says(s).some((t) => t.includes('遅れ'))).toBe(false);
  });
  it('一言が LED 間の受け渡しを挙げるのは、結果が LED 間の遅れのときだけ', () => {
    const named = (f: number) => says(run({ conn: 'chain', f })).some((t) => t.includes('LED 間'));
    expect(named(17e6)).toBe(false);
    for (const f of [18e6, 20e6, 30e6, 50e6]) expect(named(f)).toBe(true);
  });
  it('MISO も LED 間の受け渡しも失敗するエッジは、両方を理由にする', () => {
    const s = run({ conn: 'chain', f: 20e6 });
    expect(says(s)).toContain('SCK ↑ 読み取り ― MISO も LED 間の受け渡しも遅れで間に合わない');
  });
  it('LED 2・3 が正しく受け取れるときは、LED 間の遅れを理由にしない', () => {
    /* LSB からで LED 1 の値は違うが、LED 2・3 の値は読み遅れても同じになる組み合わせ */
    const s = run({ conn: 'chain', order: 'lsb', f: 30e6, data: [0x40, 0x00, 0x01] });
    expect(resultOf(s)).toBe('late-order');
    expect(says(s).some((t) => t.includes('LED 間'))).toBe(false);
  });
  it('結果が LED 間の遅れなら、一言は MISO の遅れだけを理由にしない', () => {
    for (const f of [18e6, 20e6, 30e6, 50e6]) {
      const t = says(run({ conn: 'chain', f })).filter((x) => x.includes('遅れ'));
      expect(t.length).toBeGreaterThan(0);
      expect(new Set(t.map((x) => x.split(' ― ')[1]))).toEqual(
        new Set(['MISO も LED 間の受け渡しも遅れで間に合わない']),
      );
    }
  });
  it('MISO がまだ届かないうちの読み取りは、1 つ前のビットとは言わない', () => {
    const s = run({ f: 30e6, len: 1 });
    expect(s.samples.find((x) => x.i === 0)?.b.why).toBe('z');
    expect(say(s, s.edges[0].t).t).toBe('SCK ↑ 読み取り ― MISO の遅れで、最初のビットがまだ届かない');
  });
  it('遅れが 1 クロックまでなら、1 つ前のビット', () => {
    const s = run({ mode: 1, dest: M1, f: 12.4e6, len: 3 });
    expect(says(s)).toContain('SCK ↓ 読み取り ― MISO の遅れが半周期を超え、1 つ前のビット');
  });
  it.each([
    [{ f: 50e6, len: 3 }, 2, 'SCK ↑ 読み取り ― MISO の遅れが 1 クロックを超え、2 つ前のビット'],
    [{ mode: 1, dest: M1, f: 50e6, len: 3 }, 4, 'SCK ↓ 読み取り ― MISO の遅れが 3 クロックを超え、4 つ前のビット'],
  ] as const)('遅れが 1 クロックを超えると、何ビット前を読むかを言う %o', (c, n, line) => {
    const s = run(c),
      sent = DEVS[s.sel[0]].rep.flatMap((v) => [7, 6, 5, 4, 3, 2, 1, 0].map((k) => (v >> k) & 1)),
      reads = s.samples.filter((x) => x.i === 0);
    /* 模擬でも、マスタが読むのは n ビット前に出されたビット */
    for (const [m, x] of reads.entries()) if (!x.b.why) expect(x.b.v).toBe(sent[m - n]);
    expect(says(s)).toContain(line);
    expect(says(s).some((t) => t.includes('1 つ前'))).toBe(false);
  });
  it('8 回目の読み取りで 1 バイト目の交換', () => {
    const s = run(),
      t = s.samples.filter((x) => x.i === 0)[7].t;
    expect(say(s, t + 1e-9).t).toBe(`1 バイト目の交換 ― マスタ 0xEF・${DEVS[MEM].name} 0x2A`);
  });
});

describe('ビットの順の理由', () => {
  const late = { mode: 1, dest: M1, f: 12.4e6, len: 3 } as const;
  it('LSB からで余裕が負なら、結果は MISO の遅れとビットの順', () => {
    const s = run({ ...late, order: 'lsb' });
    expect(s.errS).toBe(true);
    expect(resultOf(s)).toBe('late-order');
  });
  it('LSB からで余裕が負なら、一言は読み取りで遅れを、バイトの交換でビットの順を挙げる', () => {
    const t = says(run({ ...late, order: 'lsb' }));
    expect(t.some((x) => x.includes('MISO の遅れ'))).toBe(true);
    expect(t.filter((x) => x.includes('バイト目の交換'))).toHaveLength(2);
    for (const x of t.filter((x) => x.includes('バイト目の交換'))) expect(x).toMatch(/（順が逆）$/);
  });
  it('遅れが間に合うときも、バイトの交換でビットの順を挙げる', () => {
    expect(says(run({ order: 'lsb' }))).toContain(`1 バイト目の交換 ― マスタ 0xF7・${DEVS[MEM].name} 0x54（順が逆）`);
  });
  it('順を逆にしても値が変わらないバイトの交換には、ビットの順を付けない', () => {
    /* LED の初めの値はどれも左右が同じ並びで、順で値が変わるのは 2 バイト目の 0x01 だけ */
    const s = run({ conn: 'chain', order: 'lsb', data: [0x00, 0x01, 0x00] });
    expect(resultOf(s)).toBe('order');
    const t = says(s).filter((x) => x.includes('バイト目の交換'));
    expect(t.map((x) => x.endsWith('（順が逆）'))).toEqual([false, true, false]);
  });
  it('MSB からなら、ビットの順を挙げない', () => {
    for (const c of [{}, late, { conn: 'chain', f: 20e6 }] as const)
      expect(says(run(c)).some((x) => x.includes('順が逆'))).toBe(false);
  });
  it('LED 間の受け渡しも遅れるときは、3 つ目の理由にビットの順を足す', () => {
    expect(resultOf(run({ conn: 'chain', order: 'lsb', f: 20e6 }))).toBe('late-hop-order');
  });
  it('順を逆にしても値が変わらないバイトだけなら、理由は遅れだけ', () => {
    /* LED の初めの値も、送る値も、左右が同じ並び */
    const s = run({ conn: 'chain', order: 'lsb', f: 17e6, data: [0x00, 0x81, 0xff] });
    expect(resultOf(s)).toBe('late');
    expect(says(s).some((x) => x.includes('順が逆'))).toBe(false);
  });
});

describe('モードの不一致とビットの順', () => {
  it('モードの不一致にビットの順の違いが重なると、結果は両方を挙げる', () => {
    expect(resultOf(run({ mode: 0, dest: M1, order: 'lsb' }))).toBe('mode-order');
    expect(resultOf(run({ mode: 1, dest: MEM, order: 'lsb' }))).toBe('mode-order');
    expect(resultOf(run({ conn: 'chain', mode: 1, order: 'lsb' }))).toBe('mode-order');
  });
  it('MSB からなら、モードだけ', () => {
    expect(resultOf(run({ mode: 0, dest: M1 }))).toBe('mode');
    expect(resultOf(run({ conn: 'chain', mode: 1 }))).toBe('mode');
  });
  it('順を逆にしても値が変わらないバイトだけなら、モードだけ', () => {
    /* LED の初めの値も、送る値も、左右が同じ並び */
    expect(resultOf(run({ conn: 'chain', mode: 1, order: 'lsb', data: [0x00, 0x81, 0xff] }))).toBe('mode');
  });
  it('読むエッジがそろい CPHA だけが違うときも、遅れとビットの順をすべて挙げる', () => {
    expect(resultOf(run({ mode: 0, dest: M3, order: 'lsb' }))).toBe('mode-order');
    expect(resultOf(run({ mode: 0, dest: M3, order: 'lsb', f: 50e6, len: 3 }))).toBe('mode-late-order');
    expect(resultOf(run({ mode: 0, dest: M3, f: 50e6, len: 3 }))).toBe('mode-late');
  });
  it('バイトの交換の一言が、ビットの順を挙げる', () => {
    for (const c of [
      { mode: 0, dest: M1 },
      { mode: 0, dest: M3, f: 50e6, len: 3 },
    ] as const) {
      const t = says(run({ ...c, order: 'lsb' })).filter((x) => x.includes('バイト目の交換'));
      expect(t).toHaveLength(2);
      for (const x of t) expect(x).toMatch(/（順が逆）$/);
    }
  });
  it('遅れの理由は、モードとビットの順が重なっても、これまでと同じエッジで挙げる', () => {
    const t = says(run({ mode: 0, dest: M3, order: 'lsb', f: 50e6, len: 3 }));
    expect(t.some((x) => x.includes('最初のビットをまだ出していない'))).toBe(true);
    expect(t.some((x) => x.includes('MISO の遅れで、最初のビットがまだ届かない'))).toBe(true);
    expect(t.some((x) => x.includes('同じエッジ'))).toBe(false);
  });
});

describe('失敗の理由の網羅', () => {
  const MODES = [0, 1, 2, 3] as const,
    FREQS = [100e3, 1e6, 5e6, 10e6, 12e6, 17e6, 20e6, 30e6, 50e6],
    LENS = [0.05, 0.5, 3],
    CONNS: Partial<Config>[] = [{ dest: 0 }, { dest: 1 }, { dest: 2 }, { conn: 'chain' }];
  /** 設定の組み合わせごとに f を呼び、f が返した値のうち偽でないものを、設定を添えて集める */
  const collect = <T>(f: (s: Sim) => T | false): [string, T][] => {
    const found: [string, T][] = [];
    for (const mode of MODES)
      for (const order of ['msb', 'lsb'] as const)
        for (const c of CONNS)
          for (const len of LENS)
            for (const f0 of FREQS) {
              const x = f(run({ ...c, mode, order, len, f: f0 }));
              if (x !== false) found.push([JSON.stringify({ ...c, mode, order, len, f: f0 }), x]);
            }
    return found;
  };
  it('失敗の結果は、モード・遅れ・ビットの順のどれかを理由に挙げる', () => {
    expect(collect((s) => resultOf(s) === 'bad' && 'bad')).toEqual([]);
  });
  it('モードを理由に挙げるのは、モードが合わないときだけ', () => {
    const bad = collect((s) => {
      const r = resultOf(s);
      return r !== 'ok' && r.startsWith('mode') === s.modeOk && r;
    });
    expect(bad).toEqual([]);
  });
  it('マスタが読むエッジで、機器の読み取りが不定になることは無い', () => {
    const bad = collect((s) => {
      const i = s.chain ? 1 : s.sel[0] + 1,
        x = s.samples.find((v) => v.i === i && v.e.rise === sampleRising(s.c.mode) && v.b.why);
      return x?.b.why ?? false;
    });
    expect(bad).toEqual([]);
  });
});

describe('モードの判定と遅れ', () => {
  const LENS = [0.05, 0.1, 0.2, 0.3, 0.5, 1, 1.5, 2, 3],
    FREQS = [100e3, 1e6, 2e6, 5e6, 8e6, 10e6, 12e6, 15e6, 17e6, 20e6, 25e6, 30e6, 40e6, 50e6];
  it.each(DEVS.map((d, k) => [d.name, k] as const))(
    '%s: モードがそろえば、どの長さと速さでも成功か MISO の遅れ',
    (_, dest) => {
      for (const len of LENS)
        for (const f of FREQS) {
          const s = run({ dest, mode: DEVS[dest].mode, len, f });
          expect([len, f, resultOf(s)]).toEqual([len, f, s.margin < 0 ? 'late' : 'ok']);
        }
    },
  );
  it('CPHA 1 の機器の意味のない値を遅れで読むときは、最初のビットがまだ届かない', () => {
    const t = says(run({ mode: 1, dest: M1, f: 10e6, len: 0.1 }));
    expect(t).toContain('SCK ↓ 読み取り ― MISO の遅れで、最初のビットがまだ届かない');
    expect(t.some((x) => x.includes('まだ出していない') || x.includes('同じエッジ'))).toBe(false);
  });
  it('CPHA 0 のマスタで CPHA 1 の機器を読むのは、遅れが大きくてもモードを理由に残す', () => {
    expect(resultOf(run({ mode: 0, dest: M3, f: 50e6, len: 3 }))).toBe('mode-late');
    expect(resultOf(run({ mode: 2, dest: M1, f: 50e6, len: 3 }))).toBe('mode-late');
  });
  it('余裕がちょうど 0 の周波数は成功', () => {
    /* 往復の遅れ 38.4 ns とセットアップ時間 4 ns の和が、ちょうど半周期 */
    const s = run({ f: 11792452.830188679, len: 3 });
    expect(s.margin).toBe(0);
    expect(resultOf(s)).toBe('ok');
    expect(s.samples.some((x) => x.b.why)).toBe(false);
  });
  it('0 をわずかに下回る余裕は、0 ns と出さない', () => {
    const s = run({ f: 11.793e6, len: 3 });
    expect(resultOf(s)).toBe('late');
    expect(fmtMargin(s.margin)).toBe('-0.002 ns');
    expect(fmtMargin(0)).toBe('0 ns');
    expect(fmtMargin(-4.43e-9)).toBe('-4.4 ns');
  });
  it('どの機器と長さでも、余裕がちょうど 0 の周波数は成功', () => {
    for (const len of LENS)
      for (const c of [...[0, 1, 2].map((dest) => ({ dest, mode: DEVS[dest].mode })), { conn: 'chain' } as const]) {
        const tv = 'dest' in c ? DEVS[c.dest].tv : LEDS[2].tv,
          s = run({ ...c, len, f: 1 / (2 * (2 * len * VP + tv + TSU)) });
        expect([len, s.margin, resultOf(s)]).toEqual([len, 0, 'ok']);
      }
  });
  it('LED 間の受け渡しがちょうど間に合う周波数は、MISO の遅れだけ', () => {
    const s = run({ conn: 'chain', f: 1 / (2 * (LEDS[0].tv + TSU)) });
    expect(s.hopLate).toBe(false);
    expect(s.errS).toBe(false);
    expect(resultOf(s)).toBe('late');
  });
});

describe('CPHA だけが違うときの遅れ', () => {
  /** 読むエッジはそろっていて、CPHA だけが合わない組 */
  const PAIRS = [
    [0, M3],
    [2, M1],
  ] as const;
  /** マスタが読むエッジの一言。バイトの終わりのエッジも含む */
  const reads = (s: Sim) => s.samples.filter((x) => x.i === 0).map((x) => ({ b: x.b, say: say(s, x.e.t) }));

  it.each(PAIRS)('モード %i のマスタ: 最初の読み取りはモード、届く前の読み取りは遅れを挙げる', (mode, dest) => {
    const s = run({ mode, dest, f: 50e6, len: 3 }),
      [first, ...rest] = reads(s),
      unsent = rest.filter((x) => x.b.why === 'z' || x.b.why === 'idle');
    expect(resultOf(s)).toBe('mode-late');
    expect(first.say).toEqual({
      t: expect.stringContaining(`${DEVS[dest].name}は最初のビットをまだ出していない`),
      w: 'x',
    });
    expect(unsent.length).toBeGreaterThan(0);
    for (const x of unsent)
      expect(x.say).toEqual({ t: expect.stringContaining('MISO の遅れで、最初のビットがまだ届かない'), w: 'x' });
    expect(says(s).some((t) => t.includes('同じエッジ'))).toBe(false);
  });
  it('読み取りと重なるビットは、同じエッジではなく遅れを理由にする', () => {
    const x = reads(run({ mode: 0, dest: M3, f: 50e6, len: 3 })).filter((v) => v.b.why === 'race');
    expect(x.length).toBeGreaterThan(0);
    for (const v of x.filter((v) => !v.say.t.includes('バイト目')))
      expect(v.say.t).toContain('MISO の遅れで読み取りと重なり、値は不定');
  });
  it('遅れた値を読み違えるエッジは、モードがそろうときと同じ数だけ前のビットを挙げる', () => {
    const s = run({ mode: 2, dest: M1, f: 50e6, len: 3 }),
      sent = DEVS[M1].rep.flatMap((v) => [7, 6, 5, 4, 3, 2, 1, 0].map((k) => (v >> k) & 1)),
      all = reads(s);
    /* 模擬でも、マスタが読むのは 4 ビット前に出されたビット */
    for (const [m, x] of all.entries()) if (!x.b.why) expect(x.b.v).toBe(sent[m - 4]);
    const wrong = all.filter((v) => !v.b.why && v.b.wrong && !v.say.t.includes('バイト目'));
    expect(wrong.length).toBeGreaterThan(0);
    for (const v of wrong) expect(v.say.t).toContain('4 つ前のビット');
  });
  it.each(PAIRS)('モード %i のマスタ: 遅れが間に合えば、理由はモードだけ', (mode, dest) => {
    const s = run({ mode, dest });
    expect(resultOf(s)).toBe('mode');
    expect(says(s).some((t) => t.includes('遅れ'))).toBe(false);
  });
  it('どの長さと速さでも、一言が遅れを挙げるのは結果の理由に遅れがあるときだけ', () => {
    for (const [mode, dest] of PAIRS)
      for (const len of [0.05, 0.1, 0.5, 1, 2, 3])
        for (const f of [1e6, 5e6, 8e6, 10e6, 12e6, 15e6, 17e6, 17.3e6, 20e6, 30e6, 50e6]) {
          const s = run({ mode, dest, len, f }),
            res = resultOf(s),
            t = says(s),
            at = [mode, len, f, res];
          expect(res).toBe(s.margin < 0 ? 'mode-late' : 'mode');
          expect([...at, t.some((x) => x.includes('MISO の遅れ'))]).toEqual([...at, s.margin < 0]);
          expect([...at, t.some((x) => x.includes('まだ出していない'))]).toEqual([...at, true]);
          expect([...at, t.some((x) => x.includes('同じエッジ'))]).toEqual([...at, false]);
        }
  });
});

/** 描いた文字と、そのときの色を記録する文脈 */
function recorder() {
  const texts: [string, unknown][] = [],
    state: Record<string | symbol, unknown> = {};
  const g = new Proxy(state, {
    get: (o, k) => {
      if (k === 'fillText') return (t: string) => texts.push([t, o.fillStyle]);
      if (k === 'measureText') return () => ({ width: 0 });
      if (k === 'createLinearGradient') return () => ({ addColorStop: () => {} });
      return k in o ? o[k] : () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, texts };
}

/** 配線図を描く。幅で、横に並べる形と縦に積む形が分かれる */
const draw = (g: CanvasRenderingContext2D, s: Sim, pt: number, w: number) =>
  drawBoard(g, w, w < 520 ? 364 : 236, busView(s, pt), { dark: true, sans: 'sans-serif', mono: 'monospace' });

beforeAll(() => {
  vi.stubGlobal('Path2D', class {});
});
afterAll(() => vi.unstubAllGlobals());

describe('配線図の機器のモード', () => {
  it.each([
    ['横に並べる形', 640],
    ['縦に積む形', 400],
  ] as const)('%s: マスタのモードで読めない機器のモードを赤くする', (_, w) => {
    for (const mode of [0, 1, 2, 3] as const)
      for (const dest of [0, 1, 2]) {
        const s = run({ mode, dest }),
          { g, texts } = recorder();
        draw(g, s, 0, w);
        /* 文字はマスタ、機器の順に描く */
        const red = texts.filter(([t]) => t.startsWith('モード ')).map(([, c]) => c === ON.warn);
        expect(red).toHaveLength(4);
        expect([mode, dest, red[dest + 1]]).toEqual([mode, dest, resultOf(s) !== 'ok']);
      }
  });
  it.each([
    ['横に並べる形', 640],
    ['縦に積む形', 400],
  ] as const)('デイジーチェーン・%s: LED のモードを出し、マスタのモードで読めないときは赤くする', (_, w) => {
    for (const mode of [0, 1, 2, 3] as const) {
      const s = run({ conn: 'chain', mode }),
        { g, texts } = recorder();
      draw(g, s, 0, w);
      /* 文字はマスタ、LED の並びの順に描く */
      const red = texts.filter(([t]) => t.startsWith('モード ')).map(([t, c]) => [t, c === ON.warn]);
      expect([mode, red]).toEqual([
        mode,
        [[`モード ${mode}`, false], ...LEDS.map(() => [`モード ${LEDS[0].mode}`, resultOf(s) !== 'ok'])],
      ]);
    }
  });
});

/** 設定の組み合わせ（モード・つなぎ方・ビットの順・長さ・速さ）ごとに f を呼ぶ */
function sweep(lens: readonly number[], freqs: readonly number[], f: (s: Sim) => void): void {
  for (const mode of [0, 1, 2, 3] as const)
    for (const c of [{ dest: 0 }, { dest: 1 }, { dest: 2 }, { conn: 'chain' }] as const)
      for (const order of ['msb', 'lsb'] as const)
        for (const len of lens) for (const f0 of freqs) f(run({ ...c, mode, order, len, f: f0 }));
}
/** 失敗の報告に添える、設定の見出し */
const at = (s: Sim) => JSON.stringify([s.c.mode, s.c.conn, s.c.dest, s.c.order, s.c.len, s.c.f]);

describe('読むエッジが逆の組の失敗', () => {
  const FREQS = [100e3, 1e6, 5e6, 10e6, 20e6, 30e6, 50e6],
    LENS = [0.05, 0.1, 0.5, 1, 3];
  /** マスタの読み取りの一言。誤り・届く前・不定のどれかなら bad */
  const reads = (s: Sim) =>
    s.samples
      .filter((x) => x.i === 0)
      .map((x) => ({
        b: x.b,
        bad: !!x.b.why || !!x.b.wrong,
        say: say(s, x.e.t),
        byteEnd: (Math.floor(x.e.j / 2) + 1) % 8 === 0,
      }));
  const WHY = (name: string) => `${name}と読むエッジが逆で、MISO が変わるエッジを読む`;

  it('モード 0 のマスタと AD 変換器の 1 MHz: 誤った読み取りは赤で、読むエッジが逆という理由を挙げる', () => {
    const s = run({ mode: 0, dest: M1 }),
      wrong = reads(s).filter((x) => x.bad && !x.b.why && !x.byteEnd);
    expect(wrong.length).toBeGreaterThan(0);
    for (const x of wrong) expect(x.say).toEqual({ t: `SCK ↑ 読み取り ― ${WHY('AD 変換器')}`, w: 'x' });
  });
  it('モード 0 のマスタと AD 変換器の 20 MHz・0.1 m: 不定と届く前の読み取りも、遅れではなく読むエッジを理由にする', () => {
    const s = run({ mode: 0, dest: M1, f: 20e6, len: 0.1 }),
      all = reads(s);
    expect(all.some((x) => x.b.why === 'z')).toBe(true);
    expect(all.filter((x) => x.b.why === 'race').length).toBeGreaterThan(10);
    for (const x of all.filter((v) => (v.b.why === 'z' || v.b.why === 'race') && !v.byteEnd))
      expect(x.say).toEqual({ t: `SCK ↑ 読み取り ― ${WHY('AD 変換器')}`, w: 'x' });
    expect(says(s).some((t) => t.includes('同じエッジ') || t.includes('遅れ'))).toBe(false);
  });
  it('正しく読めたビットは、これまでどおりスレーブの色で読み取りを挙げる', () => {
    const ok = reads(run({ mode: 0, dest: M1 })).filter((x) => !x.bad && !x.byteEnd);
    expect(ok.length).toBeGreaterThan(0);
    for (const x of ok) expect(x.say.w).toBe('s');
  });
  it('機器が最初のビットを出す前の読み取りと、バイトの終わりの交換は、これまでの一言', () => {
    const s = run({ mode: 0, dest: M1 }),
      t = says(s);
    expect(t[0]).toBe('SCK ↑ 読み取り ― AD 変換器は最初のビットをまだ出していない');
    expect(t.filter((x) => x.includes('バイト目の交換'))).toHaveLength(2);
  });
  it('デイジーチェーンでも、読むエッジが逆なら同じ理由を挙げる', () => {
    const s = run({ conn: 'chain', mode: 1, f: 20e6 }),
      wrong = reads(s).filter((x) => x.bad && !x.b.why && !x.byteEnd);
    expect(wrong.length).toBeGreaterThan(0);
    for (const x of wrong) expect(x.say).toEqual({ t: `SCK ↓ 読み取り ― ${WHY('LED 1')}`, w: 'x' });
  });
  it('読むエッジが逆の組は、どの設定でも、マスタの失敗した読み取りの一言が赤で、同じエッジとは言わない', () => {
    const bad: string[] = [],
      seen = new Set<string>();
    sweep(LENS, FREQS, (s) => {
      if (s.modeOk || sameReadEdge(s)) return;
      seen.add(`${s.c.mode}${s.c.conn}${s.c.dest}`);
      for (const x of reads(s)) {
        if (x.bad && x.say.w !== 'x') bad.push(`${at(s)} 赤でない: ${x.say.t}`);
        if (x.say.t.includes('同じエッジ')) bad.push(`${at(s)} 同じエッジ`);
        if (!resultOf(s).includes('late') && x.say.t.includes('遅れ')) bad.push(`${at(s)} 遅れ: ${x.say.t}`);
      }
    });
    expect(bad).toEqual([]);
    /* 読むエッジが逆の組: 個別の CS の 6 組と、デイジーチェーンのモード 1・2 */
    expect(seen.size).toBe(8);
  });
  it('どの設定でも、不定や届く前のビットを読んだ一言は赤', () => {
    const bad: string[] = [];
    let n = 0;
    sweep(LENS, [...FREQS, 12e6, 17e6], (s) => {
      for (const x of s.samples.filter((v) => v.i === 0 && v.b.why)) {
        n++;
        const r = say(s, x.e.t);
        if (r.w !== 'x') bad.push(`${at(s)} ${x.b.why}: ${r.t}`);
      }
    });
    expect(bad).toEqual([]);
    expect(n).toBeGreaterThan(1000);
  });
});

describe('受け取った値が正しくても不定のビットがあるとき', () => {
  it('モード 0 のマスタと加速度センサの 1 MHz: 値は同じで、1 ビット目だけが不定', () => {
    const s = run({ mode: 0, dest: M3 });
    expect(hx(s.devs[0].got)).toBe(hx(s.want.get(0) ?? []));
    expect(s.errM).toBe(true);
    expect(unsureBits(s)).toEqual([1]);
    expect(fmtUnsure(unsureBits(s))).toBe('1 ビット目が不定');
  });
  it.each([
    ['横に並べる形', 640],
    ['縦に積む形', 400],
  ] as const)('%s: 配線図のマスタの受信は、値が違うか不定のビットがあるバイトだけ赤', (_, w) => {
    let red = 0;
    sweep([0.1], [1e6, 20e6], (s) => {
      const { g, texts } = recorder();
      draw(g, s, s.tUp, w);
      const want = s.want.get(0) ?? [],
        dv = s.devs[0],
        expected = dv.got.map((v, n) => (v !== want[n] || dv.gotBits[n].some((x) => x.why) ? ON.warn : ON.s)),
        hexes = dv.got.map(hex);
      expect([at(s), texts.filter(([t]) => hexes.includes(t)).map(([, col]) => col)]).toEqual([at(s), expected]);
      red += expected.filter((x) => x === ON.warn).length;
    });
    expect(red).toBeGreaterThan(20);
  });
  it('加速度センサの 1 MHz は、1 バイト目だけ赤で、2 バイト目は緑', () => {
    const s = run({ mode: 0, dest: M3 }),
      { g, texts } = recorder();
    draw(g, s, s.tUp, 640);
    expect(texts.filter(([t]) => s.devs[0].got.map(hex).includes(t))).toEqual([
      ['0xE5', ON.warn],
      ['0x0A', ON.s],
    ]);
  });
  it('正しく受け取れたときの受信は、これまでどおり緑', () => {
    const s = run({ mode: 0, dest: MEM }),
      { g, texts } = recorder();
    draw(g, s, s.tUp, 640);
    const got = s.devs[0].got.map(hex);
    expect(texts.filter(([t]) => got.includes(t))).toEqual(got.map((t) => [t, ON.s]));
    expect(unsureBits(s)).toEqual([]);
  });
  it('値が違うバイトがあるときは、不定のビットを理由に挙げない（値の違いが理由）', () => {
    expect(unsureBits(run({ mode: 0, dest: M1 }))).toEqual([]);
    expect(unsureBits(run({ order: 'lsb' }))).toEqual([]);
  });
  it('マスタの受信が赤いのに理由が空なのは、不定のビットも値の違いも無いときだけ', () => {
    const bad: string[] = [];
    sweep([0.05, 0.1, 1, 3], [1e6, 10e6, 20e6, 50e6], (s) => {
      /* 値の違いは、正しい値と違うビットの有無で見る */
      const diff = s.devs[0].gotBits.some((bits) => bits.some((x) => x.wrong)) || s.devs[0].got.length < 2;
      if (s.errM && !diff && unsureBits(s).length === 0) bad.push(at(s));
      if (!s.errM && unsureBits(s).length > 0) bad.push(`緑なのに不定 ${at(s)}`);
    });
    expect(bad).toEqual([]);
  });
  it('スレーブの受信: デイジーチェーンのモード 2 は、LED 1 の値が同じでも 8 ビットが不定', () => {
    const s = run({ conn: 'chain', mode: 2 });
    expect(shownSlaves(s)).toEqual([3, 2, 1]);
    expect(s.errS).toBe(true);
    expect(hx([3, 2, 1].map((i) => s.devs[i].got.at(-1) ?? 0))).toBe(hx(s.c.data.slice(0, 3)));
    expect([3, 2, 1].map((i) => unsureBits(s, i).length)).toEqual([0, 0, 8]);
  });
  it('スレーブの受信: 個別の CS は宛先の不定のビットの番号を挙げる', () => {
    const s = run({ mode: 2, dest: MEM });
    expect(shownSlaves(s)).toEqual([MEM + 1]);
    expect(hx(s.devs[MEM + 1].got)).toBe(hx(s.c.data.slice(0, 2)));
    expect(s.errS).toBe(true);
    expect(unsureBits(s, MEM + 1)).toEqual(Array.from({ length: 16 }, (_, k) => k + 1));
    expect(fmtUnsure(unsureBits(s, MEM + 1))).toBe('16 ビットが不定');
  });
  it('スレーブの受信が赤いのに理由が空なのは、不定のビットも値の違いも無いときだけ', () => {
    const bad: string[] = [];
    let n = 0;
    sweep([0.05, 0.1, 1, 3], [1e6, 10e6, 20e6, 50e6], (s) => {
      const shown = shownSlaves(s),
        /* 比べるバイトに、正しい値と違うビットがあるか */
        diff = shown.some((i) => {
          const dv = s.devs[i],
            bits = s.chain ? dv.gotBits.slice(-1) : dv.gotBits;
          return bits.length < (s.want.get(i)?.length ?? 0) || bits.some((b) => b.some((x) => x.wrong));
        }),
        unsure = shown.flatMap((i) => unsureBits(s, i)).length;
      if (unsure > 0) n++;
      if (s.errS && !diff && unsure === 0) bad.push(`理由が空 ${at(s)}`);
      if (!s.errS && unsure > 0) bad.push(`緑なのに不定 ${at(s)}`);
    });
    expect(bad).toEqual([]);
    expect(n).toBeGreaterThan(50);
  });
  it('結果の欄に添える一言: マスタは番号、デイジーチェーンの LED は数、正しく受け取れたときは無し', () => {
    expect(unsureNote(run({ mode: 0, dest: M3 }), false)).toBe('、1 ビット目が不定');
    expect(unsureNote(run({ mode: 2, dest: MEM }), true)).toBe('、16 ビットが不定');
    expect(unsureNote(run({ conn: 'chain', mode: 2 }), true)).toBe('、8 ビットが不定');
    expect(unsureNote(run({ mode: 0, dest: MEM }), false)).toBe('');
    expect(unsureNote(run({ mode: 0, dest: MEM }), true)).toBe('');
    /* 値が違うバイトがあるときは添えない */
    expect(unsureNote(run({ mode: 0, dest: M1 }), false)).toBe('');
  });
  it('不定のビットの言い方: 3 つまでは番号、それより多ければ数', () => {
    expect(fmtUnsure([1])).toBe('1 ビット目が不定');
    expect(fmtUnsure([1, 9])).toBe('1・9 ビット目が不定');
    expect(fmtUnsure([1, 2, 3])).toBe('1・2・3 ビット目が不定');
    expect(fmtUnsure([1, 2, 3, 4])).toBe('4 ビットが不定');
  });
});
