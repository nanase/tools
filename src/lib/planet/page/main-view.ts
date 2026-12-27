/**
 * 望遠の図（#pview・#pc）: 拡大と移動、惑星を描く位置、衛星の影の名前、全画面
 */
import { $, esc } from '../../ui/dom';
import { initFullscreen } from '../../ui/fullscreen';
import { PanZoom } from '../../ui/zoom';
import type { PlanetModel, PlanetState } from '../ephem';
import type { PlanetRenderer, PlanetU } from '../render';
import { facing, type Orient, screenOf, shadowPoint } from '../view';
import { txt } from './format';
import { labelUp, labelWidth, labelX } from './label';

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

/** 惑星に落ちた衛星の影の名前 */
export function shadowLabels(
  M: PlanetModel,
  st: PlanetState,
  mode: Orient,
  L: Lay,
  moons: readonly { name: string; r: number }[],
): string[] {
  const h: string[] = [];
  moons.forEach((m, k) => {
    const p = shadowPoint(M, st, k);
    if (!p || !facing(st, p)) return;
    const [sx, sy] = screenOf(M, st, mode, p);
    const px = L.cx + sx * L.rad,
      py = L.cy - sy * L.rad;
    if (px < 0 || px > L.W || py < 0 || py > L.H) return;
    const name = `${m.name}の影`,
      lx = labelX(px, labelWidth(name), L.W),
      r = (m.r / M.re) * L.rad,
      up = labelUp(false, py, r, false, L.H);
    h.push(
      `<span class="pn-sl pn-sh${up ? ' pn-up' : ''}" style="left:${lx.toFixed(1)}px;top:${(up ? py - r - 4 : py + r + 4).toFixed(1)}px">${esc(name)}</span>`,
    );
  });
  return h;
}

/** 全画面: 惑星の図を画面いっぱいに。時刻と表示の操作は右上に浮かべる */
export function initPlanetFullscreen(): void {
  initFullscreen({
    root: $('#pview'),
    btn: $<HTMLButtonElement>('#v-fs'),
    pop: () => [$('#p-or'), $('#play'), $('.pn-clock'), $('#band'), $('#keys'), $('.pn-tstep'), $('#g-view')],
  });
}
