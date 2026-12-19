import { describe, expect, it } from 'vitest';
import { placeCue, planBeat, trDur } from '../src/tools/block-program/beat';
import {
  autoDir,
  begin,
  boxName,
  type Doc,
  describe as describeCell,
  drop,
  ERR,
  hardInitial,
  hasEnds,
  initial,
  MAX_STEPS,
  match,
  nameOf,
  nextPos,
  OLD_IDS,
  path,
  readDoc,
  removeBox,
  runAll,
  TASKS,
  tick,
  verdict,
  wrap,
} from '../src/tools/block-program/model';
import { arcAngles, boxChoices, DEL_ANGLE, delRadius, MAX_RING_BOXES, ringBoxes } from '../src/tools/block-program/pie';

function byId(id: string): (typeof TASKS)[number] {
  const t = TASKS.find((x) => x.id === id);
  if (!t) throw new Error(id);
  return t;
}

/** 止まるまで進め、通ったマスの番号を返す */
function trace(doc: Doc): number[] {
  const m = begin(doc);
  const ps: number[] = [];
  while (!m.done && !m.error) {
    tick(m);
    if (m.mark && !m.error) ps.push(m.mark.p);
  }
  return ps;
}

describe('課題', () => {
  it('30 問あり、名前と何の練習かが重ならない', () => {
    expect(TASKS).toHaveLength(30);
    expect(new Set(TASKS.map((t) => t.id)).size).toBe(30);
    expect(new Set(TASKS.map((t) => t.title)).size).toBe(30);
    expect(new Set(TASKS.map((t) => t.aim)).size).toBe(30);
  });

  it('どの課題にもヒントがある', () => {
    for (const t of TASKS) expect(t.hint.length, t.id).toBeGreaterThan(0);
  });

  it('前の版の 12 問の名前は今の課題にある', () => {
    for (const id of OLD_IDS)
      expect(
        TASKS.some((t) => t.id === id),
        id,
      ).toBe(true);
  });

  it.each(TASKS.map((t, i) => [i + 1, t] as const))('%i 問目のお手本は目標どおりに鳴る', (_, task) => {
    const m = runAll(task.answer);
    expect(m.error).toBe('');
    expect(m.out).toBe(task.goal);
    expect(match(m, task)).toBe(true);
    expect(verdict(m, task.goal)).toEqual({ kind: 'success', text: '達成' });
  });

  it.each(TASKS.map((t, i) => [i + 1, t] as const))('%i 問目の初めの盤は達成していない', (_, task) => {
    expect(match(runAll(initial(task)), task)).toBe(false);
  });

  it.each(TASKS.map((t, i) => [i + 1, t] as const))(
    '%i 問目のむずかしいモードは開始とゴールだけで、位置はふつうのモードと同じ',
    (_, task) => {
      const hard = hardInitial(task);
      expect(hard).toHaveLength(1);
      const kinds = Object.values(hard[0])
        .map((x) => x[0])
        .sort();
      expect(kinds).toEqual(['E', 'S']);
      for (const [p, x] of Object.entries(hard[0])) expect(initial(task)[0][Number(p)]).toBe(x);
      expect(match(runAll(hard), task)).toBe(false);
      /* お手本はどちらのモードでも同じ盤に置き換える */
      expect(match(runAll(task.answer), task)).toBe(true);
    },
  );

  it('さいごの曲は「メリーさんのひつじ」の節になる', () => {
    /* ミレドレ ミミミ休 レレレ休 ミソソ休 ミレドレ ミミミ休 レレミレ ド */
    const tune = 'ミレドレミミミ休レレレ休ミソソ休ミレドレミミミ休レレミレド';
    expect([...byId('finale').goal].map((c) => '休ドレミソラ'[Number(c)]).join('')).toBe(tune);
  });

  it('初めの盤を作ってもお手本は変わらない', () => {
    for (const task of TASKS) {
      const before = JSON.stringify(task.answer);
      initial(task);
      expect(JSON.stringify(task.answer)).toBe(before);
    }
  });
});

