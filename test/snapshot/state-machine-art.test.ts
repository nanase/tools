/**
 * ステートマシンの全 13 場面の絵（svg() と css）の固定。svg() は引数も状態も持たない純関数なので、
 * 組んだ文字列を丸めずに、場面ごとの長さとハッシュで残す。読む用に、いちばん短い場面の svg() だけ全文を残す。
 * 絵の部品を共通の関数へ寄せる整理で、出力が一字も変わらないことを確かめるためのもの
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/tools/state-machine/scenes';
import { snapPath } from './support';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16);

describe('場面の絵', () => {
  it('13 場面の svg() と css が一字も変わらない', async () => {
    const out: string[] = [];
    for (const sc of SCENES) {
      const s = sc.svg();
      out.push(`${sc.id} svg ${s.length} ${sha(s)}`, `${sc.id} css ${(sc.css ?? '').length} ${sha(sc.css ?? '')}`);
      /* 同じ場面を 2 回組んでも同じ（状態を持たない） */
      expect(sc.svg(), sc.id).toBe(s);
    }
    const shortest = SCENES.map((sc) => sc.svg()).reduce((a, b) => (b.length < a.length ? b : a));
    await expect(`${out.join('\n')}\n\n${shortest.split(/(?=<)/).join('\n')}\n`).toMatchFileSnapshot(
      snapPath('art', 'state-machine'),
    );
  });
});
