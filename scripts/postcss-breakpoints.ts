/**
 * 画面の幅の境目に名前を付ける PostCSS のプラグイン（astro.config.ts の vite.css.postcss.plugins に入れる）。
 * ソースには `@media (--pc){…}` のように名前で書き、ビルドで下の表の条件に置き換える。
 *
 *   @media (--pc){.x{display:grid}}
 *   ↓
 *   @media (min-width:1000px){.x{display:grid}}
 *
 * - 名前は `(--名前)` の形で、カンマの並びや `and` の中にも書ける（`@media (--max-620),(--pc)`）
 * - 表にない名前はビルドを止める。`--dark` は darkTheme が広げるので触らない（darkTheme との順序は問わない）
 * - 名前は、条件の値を 1 つに決める。値の違う条件（max-width:559px と 560px など）は別の名前にする
 *   - 値を寄せると、境目ちょうどの幅で見た目が変わる
 * - 表に足すのは、3 回以上使う幅だけ。1 回か 2 回の幅は、直接 `@media (max-width:719.98px)` と書く
 *
 * postcss-custom-media を使わないのは、@custom-media の定義を読ませるのに、CSS ファイルごとの import が要るため。
 * 表を 1 か所にまとめれば、import は要らない。
 */
import type { PluginCreator } from 'postcss';

/** 名前と条件の表。何の境目かは design/site.md の「画面の幅」にある */
export const BREAKPOINTS: Readonly<Record<string, string>> = {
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
};

/** media の条件に出てくる (--名前)。名前の前後の空白は許す */
const NAMED = /\(\s*(--[\w-]+)\s*\)/g;

export const breakpoints: PluginCreator<void> = () => ({
  postcssPlugin: 'breakpoints',
  Once(root) {
    root.walkAtRules('media', (at) => {
      if (!/\(\s*--/.test(at.params)) return;
      at.params = at.params.replace(NAMED, (whole, name: string) => {
        if (name === '--dark') return whole;
        const value = BREAKPOINTS[name];
        if (value === undefined) throw at.error(`@media の名前「${name}」は表にありません`);
        return value;
      });
    });
  },
});
breakpoints.postcss = true;
