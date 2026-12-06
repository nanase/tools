/**
 * dictionary の計算の固定。model.ts の全部: 定義と計算量の表・ハッシュ関数と探す順番・キーと操作の列の生成・
 * 操作の実行（コマの記録）と表の形の読み取り・平均の回数。
 * fig・params・client は対象外
 */
import { createHash } from 'node:crypto';
import {
  average,
  BIG_O,
  codeSum,
  DEFS,
  type Def,
  defOf,
  type Frame,
  fnv,
  freshKey,
  HASHES,
  type HashKey,
  hash2,
  hashOf,
  howOf,
  inspect,
  type KeySet,
  keyOk,
  loadText,
  makeKeys,
  makeOps,
  meaningOf,
  type Op,
  type OpKey,
  probeSeq,
  runTrace,
  SETS,
  STAGES,
  type StageOps,
  type Trace,
  WORDS,
} from '../../../src/tools/dictionary/model';
import type { Scenes } from '../support';

const hash = (v: unknown): string => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 10);
const def = (id: string): Def => {
  const d = defOf(id);
  if (!d) throw new Error(id);
  return d;
};
const OPS: OpKey[] = ['add', 'find', 'del'];
const SEQS = ['lin', 'quad', 'dbl', 'py'] as const;

/** 工程の終わりのコマ */
const endOf = (t: Trace, s: number): Frame => t.frames[s < 2 ? t.starts[s + 1] - 1 : t.frames.length - 1];

/** コマの要約: 表と項目の中身・場所の数・手数 */
const cellText = (c: unknown): string => (c === null ? '.' : Array.isArray(c) ? c.join('+') || '.' : String(c));
const cells = (f: Frame): string =>
  `M${f.M} ${f.T.map((t) => t.map(cellText).join(',')).join(' | ')} E[${f.E.map(cellText).join(',')}] p${f.cnt.p} mv${f.cnt.mv} next${f.next} 「${f.say}」`;

/** 記録の全体の要約と、工程の終わりの表の形（stages に見る工程の番号） */
function sum(t: Trace, stages = [0, 1, 2]) {
  return {
    frames: t.frames.length,
    all: hash(t.frames),
    starts: t.starts.join(' '),
    totals: t.totals.map((c) => `p${c.p} mv${c.mv}`).join(' / '),
    keys: t.keys.join(' '),
    vals: [...t.vals].join(' '),
    max: [t.maxChain, t.maxM, t.maxE].join(' '),
    ends: stages.map((s) => {
      const f = endOf(t, s),
        sh = inspect(f, t.def, t.opt.hash);
      return `${cells(f)}
    n${sh.n} tomb${sh.tomb} max${sh.max} mean${sh.mean} load${sh.load} cost[${[...sh.cost].map(([k, c]) => `${k}:${c}`).join(' ')}] at${hash([...sh.at])}`;
    }),
  };
}
const run = (id: string, set: KeySet, hk: HashKey, grow: boolean, n: number, seed: number) => {
  const keys = makeKeys(set, n, seed);
  return runTrace(def(id), makeOps(keys, set, seed), { n, hash: hk, grow });
};

