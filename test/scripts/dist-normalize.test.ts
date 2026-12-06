import { describe, expect, it } from 'vitest';
import { foldForDiff, normalizeHtml } from '../../scripts/dist-normalize';

describe('normalizeHtml', () => {
  it('ハッシュだけが違う HTML は同じになる', () => {
    const a =
      '<link href="/tools/_astro/SiteLayout.DFgIIslA.css"><script src="/tools/_astro/adpcm.astro_astro_type_script_index_0_lang.BTTvncuS.js">';
    const b =
      '<link href="/tools/_astro/SiteLayout.Xy9-_abc.css"><script src="/tools/_astro/adpcm.astro_astro_type_script_index_0_lang.Qq1w2e3r.js">';
    expect(normalizeHtml(a)).toBe(normalizeHtml(b));
    expect(normalizeHtml(a)).toBe(
      '<link href="/tools/_astro/SiteLayout.[1].css"><script src="/tools/_astro/adpcm.astro_astro_type_script_index_0_lang.[2].js">',
    );
  });

  it('同じハッシュは同じ番号、違うハッシュは違う番号になる', () => {
    const a = '_astro/audio.B2VQbxtM.js _astro/audio.IWczENbV.js _astro/audio.B2VQbxtM.js';
    expect(normalizeHtml(a)).toBe('_astro/audio.[1].js _astro/audio.[2].js _astro/audio.[1].js');
  });

  it('参照の構成が変わると差として残る', () => {
    const same = '_astro/a.AAAAAAAA.js _astro/a.BBBBBBBB.js';
    const merged = '_astro/a.AAAAAAAA.js _astro/a.AAAAAAAA.js';
    expect(normalizeHtml(same)).not.toBe(normalizeHtml(merged));
  });

  it('チャンク名や拡張子が変われば差として残る', () => {
    expect(normalizeHtml('_astro/a.AAAAAAAA.js')).not.toBe(normalizeHtml('_astro/b.AAAAAAAA.js'));
    expect(normalizeHtml('_astro/a.AAAAAAAA.js')).not.toBe(normalizeHtml('_astro/a.AAAAAAAA.css'));
  });

  it('_astro 以外の文字列と 8 字でない区間は変えない', () => {
    const s = '<p>a.ABCDEFGH.js</p><a href="/tools/menu-art.json"><i>_astro/x.short.js</i>';
    expect(normalizeHtml(s)).toBe(s);
  });
});

describe('foldForDiff', () => {
  it('タグの境で改行し、長い行は記号のあとで折る', () => {
    expect(foldForDiff('<a></a><b>x</b>')).toBe('<a>\n</a>\n<b>x</b>');
    const long = `p{${'a:b;'.repeat(60)}}`;
    expect(foldForDiff(long).split('\n').length).toBeGreaterThan(60);
  });
});
