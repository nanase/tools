/** エンジンの図の塗り: 圧力の色と、切り口の斜線 */

import { svgEl } from '@lib/ui/dom';

/** 筒内の圧力の色が最も濃くなる圧力 [kPa] */
const CYL_MAX = 6000;

/**
 * 圧力で塗る形 1 つ。色は style.css の .en-gas が、表示窓の地に --en-k の割合だけ混ぜて作る（大気より高いと CH1、
 * 低いと CH2）。不透明なので、隣と少し重ねても継ぎ目に筋が出ない
 */
export class Paint {
  private last = Number.NaN;
  constructor(readonly el: SVGPathElement) {
    el.setAttribute('class', 'en-gas');
  }
  /** 大気との差 [kPa] を、±range で最も濃くする */
  pressure(kPa: number, range: number): void {
    this.set(kPa < 0, 92 * Math.min(1, Math.abs(kPa) / range));
  }
  /** 筒内の圧力の大気との差 [kPa]。大気より高い側は桁が違うので、range を使わず平方根の目盛りにする */
  cylinder(kPa: number, range: number): void {
    if (kPa <= 0) this.pressure(kPa, range);
    else this.set(false, 10 * Math.min(1, kPa / 20) + 72 * Math.sqrt(Math.min(1, kPa / CYL_MAX)));
  }
  /** 変わったときだけ書く（1 コマに 200 個ほど塗るため） */
  private set(low: boolean, pct: number): void {
    const v = Math.round(pct) * (low ? -1 : 1);
    if (v === this.last) return;
    this.last = v;
    this.el.setAttribute('class', low ? 'en-gas en-lo' : 'en-gas');
    this.el.setAttribute('style', `--en-k:${Math.abs(v)}%`);
  }
}

/** 切り口の斜線の id（鋳物の粗い線と、薄い部品の細かい線） */
export interface Hatch {
  coarse: string;
  fine: string;
}
/** 縮尺 s [px/mm] の図形に使う斜線を defs に足す。線の間隔は、図の上でいつも同じになる */
export function addHatch(defs: Element, id: string, s: number): Hatch {
  const add = (name: string, turn: number, gap: number) => {
    const w = gap / s,
      p = svgEl(
        'pattern',
        { id: name, width: w, height: w, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${turn})` },
        defs,
      );
    svgEl('path', { class: 'en-hatch', d: `M0 0V${w}`, 'stroke-width': 1.4 / s }, p);
    return name;
  };
  return { coarse: add(`${id}-c`, 45, 4.2), fine: add(`${id}-f`, -45, 2.4) };
}
