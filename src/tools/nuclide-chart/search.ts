/** 核種の検索（「U-238」「ウラン238」「炭素14」「238U」など）と代表の核種 */
import type { Nuclide, Table } from './data';
import { EL, JA } from './names';

/** 代表の核種: [組の名前, [Z, N, 添える説明][]]。選択欄はビルド時に出す（pages/nuclide-chart.astro） */
export const PRESETS: readonly (readonly [string, readonly (readonly [number, number, string])[]])[] = [
  [
    '4 つの崩壊系列',
    [
      [92, 146, 'ウラン系列'],
      [92, 143, 'アクチニウム系列'],
      [90, 142, 'トリウム系列'],
      [93, 144, 'ネプツニウム系列'],
    ],
  ],
  [
    '身のまわりと医療',
    [
      [6, 8, '年代測定'],
      [19, 21, '岩石と体の中'],
      [86, 136, '空気中のラドン'],
      [9, 9, 'PET 検査'],
      [53, 78, '甲状腺の治療'],
      [27, 33, 'ガンマ線の線源'],
    ],
  ],
  [
    '原子炉で生まれる核種',
    [
      [38, 52, ''],
      [55, 82, ''],
      [94, 145, ''],
    ],
  ],
  [
    '枝分かれの多い核種と図の端の核種',
    [
      [77, 90, '多数の分岐'],
      [113, 165, 'ニホニウム'],
      [118, 176, '最も重い元素'],
      [3, 8, '中性子ハロー'],
    ],
  ],
];

/** 代表の核種の選択肢の名前（ウラン 238（ウラン系列）） */
export const presetLabel = (z: number, n: number, t: string): string => `${JA[z]} ${z + n}${t ? `（${t}）` : ''}`;

const ALIAS: Readonly<Record<string, readonly [number, number]>> = {
  トリチウム: [1, 2],
  三重水素: [1, 2],
  重水素: [1, 1],
  ジュウテリウム: [1, 1],
  中性子: [0, 1],
};
const OLD: Readonly<Record<string, string>> = {
  ヨード: 'ヨウ素',
  沃素: 'ヨウ素',
  錫: 'スズ',
  燐: 'リン',
  珪素: 'ケイ素',
  弗素: 'フッ素',
  砒素: 'ヒ素',
};

/** 検索の結果。iso は核異性体を求められたときの表の状態の記号（m・n・p・q）。図には基底状態の r を出す */
export interface Hit {
  r: Nuclide;
  iso?: string;
}

/** 質量数に続く核異性体の記号（m・m1 は m、m2 は n、m3 は p、m4 は q） */
const ISO = ['m', 'm', 'n', 'p', 'q'];

/** 元素の名前か記号から Z。中性子は 0、見つからなければ -1 */
function element(w0: string): number {
  const w = OLD[w0] ?? w0;
  if (w === 'n' || w === '中性子') return 0;
  let z = (EL as readonly string[]).indexOf(w);
  if (z < 1) z = EL.findIndex((e, i) => i && e.toLowerCase() === w.toLowerCase());
  if (z < 1) z = (JA as readonly string[]).indexOf(w);
  return z < 1 ? -1 : z;
}

const SEP = '[-‐‑‒–—―−ー－]?';
/** 質量数（と核異性体の記号）・元素・質量数（と核異性体の記号）。核異性体の記号は質量数の直後の小文字の m だけ */
const PAT = new RegExp(
  `^(?:(\\d+)(m[1-4]?)?)?\\s*${SEP}\\s*([A-Za-z]+|[^\\d\\sA-Za-z]+?)\\s*${SEP}\\s*(?:(\\d+)(m[1-4]?)?)?$`,
);

/**
 * 検索の語から核種を引く。質量数を省くと、天然の存在比の最も大きい核種（なければ最も長寿命の核種）。
 * 見つからなければ null
 */
export function search(t: Table, q0: string): Hit | null {
  const q = q0.normalize('NFKC').trim(),
    al = ALIAS[q];
  if (al) {
    const r = t.at(al[0], al[1]);
    return r ? { r } : null;
  }
  const hit = parse(t, q);
  /* 「99mo」のように、核異性体を示す m が元素記号の先頭の文字だったときは読み直す */
  return hit ?? (/^\d+m/.test(q) ? parse(t, q.replace(/^(\d+)m/, '$1 m')) : null);
}

function parse(t: Table, q: string): Hit | null {
  const m = PAT.exec(q),
    z = m ? element(m[3]) : -1;
  if (!m || z < 0) return null;
  const a = m[1] ?? m[4],
    mk = m[2] ?? m[5],
    iso = mk ? ISO[Number(mk.slice(1) || 0)] : undefined;
  if (z === 0) {
    const r = !a || a === '1' ? t.at(0, 1) : undefined;
    return r ? { r } : null;
  }
  const c = t.list.filter((r) => r.z === z);
  const r = a
    ? c.find((x) => x.a === +a)
    : c.slice().sort((x, y) => (y.ab ?? 0) - (x.ab ?? 0) || (y.t === x.t ? 0 : y.t - x.t))[0];
  if (!r) return null;
  return a && iso ? { r, iso } : { r };
}
