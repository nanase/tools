/**
 * 回路図の SVG と電流の通り道。.astro（ビルド時）とブラウザの両方で使う。
 * 配線と極板は data-n（電圧の名前）で色を、部品の地は両端の電圧のグラデーションで塗る（client.ts）。
 * 中央の水晶の立体は、下に重ねたキャンバスに cutaway.ts が描く。水晶までの線の形は水晶ごとに違うので、client.ts が入れる。
 * 測定点のラベル（data-pr）には小さな波形を描き、押すと波形のパネルの CH に割り当てる
 */
import { type Pt, schematicParts } from '@lib/circuit/parts';
import type { Probe } from './model';

export type { Pt };
/** 電流の通り道の 1 本。i は各点の電流からこの道の電流（点の並びの向きを正）を出す */
export interface Run {
  pts: readonly Pt[];
  i: (p: Probe) => number;
  /** 水晶の中を通る道。立体の手前と奥を見分けて粒を出す */
  thru?: true;
}

/** 波形の測定点 */
export const PROBES = ['xin', 'xout', 'xr', 'out', 'ix'] as const;
export type ProbeId = (typeof PROBES)[number];
export const PROBE_NAME: Record<ProbeId, string> = {
  xin: 'XIN',
  xout: 'XOUT',
  xr: '水晶の右端',
  out: '出力',
  ix: '水晶の電流',
};
/** 水晶の足をつなぐ線の高さ */
export const YB = 286;
/** ラベルの左上 */
const BADGE: Record<ProbeId, Pt> = {
  xin: [22, 180],
  xout: [350, 50],
  xr: [366, 236],
  out: [440, 50],
  ix: [266, 131],
};
/** ラベルから測定点への引き出し線。ix は震える板を指すので、水晶ごとに client.ts が入れる */
const LEAD: Record<ProbeId, string> = {
  xin: 'M80 192H107',
  xout: 'M366 74L344 97',
  xr: `M372 260L343 ${YB - 2}`,
  out: 'M470 74L470 96',
  ix: '',
};
export const BADGE_W = 58;
const BADGE_H = 24;

const { wire, resH, resV, cap, jn, sub, lbl } = schematicParts({ cls: 'xo', gid: 'xog', jr: 2.8, vy: 16 });
const inv = (x: number, y: number, h: number) =>
  `<path class="xo-inv" d="M${x} ${y - h / 2}V${y + h / 2}L${x + h} ${y}Z"/><circle class="xo-inv" cx="${x + h + 5}" cy="${y}" r="4.5"/>`;

