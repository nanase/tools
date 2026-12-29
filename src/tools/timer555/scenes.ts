/** 555 の応用回路 9 種の立体: 部品をどこに置き、どうつなぐか。配置は平面の回路図（schematic.ts）に合わせ、電流の通り道もそこから取る */

import { ICZ } from '@lib/circuit/board/parts';
import { type Label, Scene } from '@lib/circuit/board/scene';
import type { Branch } from '@lib/circuit/board/segments';
import type { Frame } from '@lib/circuit/board/view';
import type { Pt } from '@lib/circuit/parts';
import { clamp } from '@lib/num/clamp';
import type { CirId, Vals } from './circuits';
import { drawCircuit } from './schematic';

/** 図に入れる範囲。hw は図の縦横比に合わせて変わる（lib/circuit/board/view.ts の aspect）。基板は、横に長い図でも最初の視点で全体を埋める大きさにする */
export const FRAME: Frame = {
  cx: 205.5,
  cy: 138,
  hw: 199.5,
  hh: 150,
  fit: [-6, 0, 392, 288],
  board: [-150, -20, 547, 306],
};

/* ---------- 電源・555・CV・出力の LED ---------- */
function common(b: Scene, o: { cv?: boolean; out?: boolean; pin2?: Pt } = {}): Scene {
  b.wire('src', 'M18 24H30')
    .wire('gnd', 'M210 232V272M100 272H344')
    .term(18, 24)
    .t('s-t', 18, 10, 'VCC', 'middle')
    .t('s-v', 18, 47, '', 'middle', 's-vcc')
    .t('act', 49, 45, '電源', 'middle')
    .knife('pw', 31, 52, 24, '電源')
    .gnd(210, 272)
    .jn([210, 272])
    .chip(180, 90, 280, 232, [
      [180, 116, 'l'],
      [180, 156, 'l'],
      [180, 196, 'l'],
      [280, 156, 'r'],
      [210, 90, 't'],
      [254, 90, 't'],
      [210, 232, 'b'],
      [254, 232, 'b'],
    ]);
  const n = (x: number, y: number, s: string, an: Label['an'] = 'start') => b.t('s-n', x, y, s, an),
    p = (x: number, y: number, s: string, an: Label['an'] = 'start') => b.t('ic', x, y, s, an, '', ICZ);
  n(168, 109, '7', 'end');
  n(168, 149, '6', 'end');
  n(...(o.pin2 ?? ([168, 189] as Pt)), '2', 'end');
  n(293, 149, '3');
  n(217, 74, '8');
  n(247, 79, '4', 'end');
  n(217, 250, '1');
  n(262, 243, '5');
  p(186, 120, 'DIS');
  p(186, 160, 'THR');
  p(186, 200, 'TRIG');
  p(274, 160, 'OUT', 'end');
  p(210, 106, 'VCC', 'middle');
  p(254, 106, 'RST', 'middle');
  p(210, 226, 'GND', 'middle');
  p(254, 226, 'CV', 'middle');
  b.t('ic5', 230, 166, '555', 'middle', '', ICZ);
  if (o.cv !== false)
    b.cap(254, 249, 'cv', 'gnd', 10e-9, true)
      .wire('cv', 'M254 232V250')
      .wire('gnd', 'M254 256V272')
      .jn([254, 272])
      .t('s-n', 268, 258, '10 nF');
  if (o.out !== false)
    b.wire('out', 'M280 156H344V166')
      .wire('la', 'M344 196V214')
      .wire('gnd', 'M344 220V272')
      .res(344, 166, 196, 'out', 'la', 1e3)
      .led('led', 344, 218, 'la', 'gnd')
      .t('s-n', 357, 184, '1 kΩ')
      .t('s-t', 361, 223, 'LED');
  return b;
}

/* ---------- 標準の左側（R1・R2・C1） ---------- */
function std(b: Scene, v: Vals, diodeOn = false): Scene {
  b.wire('dis', `M100 80V126M100 116H180${diodeOn ? 'M130 116V146' : ''}`)
    .wire('c', `M100 166V208M100 176H158M158 156V196M158 156H180M158 196H180${diodeOn ? 'M130 146V176' : ''}`)
    .wire('gnd', 'M100 213V272')
    .res(100, 40, 80, 'rail', 'dis', v.r1)
    .res(100, 126, 166, 'dis', 'c', v.r2)
    .cap(100, 206, 'c', 'gnd', v.c1);
  if (diodeOn) b.diode(130, 146, 'down').t('s-l', 140, 150, 'D').jn([130, 116], [130, 176]);
  return b
    .jn([100, 116], [100, 176], [158, 176])
    .lbl(86, 58, 'R', '1', 's-r1')
    .of(100, 60)
    .lbl(86, 142, 'R', '2', 's-r2')
    .of(100, 146)
    .lbl(82, 206, 'C', '1', 's-c1');
}
const RAIL = 'M54 24H254V90M210 24V90M100 24V40',
  POT = '可変抵抗のつまみ';

