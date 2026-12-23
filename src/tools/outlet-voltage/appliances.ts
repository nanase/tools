/**
 * 部屋の家電。位置は床の中心。電圧で見た目が変わる所には data-fx（変え方）と data-room（部屋の番号）を付け、
 * live.ts が毎フレーム書き換える
 */
import { f1, f3, type Iso, type Vec3 } from '@lib/gfx/iso';
import type { Appliance, RoomIndex } from './circuit';
import type { Layout } from './layout';

/** 電圧による見た目の変え方。shade は電球のかさ、rod は電熱線、show は動いている間だけ見せる絵、spin は羽根、glow は明かりの広がり、glitch は画面の乱れ、smoke は煙 */
export type Fx = 'shade' | 'rod' | 'show' | 'spin' | 'glow' | 'glitch' | 'smoke';
export const fx = (kind: Fx, i: RoomIndex): string => `data-fx="${kind}" data-room="${i}"`;

/** 幅 w の物の、+X の面の画面の左の端 */
const leftOf = (I: Iso, y: number, w: number): number => y - (I.dir * w) / 2;

/** 過電圧で出る煙。(x, y, z) から上へのぼる */
function smoke(I: Iso, at: Vec3, i: RoomIndex): string {
  const [x, y] = I.pt(...at),
    k = f3(I.s / 52);
  return `<g transform="translate(${f1(x)} ${f1(y)}) scale(${k})"><g class="ov-smoke" ${fx('smoke', i)} opacity="0">${[
    0, 1, 2, 3, 4, 5, 6, 7,
  ]
    .map((j) => `<circle class="ov-puff" style="--j:${j}" cx="${((j * 5) % 9) + 2}" r="10"/>`)
    .join('')}</g></g>`;
}

function lamp(I: Iso, [x, y, z]: Vec3, i: RoomIndex, broken: boolean): string {
  const legs = [
      [-0.24, -0.24],
      [-0.24, 0.19],
      [0.19, -0.24],
      [0.19, 0.19],
    ],
    shade = (c: string) => I.cone(c, x, y, 0.24, 0.14, z + 0.86, z + 1.24);
  return (
    I.top('shf', x - 0.26, y - 0.26, x + 0.34, y + 0.3, z + 0.012) +
    legs.map(([a, b]) => I.box('wd', x + a, y + b, z, x + a + 0.05, y + b + 0.05, z + 0.46)).join('') +
    I.box('wd', x - 0.28, y - 0.28, z + 0.46, x + 0.28, y + 0.28, z + 0.52) +
    I.cone('bl', x, y, 0.11, 0.05, z + 0.52, z + 0.8) +
    I.cyl('po', x, y, 0.02, z + 0.8, z + 0.9) +
    `${shade('sd')}<g ${fx('shade', i)}>${shade('lt')}</g>` +
    /* 焦げたかさ */
    (broken ? `<g opacity=".72">${I.cone('dk', x, y, 0.19, 0.14, z + 1.03, z + 1.24)}</g>` : '') +
    smoke(I, [x, y, z + 1.26], i)
  );
}

/** 電気ストーブの幅と高さ [m] */
export const HEATER = { w: 0.84, h: 0.72, depth: 0.13 };
function heater(I: Iso, [x, y, z]: Vec3, i: RoomIndex): string {
  const { h, depth } = HEATER,
    rods = [0.17, 0.335, 0.5]
      .map((v) => {
        const at = `x=".08" y="${f3(v - 0.03)}" width=".52" height=".06" rx=".03"`;
        return `<rect class="rod" ${at}/><rect class="hot" ${fx('rod', i)} ${at}/>`;
      })
      .join(''),
    guard = Array.from({ length: 9 }, (_, j) => `M${f3(0.09 + j * 0.0625)} .07V.6`).join('');
  return (
    I.top('shf', x - 0.18, y - 0.42, x + 0.26, y + 0.44, z + 0.012) +
    I.box('dk', x - 0.12, y - 0.34, z, x + 0.12, y - 0.24, z + 0.05) +
    I.box('dk', x - 0.12, y + 0.24, z, x + 0.12, y + 0.34, z + 0.05) +
    I.box('mt', x - depth, y - 0.42, z + 0.05, x + depth, y + 0.42, z + h) +
    I.box('dk', x - 0.03, y - 0.14, z + h, x + 0.03, y + 0.14, z + 0.77) +
    `<g transform="${I.mX(x + depth, leftOf(I, y, HEATER.w), z + h)}"><rect class="dk fx" x=".05" y=".06" width=".58" height=".55" rx=".02"/>${rods}` +
    `<path class="ov-ln" stroke="var(--po-t)" stroke-width=".011" d="${guard}M.06 .25H.62M.06 .42H.62"/>` +
    '<circle class="dk fx" cx=".735" cy=".17" r=".055"/><path class="ov-ln" stroke="var(--hd)" stroke-width=".014" d="M.735 .17V.125"/>' +
    '<circle class="b1" cx=".735" cy=".29" r=".02"/><path class="ov-ln" stroke="var(--mt-y)" stroke-width=".016" d="M.69 .42H.78M.69 .47H.78M.69 .52H.78"/></g>'
  );
}

