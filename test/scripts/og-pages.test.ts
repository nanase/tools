import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { artCss, H, type Hue, hueOf, isFresh, type OgRecord, pickHues, scaleDots, W } from '../../scripts/lib/og-page';
import record from '../../scripts/og-pages.json';
import { TOOLS } from '../../src/data/tools';
import { serverRack } from '../../src/lib/cards/shared/server-rack';

const DIR = new URL('../../public/og/', import.meta.url),
  site = readFileSync(new URL('../../src/styles/site.css', import.meta.url), 'utf8');
const pngOf = (id: string): Buffer | null => {
  const f = new URL(`${id}.png`, DIR);
  return existsSync(f) ? readFileSync(f) : null;
};
const pick = (o: Partial<Record<Hue, number>>) => pickHues(new Map(Object.entries(o) as [Hue, number][]));

describe('ページごとの共有の画像', () => {
  it('消したページの画像と記録が残っていない', () => {
    const ids = new Set<string>(TOOLS.map((t) => t.id)),
      files = readdirSync(DIR).filter((f) => f.endsWith('.png'));
    expect(files.filter((f) => !ids.has(f.slice(0, -4)))).toEqual([]);
    expect(Object.keys(record).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('全ページに、今の図柄・ページ名・説明で作った画像がある（落ちたら bun run data:og-pages）', () => {
    const rec: Partial<OgRecord> = record as unknown as OgRecord,
      stale = TOOLS.filter((t) => !isFresh(t, rec[t.id], pngOf(t.id), site)).map((t) => t.id);
    expect(stale).toEqual([]);
  });

  it('大きさは SiteLayout の og:image:width・height と同じ', () => {
    for (const t of TOOLS) {
      const png = readFileSync(new URL(`${t.id}.png`, DIR));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], t.id).toEqual([W, H]);
    }
    expect([W, H]).toEqual([1200, 630]);
  });
});

describe('site.css から取り出す図柄の色', () => {
  const css = (from: string, to: string): string => {
    expect(site).toContain(from);
    return artCss(site.replace(from, to), 1, '');
  };
  it('図柄が使わない色とコメントを変えても変わらない', () => {
    expect(css('--led-off:#3e454a', '--led-off:#ffffff')).toBe(artCss(site, 1, ''));
    expect(css('/* 暗い背景の上の文字・線', '/* 別のコメント')).toBe(artCss(site, 1, ''));
    expect(artCss(site.replaceAll('\n', '\r\n'), 1, '')).toBe(artCss(site, 1, ''));
  });
  it('図柄が使う色を変えると変わる', () => {
    expect(css('--ch1:#f2c230', '--ch1:#ffffff')).not.toBe(artCss(site, 1, ''));
  });
  it('図柄に太さを直接書いた点は、線と同じ倍率で大きくする', () => {
    const lit = serverRack(93, 2, 25, 42, 6, () => true);
    expect(lit).toContain('stroke-width:3"');
    expect(scaleDots(lit, 2.65)).toBe(lit.replace('stroke-width:3"', 'stroke-width:7.95"'));
  });
  it('点でない線の太さは変えない', () => {
    const line = '<path class="b" d="M1 2h.01L3 4" style="stroke-width:2.6"/>';
    expect(scaleDots(line, 2.65)).toBe(line);
  });
});

describe('共有の画像の色', () => {
  it('画素を色の名前に分け、灰色と暗い色は数えない', () => {
    expect(hueOf(0xf2, 0xc2, 0x30)).toBe('yellow');
    expect(hueOf(0x52, 0xc4, 0xdd)).toBe('cyan');
    expect(hueOf(0xff, 0x8a, 0x4c)).toBe('orange');
    expect(hueOf(0xe5, 0x48, 0x3f)).toBe('red');
    expect(hueOf(0x5f, 0xd0, 0x6a)).toBe('green');
    expect(hueOf(0xaa, 0xb3, 0xb8)).toBeNull();
    expect(hueOf(0x1c, 0x24, 0x28)).toBeNull();
  });

  it('ほかのページにあまりない色を主役にし、相手は広く使われている色にする', () => {
    expect(pick({ cyan: 70, yellow: 25, orange: 5 })).toEqual(['orange', 'cyan']);
    expect(pick({ orange: 50, yellow: 40, violet: 10 })).toEqual(['violet', 'orange']);
  });

  it('1.5% に満たない色は使わない', () => {
    expect(pick({ cyan: 60, yellow: 39, orange: 1 })).toEqual(['cyan', 'yellow']);
  });

  it('色が 1 つだけなら近い色を添える', () => {
    expect(pick({ yellow: 100 })).toEqual(['yellow', 'orange']);
    expect(pick({ cyan: 100 })).toEqual(['cyan', 'blue']);
  });
});
