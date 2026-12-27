/**
 * 計算の出力のスナップショットテスト。calc-1〜4.test.ts がツールを分け合って並列に動かす。
 * 場面は test/snapshot/calcs/<ツール>.ts に書く（lib の分は calcs/lib.ts）。ここでは場面を順に動かし、戻り値を書き出す。
 *
 * 場面ごとに乱数と時刻を固定し（pin）、地方時は日本にそろえる。場面は互いに独立で、順番を入れ替えても同じ結果になる（CALC_REVERSE=1 で逆の順に動かして確かめる）
 */
import { afterAll, afterEach, describe, it, vi } from 'vitest';
import { doc, pin, type Scenes, snapPath, unpin } from './support';
import { matchTolerant, type Tolerances } from './tolerant';

/** 場面と、場面ごとに広げる許容（環境の差が育つ計算だけ。根拠は各ファイルに書く） */
const loaders = import.meta.glob<{ default: Scenes; tolerance?: Tolerances }>('./calcs/*.ts');

/** 並べた順の shard 番目（0 始まり）から shards 個おきのツールを動かす */
export function calcSuite(shard: number, shards: number): void {
  /* 日時を地方時で扱う計算があるので、日本にそろえる。process.env は forks のワーカー（vitest の既定）でだけ、ファイルごとに分かれる */
  const tz = process.env.TZ;
  process.env.TZ = 'Asia/Tokyo';
  afterEach(() => {
    unpin();
    vi.unstubAllGlobals();
  });
  afterAll(() => {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });
  describe('calc', () => {
    Object.entries(loaders).forEach(([path, load], i) => {
      if (i % shards !== shard) return;
      const tool = path.replace(/^.*\/|\.ts$/g, '');
      it(`${tool}:`, async () => {
        const { default: scenes, tolerance } = await load();
        const names = Object.keys(scenes),
          got = new Map<string, unknown>();
        /* CALC_REVERSE=1 なら場面を逆の順に動かす（場面どうしが独立かを確かめる）。書き出す順は変えない */
        for (const name of process.env.CALC_REVERSE ? [...names].reverse() : names) {
          pin();
          /* 例外は場面の名前とメッセージの文字にして残す。1 つの場面が落ちても、ほかの場面の差分は見える */
          try {
            got.set(name, scenes[name]());
          } catch (e) {
            got.set(name, `throws ${String((e as Error).message).slice(0, 120)}`);
          }
          unpin();
        }
        await matchTolerant(
          doc(names.map((n): [string, unknown] => [n, got.get(n)])),
          snapPath('calc', tool),
          tolerance,
        );
      });
    });
  });
}
