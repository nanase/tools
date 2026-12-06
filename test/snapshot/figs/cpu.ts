/**
 * bindFig（update）は svg.querySelectorAll で要素を引いてクラスを切り替えるだけで、偽の DOM では何も起きないので外した。
 * ビルド時に出る SVG 文字列 figSvg を、横の図と縦の図で固定する
 */
import { figSvg, type Kind } from '../../../src/tools/cpu/fig';
import { roundNums, type Scenes, str } from '../support';

export default (): Scenes => {
  const out: Scenes = {};
  for (const k of ['wide', 'narrow'] as Kind[]) out[k] = () => str(roundNums(figSvg(k)));
  return out;
};
