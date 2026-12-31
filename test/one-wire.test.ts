import { describe, expect, it } from 'vitest';
import { layout } from '../src/tools/one-wire/board';
import { C_PER_M, R_PULLUP, T_MASTER } from '../src/tools/one-wire/line';
import { CALL_OPT, LEN, T1, T2 } from '../src/tools/one-wire/params';
import { bitsOf, byteOf, crc8, romOf, T_SENSOR, tempBytes, tempOf } from '../src/tools/one-wire/sensor';
import {
  byteAt,
  type Call,
  type Config,
  carry,
  correct,
  expected,
  hex2,
  known,
  partial,
  type Rec,
  ROMS,
  simulate,
  slotAt,
  waiting,
} from '../src/tools/one-wire/sim';
import { heading, say } from '../src/tools/one-wire/story';
import { hitAt, tableHeight } from '../src/tools/one-wire/table';
import { lastOf, timeAt } from '../src/tools/one-wire/waveform';

const conf = (c: Partial<Config> = {}): Config => ({ n: 1, call: 'skip', temp: [25, 40], len: 3, ...c });
const run = (c: Partial<Config> = {}, o: Parameters<typeof simulate>[1] = {}): Rec => simulate(conf(c), o);
/** 受信した温度の 2 バイト。上位から書く */
const word = (r: Rec): string =>
  r.bytes
    .slice(-2)
    .reverse()
    .map((b) => hex2(b.value))
    .join('');
const lowest = (r: Rec): number => Math.min(...r.vc.flatMap((a) => [...a]));
const bitsAt = (r: Rec, name: string): number[] =>
  r.slots.filter((_, i) => byteAt(r, i).name === name).map((s) => s.bit);
const SETUPS: [string, Partial<Config>][] = [
  ['1 台', {}],
  ['2 台・指定なし', { n: 2 }],
  ['2 台・センサ 1', { n: 2, call: '0' }],
  ['2 台・センサ 2', { n: 2, call: '1' }],
];

describe('値の形式', () => {
  it('CRC-8 は、ROM コードの 8 バイト全体で 0 になる', () => {
    expect(ROMS.map((r) => r.map(hex2).join(' '))).toEqual(['28 3F 1A 92 07 00 00 8A', '28 1C 77 92 07 00 00 98']);
    for (const r of ROMS) expect(crc8(r)).toBe(0);
    /* Maxim の応用資料にある計算例 */
    expect(crc8([0x02, 0x1c, 0xb8, 0x01, 0, 0, 0])).toBe(0xa2);
    expect(romOf([1, 2, 3, 4, 5, 6])).toHaveLength(8);
  });
  it('ビットは下位から並べる', () => {
    expect(bitsOf([0xcc]).join('')).toBe('00110011');
    expect(byteOf(bitsOf([0xbe]))).toBe(0xbe);
  });
  it.each([
    /* データシートの表 */
    [125, 0x07d0],
    [85, 0x0550],
    [25.0625, 0x0191],
    [10.125, 0x00a2],
    [0.5, 0x0008],
    [0, 0],
    [-0.5, 0xfff8],
    [-10.125, 0xff5e],
    [-55, 0xfc90],
  ])('%f °C は 16 ビットの 2 の補数で表す', (t, v) => {
    const [lo, hi] = tempBytes(t);
    expect((hi << 8) | lo).toBe(v);
    expect(tempOf(lo, hi)).toBe(t);
  });
});