/** 回路図（測定点のラベルを含む） */
export function drawSchematic(): string {
  /* 配線 */
  let s = wire('xin', 'M110 40H186M110 40V316M110 100H200');
  s += wire('xout', 'M254 40H340V130M255 100H384');
  s += wire('out', 'M429 100H466');
  s += wire('xr', 'M340 180V316');
  s += wire('gnd', 'M110 324V384H340V324M225 384V390');
  /* 部品 */
  s += resH('rf', 186, 254, 40, 'xin', 'xout');
  s += resV('rd', 340, 130, 180, 'xout', 'xr');
  s += cap('c1', 110, 316, 'xin', 'gnd');
  s += cap('c2', 340, 316, 'xr', 'gnd');
  s += inv(200, 100, 46) + inv(384, 100, 36);
  /* 水晶までの線と足。形は水晶ごとに client.ts が入れる */
  s += '<path class="xo-w xo-foot" data-n="xin" id="xo-wl"/><path class="xo-w xo-foot" data-n="xr" id="xo-wr"/>';
  s += `<path class="xo-ln" d="M219 390H231M221.5 394H228.5M224 398H226"/>`;
  s += jn([110, 100], [110, YB], [340, 100], [340, YB], [225, 384]);
  s += '<circle class="xo-term" cx="470" cy="100" r="4"/>';
  /* 記号と値 */
  s += `<text class="s-l" x="214" y="27" text-anchor="end">R${sub('f')}</text><text class="s-v" id="s-rf" x="222" y="27"></text>`;
  s += lbl(352, 150, `R${sub('d')}`, 's-rd', 'start');
  s += lbl(94, 316, `C${sub('1')}`, 's-c1');
  s += lbl(356, 316, `C${sub('2')}`, 's-c2', 'start');
  s +=
    '<text class="s-t" x="224" y="72" text-anchor="middle">U1</text><text class="s-t" x="402" y="128" text-anchor="middle">U2</text>';
  s += '<text class="s-t" x="470" y="124" text-anchor="middle">出力</text>';
  s +=
    '<text class="s-t" x="104" y="94" text-anchor="end">XIN</text><text class="s-t" x="300" y="94" text-anchor="middle">XOUT</text>';
  /* 水晶の等価回路。点線で水晶とつなぐ */
  s += `<g class="xo-eq" transform="translate(0 56)"><path class="xo-dash" id="xo-eql"/><rect class="xo-eqb" x="150" y="248" width="150" height="66" rx="4"/>
<text class="s-n" x="156" y="260">等価回路</text>
<path class="xo-ln" d="M156 272H166M196 272H210M244 272H257M263 272H294V302H249M243 302H156V272M150 287H156M294 287H300"/>
<rect class="xo-ln" x="166" y="267" width="30" height="10"/>
<path class="xo-ln" d="M210 272a4.25 4.25 0 0 1 8.5 0a4.25 4.25 0 0 1 8.5 0a4.25 4.25 0 0 1 8.5 0a4.25 4.25 0 0 1 8.5 0"/>
<path class="xo-ln xo-bw" d="M257 265V279M263 265V279M243 295V309M249 295V309"/>
<circle class="xo-term" cx="150" cy="287" r="2.4"/><circle class="xo-term" cx="300" cy="287" r="2.4"/>
<text class="s-n xo-rm" x="160" y="290">R<tspan font-size="7" dy="2">m</tspan><tspan id="s-rm" dx="5" dy="-2"></tspan></text>
<text class="s-n" x="227" y="290" text-anchor="middle">L<tspan font-size="7" dy="2">m</tspan></text>
<text class="s-n" x="260" y="290" text-anchor="middle">C<tspan font-size="7" dy="2">m</tspan></text>
<text class="s-n" x="255" y="311">C<tspan font-size="7" dy="2">0</tspan></text></g>`;
  s += '<text class="s-v" x="120" y="143" text-anchor="start" id="s-xt"></text>';
  /* 測定点のラベル */
  for (const k of PROBES) {
    const [x, y] = BADGE[k];
    s += `<path class="xo-lead" data-lead="${k}" d="${LEAD[k]}"/><g class="xo-pr" data-pr="${k}" transform="translate(${x} ${y})" tabindex="0" role="button" aria-label="${PROBE_NAME[k]} の波形を見る">
<rect class="xo-prb" width="${BADGE_W}" height="${BADGE_H}" rx="5"/><circle class="xo-prn" cx="11" cy="12" r="8"/><text class="xo-prt" x="11" y="12">${PROBES.indexOf(k) + 1}</text><path class="xo-spk" d=""/></g>`;
  }
  s += '<circle class="xo-tip" r="2.4"/>';
  return s;
}

/** 電流の通り道。水晶の中は path（右の足の先 → 左の足の先）を通る */
export const runsOf = (path: readonly Pt[]): Run[] => [
  {
    pts: [
      [256, 100],
      [340, 100],
    ],
    i: (p) => p.irf + p.ird,
  },
  {
    pts: [
      [340, 100],
      [340, 40],
      [110, 40],
      [110, YB],
    ],
    i: (p) => p.irf,
  },
  {
    pts: [
      [340, 100],
      [340, YB],
    ],
    i: (p) => p.ird,
  },
  { pts: [[340, YB], ...path, [110, YB]], i: (p) => p.ix, thru: true },
  {
    pts: [
      [110, YB],
      [110, 384],
      [225, 384],
    ],
    i: (p) => p.ic1,
  },
  {
    pts: [
      [340, YB],
      [340, 384],
      [225, 384],
    ],
    i: (p) => p.ic2,
  },
];
