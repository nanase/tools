import { describe, expect, it } from 'vitest';
import { SEARCH_DESCRIPTIONS, SEARCH_DESCRIPTIONS_READY } from '../src/data/descriptions';
import { TOOLS } from '../src/data/tools';

describe('検索結果用の説明', () => {
  const entries = Object.entries(SEARCH_DESCRIPTIONS);

  it('承認前は空にし、登録するときはすべてのツールをそろえる', () => {
    if (!SEARCH_DESCRIPTIONS_READY) {
      expect(entries).toEqual([]);
      return;
    }
    expect(entries.map(([id]) => id).sort()).toEqual(TOOLS.map((tool) => tool.id).sort());
  });

  it('各文は重複せず、70〜110 文字である', () => {
    const texts = entries.map(([, text]) => text);
    expect(new Set(texts).size).toBe(texts.length);
    for (const [id, text] of entries) {
      expect(Array.from(text).length, id).toBeGreaterThanOrEqual(70);
      expect(Array.from(text).length, id).toBeLessThanOrEqual(110);
    }
  });
});
