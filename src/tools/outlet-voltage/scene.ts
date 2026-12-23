/** 電柱からコンセントまでの図の SVG を組み立てる */
import { f1, type Pt } from '@lib/gfx/iso';
import { type Circuit, ROOMS, type Terminal } from './circuit';
import { text } from './draw';
import { breaker, earthing, room, shell, trunk } from './house';
import { layoutOf } from './layout';
import { coilLens, roomLens, tapLens } from './lens';
import { meterArt, probesArt, spotsArt } from './meter';
import { ground, groundSpot, pole, service } from './outdoors';
import { sceneCss } from './paint';
import { type Flow, Sheet } from './sheet';

export interface Scene {
  svg: string;
  W: number;
  H: number;
  narrow: boolean;
  /** 電流の点の道筋。SVG の .ov-flow と同じ順 */
  flows: readonly Flow[];
  /** 棒を置ける所 */
  spots: ReadonlyMap<Terminal, Pt>;
}
export interface SceneOptions {
  narrow: boolean;
  /** 遮断器が切れるまでの一瞬の電撃を見せるか */
  flash: boolean;
  /** 棒の周りに、引けることを示す破線の輪を付けるか */
  hint: boolean;
}

export function sceneOf(c: Circuit, { narrow, flash, hint }: SceneOptions): Scene {
  const L = layoutOf(c.supply.wires, narrow),
    sh = new Sheet(L, c),
    { W, H } = L;
  ground(sh);
  pole(sh);
  groundSpot(sh);
  shell(sh);
  /* 狭い画面では、上の階が下の階に重なるので、下の階から描く */
  for (const i of narrow ? ROOMS.toReversed() : ROOMS) {
    room(sh, i, flash);
    roomLens(sh, i);
  }
  trunk(sh);
  earthing(sh);
  const cutAt = service(sh);
  breaker(sh);
  tapLens(sh);
  coilLens(sh);
  sh.put('controls', cutButton(sh, cutAt), narrow ? '' : meterArt(sh));
  sh.put('flow', ...sh.flows.map((f) => flowArt(f, narrow)));
  return {
    svg:
      `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="電柱の変圧器から家のコンセントまでの配線"><style>${sceneCss('.ov-scene')}</style>` +
      `<defs>${sh.defs.join('')}</defs>${sh.render()}${spotsArt(sh.spots, W, H, narrow)}${probesArt(narrow, hint)}</svg>`,
    W,
    H,
    narrow,
    flows: sh.flows,
    spots: sh.spots,
  };
}

const flowArt = ({ d, net }: Flow, narrow: boolean): string =>
  `<path class="ov-ln ov-flow" d="${d}" stroke="${net === 'N' ? 'var(--ov-n-edge)' : '#fff'}" stroke-width="${narrow ? 1.4 : 1.8}" stroke-dasharray="${narrow ? '3 10' : '5 14'}"/>`;

/** 引き込み線の中性線を切る・つなぐボタン */
function cutButton({ L: { narrow }, c }: Sheet, [x, y]: Pt): string {
  const cut = c.fault === 'cut',
    by = y + (narrow ? 74 : 62),
    [w, h, hit, r] = narrow ? [15, 10, 20, 5] : [56, 13, 26, 7],
    name = narrow ? (cut ? '直す' : '切る') : cut ? '中性線をつなぐ' : '中性線を切る',
    top = y + (cut ? (narrow ? 13 : 8) : r);
  return (
    `<g class="ov-btn" data-cut role="button" tabindex="0" aria-label="中性線を${cut ? 'つなぐ' : '切る'}"><circle cx="${f1(x)}" cy="${f1(by)}" r="${hit}" fill="transparent"/>` +
    (cut ? '' : `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>`) +
    `<path d="M${f1(x)} ${f1(top)}V${f1(by - h)}" stroke="var(--ink)" stroke-width="1.4" stroke-dasharray="2 2.5"/><rect x="${f1(x - w)}" y="${f1(by - h)}" width="${w * 2}" height="${h * 2}" rx="${h}" fill="var(--ink)" stroke="var(--sw-t)" stroke-width="2"/>` +
    `${text([x, by + (narrow ? 4 : 5)], name, { size: narrow ? 10.5 : 13, bold: true, anchor: 'middle', fill: 'var(--surface)' })}</g>`
  );
}
