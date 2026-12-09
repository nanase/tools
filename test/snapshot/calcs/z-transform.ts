/**
 * z-transform の計算の固定。chapters（章の目次・問いの並び・章の HTML）。
 * 章の HTML は長さとハッシュ・節の並び・要素の数・出典番号の使われ方で固定する。
 * client・fig（描画と音）は対象外
 */
import { chaptersHtml, QS, REFS, TOC } from '../../../src/tools/z-transform/chapters';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};

/** 正規表現に当たった文字列の一覧 */
const all = (s: string, re: RegExp): string[] => [...s.matchAll(re)].map((m) => m[1]);
/** 要素の個数 */
const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;

scenes['chapters/目次'] = () => TOC;
scenes['chapters/問いの並び'] = () => ({
  QS,
  parts: TOC.map(([name, qs]) => [name, qs.length]),
  通し番号: QS.map((q) => q[1]),
});
scenes['chapters/章の HTML'] = () => {
  const html = chaptersHtml();
  return {
    本体: str(html),
    章の番号: all(html, /<section class="ch" id="(q\d+)"/g),
    見出しの数: count(html, /<h[23]/g),
    見出しの題: all(html, /<span class="qn">問い (\d+)<\/span>/g),
    二回目も同じ: chaptersHtml() === html,
  };
};
scenes['chapters/章の HTML 要素の数'] = () => {
  const html = chaptersHtml();
  return {
    部の見出し: count(html, /<div class="part"/g),
    式: count(html, /<math\b/g),
    式の分割: count(html, /<math display="block">/g),
    括弧: count(html, /<mo stretchy="false">/g),
    ボタン: count(html, /<button\b/g),
    プリセット: all(html, /data-p="([^"]+)"/g),
    トグル: all(html, /<button class="tg" id="([^"]+)"/g),
    要約: count(html, /class="take"/g),
  };
};
scenes['chapters/章の HTML 出典'] = () => {
  const html = chaptersHtml();
  const used = all(html, /<a class="rf" href="#ref-(\d+)">/g).map(Number);
  return {
    参照: used,
    /* 一覧はページが Panel と Refs で描く（番号は並び順） */
    一覧: REFS.map((_, i) => String(i + 1)),
    出典の題: REFS.map(([f]) => f),
    書誌: str(REFS.map(([, s]) => s).join('\n')),
    欠けた参照: used.filter((n) => n > REFS.length),
    ナビ: str(html.slice(html.indexOf('<nav class="qnav"'), html.indexOf('</nav>') + 6)),
    ナビの項目: all(html, /<li><a href="#(q\d+)" data-q/g),
  };
};
scenes['chapters/章の HTML 仕上げ'] = () => {
  const html = chaptersHtml();
  return {
    /* 仕上げで見出しの題を span で包み、括弧は伸ばさず、式の間の空きで式を分ける */
    題の包み: count(html, /<span class="qn">問い \d+<\/span><span>/g),
    残った空き: count(html, /<mspace width="(1\.2em|1\.4em|1em)"\/>/g),
    伸びる括弧: count(html, /<mo>[()[\]|]<\/mo>/g),
  };
};

export default scenes;
