/** フロッピーディスクのページの計算: 1 周の並び、MFM と信号、FAT12 の配置、読み取りの時間割、倍率 */
import { describe, expect, it } from 'vitest';
import { nearest, scaleOf, zoomRange } from '../src/tools/floppy/camera';
import {
  BITS,
  bitLength,
  crc16,
  DATA,
  DATA_OFF,
  FAT,
  fatSectors,
  RAW,
  radius,
  SECTORS,
  sectorStart,
  toAddress,
  toNumber,
  trackBytes,
  transitions,
} from '../src/tools/floppy/disk-format';
import { CASES } from '../src/tools/floppy/files';
import { LEAD } from '../src/tools/floppy/parts';
import {
  headTrack,
  KINDS,
  nextData,
  readsData,
  SETTLE_MS,
  STEP_MS,
  stepAt,
  stopsOf,
  turns,
} from '../src/tools/floppy/plan';
import { fillSector, signalAt, Tracks } from '../src/tools/floppy/track';

const text = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const flips = (bytes: number[], missing: number[] = bytes.map(() => 0)): number[] => [
  ...transitions({ bytes: Uint8Array.from(bytes), missing: Uint8Array.from(missing) }),
];
/** 反転の位置を、半ビットごとの 0・1 を 4 桁ずつ読んだ 16 進に直す */
const cells = (at: number[], bytes: number): string => {
  const on = new Set(at),
    bits = Array.from({ length: bytes * 16 }, (_, i) => (on.has(i) ? '1' : '0')).join('');
  return (bits.match(/.{4}/g) ?? []).map((b) => Number.parseInt(b, 2).toString(16)).join('');
};

describe('ディスク', () => {
  it('トラックは ECMA-125 の半径に並び、内側ほど 1 ビットが短い', () => {
    expect(radius(0, 0)).toBe(39.5);
    expect(radius(79, 1)).toBeCloseTo(23.1875, 9);
    expect(bitLength(0, 0) * 1000).toBeCloseTo(2.48, 2);
    expect(bitLength(79, 1) * 1000).toBeCloseTo(1.46, 2);
    /* 記録の密度は 1 ラジアンに 15,916 反転 */
    expect(BITS / (2 * Math.PI)).toBeCloseTo(15916, -1);
  });
  it('容量は 1,474,560 バイトで、中身に使えるのは 2,847 セクタ', () => {
    expect(SECTORS * 512).toBe(1474560);
    expect(SECTORS - DATA).toBe(2847);
  });
  it('通し番号とトラック・面・セクタが行き来できる', () => {
    expect(toAddress(18)).toEqual({ track: 0, side: 1, sector: 1 });
    expect(toAddress(36)).toEqual({ track: 1, side: 0, sector: 1 });
    for (let n = 0; n < SECTORS; n++) expect(toNumber(toAddress(n))).toBe(n);
  });
});

describe('1 周の並び', () => {
  const made = trackBytes(0, 0, () => text('FLOPPY'));
  it('誤り検出符号が、知られた値と合う', () => {
    expect(crc16(text('123456789'))).toBe(0x29b1);
    expect(crc16([0xa1, 0xa1, 0xa1, 0xfe, 0, 0, 1, 2])).toBe(0xca6f);
  });
  it('符号まで続けて計算すると 0 になる', () => {
    for (let s = 1; s <= 18; s++) {
      const at = sectorStart(s);
      expect(crc16([...made.bytes.slice(at + 12, at + 22)])).toBe(0);
      expect(crc16([...made.bytes.slice(at + DATA_OFF - 4, at + DATA_OFF + 514)])).toBe(0);
    }
  });
  it('1 周は 12,500 バイトで、最後のセクタの後に 78 バイトの隙間が残る', () => {
    expect(made.bytes).toHaveLength(RAW);
    expect(RAW - sectorStart(19)).toBe(78);
    expect(made.parts.filter((p) => p === 'data')).toHaveLength(18 * 512);
  });
  it('反転の間隔は 1・1.5・2 ビット分の 3 通りだけ', () => {
    for (const side of [0, 1] as const) {
      const at = transitions(trackBytes(79, side, (s) => text(`トラック${s}FLOPPY`).map((c) => c & 255))),
        gaps = new Set<number>();
      for (let i = 1; i < at.length; i++) gaps.add(at[i] - at[i - 1]);
      expect([...gaps].sort()).toEqual([2, 3, 4]);
    }
  });
});

describe('MFM', () => {
  it('隙間の 4E と、反転を 1 か所抜いた A1 のマークが、決まった形になる', () => {
    expect(cells(flips([0x4e, 0x4e]), 2).slice(4)).toBe('9254');
    expect(cells(flips([0xa1], [1]), 1)).toBe('4489');
    expect(cells(flips([0xa1]), 1)).toBe('44a9');
  });
  it('信号の山と谷は、反転の位置で交互に出る', () => {
    const at = Uint32Array.from(flips(text('FLOPPY')));
    for (let i = 1; i < at.length - 1; i++) expect(signalAt(at, at[i]) * (i % 2 ? -1 : 1)).toBeGreaterThan(0.3);
  });
  it('狭い間隔の隣が片側だけにあると、山は反対側へずれる', () => {
    const at = Uint32Array.from([20, 22, 40]),
      peak = Array.from({ length: 401 }, (_, i) => 18 + i / 100).reduce((a, b) =>
        signalAt(at, b) > signalAt(at, a) ? b : a,
      );
    expect(peak).toBeLessThan(20);
  });
});

