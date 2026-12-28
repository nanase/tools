/**
 * 望遠の図（#pview・#pc）: 拡大と移動、惑星を描く位置、衛星の影の名前、全画面
 */
import { $, esc } from '../../ui/dom';
import { initFullscreen } from '../../ui/fullscreen';
import { PanZoom } from '../../ui/zoom';
import type { PlanetModel, PlanetState } from '../ephem';
import type { PlanetRenderer, PlanetU } from '../render';
import { edgeDir, facing, type Orient, screenOf, shadowPoint } from '../view';
import { dms, txt } from './format';
import { type LabelBoard, type LabelSpot, labelHeight, labelUp, labelWidth, labelX, sideWidth } from './label';

/** 窓の大きさと、惑星の中心と赤道半径 [px] */
export interface Lay {
  W: number;
  H: number;
  rad: number;
  cx: number;
  cy: number;
}

export class MainView {
  readonly view = $('#pview');
  readonly canvas = $<HTMLCanvasElement>('#pc');
  readonly pz: PanZoom;

  /** baseRad は拡大していないときの赤道半径 [px] */
  constructor(
    private readonly baseRad: (W: number, H: number) => number,
    later: () => void,
  ) {
    const pz = new PanZoom(this.canvas, {
      min: 0.4,
      max: 12,
      onChange: () => {
        $('#vreset').hidden = !pz.moved;
        txt('#vzoom', `×${pz.z.toFixed(pz.z < 2 ? 2 : 1)}`);
        later();
      },
    });
    this.pz = pz;
    $('#vin').addEventListener('click', () => pz.zoomCenter(1.5));
    $('#vout').addEventListener('click', () => pz.zoomCenter(1 / 1.5));
    $('#vreset').addEventListener('click', () => pz.reset());
  }

  layout(): Lay {
    const W = this.view.clientWidth,
      H = this.view.clientHeight;
    const pz = this.pz;
    return { W, H, rad: this.baseRad(W, H) * pz.z, cx: W / 2 + pz.x, cy: H / 2 + pz.y };
  }

  /** 窓いっぱいに惑星を描く。dpr は canvas の画素と CSS の px の比 */
  paint(r: PlanetRenderer, L: Lay, dpr: number, u: PlanetU): void {
    r.clear();
    r.draw(u, {
      x: 0,
      y: 0,
      w: this.canvas.width,
      h: this.canvas.height,
      cx: L.cx * dpr,
      cy: (L.H - L.cy) * dpr,
      rad: L.rad * dpr,
    });
  }
}

/** 衛星や影の名前 1 つ */
export interface NameTag extends Pick<LabelSpot, 'above' | 'below' | 'shift' | 'fixed'> {
  name: string;
  /** 名前の下の注記 */
  note?: string;
  /** 丸の中心の横の位置 [px] */
  px: number;
  /** 上に出したいか */
  up?: boolean;
  /** .pn-sl に足すクラス */
  cls?: string;
}

/** 図に重ねる名前。ほかの名前と重ならない所に置き、置く所がなければ空の文字列を返す。W は図の幅 [px] */
export function nameTag(board: LabelBoard, W: number, t: NameTag): string {
  const { name, note = '', px, up = false, cls = '', ...spot } = t;
  const w = labelWidth(name, note);
  const x = labelX(px, w, W);
  const at = board.put({ ...spot, key: name, x, w, h: labelHeight(!!note), up });
  if (!at) return '';
  return `<span class="pn-sl${cls}${at.up ? ' pn-up' : ''}" style="left:${x.toFixed(1)}px;top:${at.y.toFixed(1)}px">${esc(name)}${note ? `<small>${note}</small>` : ''}</span>`;
}

/** 窓の外の衛星。px・py は窓の中の座標、sep は惑星からの離れ [″]、r は半径 [km] */
export interface Outside {
  name: string;
  px: number;
  py: number;
  sep: number;
  r: number;
}

/** 窓の外の衛星の名前と離れの値。左右の端に置き、ほかの名前と重なるなら上下にずらす。入りきらなければ大きい衛星を残す */
export function sideTags(board: LabelBoard, L: Lay, moons: readonly Outside[]): string[] {
  const lo = 44,
    hi = L.H - 72;
  const list = moons.map((m) => ({ ...m, ...edgeDir(m.px, m.py, L.W) }));
  return [true, false].flatMap((left) => {
    const side = list.filter((m) => m.left === left);
    const spots = side.map((m) => ({
      key: m.name,
      w: sideWidth(m.name, dms(m.sep)),
      base: Math.max(lo, Math.min(hi, m.py - 10)),
      rank: -m.r,
    }));
    return board.putSides(spots, left, L.W, lo, hi).map((top, i) => {
      if (top === null) return '';
      const { name, arrow, sep } = side[i];
      return `<span class="pn-edge ${left ? 'pn-l' : 'pn-r'}" style="top:${top.toFixed(0)}px">${left ? `${arrow} ` : ''}${esc(name)}${left ? '' : ` ${arrow}`}<br>${dms(sep)}</span>`;
    });
  });
}

/** 大きい順の番号。映像では大きい衛星の名前から置き、重なるときは小さい衛星の名前が動く */
export const bySize = (moons: readonly { r: number }[]): number[] =>
  moons.map((_, k) => k).sort((a, b) => moons[b].r - moons[a].r);

/** 惑星に落ちた衛星の影の名前 */
export function shadowLabels(
  M: PlanetModel,
  st: PlanetState,
  mode: Orient,
  L: Lay,
  moons: readonly { name: string; r: number }[],
  board: LabelBoard,
): string[] {
  return bySize(moons).map((k) => {
    const m = moons[k];
    const p = shadowPoint(M, st, k);
    if (!p || !facing(st, p)) return '';
    const [sx, sy] = screenOf(M, st, mode, p);
    const px = L.cx + sx * L.rad,
      py = L.cy - sy * L.rad;
    if (px < 0 || px > L.W || py < 0 || py > L.H) return '';
    const r = (m.r / M.re) * L.rad;
    const up = labelUp(false, py, r, false, L.H);
    /* 影は小さく見つけにくいので、名前は 1 段より離さない */
    const shift = 16;
    return nameTag(board, L.W, {
      name: `${m.name}の影`,
      px,
      above: py - r - 4,
      below: py + r + 4,
      up,
      shift,
      cls: ' pn-sh',
    });
  });
}

/** 全画面: 惑星の図を画面いっぱいに。時刻と表示の操作は右上に浮かべる */
export function initPlanetFullscreen(): void {
  initFullscreen({
    root: $('#pview'),
    btn: $<HTMLButtonElement>('#v-fs'),
    pop: () => [$('#p-or'), $('#play'), $('.pn-clock'), $('#band'), $('#keys'), $('.pn-tstep'), $('#g-view')],
  });
}