describe('流れ', () => {
  it('開始から矢印の向きに進み、音のブロックで鳴らす', () => {
    const m = runAll([path(12, 'S102E')]);
    expect(m.done).toBe(true);
    expect(m.out).toBe('102');
    expect(m.steps).toBe(5);
  });

  it('開始とゴールは音を出さない', () => {
    expect(runAll([path(0, 'SE')]).out).toBe('');
  });

  it('矢印の先が空きマスなら止まる', () => {
    const m = runAll([path(12, 'S12')]);
    expect(m.error).toBe(ERR.empty);
    expect(m.broken).toBe(true);
    expect(m.out).toBe('12');
  });

  it('矢印の先が盤の外なら止まる（右端・上端）', () => {
    expect(runAll([path(4, 'S1')]).error).toBe(ERR.out);
    expect(runAll([path(2, 'S1', '^')]).error).toBe(ERR.out);
  });

  it('右端から右へ出ても次の行の左端へ回り込まない', () => {
    const doc: Doc = [{ 5: 'S>', 6: '1>', 7: 'E' }];
    expect(runAll(doc).error).toBe(ERR.out);
  });

  it('開始がない盤・2 つある盤は始められない', () => {
    expect(begin([path(0, '1E')]).error).toBe(ERR.start);
    expect(begin([{ ...path(0, 'SE'), ...path(12, 'SE') }]).error).toBe(ERR.start);
  });

  it('輪は 512 歩で打ち切る', () => {
    const m = runAll([{ 0: 'S>', 1: '1v', 7: '2<', 6: '3^' }]);
    expect(m.error).toBe(ERR.limit);
    expect(m.steps).toBe(MAX_STEPS);
    expect(ERR.limit).toBe('512 歩で打ち切り');
  });
});

describe('分かれ目（めぐる矢印）', () => {
  it('通るたびに次の矢印を使い、最後の次は最初にもどる', () => {
    /* 7 の分かれ目は ← ← ↓。8 の 5 が 3 回鳴ってから下へ */
    const ps = trace(byId('again').answer);
    expect(ps.filter((p) => p === 9)).toHaveLength(3);
    expect(runAll(byId('again').answer).out).toBe('5551');
  });

  it('矢印 2 つは交互に使う', () => {
    const doc: Doc = [{ 0: 'S>', 1: '1>', 2: 'Y<v', 8: 'E' }];
    const m = runAll(doc);
    expect(m.out).toBe('11');
    expect(m.done).toBe(true);
  });

  it('4 つ目のあとは 1 つ目にもどる', () => {
    /* 1 の分かれ目は → ↓ ↓ ↓。2 と 7 から 1 へ戻す輪で、通るたびの向きを集める */
    const m = begin([{ 0: 'S>', 1: 'Y>vvv', 2: '1<', 7: '2^' }]);
    const dirs: number[] = [];
    while (dirs.length < 6 && !m.error) {
      tick(m);
      if (m.mark?.p === 1 && m.mark.d != null) dirs.push(m.mark.d);
    }
    expect(dirs).toEqual([0, 1, 1, 1, 0, 1]);
  });

  it('音を出さず、歩だけを数える', () => {
    const m = runAll([{ 0: 'S>', 1: 'Y>v', 2: 'E' }]);
    expect(m.out).toBe('');
    expect(m.steps).toBe(3);
  });

  it('分かれ目の通った回数は盤に入るたびに数え直す', () => {
    /* 箱 a の中の分かれ目は毎回 → から始める */
    const doc: Doc = [path(12, 'SaaE'), { 0: 'S>', 1: '1>', 2: 'Y>v', 3: 'E' }];
    expect(runAll(doc).out).toBe('11');
  });
});