describe('マイコンとセンサの時間はデータシートの範囲に入る', () => {
  it('ビットの長さと Low の長さ', () => {
    const m = T_MASTER;
    expect(m.resetLow).toBeGreaterThanOrEqual(480);
    expect(m.resetLow).toBeLessThanOrEqual(960);
    expect(m.reset - m.resetLow).toBeGreaterThanOrEqual(480);
    for (const x of [m.slot, m.low0]) {
      expect(x).toBeGreaterThanOrEqual(60);
      expect(x).toBeLessThanOrEqual(120);
    }
    expect(m.low1).toBeGreaterThan(1);
    expect(m.low1).toBeLessThan(m.read);
    expect(m.read).toBeLessThanOrEqual(15);
    expect(m.slot - m.low0).toBeGreaterThanOrEqual(1);
    for (const k of [1, 1.2]) {
      expect(T_SENSOR * k).toBeGreaterThanOrEqual(15);
      expect(T_SENSOR * k).toBeLessThanOrEqual(60);
    }
  });
  it('プレゼンスパルスは 15〜60 µs 後に始まり、60〜240 µs 続く', () => {
    const r = run({ n: 2 }),
      up = r.slots[0].t + T_MASTER.resetLow;
    for (const k of [0, 1]) {
      const on = [...r.low].flatMap((v, t) => (t < r.slots[0].end && v & (1 << k) ? [t] : []));
      expect(on[0] - up).toBeGreaterThanOrEqual(15);
      expect(on[0] - up).toBeLessThanOrEqual(60);
      expect(on.length).toBeGreaterThanOrEqual(60);
      expect(on.length).toBeLessThanOrEqual(240);
    }
  });
});

describe('温度の読み取り', () => {
  it.each([
    ['1 台・25.0 °C', {}, '0190', 25, 3.21],
    ['1 台・25.5 °C', { temp: [25.5, 40] }, '0198', 25.5, 3.21],
    ['2 台・指定なし', { n: 2 }, '0080', 8, 3.11],
    ['2 台・センサ 1', { n: 2, call: '0' }, '0190', 25, 3.11],
    ['2 台・センサ 2', { n: 2, call: '1' }, '0280', 40, 3.11],
    ['1 台・40 m', { len: 40 }, '0190', 25, 3.15],
    ['1 台・41 m', { len: 41 }, '0000', 0, 3.15],
    ['1 台・100 m', { len: 100 }, '0000', 0, 3.17],
  ] as [string, Partial<Config>, string, number, number][])('%s', (_, c, bytes, temp, vc) => {
    const r = run(c);
    expect(word(r)).toBe(bytes);
    expect(r.temp).toBe(temp);
    expect(Math.abs(lowest(r) - vc)).toBeLessThan(0.025);
  });
  it('設定の範囲のどの温度も、40 m まで正しく読み取る', () => {
    for (const t of [T1.min, 17.5, 30.5, T1.max]) expect(correct(run({ temp: [t, 40], len: 40 }))).toBe(true);
    for (const t of [T2.min, 55, T2.max]) expect(correct(run({ n: 2, call: '1', temp: [25, t], len: 40 }))).toBe(true);
  });
  it('命令は下位ビットから順に送る', () => {
    const r = run();
    expect(bitsAt(r, 'Skip ROM').slice(0, 8).join('')).toBe('00110011');
    expect(bitsAt(r, 'Convert T').join('')).toBe('00100010');
    expect(bitsAt(r, 'Read Scratchpad').join('')).toBe('01111101');
  });
  it('2 台が同時に送信すると、どのビットも 2 台の値の AND になる', () => {
    for (const temp of [
      [25, 40],
      [18.5, 62],
      [35, 36],
      [10, 70],
    ] as const) {
      const r = run({ n: 2, temp }),
        [a, b] = temp.map((t) => t * 16);
      expect(Number.parseInt(word(r), 16)).toBe(a & b);
      r.slots.forEach((s, i) => {
        if (s.kind === 'read') expect(s.bit).toBe(expected(r, i));
      });
    }
  });
  it('指定しなかったセンサは、次のリセットパルスを待つ', () => {
    const r = run({ n: 2, call: '1' }),
      t = r.dur - 100;
    expect([waiting(r, 0, t), waiting(r, 1, t)]).toEqual([true, false]);
  });
  it('強いプルアップがないと、センサが再起動して 85.0 °C になる', () => {
    const r = run({}, { strong: false });
    expect(word(r)).toBe('0550');
    expect(r.temp).toBe(85);
  });
  it('全体の時間は、測定を 2 ms に短縮した値', () => {
    expect(run().dur).toBe(7360);
    expect(run({ n: 2, call: '0' }).dur).toBe(11840);
  });
});

