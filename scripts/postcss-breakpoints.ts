/**
 * 画面の幅の境目に名前を付ける PostCSS のプラグイン（astro.config.ts の vite.css.postcss.plugins に入れる）。
 * ソースには `@media (--pc){…}` のように名前で書き、ビルドで表の条件に置き換える。
 *
 *   @media (--pc){.x{display:grid}}
 *   ↓
 *   @media (min-width:1000px){.x{display:grid}}
 *
 * - 名前と条件の表は src/lib/ui/breakpoints.ts にある。JS も同じ表を読む
 * - 名前は `(--名前)` の形で、カンマの並びや `and` の中にも書ける（`@media (--max-620),(--pc)`）
 * - 表にない名前はビルドを止める。`--dark` は darkTheme が広げるので触らない（darkTheme との順序は問わない）
 *
 * postcss-custom-media を使わないのは、@custom-media の定義を読ませるのに、CSS ファイルごとの import が要るため。
 * 表を 1 か所にまとめれば、import は要らない。
 */
import type { PluginCreator } from 'postcss';
import { BREAKPOINTS } from '../src/lib/ui/breakpoints';

const TABLE: Readonly<Record<string, string>> = BREAKPOINTS;

/** media の条件に出てくる (--名前)。名前の前後の空白は許す */
const NAMED = /\(\s*(--[\w-]+)\s*\)/g;

export const breakpoints: PluginCreator<void> = () => ({
  postcssPlugin: 'breakpoints',
  Once(root) {
    root.walkAtRules('media', (at) => {
      if (!/\(\s*--/.test(at.params)) return;
      at.params = at.params.replace(NAMED, (whole, name: string) => {
        if (name === '--dark') return whole;
        const value = TABLE[name];
        if (value === undefined) throw at.error(`@media の名前「${name}」は表にありません`);
        return value;
      });
    });
  },
});
breakpoints.postcss = true;