describe('ファイル', () => {
  it('続きの番号のある FAT のセクタを、またがる分も含めて選ぶ', () => {
    expect(fatSectors([DATA])).toEqual([FAT]);
    /* 番号 341 は、FAT の 511〜512 バイト目に入る */
    expect(fatSectors([DATA + 339])).toEqual([FAT, FAT + 1]);
    expect(fatSectors([SECTORS - 1])).toEqual([FAT + 8]);
  });
  it('60 KB の 2 つの例は、同じ数のセクタを重なりなく使う', () => {
    for (const id of ['run', 'frag'] as const) {
      const body = CASES[id].sectors.filter((n) => n >= DATA);
      expect(new Set(body).size).toBe(120);
      expect(Math.max(...body)).toBeLessThan(SECTORS);
    }
  });
  it('文字の途中で切らずにセクタを埋める', () => {
    const { bytes, wide } = fillSector('あ1');
    expect(bytes.length).toBeLessThanOrEqual(512);
    expect(bytes.slice(0, 5)).toEqual([0xe3, 0x81, 0x82, 0x31, 0x20]);
    expect(wide[0]).toEqual([0, 'あ', 3]);
    expect(wide.every(([at, , n]) => at + n <= bytes.length)).toBe(true);
    expect(fillSector('').bytes).toHaveLength(512);
  });
  it('いくつかの符号でできた絵文字も 1 文字として扱う', () => {
    const { wide } = fillSector('👨‍👩‍👧❤️');
    expect(wide.slice(0, 2)).toEqual([
      [0, '👨‍👩‍👧', 18],
      [18, '❤️', 6],
    ]);
  });
  it('ファイルのあるセクタにだけ、入力した文字が並ぶ', () => {
    const tracks = new Tracks(),
      n = 400,
      { track, side, sector } = toAddress(n);
    tracks.set('FLOPPY', new Set([n]));
    const { bytes } = tracks.get(track, side),
      at = sectorStart(sector) + DATA_OFF;
    expect([...bytes.slice(at, at + 7)]).toEqual(text('FLOPPY '));
    expect(bytes[at + 682]).toBe(0xf6);
  });
});

describe('読み取りの時間割', () => {
  it.each(Object.entries(CASES))('%s の動作は隙間なく続き、種類ごとの和が合計になる', (_, { plan, sectors }) => {
    let t = 0;
    for (const s of plan.steps) {
      expect(s.t0).toBeCloseTo(t, 9);
      t = s.t1;
    }
    expect(t).toBeCloseTo(plan.total, 9);
    expect(KINDS.reduce((a, k) => a + plan.sum[k.id], 0)).toBeCloseTo(plan.total, 6);
    expect(new Set(plan.steps.filter((s) => s.kind === 'read').map((s) => s.sector)).size).toBe(sectors.length);
  });
  it('読むセクタの頭は、読み始めにヘッドの下にある', () => {
    const { plan } = CASES.frag;
    for (const s of plan.steps.filter(readsData)) {
      const at = (turns(plan, s.t0) % 1) * RAW;
      expect(at).toBeCloseTo(sectorStart(toAddress(s.sector).sector), 3);
    }
  });
  it('ばらばらに置くと、続けて置いたときより長くかかる', () => {
    expect(CASES.run.plan.total / 1000).toBeCloseTo(2.79, 2);
    expect(CASES.frag.plan.total / 1000).toBeCloseTo(5.42, 2);
  });
  it('ディスク全体を読むときも、待ち時間が 1 周を超えない', () => {
    for (const s of CASES.all.plan.steps) if (s.kind === 'wait') expect(s.t1 - s.t0).toBeLessThanOrEqual(200);
  });
  it('ヘッドは 3 ms に 1 トラックずつ動き、その後に揺れが収まるのを待つ', () => {
    const { plan } = CASES.frag,
      i = plan.steps.findIndex((s) => s.kind === 'seek'),
      s = plan.steps[i];
    expect(s.t1 - s.t0).toBe(Math.abs(s.to - s.from) * STEP_MS);
    expect(headTrack(plan, s.t0 + STEP_MS * 0.99)).toBeCloseTo(s.from + Math.sign(s.to - s.from), 6);
    expect(headTrack(plan, s.t1)).toBe(s.to);
    expect(plan.steps[i + 1]).toMatchObject({ kind: 'settle', t1: s.t1 + SETTLE_MS });
  });
  it('送りねじは 1 回転で 10 トラック進む', () => {
    expect(LEAD / 0.1875).toBeCloseTo(10, 9);
  });
  it('止まる時刻は進む順に並び、文字を見るときは中身を読む場面だけになる', () => {
    for (const { plan } of Object.values(CASES))
      for (const data of [false, true]) {
        const at = stopsOf(plan, data);
        expect(at.length).toBeGreaterThan(0);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
        if (data) for (const t of at) expect(readsData(stepAt(plan, t))).toBe(true);
      }
  });
  it('文字まで拡大すると、次に中身を読む時刻へ進む', () => {
    for (const { plan } of Object.values(CASES))
      for (const t of [0, plan.total / 2, plan.total]) expect(readsData(stepAt(plan, nextData(plan, t, 3)))).toBe(true);
  });
});

describe('倍率', () => {
  const NAMES = ['drive', 'track', 'sector', 'byte', 'bit'] as const;
  it.each([
    [1160, 560],
    [340, 460],
  ])('幅 %d の図で、5 段が順に大きくなり、つまみの範囲に収まる', (w, h) => {
    const size = { w, h },
      zs = NAMES.map((k) => scaleOf(k, size)),
      [far, near] = zoomRange(size, 'drive');
    for (let i = 1; i < zs.length; i++) expect(zs[i]).toBeGreaterThan(zs[i - 1]);
    expect(zs[0]).toBeGreaterThanOrEqual(far);
    expect(zs[4]).toBeLessThanOrEqual(near);
    NAMES.forEach((k, i) => {
      expect(nearest(zs[i], size)).toBe(k);
    });
  });
});