describe('ケーブルの長さとプルアップ抵抗', () => {
  it('解説に書いた、読み取れる長さの上限', () => {
    for (const [pullup, max] of [
      [R_PULLUP, 40],
      [2.2, 89],
    ])
      expect([max, max + 1].map((len) => correct(run({ len }, { pullup })))).toEqual([true, false]);
    expect(correct(run({ len: 200 }, { pullup: 1 }))).toBe(true);
  });
  it('解説に書いた、3.0 V に達するまでの時間', () => {
    const c = 40 * C_PER_M;
    expect(c).toBeCloseTo(2);
    expect(R_PULLUP * c * Math.log(5 / (5 - 3))).toBeCloseTo(8.6, 1);
    expect(LEN.sub).toContain(`${C_PER_M * 1000} pF`);
    expect(LEN.sub).toContain(`${R_PULLUP} kΩ`);
    /* 吹き出しは 3 文以内 */
    expect(LEN.sub?.match(/。/g)?.length).toBeLessThanOrEqual(3);
  });

  /** 起きたことを、説明文の決まった部分で見分ける */
  const TROUBLE = {
    presence: 'プレゼンスパルスがマイコンの読み取りに間に合いません',
    missed: 'このビットを受信できません',
    zero: 'センサが読み取るときに High まで上がっていません',
    unmeasured: '温度を測定していません',
    waiting: '次のリセットパルスを待っています',
    low: '1.8 V を下回りました',
    asReset: 'センサがリセットパルスと判断',
    unsent: '温度を送信していません',
    misread: 'マイコンが読み取るときに High まで上がっていません',
  } as const;
  /** 赤い説明文を、初めて出る順に並べる。2 台の送信の重なりは除く */
  function troubles(r: Rec): string[] {
    const out = new Set<string>();
    for (const s of r.slots)
      for (const t of [s.t + 1, (s.t + s.end) / 2, s.end - 2]) {
        const line = say(r, t);
        if (line.tone !== 'bad' || /が 0 を送信してデータ線を Low にするため/.test(line.text)) continue;
        const key = Object.entries(TROUBLE).find(([, text]) => line.text.includes(text));
        out.add(key ? key[0] : line.text);
      }
    return [...out];
  }

  it.each(SETUPS)('%s: 40 m までは、うまくいかない説明が出ない', (_, c) => {
    for (const len of [1, 3, 10, 30, 40]) expect(troubles(run({ ...c, len }))).toEqual([]);
  });
  it.each(SETUPS)('%s: 41 m では、1 を 0 と読み違えるだけ', (_, c) => {
    const r = run({ ...c, len: 41 });
    expect(troubles(r)).toEqual(['misread']);
    expect(r.measured).not.toContain(false);
    expect(say(r, r.dur).text).toContain('電圧が十分に上がる前に読み取ったため');
  });

  it('設計文書に書いた、起きることが変わる長さ', () => {
    const from = (c: Partial<Config>, key: string, len: number) =>
      expect([len - 1, len].map((x) => troubles(run({ ...c, len: x })).includes(key))).toEqual([false, true]);
    for (const [, c] of SETUPS) from(c, 'unmeasured', 46);
    for (const call of ['0', '1'] as const) {
      from({ n: 2, call }, 'unsent', 42);
      expect([63, 64].map((len) => lowest(run({ n: 2, call, len })) < 1.8)).toEqual([false, true]);
    }
    from({}, 'presence', 184);
    from({ n: 2 }, 'presence', 183);
  });
  it('45 m では、センサを指定しなければマイコンが読み違え、指定すると命令を受信できない', () => {
    for (const [, c] of SETUPS) {
      const r = run({ ...c, len: 45 }),
        end = say(r, r.dur).text;
      expect(r.measured).not.toContain(false);
      expect(r.temp).toBe(0);
      if (c.call) {
        expect(troubles(r)).toEqual(['missed', 'asReset', 'waiting', 'unsent']);
        expect(end).toContain('応答せず');
      } else {
        expect(troubles(r)).toEqual(['misread']);
        expect(end).toContain('電圧が十分に上がる前に読み取ったため');
      }
    }
  });
  it('どの説明も、選べる長さのどれかで出る', () => {
    const list = Array.isArray(LEN.list) ? (LEN.list as number[]) : [],
      seen = SETUPS.flatMap(([, c]) => list.flatMap((len) => troubles(run({ ...c, len }))));
    expect([...new Set(seen)].sort()).toEqual(Object.keys(TROUBLE).sort());
  });
  it('2 台の送信の重なりが 0.0 °C になる温度でも、応答しないことを原因に書く', () => {
    const temp: [number, number] = [16, 36],
      near = run({ n: 2, temp }),
      far = run({ n: 2, temp, len: 60 });
    expect([near.temp, far.temp]).toEqual([0, 0]);
    expect(say(near, near.dur).text).toMatch(/^2 台が同時に送信したため/);
    expect(say(far, far.dur).text).toMatch(/^センサが応答せず/);
  });

  const broadcast: Record<number, string[]> = {
      60: ['missed', 'unmeasured', 'waiting', 'unsent'],
      100: ['missed', 'unmeasured', 'waiting', 'unsent'],
      150: ['missed', 'zero', 'unmeasured', 'waiting', 'unsent'],
      200: ['presence', 'missed', 'zero', 'unmeasured', 'waiting', 'unsent'],
    },
    chosen: Record<number, string[]> = {
      60: ['missed', 'unmeasured', 'waiting', 'asReset', 'unsent'],
      100: ['missed', 'unmeasured', 'waiting', 'low', 'asReset', 'unsent'],
      150: ['missed', 'zero', 'unmeasured', 'waiting', 'low', 'asReset', 'unsent'],
      200: ['presence', 'missed', 'zero', 'unmeasured', 'waiting', 'low', 'asReset', 'unsent'],
    };
  it.each(SETUPS.flatMap(([name, c]) => [60, 100, 150, 200].map((len) => [name, len, c] as const)))(
    '%s・%i m: センサは命令を受信できず、0.0 °C になる',
    (_, len, c) => {
      const r = run({ ...c, len });
      expect(troubles(r)).toEqual((c.call ? chosen : broadcast)[len]);
      expect(r.measured).not.toContain(true);
      expect(r.temp).toBe(0);
      expect(say(r, r.dur).text).toContain('応答せず、電圧の上昇も遅いため、0.0 °C になりました');
      /* 応答しないセンサのビットを、マイコンはすべて 0 と読む */
      expect(r.slots.filter((s) => s.kind === 'read').map((s) => s.bit)).not.toContain(1);
      /* 再起動の説明は、コンデンサの電圧が下回るときだけ出る */
      expect(lowest(r) < 1.8).toBe(troubles(r).includes('low'));
    },
  );
});

