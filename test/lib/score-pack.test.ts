import { describe, expect, it } from 'vitest';
import { CODE, checkLength, DIV, pack, unpack, unpackNotes } from '../../src/lib/music/score-pack';
import { chaconne } from '../../src/tools/guitar/chaconne';

/** 曲データを持つ .ts（楽器のフォルダの scores/ とギターのシャコンヌ）。ソースと、その notes() */
const sources = import.meta.glob<string>(['../../src/tools/*/scores/*.ts', '../../src/tools/guitar/chaconne.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const modules = import.meta.glob<{ notes?: () => unknown; chaconne?: () => unknown }>(
  ['../../src/tools/*/scores/*.ts', '../../src/tools/guitar/chaconne.ts'],
  { eager: true },
);

/** 曲データを持つファイルの名前の一覧（types.ts と、符号を使わない楽器の楽譜は含まない） */
const files = Object.keys(sources)
  .filter((f) => /\bconst DATA =/.test(sources[f]))
  .sort();

/** 曲データの文字列（const DATA = '…' + '…'; の連結） */
function dataOf(src: string): string {
  const m = /const DATA =([^;]*);/.exec(src);
  if (!m) throw new Error('曲データがありません');
  return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]).join('');
}

/** 曲データを 1 文字ずつ戻す素朴な読み出し（64 文字の表を自分で持つ）。全曲の突き合わせの基準にする */
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const v = (s: string) => [...s].reduce((x, c) => x * 64 + A.indexOf(c), 0);
function legacyNotes(data: string, width: number) {
  const out = [];
  let t = 0;
  for (let i = 0; i < data.length; i += width) {
    t += v(data.slice(i, i + 3));
    out.push({
      t: t / 480,
      d: v(data.slice(i + 3, i + 6)) / 480,
      n: v(data.slice(i + 6, i + 8)),
      h: v(data[i + 8]),
      ...(width === 11 ? { v: v(data.slice(i + 9, i + 11)) } : {}),
    });
  }
  return out;
}

describe('曲データの符号', () => {
  it('64 文字の表は重なりがなく、数を戻せる', () => {
    expect(new Set(CODE).size).toBe(64);
    expect(CODE).toBe(A);
    expect([0, 1, 63, 64, 4095, 262143].map((x) => unpack(pack(x, 3)))).toEqual([0, 1, 63, 64, 4095, 262143]);
    expect(pack(65, 2)).toBe('BB');
    expect(unpack('-_')).toBe(62 * 64 + 63);
  });
  it('符号にできない値は例外にする', () => {
    expect(() => pack(-1, 3)).toThrow();
    expect(() => pack(64, 1)).toThrow();
    expect(() => pack(0.5, 3)).toThrow();
  });
  it('64 文字の表にない文字は例外にする', () => {
    expect(() => unpack('A+')).toThrow('符号にない文字');
    const one = pack(0, 3) + pack(480, 3) + pack(72, 2) + pack(0, 1);
    expect(() => unpackNotes(`${one.slice(0, 8)}=`, false)).toThrow('符号にない文字');
    expect(() => unpackNotes(`${one} A`, true)).toThrow('符号にない文字');
  });
  it('長さが 1 音の文字数の倍数でない曲データは例外にする', () => {
    const one = pack(0, 3) + pack(480, 3) + pack(72, 2) + pack(0, 1);
    expect(() => unpackNotes(`${one}A`, false)).toThrow('倍数でない曲データ');
    /* ベロシティのある曲で、ベロシティの欠けたもの */
    expect(() => unpackNotes(one, true)).toThrow('倍数でない曲データ');
    expect(() => unpackNotes(`${one}B`, true)).toThrow('倍数でない曲データ');
  });
  it('長さの検査は、1 音の文字数の倍数だけを通す', () => {
    expect(() => checkLength('A'.repeat(22), 11)).not.toThrow();
    expect(() => checkLength('A'.repeat(21), 11)).toThrow('倍数でない曲データ');
  });
  it('音符を戻す: 前の音からの間の合計が時刻になり、時刻と長さは 1 拍を DIV に分けた単位', () => {
    const data =
      pack(480, 3) + pack(240, 3) + pack(60, 2) + pack(0, 1) + pack(240, 3) + pack(480, 3) + pack(40, 2) + pack(1, 1);
    expect(unpackNotes(data, false)).toEqual([
      { t: 1, d: 0.5, n: 60, h: 0 },
      { t: 1.5, d: 1, n: 40, h: 1 },
    ]);
    expect(DIV).toBe(480);
  });
  it('ベロシティのある曲は、1 音が 11 文字で、v が付く。ない曲には v を付けない', () => {
    const one = pack(0, 3) + pack(480, 3) + pack(72, 2) + pack(0, 1);
    expect(unpackNotes(one + pack(100, 2), true)).toEqual([{ t: 0, d: 1, n: 72, h: 0, v: 100 }]);
    expect(Object.keys(unpackNotes(one, false)[0])).toEqual(['t', 'd', 'n', 'h']);
    expect(unpackNotes('', false)).toEqual([]);
  });
});

describe('全曲の曲データ', () => {
  it('曲データを持つファイルは、ピアノ 15・オルガン 18・FM 音源 7・ギター 1 の 41 個以上ある', () => {
    expect(files.length).toBeGreaterThanOrEqual(41);
  });
  it('どのファイルも、64 文字の表と読み出しを自分では持たない', () => {
    for (const f of files) expect(sources[f], f).not.toContain(A);
  });
  it('どの曲も、notes() が曲データを素朴に戻した音符の列と同じになる', () => {
    for (const f of files.filter((x) => !x.includes('/guitar/'))) {
      const src = sources[f],
        vel = src.includes('unpackNotes(DATA, true)'),
        want = legacyNotes(dataOf(src), vel ? 11 : 9),
        got = modules[f].notes?.();
      expect(got, f).toEqual(want);
    }
  });
  it('ギターのシャコンヌは、読み出しの前に曲データの長さを検査する', () => {
    expect(sources['../../src/tools/guitar/chaconne.ts']).toContain('checkLength(DATA, 11);');
  });
  it('ギターのシャコンヌは、音の高さ・弦とフレットを曲データから戻す', () => {
    const src = sources['../../src/tools/guitar/chaconne.ts'],
      data = dataOf(src),
      width = /unpack\(DATA\.slice\(i \+ 9/.test(src) ? 11 : 9,
      want = [];
    let t = 0;
    for (let i = 0; i < data.length; i += width) {
      t += v(data.slice(i, i + 3));
      const sf = v(data.slice(i + 7, i + 9));
      want.push({
        t: t / 480,
        d: v(data.slice(i + 3, i + 6)) / 480,
        n: v(data[i + 6]) + 40,
        s: Math.floor(sf / 24),
        f: sf % 24,
        ...(width === 11 ? { v: v(data.slice(i + 9, i + 11)) } : {}),
      });
    }
    expect(chaconne()).toEqual(want);
  });
});
