/**
 * 画面の幅の境目の名前。CSS と JS が同じ表を読む。
 * - CSS は `@media (--pc){…}` と書き、scripts/postcss-breakpoints.ts がビルドで条件に置き換える
 * - JS は `widthQuery('--pc').matches` と書く。条件の文字列を直接書かない（test/lib/breakpoints.test.ts が止める）
 *
 * - 名前は、条件の値を 1 つに決める。値の違う条件（max-width:559px と 560px など）は別の名前にする
 *   - 値を寄せると、境目ちょうどの幅で見た目が変わる
 * - 表に足すのは、3 回以上使う幅か、JS で使う幅。CSS で 1 回か 2 回だけ使う幅は、直接 `@media (min-width:860px)` と書く
 *
 * 何の境目かは design/site.md の「画面の幅」にある
 */
export const BREAKPOINTS = {
  /* PC とスマホの境目。PC は 1000 px 以上で、その外側は 999.98 px 以下（小数の幅でも隙間と重なりが出ない） */
  '--pc': '(min-width:1000px)',
  '--not-pc': '(max-width:999.98px)',
  /* ページごとの詰め替え。名前の数は px の値（max は以下、min は以上） */
  '--min-1100': '(min-width:1100px)',
  '--min-900': '(min-width:900px)',
  '--min-760': '(min-width:760px)',
  '--min-720': '(min-width:720px)',
  '--max-899': '(max-width:899px)',
  '--max-760': '(max-width:760px)',
  '--max-759': '(max-width:759px)',
  '--max-720': '(max-width:720px)',
  '--max-640': '(max-width:640px)',
  '--max-620': '(max-width:620px)',
  '--max-600': '(max-width:600px)',
  '--max-560': '(max-width:560px)',
  '--max-559': '(max-width:559px)',
  '--max-520': '(max-width:520px)',
  '--max-480': '(max-width:480px)',
  '--max-479': '(max-width:479px)',
  '--max-420': '(max-width:420px)',
} as const;

export type Breakpoint = keyof typeof BREAKPOINTS;

/** 名前の条件の MediaQueryList。呼ぶまで matchMedia に触らないので、Node でも import できる */
export const widthQuery = (name: Breakpoint): MediaQueryList => matchMedia(BREAKPOINTS[name]);