describe('箱', () => {
  it('箱を通ると中の盤を最後まで流し、隣のマスへ出る', () => {
    const doc: Doc = [path(12, 'S1a2E'), path(0, 'S34E')];
    expect(runAll(doc).out).toBe('1342');
  });

  it('箱の中に別の箱を入れ子にできる', () => {
    const doc: Doc = [path(12, 'SbbE'), path(0, 'S1E'), path(0, 'Sa2E')];
    expect(runAll(doc).out).toBe('1212');
  });

  it('箱の中に同じ箱があると止まる', () => {
    expect(runAll([path(0, 'SaE'), path(0, 'S1aE')]).error).toBe(ERR.self);
  });

  it('中身のない箱は止まる', () => {
    expect(runAll([path(0, 'SbE'), path(0, 'S1E')]).error).toBe(ERR.noBox);
  });

  it('箱づくりは盤を新しい箱へ写し、元の盤を開始 → 箱 → ゴールにする', () => {
    const doc: Doc = [path(12, 'S123E')];
    expect(wrap(doc, 0)).toBe('a');
    expect(doc[1]).toEqual(path(12, 'S123E'));
    expect(doc[0]).toEqual(path(12, 'SaE'));
    expect(runAll(doc).out).toBe('123');
  });

  it('箱を消すと、その箱のブロックが消え、後ろの箱の記号が詰まる', () => {
    const doc: Doc = [
      { 0: 'S>', 1: 'a>', 2: 'b>', 3: 'c>', 4: 'E' },
      path(12, 'S1E'),
      { 12: 'S>', 13: 'a>', 14: 'c>', 15: 'E' },
      path(12, 'S3E'),
    ];
    removeBox(doc, 2);
    expect(doc.length).toBe(3);
    expect(doc[0]).toEqual({ 0: 'S>', 1: 'a>', 3: 'b>', 4: 'E' });
    expect(doc[2]).toEqual(path(12, 'S3E'));
    removeBox(doc, 0);
    expect(doc.length).toBe(3);
  });

  it('箱を出たあとに進むマス', () => {
    const b = path(12, 'SaE');
    expect(nextPos(b, 13)).toBe(14);
    expect(nextPos({ 5: 'a>' }, 5)).toBeNull();
    expect(nextPos({ 6: 'a<' }, 6)).toBeNull();
    expect(nextPos({ 2: 'a^' }, 2)).toBeNull();
    expect(nextPos({}, 2)).toBeNull();
  });
});

describe('結果の文', () => {
  it('ちがう所・足りない数・多い数', () => {
    expect(verdict(runAll([path(12, 'S124E')]), '123')?.text).toBe('3 つ目がちがう');
    expect(verdict(runAll([path(12, 'S12E')]), '123')?.text).toBe('1 つ足りない');
    expect(verdict(runAll([path(12, 'S1234E')]), '123')?.text).toBe('1 つ多い');
    expect(verdict(runAll([path(12, 'S12')]), '123')).toEqual({ kind: 'error', text: ERR.empty });
  });

  it('止まる前は結果を出さない', () => {
    expect(verdict(begin([path(12, 'S1E')]), '1')).toBeNull();
  });
});

describe('箱の名前', () => {
  it('英字で呼ぶ', () => {
    expect(boxName(1)).toBe('A');
    expect(boxName(26)).toBe('Z');
    expect(nameOf('b')).toBe('箱 B');
    expect(describeCell('c>')).toBe('箱 C、右');
  });
});

