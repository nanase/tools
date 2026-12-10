import { describe, expect, it } from 'vitest';
import { hex } from '../src/lib/bus/format';
import {
  type Config,
  DEVS,
  LEDS,
  resultOf,
  type Sim,
  sampleRising,
  simulate,
  stateAt,
  TSU,
  VP,
  valAt,
} from '../src/tools/spi/bus';
import { say } from '../src/tools/spi/story';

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
  it('モードの不一致では、余裕が負でも MISO の遅れを理由にしない', () => {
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
    expect(resultOf(s)).toBe('late');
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
  it('8 回目の読み取りで 1 バイト目の交換', () => {
    const s = run(),
      t = s.samples.filter((x) => x.i === 0)[7].t;
    expect(say(s, t + 1e-9).t).toBe(`1 バイト目の交換 ― マスタ 0xEF・${DEVS[MEM].name} 0x2A`);
  });
});