/* ---------- 電流の通り道 ---------- */
/** 回路図の通り道の点を、基板の上で場所の違う部品に合わせて置き換える */
const remap = (bs: Branch[], f: (p: Pt, k: string) => Pt[]): Branch[] =>
  bs.map((b) => ({ ...b, p: b.p.map((l) => l.flatMap((p) => f(p, b.k))) }));
/** 同じ線を行って戻る所を縮める */
function fold(l: Pt[]): Pt[] {
  const o: Pt[] = [];
  for (const p of l) {
    const a = o.at(-1),
      z = o.at(-2);
    if (a && a[0] === p[0] && a[1] === p[1]) continue;
    if (z && a && z[0] === p[0] && z[1] === p[1]) {
      o.pop();
      continue;
    }
    o.push(p);
  }
  return o;
}

/** 回路の立体。keep なら形を作らず、文字・つまみ・電流の通り道だけを求める */
export function sceneOf(id: CirId, v: Vals, keep = false): Scene {
  const flow = drawCircuit(id, v).branches,
    b = new Scene(FRAME, keep);
  switch (id) {
    case 'astable':
    case 'diode':
      std(b.wire('rail', RAIL).jn([100, 24], [210, 24]), v, id === 'diode');
      return common(b).flow(flow);
    case 'alt':
      std(b.wire('rail', 'M54 24H344V34M254 24V90M210 24V90M100 24V40').jn([100, 24], [210, 24], [254, 24]), v);
      return common(b, { out: false })
        .wire('a1', 'M344 64V96')
        .wire('out', 'M344 104V196M280 156H344')
        .wire('b2', 'M344 204V222')
        .wire('gnd', 'M344 252V272')
        .res(344, 34, 64, 'rail', 'a1', 1e3)
        .led('led1', 344, 100, 'a1', 'out')
        .led('led2', 344, 200, 'out', 'b2')
        .res(344, 222, 252, 'b2', 'gnd', 1e3)
        .jn([344, 156])
        .t('s-n', 357, 53, '1 kΩ')
        .t('s-t', 361, 104, 'LED1')
        .t('s-t', 361, 204, 'LED2')
        .t('s-n', 357, 241, '1 kΩ')
        .flow(flow);
    case 'pwm': {
      const xw = 80 + (60 * v.pos) / 100,
        w = Math.round(xw * 10) / 10,
        /* つまみの位置から、レールを通って DIS の線へ。充電（ch）だけは逆向きに通る */
        brush: Pt[] = [
          [w, 130],
          [100, 130],
          [100, 116],
        ];
      b.wire('rail', RAIL)
        .jn([100, 24], [210, 24])
        .wire('dis', 'M100 80V130M100 116H180')
        .wire('pl', 'M80 150H60V172')
        .wire('pr', 'M140 150H154V172')
        .wire('c', 'M60 172V212H170M154 172V212M170 156V212M170 156H180M170 196H180M100 212V232')
        .wire('gnd', 'M100 239V272')
        .res(100, 40, 80, 'rail', 'dis', v.r1)
        .slide('h', 150, 130, 80, 140, xw, 100, 'pl', 'pr', POT)
        .diode(60, 182, 'down')
        .diode(154, 182, 'up')
        .cap(100, 232, 'c', 'gnd', v.c1)
        .jn([100, 116], [100, 212], [154, 212], [170, 196])
        .t('s-n', 49, 186, 'D1', 'end')
        .t('s-n', 146, 204, 'D2', 'end')
        .lbl(70, 116, 'VR', '', 's-r2')
        .lbl(86, 58, 'R', '1', 's-r1')
        .of(100, 60)
        .lbl(82, 236, 'C', '1', 's-c1');
      /* D2 の値に見えないよう、2 番の番号は足の下に置く */
      return common(b, { pin2: [179, 213] }).flow(
        remap(flow, ([x, y], k) =>
          y === 116 && x === w
            ? k === 'ch'
              ? [...brush].reverse()
              : brush
            : x === 148
              ? [[154, y === 206 ? 212 : y]]
              : y === 206
                ? [[x, 212]]
                : y === 214
                  ? [[x, 232]]
                  : y === 222
                    ? [[x, 240]]
                    : [[x, y]],
        ).map((br) => ({ ...br, p: br.p.map(fold) })),
      );
    }
    case 'vco':
      std(b.wire('rail', RAIL).jn([100, 24], [210, 24]), v)
        .vcc(306, 227)
        .wire('rail', 'M306 236V242')
        .wire('gnd', 'M306 266V272')
        .wire('cv', 'M254 232V263H292')
        .slide('v', 306, 292, 242, 266, 266 - 24 * clamp(v.cv / v.vcc, 0, 1), 263, 'rail', 'gnd', POT)
        .t('s-v', 306, 288, '', 'middle', 's-cv')
        .jn([306, 272]);
      return common(b, { cv: false }).flow(remap(flow, ([x, y]) => (x === 306 && y === 234 ? [[306, 227]] : [[x, y]])));
    case 'dark':
      std(b.wire('rail', 'M54 24H254V30M210 24V90M100 24V40').jn([100, 24], [210, 24]), v)
        .wire('rst', 'M254 60V90M254 70H304V92')
        .wire('gnd', 'M304 112V130')
        .res(254, 30, 60, 'rail', 'rst', 47e3)
        .photo(304, 100)
        .rays(304, 100)
        .gnd(304, 126)
        .jn([254, 70])
        .t('s-n', 266, 49, '47 kΩ')
        .t('s-t', 326, 120, 'CdS', 'start', '', 0, '', 's-lux');
      return common(b).flow(
        remap(flow, ([x, y]) => (x === 300 ? [[304, y === 74 ? 70 : 134]] : y === 74 ? [[x, 70]] : [[x, y]])),
      );
    case 'mono':
      b.wire('rail', RAIL)
        .jn([100, 24], [210, 24])
        .wire('c', 'M100 80V208M100 116H180M158 116V156H180')
        .wire('gnd', 'M100 213V272M134 235V272')
        .wire('trig', 'M134 180V208M134 196H180')
        .res(100, 40, 80, 'rail', 'c', v.r1)
        .cap(100, 206, 'c', 'gnd', v.c1)
        .vcc(134, 134)
        .res(134, 144, 180, 'rail', 'trig', 10e3)
        .btn('trig', 134, 221, '押す')
        .jn([100, 116], [158, 116], [134, 196], [134, 272])
        .lbl(86, 58, 'R', '1', 's-r1')
        .of(100, 60)
        .lbl(82, 206, 'C', '1', 's-c1')
        .t('s-n', 146, 173, '10 kΩ')
        .of(134, 162);
      return common(b).flow(remap(flow, ([x, y]) => [[x === 140 ? 134 : x, y]]));
    case 'bistable':
      b.wire('rail', 'M54 24H300V34M210 24V90M100 24V40')
        .jn([100, 24], [210, 24])
        .wire('trig', 'M100 80V208M100 196H180')
        .wire('gnd', 'M100 235V272M336 120V136M180 156H150V164')
        .wire('rst', 'M300 64V74H254V90M300 74H336V92')
        .res(100, 40, 80, 'rail', 'trig', 10e3)
        .res(300, 34, 64, 'rail', 'rst', 10e3)
        .btn('trig', 100, 221, 'ON')
        .btn('rst', 336, 106, 'OFF')
        .gnd(336, 130)
        .gnd(150, 162)
        .jn([100, 196], [300, 74])
        .t('s-n', 86, 64, '10 kΩ', 'end')
        .t('s-n', 312, 53, '10 kΩ');
      return common(b).flow(remap(flow, ([x, y]) => (x === 336 && y === 128 ? [[336, 138]] : [[x, y]])));
    case 'schmitt': {
      const yw = 226 - 172 * clamp(v.vin / v.vcc, 0, 1);
      b.wire('rail', 'M54 24H254V90M210 24V90M100 24V54')
        .jn([100, 24], [210, 24])
        .wire('gnd', 'M100 226V272')
        .wire('in', 'M118 176H158M158 156V196M158 156H180M158 196H180')
        .slide('v', 100, 118, 54, 226, yw, 176, 'rail', 'gnd', POT)
        .jn([158, 176])
        .lbl(88, 252, 'VR', '', '10 kΩ')
        .t('s-v', 84, yw + 2, '', 'end', 's-vin');
      return common(b).flow(flow);
    }
  }
}