describe('置いたときの向き', () => {
  it('流れ込む元がなければ右、右が盤の外なら左', () => {
    expect(autoDir([{}], 0, 14)).toBe(0);
    expect(autoDir([{}], 0, 17)).toBe(2);
  });

  it('隣の矢印が指していれば、その流れを進める', () => {
    expect(autoDir([{ 15: '3<' }], 0, 14)).toBe(2);
    expect(autoDir([{ 8: '1v' }], 0, 14)).toBe(1);
    expect(autoDir([{ 20: '1^' }], 0, 14)).toBe(3);
  });

  it('開始と分かれ目の矢印も数える', () => {
    expect(autoDir([{ 15: 'S<' }], 0, 14)).toBe(2);
    expect(autoDir([{ 8: 'Y>v' }], 0, 14)).toBe(1);
  });

  it('元が 2 つ以上なら、流して実際に途切れる所の向きを先にする', () => {
    /* 13 の 1 は右へ 14 を指し、20 の 2 は上へ 14 を指す。流れは 20 から来る */
    const doc: Doc = [{ 18: 'S>', 19: '1>', 20: '2^', 13: '3>' }];
    expect(autoDir(doc, 0, 14)).toBe(3);
  });

  it('流れが届かなければ開始を先に、残りは左・上・右・下の隣の順', () => {
    expect(autoDir([{ 13: '1>', 15: 'S<' }], 0, 14)).toBe(2);
    expect(autoDir([{ 13: '1>', 8: '2v' }], 0, 14)).toBe(0);
  });

  it('課題 5 の続きは左向きになる', () => {
    const doc = initial(byId('stairs'));
    delete doc[0][10];
    drop(doc[0], null, 10, '2', autoDir(doc, 0, 10));
    expect(doc[0][10]).toBe('2>');
    doc[0][10] = '2v';
    drop(doc[0], null, 15, '3', autoDir(doc, 0, 15));
    expect(doc[0][15]).toBe('3<');
  });

  it('箱の中の盤でも、その盤の開始から流して決める', () => {
    const doc: Doc = [path(12, 'SaE'), { 12: 'S>', 13: '1v' }];
    expect(autoDir(doc, 1, 19)).toBe(1);
  });

  it('分かれ目は 1 つ目の矢印に付ける', () => {
    const b = {};
    drop(b, null, 0, 'Y', 2);
    expect(b).toEqual({ 0: 'Y<v' });
  });
});

describe('置く・動かす', () => {
  it('新しく置くと右向きで置く（分かれ目は → ↓、ゴールは向きなし）', () => {
    const b = {};
    drop(b, null, 0, '3');
    drop(b, null, 1, 'Y');
    drop(b, null, 2, 'E');
    expect(b).toEqual({ 0: '3>', 1: 'Y>v', 2: 'E' });
  });

  it('動かした先にブロックがあれば入れ替える', () => {
    const b = { 0: '1>', 1: '2v' };
    drop(b, 0, 1, '');
    expect(b).toEqual({ 0: '2v', 1: '1>' });
    drop(b, 1, 5, '');
    expect(b).toEqual({ 0: '2v', 5: '1>' });
  });

  it('開始とゴールの両方があるか', () => {
    expect(hasEnds(path(0, 'S1E'))).toBe(true);
    expect(hasEnds(path(0, 'S1'))).toBe(false);
  });
});

