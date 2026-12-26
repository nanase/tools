/** 追加の機能の一覧。ボタン「機能」のメニューと、画面の幅が狭いときの切り替えに使う */
interface Kit {
  k: string;
  nm: string;
  /** メニューで指したときに出す短い説明 */
  d: string;
  /** 24×24 の絵 */
  ic: string;
  /** 表示する所。panel = 式の横の欄、well = 式と答えの間、keys = 部品の下 */
  at: 'panel' | 'well' | 'keys';
}
export const KITS: readonly { nm: string; l: readonly Kit[] }[] = [
  {
    nm: '式の分析',
    l: [
      {
        k: 'parts',
        nm: '途中の計算',
        d: '式の各部分の値',
        at: 'well',
        ic: '<rect x="3" y="4" width="6.5" height="5" rx="1"/><rect x="14.5" y="4" width="6.5" height="5" rx="1"/><path d="M6.25 9v3h11.5V9M12 12v3"/><rect class="sci-ac" x="8.75" y="15" width="6.5" height="5" rx="1"/>',
      },
      {
        k: 'graph',
        nm: 'グラフ',
        d: '値の変化・逆算・傾き・面積',
        at: 'panel',
        ic: '<path d="M4 3v17h17"/><path class="sci-ac" d="M6 16C10 16 11 6 14.5 6S18 11 21 11"/>',
      },
      {
        k: 'circle',
        nm: '単位円',
        d: 'sin・cos・tan と角度',
        at: 'panel',
        ic: '<circle cx="12" cy="12" r="8.5"/><path d="M12 12h6"/><path class="sci-ac" d="M12 12l6-6v6"/>',
      },
    ],
  },
  {
    nm: '答えの変換',
    l: [
      {
        k: 'forms',
        nm: '分数・進数',
        d: '循環小数・時分秒・素因数分解など',
        at: 'panel',
        ic: '<path d="M2.5 12h7"/><rect x="4" y="5" width="4" height="4" rx=".8"/><rect x="4" y="15" width="4" height="4" rx=".8"/><path class="sci-ac" d="M13 9.5h8.5L19 7M21.5 14.5H13l2.5 2.5"/>',
      },
      {
        k: 'units',
        nm: '単位換算',
        d: '長さ・重さ・温度など',
        at: 'panel',
        ic: '<path d="M2.5 8h19v8h-19z"/><path class="sci-ac" d="M6.5 8v3M10.5 8v5M14.5 8v3M18.5 8v5"/>',
      },
      {
        k: 'ratio',
        nm: '割合',
        d: '% 増し・% 引き',
        at: 'panel',
        ic: '<path class="sci-ac" d="M18 6L6 18"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
      },
    ],
  },
  {
    nm: '値と関数',
    l: [
      {
        k: 'names',
        nm: '変数',
        d: '値に名前を付けて再利用',
        at: 'panel',
        ic: '<path class="sci-ac" d="M3 7.5c3.5 0 4.5 9 8 9M11 7.5c-3.5 0-4.5 9-8 9"/><path d="M15 10h6M15 14h6"/>',
      },
      {
        k: 'stat',
        nm: '統計',
        d: '平均・標準偏差など',
        at: 'panel',
        ic: '<path d="M3 20h18"/><path class="sci-ac" d="M6 20v-5M10 20V9M14 20V5M18 20v-8"/>',
      },
      {
        k: 'hyp',
        nm: '双曲線関数',
        d: 'sinh・cosh・tanh と逆関数',
        at: 'keys',
        ic: '<path class="sci-ac" d="M4 4c5 9 11 9 16 0"/><path d="M4 20c5-9 11-9 16 0"/>',
      },
      {
        k: 'phys',
        nm: '物理定数',
        d: '光の速さなど 13 個',
        at: 'keys',
        ic: '<circle class="sci-ac" cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9.5" ry="4"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/>',
      },
    ],
  },
];