describe('説明文', () => {
  it('最後に結果を書く', () => {
    const end = (c: Partial<Config>) => {
      const r = run(c);
      return say(r, r.dur);
    };
    expect(end({})).toEqual({ text: 'センサから 25.0 °C を読み取りました。', tone: 'ok' });
    expect(end({ n: 2, call: '1' })).toEqual({ text: 'センサ 2 から 40.0 °C を読み取りました。', tone: 'ok' });
    expect(end({ n: 2 })).toEqual({
      text: `2 台が同時に送信したため、8.0 °C になりました。「読み取るセンサ」で 1 台を選んでください。`,
      tone: 'bad',
    });
  });
  it('2 台の値が違うビットでは、0 を送信したセンサを書く', () => {
    const r = run({ n: 2 }),
      i = r.slots.findIndex((s) => s.kind === 'read' && s.sent[0] !== s.sent[1]),
      zero = r.slots[i].sent.indexOf(0) + 1;
    expect(say(r, r.slots[i].t + 20).text).toMatch(new RegExp(`^センサ ${zero} が 0 を送信`));
  });
  it('見出しは、何番目のビットかを書く', () => {
    const r = run({ n: 2, call: '0' }),
      at = (name: string, j: number) =>
        heading(
          r,
          r.slots.findIndex((s, i) => byteAt(r, i).name === name && s.j === j),
        );
    expect(heading(r, -1)).toBe('通信開始前');
    expect(at('リセット', 0)).toBe('リセット');
    expect(at('Match ROM', 2)).toBe('Match ROM（センサを 1 台指定）の 3 ビット目');
    expect(at('ROM コード', 0)).toBe('ROM コード 1 バイト目の 1 ビット目');
    expect(at('温度（上位）', 7)).toBe('温度（上位バイト）の 8 ビット目');
  });
  it('途中の温度は、読み取ったビットの重みの和', () => {
    const r = run(),
      i = r.slots.length - 16;
    expect(partial(r, r.slots[i].t)).toBe(0);
    /* 25.0 °C は 16 + 8 + 1 */
    expect(partial(r, r.slots[i + 4].end)).toBe(1);
    expect(partial(r, r.slots[i + 7].end)).toBe(9);
    expect(partial(r, r.dur)).toBe(25);
    expect([known(r, i, r.slots[i].t + 14), known(r, i, r.slots[i].t + 15)]).toEqual([false, true]);
  });
});