describe('保存した盤の読み込み', () => {
  it('正しい形はそのまま読む', () => {
    const doc = byId('echo').answer;
    expect(readDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });

  it('崩れた形は読まない', () => {
    expect(readDoc(null)).toBeNull();
    expect(readDoc([])).toBeNull();
    expect(readDoc([{ 30: 'S>' }])).toBeNull();
    expect(readDoc([{ 0: 'S' }])).toBeNull();
    expect(readDoc([{ 0: 'Y>' }])).toBeNull();
    expect(readDoc([{ 0: 'Y>>>>>' }])).toBeNull();
    expect(readDoc([{ 0: 'E>' }])).toBeNull();
    expect(readDoc([{ 0: 'a>' }])).toBeNull();
    expect(readDoc([{ 0: 'a>' }, {}])).toEqual([{ 0: 'a>' }, {}]);
    expect(readDoc(Array(28).fill({}))).toBeNull();
  });
});

describe('拍の割り振り', () => {
  it('音と音の間の歩の動きと待ちを足すと 1 拍になる', () => {
    for (const task of TASKS) {
      const m = begin(task.answer);
      let gap: number | null = null;
      while (!m.done && !m.error) {
        const b = planBeat(m, gap, trDur(525, false), 525);
        if (gap != null) {
          const n = b.dirs?.length ?? 0;
          let sum = 0;
          for (let j = 0; j < n; j++) sum += b.Ws[j] + b.Ls[j + 1];
          expect(sum).toBe(525);
        }
        const before = m.out.length;
        while (!m.done && !m.error && m.out.length === before) tick(m);
        gap = 525;
      }
    }
  });

  it('動きは 1 回あたり want を越えない', () => {
    const m = begin(byId('echo').answer);
    while (m.out.length < 1) tick(m);
    const b = planBeat(m, 525, 120, 525);
    for (const L of b.Ls) expect(L).toBeLessThanOrEqual(121);
  });

  it('箱の動きの長さは 1 倍で約 0.49 秒、動きを減らす設定では 0', () => {
    expect(trDur(525, false)).toBe(487);
    expect(trDur(131, false)).toBe(219);
    expect(trDur(1050, false)).toBe(680);
    expect(trDur(525, true)).toBe(0);
  });

  it('箱の合図は音のすきまに置き、狭ければ縮め、無理なら次のすきまへ送る', () => {
    const c = placeCue(2, 100, 0, [[0, 400]], 60);
    expect(c).not.toBeNull();
    expect(c?.k).toBe(2);
    expect(c?.sp).toBe(60);
    const tight = placeCue(2, 0, 0, [[0, 120]], 60);
    expect(tight?.k).toBe(2);
    expect(tight?.sp).toBeLessThan(60);
    expect(placeCue(2, 0, 0, [[0, 10]], 60)).toBeNull();
    expect(
      placeCue(
        1,
        0,
        0,
        [
          [0, 10],
          [500, 900],
        ],
        60,
      )?.start,
    ).toBe(500);
  });
});

describe('丸いメニューの並べ方', () => {
  const size = 46,
    ri = 54,
    R0 = 108;
  const rad = (a: number): number => (a * Math.PI) / 180;
  const at = (R: number, a: number): [number, number] => [R * Math.cos(rad(a)), R * Math.sin(rad(a))];
  const gap = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

  it('消去は左上にあり、向きの矢印と重ならない', () => {
    const del = at(delRadius(ri), DEL_ANGLE);
    expect(del[0]).toBeLessThan(0);
    expect(del[1]).toBeCloseTo(del[0]);
    for (const a of [0, 90, 180, 270]) expect(gap(del, at(ri, a))).toBeGreaterThan(size);
  });

  it('盤のどこで開いても、ボタンどうしと消去が重ならない', () => {
    const del = at(delRadius(ri), DEL_ANGLE);
    for (const [W, H] of [
      [360, 640],
      [1280, 800],
    ])
      for (let cx = 40; cx <= W - 40; cx += 40)
        for (let cy = 40; cy <= H - 40; cy += 60)
          for (let n = 1; n <= MAX_RING_BOXES + 1; n++) {
            const { R, angles } = arcAngles({ cx, cy, n, R0, size, W, H, ri });
            const ps = angles.map((a) => at(R, a));
            expect(ps).toHaveLength(n);
            ps.forEach((p, i) => {
              expect(gap(p, del), `${W} ${cx} ${cy} ${n}`).toBeGreaterThan(size);
              for (const q of ps.slice(i + 1)) expect(gap(p, q), `${W} ${cx} ${cy} ${n}`).toBeGreaterThan(size);
            });
          }
  });

  it('箱の種類は、表示している箱を除いて並べる', () => {
    expect(boxChoices(3, 0)).toEqual([1, 2, 3]);
    expect(ringBoxes(3, 1, 2)).toEqual({ list: [1, 3], more: false });
  });

  it('箱が多いときは今の箱を含む分だけを並べる', () => {
    for (let cur = 1; cur <= 26; cur++) {
      const { list, more } = ringBoxes(26, cur, 0);
      expect(more).toBe(true);
      expect(list).toHaveLength(MAX_RING_BOXES - 1);
      expect(list).toContain(cur);
    }
  });
});
