/** 橋の一覧。場所などの短い情報と、動き方の組。形と動きは bridges/ にあり、選んだときに読む */
import type { Bridge } from './bridge';

export type BridgeId =
  | 'tower'
  | 'slauer'
  | 'pegasus'
  | 'magere'
  | 'chikugo'
  | 'corinth'
  | 'kaisen'
  | 'barton'
  | 'yumemai'
  | 'gates'
  | 'hoern'
  | 'rolling'
  | 'inder'
  | 'vizcaya';

export interface Info {
  id: BridgeId;
  name: string;
  /** 現地での名前 */
  en: string;
  motion: string;
  place: string;
  water: string;
  /** 完成した年（西暦。ただし書きがあれば「年」まで書く） */
  year: string;
  /** 実物が開くまでにかかる時間。資料で確かめた橋だけ */
  real?: string;
  /** 動かすとき。now が yes でなければ、今の状態 */
  status: string;
  /** yes ふだんから動く、rare 今は限られる、no 動かない */
  now: 'yes' | 'rare' | 'no';
  lat: number;
  lon: number;
  /** 動かし始めるボタンの文字。省くと「船を呼ぶ」 */
  call?: string;
}

/** 動き方の組。一覧はこの順に並べる */
export const GROUPS: readonly { name: string; list: readonly Info[] }[] = [
  {
    name: '跳ね上がる',
    list: [
      {
        id: 'tower',
        name: 'タワーブリッジ',
        en: 'Tower Bridge',
        motion: '左右に跳ね上がる',
        place: 'イギリス・ロンドン',
        water: 'テムズ川',
        year: '1894',
        real: '約 5 分',
        status: '年に 500 回以上',
        now: 'yes',
        lat: 51.5056,
        lon: -0.0753,
      },
      {
        id: 'slauer',
        name: 'スラウエルホフ橋',
        en: 'Slauerhoffbrug',
        motion: '腕で持ち上がる',
        place: 'オランダ・レーワルデン',
        water: 'ハルリンゲン運河',
        year: '2000',
        status: '船が通るとき',
        now: 'yes',
        lat: 53.1985,
        lon: 5.7658,
      },
      {
        id: 'pegasus',
        name: 'ペガサス橋',
        en: 'Pegasus Bridge',
        motion: '転がって跳ね上がる',
        place: 'フランス・ベヌーヴィル',
        water: 'カーン運河',
        year: '1994 年（初代は 1934 年）',
        status: '船が通るとき',
        now: 'yes',
        lat: 49.2422,
        lon: -0.2744,
      },
      {
        id: 'magere',
        name: 'マヘレ橋',
        en: 'Magere Brug',
        motion: '腕とおもりで跳ね上がる',
        place: 'オランダ・アムステルダム',
        water: 'アムステル川',
        year: '1934 年（作り直し）',
        status: '1 日に数回、船が通るとき',
        now: 'yes',
        lat: 52.3636,
        lon: 4.9025,
      },
    ],
  },
  {
    name: '上下に動く',
    list: [
      {
        id: 'chikugo',
        name: '筑後川昇開橋',
        en: 'Chikugo River Lift Bridge',
        motion: '真上に上がる',
        place: '日本・佐賀市と大川市',
        water: '筑後川',
        year: '1935',
        status: '9 時から 16 時 30 分まで（月曜は休み）',
        now: 'yes',
        lat: 33.215,
        lon: 130.3619,
      },
      {
        id: 'corinth',
        name: 'ポシドニアの沈む橋',
        en: 'Poseidonia submersible bridge',
        motion: '水に沈む',
        place: 'ギリシャ・コリントス',
        water: 'コリントス運河',
        year: '1988',
        real: '約 3.5 分',
        status: '運河は 2026 年 11 月から工事で通航止め',
        now: 'rare',
        lat: 37.95,
        lon: 22.96,
      },
    ],
  },
  {
    name: '水平に回る',
    list: [
      {
        id: 'kaisen',
        name: '天橋立の廻旋橋',
        en: 'Kaisenkyo',
        motion: '中央を軸に回る',
        place: '日本・京都府宮津市',
        water: '文殊水路',
        year: '1960 年（初代は 1923 年）',
        status: '観光船や貨物船が通るとき',
        now: 'yes',
        lat: 35.5575,
        lon: 135.1835,
      },
      {
        id: 'barton',
        name: 'バートン水路橋',
        en: 'Barton Swing Aqueduct',
        motion: '水を入れたまま回る',
        place: 'イギリス・マンチェスター近郊',
        water: 'マンチェスター船舶運河',
        year: '1894',
        status: '下の運河を船が通るとき',
        now: 'yes',
        lat: 53.4748,
        lon: -2.3521,
      },
      {
        id: 'yumemai',
        name: '夢舞大橋',
        en: 'Yumemai Bridge',
        motion: '浮いたまま船に押されて回る',
        place: '日本・大阪市',
        water: '大阪港の北側の水路',
        year: '2001',
        status: '緊急のときだけ回す橋で、これまでは訓練だけ',
        now: 'rare',
        lat: 34.6588,
        lon: 135.3996,
      },
    ],
  },
  {
    name: '傾く・巻く・たたむ',
    list: [
      {
        id: 'gates',
        name: 'ゲーツヘッド・ミレニアム・ブリッジ',
        en: 'Gateshead Millennium Bridge',
        motion: '全体が傾く',
        place: 'イギリス・ゲーツヘッド',
        water: 'タイン川',
        year: '2001',
        real: '約 4 分',
        status: '見学や催しのとき',
        now: 'yes',
        lat: 54.9698,
        lon: -1.5992,
      },
      {
        id: 'rolling',
        name: 'ローリング・ブリッジ',
        en: 'The Rolling Bridge',
        motion: '巻いて八角形になる',
        place: 'イギリス・ロンドン',
        water: 'グランド・ユニオン運河の入り江',
        year: '2004',
        real: '2〜3 分',
        status: '近年は動いていないとみられる',
        now: 'no',
        lat: 51.5184,
        lon: -0.1747,
        call: '橋を巻く',
      },
      {
        id: 'hoern',
        name: 'ヘルン橋',
        en: 'Hörnbrücke',
        motion: '3 つ折りになる',
        place: 'ドイツ・キール',
        water: 'キール湾の奥のヘルン',
        year: '1997',
        real: '約 2 分',
        status: '2026 年 11 月に取り外しの工事、別の町へ移設の予定',
        now: 'no',
        lat: 54.315,
        lon: 10.1356,
      },
    ],
  },
  {
    name: '横に動く',
    list: [
      {
        id: 'inder',
        name: 'インダーハウン橋',
        en: 'Inderhavnsbroen',
        motion: '左右へ引き込む',
        place: 'デンマーク・コペンハーゲン',
        water: 'コペンハーゲンの内港',
        year: '2016',
        status: '大きな船が通るとき',
        now: 'yes',
        lat: 55.6785,
        lon: 12.5949,
      },
      {
        id: 'vizcaya',
        name: 'ビスカヤ橋',
        en: 'Puente de Vizcaya',
        motion: 'つったゴンドラで人と車を運ぶ',
        place: 'スペイン・ポルトゥガレーテとゲチョ',
        water: 'ネルビオン川',
        year: '1893',
        real: '約 1 分半',
        status: '8 分おき（夜は 1 時間おき）',
        now: 'yes',
        lat: 43.3231,
        lon: -3.0169,
      },
    ],
  },
];
/** 前後の矢印で移る順の、すべての橋 */
export const INFOS: readonly Info[] = GROUPS.flatMap((g) => g.list);
export const infoOf = (id: BridgeId): Info => INFOS.find((b) => b.id === id) ?? INFOS[0];
export const isBridgeId = (v: unknown): v is BridgeId => INFOS.some((b) => b.id === v);
export const CALL = '船を呼ぶ';
/** 数字だけなら「年」を補う */
export const yearText = (b: Info): string => (b.year.includes('年') ? b.year : `${b.year} 年`);

/** 形と動きを読む */
export const LOAD: Record<BridgeId, () => Promise<Bridge>> = {
  tower: () => import('./bridges/tower').then((m) => m.tower),
  slauer: () => import('./bridges/slauer').then((m) => m.slauer),
  pegasus: () => import('./bridges/pegasus').then((m) => m.pegasus),
  magere: () => import('./bridges/magere').then((m) => m.magere),
  chikugo: () => import('./bridges/chikugo').then((m) => m.chikugo),
  corinth: () => import('./bridges/corinth').then((m) => m.corinth),
  kaisen: () => import('./bridges/kaisen').then((m) => m.kaisen),
  barton: () => import('./bridges/barton').then((m) => m.barton),
  yumemai: () => import('./bridges/yumemai').then((m) => m.yumemai),
  gates: () => import('./bridges/gates').then((m) => m.gates),
  rolling: () => import('./bridges/rolling').then((m) => m.rolling),
  hoern: () => import('./bridges/hoern').then((m) => m.hoern),
  inder: () => import('./bridges/inder').then((m) => m.inder),
  vizcaya: () => import('./bridges/vizcaya').then((m) => m.vizcaya),
};
