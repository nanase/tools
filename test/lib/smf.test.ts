import { describe, expect, it } from 'vitest';
import { BEND, barStarts, CC, OFF, ON, PC, parseSmf, readSmf, SmfError } from '../../src/lib/music/smf';
import { smfBytes } from '../smf-bytes';

/** 各トラックの中身を body そのままにしたファイル（トラックの終わりは足さない） */
function rawSmf(...bodies: number[][]): Uint8Array {
  const empty: number[][][] = bodies.map(() => []);
  const head = smfBytes(1, 480, empty).subarray(0, 14);
  return new Uint8Array([...head, ...bodies.flatMap((b) => [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, b.length, ...b])]);
}

describe('MIDI ファイル', () => {
  it('ノート・プログラムチェンジ・テンポ・拍子を拍で読む（ランニングステータスも）', () => {
    const s = parseSmf(
      smfBytes(1, 480, [
        [
          [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20],
          [0, 0xff, 0x58, 4, 3, 2, 24, 8],
          [960, 0xff, 0x51, 3, 0x03, 0xd0, 0x90],
        ],
        [
          [0, 0xc1, 40],
          [0, 0x91, 60, 100],
          [480, 60, 0],
          [0, 0xb1, 64, 127],
          [0, 0xe1, 0, 0x40],
        ],
      ]),
    );
    expect(s.bpm).toBeCloseTo(120, 6);
    expect(s.tempo).toEqual([
      [0, 1],
      [2, 2],
    ]);
    expect(s.chans).toEqual([1]);
    expect(s.end).toBe(1);
    expect(s.starts).toEqual([0]);
    expect(s.ev.map((e) => [e.b, e.k, e.a])).toEqual([
      [0, PC, 40],
      [0, ON, 60],
      [1, CC, 64],
      [1, BEND, 0],
      [1, OFF, 60],
    ]);
  });
  it('値が 0 のテンポは使わない', () => {
    const zero = [0, 0xff, 0x51, 3, 0, 0, 0],
      notes = [
        [0, 0x90, 60, 100],
        [480, 0x80, 60, 0],
      ];
    const first = parseSmf(smfBytes(0, 480, [[zero, ...notes]]));
    expect([first.bpm, first.tempo]).toEqual([120, []]);
    const later = parseSmf(smfBytes(0, 480, [[...notes, zero]]));
    expect([later.bpm, later.tempo]).toEqual([120, []]);
  });
  it('頭の無音は、最初の音を含む小節まで詰める', () => {
    /* 4/4 で最初の音は 9 拍目（3 小節目の頭から 1 拍あと） */
    const s = parseSmf(
      smfBytes(0, 480, [
        [
          [0, 0xc0, 5],
          [480 * 9, 0x90, 60, 100],
          [480, 0x80, 60, 0],
        ],
      ]),
    );
    expect(s.ev.map((e) => [e.b, e.k])).toEqual([
      [0, PC],
      [1, ON],
      [2, OFF],
    ]);
    expect(s.end).toBe(2);
  });
  it('対のない終わりの音は、曲の終わりに数えない', () => {
    const s = parseSmf(
      smfBytes(0, 480, [
        [
          [0, 0x90, 60, 100],
          [480, 0x80, 60, 0],
          [480 * 4000, 0x80, 61, 0],
        ],
      ]),
    );
    expect(s.end).toBe(1);
    expect(s.starts).toEqual([0]);
  });
  it('RMI（RIFF に入れた SMF）も読む', () => {
    const smf = smfBytes(0, 480, [
        [
          [0, 0x90, 60, 100],
          [480, 0x80, 60, 0],
        ],
      ]),
      le = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255],
      body = [...'RMID']
        .map((c) => c.charCodeAt(0))
        .concat(
          [...'data'].map((c) => c.charCodeAt(0)),
          le(smf.length),
          [...smf],
        ),
      rmi = new Uint8Array([...[...'RIFF'].map((c) => c.charCodeAt(0)), ...le(body.length), ...body]);
    expect(parseSmf(rmi).ev.map((e) => e.k)).toEqual([ON, OFF]);
  });
  it('拍子が変わると小節の頭もずれる', () => {
    expect(
      barStarts(
        [
          { b: 0, len: 3 },
          { b: 6, len: 4 },
        ],
        14,
      ),
    ).toEqual([0, 3, 6, 10]);
  });
  it('MIDI ファイルでないものと、音のないものは読めない', () => {
    expect(() => parseSmf(new Uint8Array([1, 2, 3]))).toThrow(SmfError);
    expect(() => parseSmf(smfBytes(0, 480, [[[0, 0xff, 0x51, 3, 7, 0xa1, 0x20]]]))).toThrow('音がありません');
    expect(() => parseSmf(smfBytes(0, 480, [[[0, 0x90, 60]]]))).toThrow(SmfError);
  });
});

