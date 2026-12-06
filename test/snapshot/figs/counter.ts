/**
 * FigView（build・paint）は要素を querySelector で引いてクラスを切り替えるだけで、偽の DOM では何も起きないので外した。
 * SVG 文字列を作る figSvg と、波形の d を作る wavePath を固定する
 */
import { figSvg, wavePath } from '../../../src/tools/counter/fig';
import { beforeMidnight, F32, fromDate } from '../../../src/tools/counter/model';
import { roundNums, type Scenes, str } from '../support';

const waves = (g: ReturnType<typeof figSvg>['geo'], t: number) =>
  g.rows.map((r) => (r.band ? 'band' : str(roundNums(wavePath(r.k, t, g, r.yc)))));

const scene = (W: number, sp: number, snd: number[], t: number) => () => {
  const { svg, geo } = figSvg(W, sp, new Set(snd));
  return {
    svg: str(roundNums(svg)),
    geo: { ...geo, rows: geo.rows.length },
    bands: geo.rows.map((r) => r.band),
    waves: waves(geo, t),
  };
};

/** 速さ（先頭の段と帯の段数が変わる）・幅（狭い画面）・鳴らす段・時刻（真夜中の前で桁上げ）を変えて描く */
export default (): Scenes => ({
  'sp1-wide': scene(800, 1, [], fromDate(new Date(2026, 11, 6, 12, 34, 56, 250))),
  'sp1-narrow-sound': scene(400, 1, [8, 10], fromDate(new Date(2026, 11, 6, 3, 4, 5, 500))),
  'sp1-4-top': scene(800, 2 ** -4, [3], 123456),
  'sp256-bands': scene(800, 2 ** 8, [15], 5 * F32 + 77),
  'sp4096-narrow': scene(360, 2 ** 12, [], 3 * F32),
  'slowest-top0': scene(800, 2 ** -15, [0, 1], 12345),
  'before-midnight': scene(800, 2 ** 4, [], beforeMidnight(16)),
});
