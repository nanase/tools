/**
 * PiecePlayer の振る舞い。MIDI ファイルを開く画面と保存は DOM を使うので、vi.mock で選んでいる状態だけを持つ代わりに置き換える
 * （曲の欄・選んだ曲の保存の呼び出し順・ファイルの曲を作り直す条件を確かめる）
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/* MIDI ファイルを開く画面は DOM を使うので、選んでいる状態だけを持つ代わりに置き換える */
const box = vi.hoisted(() => ({
  opts: null as null | { changed: () => void },
  state: { active: false, parts: [] as { id: string }[], smf: null as null | object },
}));
vi.mock('../../src/lib/music/midi-file-box', () => ({
  MidiFileBox: class {
    shift = 3;
    name = 'a.mid';
    choice = new Map();
    constructor(
      readonly sel: unknown,
      o: { changed: () => void },
    ) {
      box.opts = o;
    }
    get smf() {
      return box.state.smf;
    }
    active() {
      return box.state.active && !!box.state.smf;
    }
    selected() {
      return box.state.parts;
    }
  },
}));
const saved = vi.hoisted(() => ({ value: undefined as string | undefined, writes: [] as [string, unknown][] }));
vi.mock('../../src/lib/ui/store', () => ({ store: (k: string, v: unknown) => saved.writes.push([k, v]) }));
vi.mock('../../src/lib/ui/stored', () => ({
  storedOneOf: (_k: string, values: readonly string[]) =>
    saved.value !== undefined && values.includes(saved.value) ? saved.value : undefined,
}));

import { PiecePlayer } from '../../src/lib/music/piece-player';

interface P {
  v: string;
  name: string;
  by: string;
  extra?: number;
}

/** 曲の欄の代わり。change のハンドラを記録する */
function fakeSelect(values: string[], value = values[0]) {
  const handlers: ((e: { isTrusted: boolean }) => void)[] = [];
  return {
    options: values.map((v) => ({ value: v })),
    value,
    addEventListener: (_t: string, h: (e: { isTrusted: boolean }) => void) => handlers.push(h),
    fire: (isTrusted: boolean) => {
      for (const h of handlers) h({ isTrusted });
    },
  };
}

const LIST: P[] = [
  { v: 'a', name: 'A', by: '' },
  { v: 'b', name: 'B', by: '' },
];

function make(
  extra: Partial<ConstructorParameters<typeof PiecePlayer<P, { piece: P }>>[0]> = {},
  values = ['a', 'b', 'file'],
) {
  const select = fakeSelect(values);
  const log: string[] = [];
  const fileSong = vi.fn((_smf: object, parts: { id: string }[]) => ({
    piece: { v: 'file', name: parts.map((p) => p.id).join(), by: '' } as P,
  }));
  const pl = new PiecePlayer<P, { piece: P }>({
    select: select as unknown as HTMLSelectElement,
    pieceOf: (v) => LIST.find((p) => p.v === v) ?? LIST[0],
    pick: 'many',
    inst: 'x',
    range: () => [0, 127],
    defaults: () => new Map(),
    say: () => {},
    fileSong: fileSong as never,
    changed: () => log.push('changed'),
    ready: () => log.push('ready'),
    playNew: () => log.push('playNew'),
    ...extra,
  });
  return { pl, select, log, fileSong };
}

beforeEach(() => {
  box.state = { active: false, parts: [], smf: null };
  saved.value = undefined;
  saved.writes = [];
});

describe('PiecePlayer の曲の選択', () => {
  it('保存した曲が一覧にあれば曲の欄に戻す。なければそのまま', () => {
    saved.value = 'b';
    expect(make().select.value).toBe('b');
    saved.value = 'zzz';
    expect(make().select.value).toBe('a');
  });

  it('一覧の曲を選んでいる間は、その曲を答える', () => {
    const { pl, select } = make();
    expect(pl.current()?.v).toBe('a');
    select.value = 'b';
    expect(pl.current()?.v).toBe('b');
    expect(pl.file).toBeNull();
  });
});

describe('PiecePlayer のファイルの曲', () => {
  const open = (ids: string[]) => {
    box.state = { active: true, parts: ids.map((id) => ({ id })), smf: {} };
  };

  it('パートを 1 つも選んでいなければ null で、曲は作らない', () => {
    const { pl, fileSong } = make();
    open([]);
    expect(pl.current()).toBeNull();
    expect(fileSong).not.toHaveBeenCalled();
  });

  it('選んだパートから作り、作り直すまで同じ曲を返す', () => {
    const { pl, fileSong } = make();
    open(['0:0', '1:0']);
    const first = pl.current();
    expect(first?.name).toBe('0:0,1:0');
    expect(pl.current()).toBe(first);
    expect(fileSong).toHaveBeenCalledTimes(1);
    expect(pl.file?.piece).toBe(first);
  });

  it('ファイルを開いた・パートを選び直したときは、曲を作り直して changed を呼ぶ', () => {
    const { pl, fileSong, log } = make();
    open(['0:0']);
    const first = pl.current();
    box.opts?.changed();
    expect(log).toEqual(['changed']);
    expect(pl.file).toBeNull();
    open(['2:0']);
    expect(pl.current()).not.toBe(first);
    expect(pl.current()?.name).toBe('2:0');
    expect(fileSong).toHaveBeenCalledTimes(2);
  });

  it('key が変わったら、選び直さなくても作り直す', () => {
    let k = 'g|20';
    const { pl, fileSong } = make({ key: () => k });
    open(['0:0']);
    const first = pl.current();
    expect(pl.current()).toBe(first);
    k = 'd|20';
    expect(pl.current()).not.toBe(first);
    expect(fileSong).toHaveBeenCalledTimes(2);
  });

  it('toPiece は呼ぶたびに重ねる（作った曲は 1 回だけ）', () => {
    const { pl, fileSong } = make({ toPiece: (f) => ({ ...f.piece, extra: Math.random() }) });
    open(['0:0']);
    const a = pl.current(),
      b = pl.current();
    expect(a).not.toBe(b);
    expect(a?.name).toBe(b?.name);
    expect(fileSong).toHaveBeenCalledTimes(1);
  });
});

describe('PiecePlayer の曲を選んだとき', () => {
  it('利用者が選んだら、保存し、音を使える状態にして、曲を切り替えてから頭から弾く', () => {
    const { select, log } = make();
    select.value = 'b';
    select.fire(true);
    expect(saved.writes).toEqual([['c:p-piece', 'b']]);
    expect(log).toEqual(['ready', 'changed', 'playNew']);
  });

  it('revision は曲の欄の選び直しとパートの選び直しで changed の前に増え、current() では増えない', () => {
    const seen: number[] = [];
    const { pl, select } = make({ changed: () => seen.push(pl.revision) });
    expect(pl.revision).toBe(0);
    select.fire(false);
    box.state = { active: true, parts: [{ id: '0:0' }], smf: {} };
    pl.current();
    box.opts?.changed();
    pl.current();
    expect(pl.revision).toBe(2);
    expect(seen).toEqual([1, 2]);
  });

  it('利用者が選んだのでなければ（ファイルを読み込んだときなど）、保存と切り替えだけで弾かない', () => {
    const { select, log } = make();
    select.fire(false);
    expect(saved.writes).toEqual([['c:p-piece', 'a']]);
    expect(log).toEqual(['changed']);
  });
});