describe('トラック', () => {
  it('出来事にトラックの番号を付け、トラック名を読む', () => {
    const name = [...'Violin'].map((c) => c.charCodeAt(0));
    const s = parseSmf(
      smfBytes(1, 480, [
        [
          [0, 0xff, 0x03, name.length, ...name],
          [0, 0x90, 60, 100],
          [480, 0x80, 60, 0],
        ],
        [
          [0, 0x90, 48, 90],
          [480, 0x80, 48, 0],
        ],
      ]),
    );
    expect(s.ev.filter((e) => e.k === ON).map((e) => [e.tr, e.a])).toEqual([
      [0, 60],
      [1, 48],
    ]);
    expect(s.names).toEqual(['Violin', '']);
  });
});

describe('トラックごとの出来事', () => {
  it('時刻は tick のまま、チャンネルの出来事とメタイベントに分ける（トラックの終わりは含めない）', () => {
    const r = readSmf(
      smfBytes(1, 96, [
        [
          [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20],
          [96, 0xff, 0x03, 2, 0x41, 0x42],
        ],
        [
          [0, 0x92, 60, 100],
          [48, 60, 0],
          [0, 0xc2, 5],
        ],
      ]),
    );
    expect(r.ppq).toBe(96);
    expect(r.tracks.map((t) => t.length)).toEqual([2, 3]);
    expect(r.tracks[0][0]).toMatchObject({ t: 0, ty: 0xff, a: 0x51 });
    expect([...(r.tracks[0][1].d ?? [])]).toEqual([0x41, 0x42]);
    expect(r.tracks[0][1].t).toBe(96);
    expect(r.tracks[1]).toEqual([
      { t: 0, ty: 0x90, ch: 2, a: 60, v: 100 },
      { t: 48, ty: 0x90, ch: 2, a: 60, v: 0 },
      { t: 48, ty: 0xc0, ch: 2, a: 5, v: 0 },
    ]);
  });
  it('MIDI ファイルでないものは読めない', () => {
    expect(() => readSmf(new Uint8Array([1, 2, 3]))).toThrow(SmfError);
  });
  it('ランニングステータスは前の状態バイトを引き継ぎ、同じ時刻の出来事は書かれた順に並ぶ', () => {
    const [msgs] = readSmf(
      smfBytes(0, 480, [
        [
          [0, 0x90, 60, 100],
          [480, 60, 0],
          [0, 62, 90],
        ],
      ]),
    ).tracks;
    expect(msgs.map((m) => [m.t, m.ty, m.a, m.v])).toEqual([
      [0, 0x90, 60, 100],
      [480, 0x90, 60, 0],
      [480, 0x90, 62, 90],
    ]);
  });
  it('メタイベントは、ランニングステータスを解除しない（状態バイトを省いたファイルも読む）', () => {
    const [msgs] = readSmf(
      smfBytes(0, 480, [
        [
          [0, 0x90, 60, 100],
          [0, 0xff, 0x01, 1, 0x41],
          [480, 60, 0],
        ],
      ]),
    ).tracks;
    expect(msgs.map((m) => [m.t, m.ty, m.a, m.v])).toEqual([
      [0, 0x90, 60, 100],
      [0, 0xff, 0x01, 0],
      [480, 0x90, 60, 0],
    ]);
  });
  it.each([
    ['F0', 0xf0],
    ['F7', 0xf7],
  ])('システムエクスクルーシブ（%s）はランニングステータスを解除する', (_, sx) => {
    const smf = smfBytes(0, 480, [
      [
        [0, 0x90, 60, 100],
        [0, sx, 1, 0xf7],
        [480, 60, 0],
      ],
    ]);
    expect(() => readSmf(smf)).toThrow('MIDI ファイルが壊れています');
  });
  it('システムエクスクルーシブは長さの分だけ読み飛ばし、後ろの出来事の時刻はずれない', () => {
    const [msgs] = readSmf(
      smfBytes(0, 480, [
        [
          [0, 0xf0, 2, 0x7e, 0xf7],
          [0, 0x90, 60, 100],
          [480, 0xf7, 0],
          [0, 0x80, 60, 0],
        ],
      ]),
    ).tracks;
    expect(msgs.map((m) => [m.t, m.ty, m.a])).toEqual([
      [0, 0x90, 60],
      [480, 0x80, 60],
    ]);
  });
  it('システムエクスクルーシブの長さが残りのバイトを超えるファイルは読めない', () => {
    const smf = smfBytes(0, 480, [
      [
        [0, 0x90, 60, 100],
        [0, 0xf0, 100, 0x7e],
      ],
    ]);
    expect(() => readSmf(smf)).toThrow('ファイルが途中で切れています');
  });
  it.each([
    ['メタイベント', [0xff, 0x01]],
    ['F0', [0xf0]],
    ['F7', [0xf7]],
  ])('長さがトラックの長さを超える %s は、ファイルに収まっていても読めない', (_, head) => {
    const smf = smfBytes(1, 480, [
      [
        [0, 0x90, 60, 100],
        [0, ...head, 10],
        [480, 0x80, 60, 0],
      ],
      [[0, 0x90, 48, 90]],
    ]);
    expect(() => readSmf(smf)).toThrow('MIDI ファイルが壊れています');
  });
  it('長さがトラックの長さちょうどのメタイベントは読む', () => {
    /* 長さ 4 は、後ろに足したトラックの終わり（00 FF 2F 00）まで届く */
    const [msgs] = readSmf(smfBytes(0, 480, [[[0, 0xff, 0x01, 4]]])).tracks;
    expect(msgs.map((m) => [m.a, m.d?.length])).toEqual([[0x01, 4]]);
  });
  it.each([
    ['チャンネルの出来事', [0, 0x90, 60]],
    ['デルタタイム', [0, 0x90, 60, 100, 0x81]],
  ])('%sがトラックの長さをまたぐファイルは読めない', (_, body) => {
    expect(() => readSmf(rawSmf(body, [0, 0x90, 48, 90]))).toThrow('MIDI ファイルが壊れています');
  });
  it('書かれた長さの外にはみ出したトラックの終わりは読む', () => {
    const smf = new Uint8Array([...rawSmf([0, 0x90, 60, 100, 0]), 0xff, 0x2f, 0]);
    expect(readSmf(smf).tracks.map((t) => t.length)).toEqual([1]);
  });
  it.each(
    [0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf8, 0xf9, 0xfa, 0xfb, 0xfc, 0xfd, 0xfe].map(
      (st) => [st.toString(16).toUpperCase(), st] as const,
    ),
  )('トラックの中の状態バイト %s（システムコモンかシステムリアルタイム）は読めない', (_, st) => {
    const smf = smfBytes(0, 480, [[[0, st, 0, 0]]]);
    expect(() => readSmf(smf)).toThrow('MIDI ファイルが壊れています');
  });
  it('F7 で包んだシステムリアルタイムは読み飛ばす', () => {
    const [msgs] = readSmf(
      smfBytes(0, 480, [
        [
          [0, 0xf7, 1, 0xf8],
          [480, 0x90, 60, 100],
        ],
      ]),
    ).tracks;
    expect(msgs.map((m) => [m.t, m.ty, m.a])).toEqual([[480, 0x90, 60]]);
  });
  it('トラックの境目で切れて、ヘッダーの数に足りないファイルは読めない', () => {
    const one = [[0, 0x90, 60, 100]],
      smf = smfBytes(1, 480, [one, one]),
      /* 2 本目のトラックの先頭: 1 本だけのファイルの長さと同じ */
      cut = smfBytes(1, 480, [one]).length;
    expect(() => readSmf(smf.subarray(0, cut))).toThrow('ファイルが途中で切れています');
    expect(() => readSmf(smf.subarray(0, 14))).toThrow('ファイルが途中で切れています');
  });
  it('最後のトラックの出来事の切れ目で切れたファイルは読めない', () => {
    const smf = smfBytes(0, 480, [
      [
        [0, 0x90, 60, 100],
        [480, 0x80, 60, 0],
      ],
    ]);
    /* 末尾の 4 バイトはトラックの終わり、その前の 5 バイトは音の終わり */
    for (const n of [4, 9])
      expect(() => readSmf(smf.subarray(0, smf.length - n))).toThrow('ファイルが途中で切れています');
  });
  it('トラックの終わりの出来事まで読めれば、書かれた長さがファイルより長くても読む', () => {
    const smf = smfBytes(0, 480, [[[0, 0x90, 60, 100]]]);
    /* MTrk の長さの下位バイト */
    smf[21] += 10;
    expect(readSmf(smf).tracks.map((t) => t.length)).toEqual([1]);
  });
  it('トラックの終わりの出来事がなくても、書かれた長さまであれば読む', () => {
    expect(readSmf(rawSmf([0, 0x90, 60, 100])).tracks.map((t) => t.length)).toEqual([1]);
  });
  it('最後のトラックの長さが短く、後ろに出来事が残るファイルは読めない', () => {
    /* 長さ 4 は音の始まりだけで、音の終わりとトラックの終わりが外に残る */
    const smf = new Uint8Array([...rawSmf([0, 0x90, 60, 100]), 0x60, 0x80, 60, 0, 0, 0xff, 0x2f, 0]);
    expect(() => readSmf(smf)).toThrow('MIDI ファイルが壊れています');
  });
  it('最後のトラックの長さの外に残るのがトラックの終わりだけなら読む', () => {
    const smf = new Uint8Array([...rawSmf([0, 0x90, 60, 100]), 0, 0xff, 0x2f, 0]);
    expect(readSmf(smf).tracks.map((t) => t.length)).toEqual([1]);
  });
  it.each([
    ['0 の詰め物 1 バイト', [0]],
    ['0 の詰め物 3 バイト', [0, 0, 0]],
    ['別のチャンク', [0x58, 0x46, 0x49, 0x48, 0, 0, 0, 2, 0x90, 60]],
  ])('最後のトラックにトラックの終わりがなくても、後ろが%sなら読む', (_, rest) => {
    const smf = new Uint8Array([...rawSmf([0, 0x90, 60, 100]), ...rest]);
    expect(readSmf(smf).tracks.map((t) => t.length)).toEqual([1]);
  });
  it('最後のトラックの外に残る出来事が、チャンクの名前に見える文字でも読めない', () => {
    /* ランニングステータスで書いたイベントは、どのバイトも英数字や記号になる */
    const smf = new Uint8Array([...rawSmf([0, 0x90, 60, 100]), 0x30, 60, 100, 0x30, 62, 100, 0x30, 64, 100]);
    expect(() => readSmf(smf)).toThrow('MIDI ファイルが壊れています');
  });
  it('トラックの終わりまで読めたファイルは、後ろに余分なバイトがあっても読む', () => {
    const smf = new Uint8Array([...smfBytes(0, 480, [[[0, 0x90, 60, 100]]]), 1, 2, 3]);
    expect(readSmf(smf).tracks.map((t) => t.length)).toEqual([1]);
  });
  it.each([
    ['1 バイト目', [0, 0x90, 0x80, 100]],
    ['2 バイト目（ベロシティが欠けて、次の状態バイトが来たもの）', [0, 0x90, 60, 0x80, 60, 0]],
    ['1 バイトの出来事', [0, 0xc0, 0x90]],
  ])('チャンネルの出来事のデータの%sの最上位ビットが立つファイルは読めない', (_, ev) => {
    expect(() => readSmf(smfBytes(0, 480, [[ev]]))).toThrow('MIDI ファイルが壊れています');
  });
  it('トラックの終わりより後ろは読まず、出来事のないトラックは空の列になる', () => {
    const r = readSmf(
      smfBytes(1, 480, [
        [
          [0, 0x90, 60, 100],
          [480, 0xff, 0x2f, 0],
          [480, 0x80, 60, 0],
        ],
        [],
      ]),
    );
    expect(r.tracks.map((t) => t.length)).toEqual([1, 0]);
  });
  it('途中で切れたファイルと、フォーマット 2 は読めない', () => {
    const smf = smfBytes(1, 480, [[[0, 0x90, 60, 100]]]);
    expect(() => readSmf(smf.subarray(0, smf.length - 6))).toThrow(SmfError);
    expect(() => readSmf(smfBytes(2, 480, [[[0, 0x90, 60, 100]]]))).toThrow(SmfError);
  });
});