const scenes: Scenes = {
  'model/定義と表': () => ({
    defs: DEFS.map((d) => `${d.id} ${d.name} ${d.kind} ${d.seq} ${d.load} ${loadText(d)} ${d.ex}`),
    none: defOf('none'),
    stages: STAGES,
    bigO: BIG_O,
    how: DEFS.map((d) => OPS.map((k) => howOf(d, k))),
    sets: SETS,
    hashes: HASHES,
    words: WORDS.length,
  }),
  'model/meaningOf keyOk': () => ({
    meaning: ['cat', 'moon', 'k07', 'k123', 'zzz', '', 'k'].map((k) => meaningOf(k)),
    ok: ['a', 'abc12345', 'abc123456', '', 'ABC', 'a-b', 'あ', '09'].map((k) => keyOk(k)),
  }),
  'model/ハッシュ関数': () => {
    const ks = ['', 'a', 'foobar', 'cat', 'dog', 'k01', 'k24', 'zzzzzzzz'];
    return ks.map((k) => ({
      k,
      fnv: fnv(k),
      sum: codeSum(k),
      fnvKey: hashOf(k, 'fnv'),
      sumKey: hashOf(k, 'sum'),
      h2: hash2(k),
    }));
  },
  'model/probeSeq 探す順番': () => {
    const out: Record<string, number[][]> = {};
    for (const seq of SEQS)
      out[seq] = [
        ['cat', 8],
        ['dog', 16],
        ['k07', 8],
        ['sun', 32],
      ].map(([k, m]) => {
        const nx = probeSeq(seq, fnv(k as string), k as string, m as number);
        return Array.from({ length: 12 }, (_, i) => nx(i));
      });
    return out;
  },
  'model/probeSeq 全部の場所を回る': () =>
    SEQS.map((seq) => {
      const nx = probeSeq(seq, fnv('cat'), 'cat', 16);
      return { seq, seen: new Set(Array.from({ length: 64 }, (_, i) => nx(i))).size, again: nx(3) };
    }),
  'model/makeKeys': () => ({
    word: [0, 1, 8, 12, 24, 60].map((n) => [n, makeKeys('word', n, 3).join(' ')]),
    seed: [1, 2, 3].map((s) => makeKeys('word', 8, s).join(' ')),
    seq: [0, 1, 5, 12, 100].map((n) => [n, makeKeys('seq', n, 3).join(' ')]),
  }),
  'model/makeOps': () => {
    const f = (o: StageOps) => o.map((l) => l.map((x) => `${x.t}:${x.k}`).join(' '));
    return {
      word: [1, 2, 5].map((s) => f(makeOps(makeKeys('word', 12, s), 'word', s))),
      seq: f(makeOps(makeKeys('seq', 12, 4), 'seq', 4)),
      empty: f(makeOps([], 'word', 1)),
      one: f(makeOps(['cat'], 'seq', 1)),
    };
  },
  'model/freshKey': () => ({
    word: [1, 2, 3].map((s) => freshKey('word', ['cat', 'dog'], s)),
    seq: [freshKey('seq', [], 1), freshKey('seq', ['k01', 'k02'], 1), freshKey('seq', ['k02'], 1)],
    allUsed: freshKey(
      'word',
      WORDS.map((w) => w[0]),
      1,
    ),
  }),

  'model/runTrace 英単語・FNV・拡張あり': () =>
    Object.fromEntries(DEFS.map((d) => [d.id, sum(run(d.id, 'word', 'fnv', true, 10, 1), [0, 2])])),
  'model/runTrace 英単語・和・拡張なし': () =>
    Object.fromEntries(DEFS.map((d) => [d.id, sum(run(d.id, 'word', 'sum', false, 12, 2), [2])])),
  'model/runTrace 連番・FNV・拡張あり': () =>
    Object.fromEntries(DEFS.map((d) => [d.id, sum(run(d.id, 'seq', 'fnv', true, 10, 3), [0])])),
  'model/runTrace 連番・和・拡張なし（同じ和が重なる）': () =>
    Object.fromEntries(DEFS.map((d) => [d.id, sum(run(d.id, 'seq', 'sum', false, 14, 4), [0])])),
  'model/runTrace 大きめの記録': () =>
    Object.fromEntries(
      DEFS.map((d) => {
        const t = run(d.id, 'word', 'fnv', true, 30, 5);
        return [
          d.id,
          { frames: t.frames.length, all: hash(t.frames), totals: t.totals, max: [t.maxChain, t.maxM, t.maxE] },
        ];
      }),
    ),
  'model/runTrace コマの中身（チェインとカッコウの先頭）': () => {
    const t = run('chain', 'word', 'fnv', true, 6, 1),
      u = run('cuckoo', 'word', 'fnv', true, 6, 1);
    return [t, u].map((x) => x.frames.slice(0, 4).map((f) => ({ ...f, T: f.T.map((r) => JSON.stringify(r)) })));
  },
  'model/runTrace 手で入れる操作': () => {
    const ops: StageOps = [
      [
        { t: 'add', k: 'cat', v: 'にゃん' },
        { t: 'add', k: 'cat', v: 'みゃお' },
        { t: 'add', k: 'dog' },
        { t: 'add', k: 'x1', v: '手' },
      ],
      [
        { t: 'find', k: 'cat' },
        { t: 'find', k: 'nothing' },
        { t: 'find', k: 'x1' },
      ],
      [
        { t: 'del', k: 'cat' },
        { t: 'del', k: 'cat' },
        { t: 'del', k: 'nothing' },
      ],
    ];
    return Object.fromEntries(
      DEFS.map((d) => [d.id, sum(runTrace(d, ops, { n: 4, hash: 'fnv', grow: true }), [0, 2])]),
    );
  },
  'model/runTrace 空と 1 個': () => {
    const none: StageOps = [[], [], []];
    const one: StageOps = [[{ t: 'add', k: 'a' }], [{ t: 'find', k: 'a' }], [{ t: 'del', k: 'a' }]] as [
      Op[],
      Op[],
      Op[],
    ];
    return DEFS.map((d) => ({
      id: d.id,
      none: sum(runTrace(d, none, { n: 0, hash: 'fnv', grow: true }), [0]),
      one: sum(runTrace(d, one, { n: 1, hash: 'sum', grow: true }), [2]),
    }));
  },
  'model/inspect 衝突の多い和': () => {
    const t = run('lin', 'seq', 'sum', false, 14, 1),
      f = endOf(t, 0),
      sh = inspect(f, t.def, 'sum');
    return { n: sh.n, tomb: sh.tomb, max: sh.max, mean: sh.mean, load: sh.load, cost: [...sh.cost], at: [...sh.at] };
  },
  'model/average 全定義': () =>
    Object.fromEntries(
      DEFS.map((d) => [
        d.id,
        {
          fg: average(d, 'fnv', true, 16, 4),
          sg: average(d, 'sum', false, 12, 3),
        },
      ]),
    ),
  'model/average 既定の引数': () => average(def('lin'), 'fnv', true),
};

export default scenes;