function tv(I: Iso, [x, y, z]: Vec3, i: RoomIndex, broken: boolean): string {
  const stand =
      '<path class="wd fy" d="M.05 .06H.5V.27H.05zM.94 .06H1.39V.27H.94z"/><rect class="ho" x=".54" y=".06" width=".36" height=".21"/><path class="hd" d="M.23 .14H.32V.17H.23zM1.12 .14H1.21V.17H1.12z"/>',
    picture =
      '<rect class="skb" x=".03" y=".03" width="1.18" height=".65"/><circle class="sun" cx=".95" cy=".18" r=".075"/><path class="mta" d="M.03 .5L.34 .22L.6 .46L.8 .3L1.21 .56V.68H.03z"/><path class="hd" d="M.34 .22L.27 .283L.33 .3L.37 .27L.41 .285z"/><path class="mtb" d="M.03 .6Q.5 .48 1.21 .6V.68H.03z"/>';
  /* 乱れた画面の横じまと、壊れた画面のひび */
  const glitch =
      '<path fill="#f4f7f8" d="M.03 .16H1.21V.2H.03zM.03 .41H1.21V.47H.03z"/><path fill="#e0499a" d="M.03 .24H.86V.28H.03z"/><path fill="#35c6c0" d="M.4 .5H1.21V.54H.4z"/>',
    crack =
      '<path class="ov-ln" stroke="#8b979e" stroke-width=".013" d="M.42 .3L.2 .1M.42 .3L.12 .44M.42 .3L.5 .62M.42 .3L.86 .2L1.1 .3M.42 .3L.62 .06M.86 .2L.94 .06"/>';
  return (
    I.top('shf', x - 0.22, y - 0.74, x + 0.28, y + 0.78, z + 0.012) +
    I.box('wd', x - 0.2, y - 0.72, z, x + 0.2, y + 0.72, z + 0.32) +
    `<g transform="${I.mX(x + 0.2, leftOf(I, y, 1.44), z + 0.32)}">${stand}</g>` +
    I.box('dk', x - 0.08, y - 0.2, z + 0.32, x + 0.08, y + 0.2, z + 0.36) +
    I.box('dk', x - 0.03, y - 0.62, z + 0.4, x + 0.03, y + 0.62, z + 1.12) +
    `<g transform="${I.mX(x + 0.03, leftOf(I, y, 1.24), z + 1.12)}"><rect class="ho" x=".03" y=".03" width="1.18" height=".65"/><g ${fx('show', i)}>${picture}</g><g ${fx('glitch', i)} opacity="0">${glitch}</g>${broken ? crack : ''}</g>` +
    smoke(I, [x, y, z + 1.14], i)
  );
}

/** 三相のモータで回す送風機 */
function fan(I: Iso, [x, y, z]: Vec3, i: RoomIndex): string {
  const drum = [0, 1, 2, 3, 4, 5]
      .map(
        (j) =>
          `<g transform="${I.mX(x - 0.13 + j * 0.052, y, z + 0.6)}"><circle class="bl ${j < 5 ? 'fy' : 'ft'}" r=".46"/></g>`,
      )
      .join(''),
    blades = [0, 72, 144, 216, 288]
      .map(
        (r) =>
          `<path class="mt fx" transform="rotate(${r})" d="M-.05-.06C-.16-.2-.12-.36 .02-.37C.14-.36 .13-.2 .05-.06z"/>`,
      )
      .join('');
  return (
    I.top('shf', x - 0.24, y - 0.36, x + 0.3, y + 0.38, z + 0.012) +
    I.box('bl', x - 0.2, y - 0.32, z, x + 0.2, y + 0.32, z + 0.14) +
    drum +
    `<g transform="${I.mX(x + 0.135, y, z + 0.6)}"><circle class="dk fy" r=".4"/><g ${fx('spin', i)}>${blades}</g>` +
    '<g class="ov-ln" stroke="var(--po-t)" stroke-width=".012"><circle r=".3"/><circle r=".19"/><path d="M0-.4V.4M-.4 0H.4M-.28-.28L.28 .28M.28-.28L-.28 .28"/></g><circle class="bl fx" r=".085"/></g>'
  );
}

/** エアコン。壁の高い所に掛ける */
function aircon(I: Iso, y: number, z: number, i: RoomIndex): string {
  const k = I.s / 52,
    wind = [0.2, 0.45, 0.7, 0.95]
      .map((u) => {
        const at = I.on(0.3, leftOf(I, y, 1.2), z + 1.66, u, 0)
          .map(f1)
          .join(' ');
        return `<path class="ov-ln" stroke="var(--wv)" stroke-width="${f1(2.6 * k)}" d="M${at}q${f1(-7 * k)} ${f1(9 * k)} 0 ${f1(17 * k)}t0 ${f1(17 * k)}"/>`;
      })
      .join('');
  return (
    I.box('wh2', 0, y - 0.6, z + 1.72, 0.27, y + 0.6, z + 2.08) +
    `<g transform="${I.mX(0.27, leftOf(I, y, 1.2), z + 2.08)}"><rect class="wh2 fy" x=".04" y=".25" width="1.12" height=".07"/><rect class="ho" x=".9" y=".09" width=".2" height=".09" rx=".015"/><circle class="b4" cx=".96" cy=".135" r=".018"/><circle class="b4" cx="1.03" cy=".135" r=".018"/></g>` +
    `<g ${fx('show', i)}>${wind}</g>`
  );
}

export function applianceArt(L: Layout, a: Appliance, i: RoomIndex, broken: boolean): string {
  const at = L.applianceAt(i);
  if (a === 'aircon') return aircon(L.I, L.airconY, at[2], i);
  return { lamp, heater, tv, fan }[a](L.I, at, i, broken);
}