describe('設定を変えた後の再生位置', () => {
  const one = run(),
    chosen = run({ n: 2, call: '0' });
  it('通信の前では、時刻が変わらない', () => {
    expect(carry(one, chosen, 0)).toBe(0);
  });
  it('命令と温度のビットは、同じ種類のビットに留まる', () => {
    for (let i = one.slots.length - 24; i < one.slots.length; i++) {
      const t = carry(one, chosen, one.slots[i].t + 10),
        j = slotAt(chosen, t);
      expect(heading(chosen, j)).toBe(heading(one, i));
      expect(t).toBe(chosen.slots[j].t + 10);
    }
  });
  it('センサの指定の途中にいたときは、その前のリセットへ移る', () => {
    const i = chosen.second + 20;
    expect(heading(one, slotAt(one, carry(chosen, one, chosen.slots[i].t + 5)))).toBe('リセット');
  });
  it('どの位置からでも、通信の範囲に収まる', () => {
    for (const [a, b] of [
      [one, chosen],
      [chosen, one],
    ])
      for (let t = 0; t <= a.dur; t += 37) {
        expect(carry(a, b, t)).toBeGreaterThanOrEqual(0);
        expect(carry(a, b, t)).toBeLessThanOrEqual(b.dur);
      }
  });
});

describe('図の配置', () => {
  it.each([258, 286, 326, 350, 400, 560, 760])('幅 %i px の接続図で、部品が重ならず図に収まる', (w) => {
    const h = w < 600 ? 206 : 262;
    for (const n of [1, 2]) {
      const L = layout(w, h, n);
      let right = L.master.x + L.master.w;
      expect(L.sensors).toHaveLength(n);
      for (const b of L.sensors) {
        expect(b.x).toBeGreaterThan(right);
        right = b.x + b.w;
      }
      expect(right).toBeLessThanOrEqual(w);
      for (const b of [L.master, ...L.sensors]) expect([b.y >= 0, b.y + b.h <= h]).toEqual([true, true]);
    }
  });
  it('表の高さは、バイトの数で決まる', () => {
    expect(tableHeight(run({ n: 2, call: '0' }))).toBeGreaterThan(tableHeight(run()));
  });
  it('重なる四角がなければ −1 を返す', () => {
    const hits = [{ x: 0, y: 0, w: 10, h: 10, i: 4 }];
    expect([hitAt(hits, 5, 5), hitAt(hits, 20, 5)]).toEqual([4, -1]);
  });
  it('波形の左右の外は、そのビットの端の時刻になる', () => {
    const r = run(),
      i = 5,
      s = r.slots[i];
    expect(timeAt(r, i, -50, 400)).toBe(s.t);
    expect(timeAt(r, i, 900, 400)).toBe(s.end - 1);
  });
  it('測定は、強いプルアップが続いている間に終わる', () => {
    const r = run(),
      s = r.slots.find((x) => x.kind === 'convert');
    if (!s) throw new Error('測定がない');
    const end = lastOf(s);
    expect(timeAt(r, r.slots.indexOf(s), 900, 400)).toBe(end);
    expect(end).toBeLessThan(s.t + T_MASTER.convert);
    expect(end).toBeGreaterThan(s.t + T_MASTER.convert - 5);
  });
});

it('読み取るセンサの選択肢は、計算の設定と同じ', () => {
  const calls: Call[] = ['skip', '0', '1'];
  expect(CALL_OPT.map(([v]) => v)).toEqual(calls);
});
