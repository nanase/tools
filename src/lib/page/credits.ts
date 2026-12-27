/**
 * 出典（Credits.astro）で使う、リンク先とライセンスの表。
 * 「出典」パネルを描く部品は components/Sources.astro・Source.astro・Fact.astro・License.astro・Relicense.astro
 */

/** Mutopia Project の楽譜のページ。id は Mutopia の番号 */
export const mutopia = (id: number): string => `https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=${id}`;
/** MuseScore の楽譜のページ。MuseScore の楽譜は利用者の番号の下にある */
export const museScore = (user: number, score: number): string => `https://musescore.com/user/${user}/scores/${score}`;
/** MuseScore の CC0 とパブリックドメインの楽譜を集めたデータセット（PDMX） */
export const PDMX = 'https://zenodo.org/records/15571083';
/** このリポジトリのフォルダのページ（GitHub） */
export const repoTree = (path: string): string => `https://github.com/nanase/tools/tree/main/${path}`;

interface LicenseInfo {
  /** 表に書く名前 */
  name: string;
  /** 名前を略して書く表（organ の「ライセンス」の行）で使う名前。ないときは name */
  short?: string;
  /** ライセンスの本文のページ。ないもの（パブリックドメインとだけ書くもの）は空 */
  url: string;
}

const CC = 'https://creativecommons.org/';
export const LICENSES = {
  'by-sa-4.0': { name: 'CC BY-SA 4.0', url: `${CC}licenses/by-sa/4.0/deed.ja` },
  'by-sa-3.0': { name: 'CC BY-SA 3.0', url: `${CC}licenses/by-sa/3.0/deed.ja` },
  'by-sa-2.5': { name: 'CC BY-SA 2.5', url: `${CC}licenses/by-sa/2.5/deed.ja` },
  'by-3.0': { name: 'CC BY 3.0', url: `${CC}licenses/by/3.0/deed.ja` },
  cc0: { name: 'CC0 1.0', short: 'CC0', url: `${CC}publicdomain/zero/1.0/deed.ja` },
  pdm: {
    name: 'パブリックドメイン（Public Domain Mark 1.0）',
    url: `${CC}publicdomain/mark/1.0/deed.ja`,
  },
  pd: { name: 'パブリックドメイン', url: '' },
} as const satisfies Record<string, LicenseInfo>;

export type LicenseId = keyof typeof LICENSES;
