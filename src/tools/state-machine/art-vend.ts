/**
 * 自動販売機の絵: 歩道の自動販売機と買う人（2026-11-29 の案 b、ユーザーの判断）。1 m = 52 px。
 * 拡大の丸に投入口の前の手もとを描き、硬貨は手のひらから入れる。機械の正面は +X（左下）を向く
 */
import { f1, f3, isoAt, type Pt, palette, seg } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-vend',
  ID = 'vend-';
const S = 52;
const { cx: CX, cy: CY, pt, dd, top, qX, box, mX } = isoAt(196, 160, S);

const MAT: Record<string, readonly [string, string]> = {
  sw: ['#dfdbd1 #cfcabe #b7b0a2', '#4a4d50 #404346 #34373a'],
  wl: ['#d9dad5 #c4c6c0 #aeb0aa', '#3e4246 #363a3e #2e3135'],
  vm: ['#4f86c6 #3a6fae #2c5689', '#3d6898 #31577f #264465'],
  st: ['#d5dade #b9bfc4 #9aa1a7', '#8d949a #767d83 #62686e'],
  bd: ['#e3ddd0 #d2cab9 #bdb4a1', '#3d4147 #353a3f #2d3136'],
  cb: ['#e4e1da #cfcbc2 #b5b0a5', '#56595c #4a4d50 #3f4245'],
  rb: ['#5f9a6e #4b8259 #3b6847', '#466f51 #3a5e44 #2e4b36'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#1f2a24'],
  jt: ['#cbc6ba', '#3e4144'],
  jw: ['#a9aba5', '#2a2d31'],
  sh: ['#b4ae9f', '#26292c'],
  vmf: ['#eef3f8', '#c9d6e3'],
  win: ['#fbfcf8', '#f4f1dc'],
  shelf: ['#c7ccd0', '#8e959b'],
  can: ['#d9574a', '#c4524a'],
  can2: ['#f6efe0', '#e8dfc9'],
  can3: ['#b8443a', '#9e3f37'],
  pr: ['#2a2e32', '#121416'],
  led: ['#ff9a1f', '#ffb238'],
  bt: ['#d5d9dc', '#7e858a'],
  bton: ['#3fcf8e', '#4fe0a0'],
  rec: ['#2b2f33', '#0e1012'],
  flap: ['#4a5056', '#2a2e32'],
  coin: ['#d3d6d6', '#b9bdbd'],
  coin2: ['#a9adae', '#8d9192'],
  cointx: ['#6d7375', '#55595b'],
  sk: ['#efc6a0', '#c9a283'],
  rd: ['#72777c', '#2f3337'],
  mk: ['#f3f3ed', '#a6abae'],
  door: ['#5e666d', '#2a2e33'],
  pn: ['#3d4552', '#2a3039'],
  s0: ['#d9574a', '#a84a40'],
  hr: ['#3b2b22', '#1d1714'],
  glw: ['#a9c8d7', '#d9b966'],
  sk2: ['#dcae86', '#b08c6f'],
  slv: ['#3f7fc4', '#35679e'],
  slv2: ['#346aa6', '#2c5786'],
};
const FILLS = [
  'rd',
  'mk',
  'door',
  'glw',
  'gr',
  'sh',
  'vmf',
  'win',
  'shelf',
  'can',
  'can2',
  'can3',
  'pr',
  'bt',
  'rec',
  'flap',
  'coin',
  'coin2',
  'sk',
  'sk2',
  'slv',
  'slv2',
];
const CSS = `${palette(P, MAT, ONE)}
${FILLS.map((k) => `${P} .${k}{fill:var(--${k})}`).join('')}
${P} .jt{stroke:var(--jt);stroke-width:.8}${P} .pl{stroke:var(--pn);stroke-width:3;stroke-linecap:round}${P} .pa{stroke:var(--s0);stroke-width:2.4;stroke-linecap:round}${P} .pt{fill:var(--s0)}${P} .phb{fill:var(--hr)}${P} .pk{fill:var(--sk)}${P} .skn{fill:var(--sk);stroke:var(--sk2);stroke-width:.9}${P} .skn *{vector-effect:non-scaling-stroke}${P} .crs{fill:none;stroke:var(--sk2);stroke-width:.8;stroke-linecap:round;vector-effect:non-scaling-stroke}${P} .jw{stroke:var(--jw);stroke-width:.8}
${P} .bt.on{fill:var(--bton)}${P} .ledt{fill:var(--led);font-weight:700;font-family:var(--mono)}${P} .cointx{fill:var(--cointx);font-weight:700;font-family:var(--sans)}
${P} .cedge{fill:none;stroke:var(--coin2);stroke-width:1}
${P} .mgbg{fill:var(--wl-x)}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}
${P} .hit{cursor:pointer}${P} .hit:focus{outline:none}${P} .hit:focus-visible .hl{stroke:var(--focus);stroke-width:2.5}${P} .hit:hover .hl{stroke:var(--ink-3);stroke-width:1.5}
${P} .hit:focus-visible .lev{stroke:var(--focus);stroke-width:.012}`;

/* 機械の寸法 [m]: 奥行き X 0〜0.72、幅 Y 0〜1.0、高さ 1.83。正面は X 0.72 の面 */
const MD = 0.72,
  MW = 1.0,
  MH = 1.83;
/* 正面の上の絵（u: 左から右 [m]、v: 上から下 [m]）。拡大の丸でも同じものを描く */
const canFront = (u: number, v: number, w: number, h: number): string =>
  `<rect class="can" x="${f3(u - w / 2)}" y="${f3(v)}" width="${f3(w)}" height="${f3(h)}" rx="${f3(w * 0.12)}"/><rect class="can2" x="${f3(u - w / 2)}" y="${f3(v + h * 0.38)}" width="${f3(w)}" height="${f3(h * 0.24)}"/><rect class="can3" x="${f3(u - w / 2)}" y="${f3(v)}" width="${f3(w)}" height="${f3(h * 0.07)}"/>`;
/* big: 拡大の丸の中（押せる部品に tabindex を付けるのはこちらだけ） */
function face(big = false): string {
  let s = '';
  /* 見本の窓（同じ缶が 4 本。下に値段と押しボタン） */
  s += '<rect class="win" x="0.06" y="0.12" width="0.88" height="0.52" rx="0.02"/>';
  for (const u of [0.17, 0.39, 0.61, 0.83]) {
    s += canFront(u, 0.22, 0.1, 0.2);
    s += `<rect class="pr" x="${f3(u - 0.08)}" y="0.47" width="0.16" height="0.055" rx="0.008"/><text class="ledt" x="${f3(u)}" y="0.512" text-anchor="middle" font-size="0.04">150</text>`;
    s += `<rect class="bt" data-btn x="${f3(u - 0.05)}" y="0.55" width="0.1" height="0.05" rx="0.012"/>`;
  }
  s += '<rect class="shelf" x="0.06" y="0.42" width="0.88" height="0.03"/>';
  /* 広告の面（同じ缶を大きく） */
  s += '<rect class="vmf" x="0.06" y="0.72" width="0.56" height="0.58" rx="0.02"/>';
  s += `<g transform="rotate(-12 0.34 1.0)">${canFront(0.34, 0.8, 0.2, 0.4)}</g>`;
  /* 操作の列: 金額の表示・硬貨の投入口・返却レバー・おつりの口 */
  s +=
    '<rect class="pr" x="0.67" y="0.74" width="0.26" height="0.085" rx="0.01"/><text class="ledt" data-amt x="0.9" y="0.805" text-anchor="end" font-size="0.065">0</text>';
  s +=
    '<rect class="st ft" x="0.69" y="0.86" width="0.13" height="0.14" rx="0.012"/><rect class="st fy" x="0.727" y="0.919" width="0.056" height="0.022" rx="0.006"/><rect class="rec" x="0.736" y="0.926" width="0.038" height="0.008" rx="0.003"/>';
  s += `<g data-ev="ret" class="hit" ${big ? 'role="button" tabindex="0" aria-label="返却"' : 'aria-hidden="true"'}><rect class="st fy" x="0.84" y="0.86" width="0.08" height="0.14" rx="0.012"/><g data-lev><rect class="st ft lev" x="0.855" y="0.885" width="0.05" height="0.075" rx="0.01"/></g></g>`;
  s +=
    '<rect class="st fy" x="0.69" y="1.06" width="0.22" height="0.15" rx="0.02"/><rect class="rec" x="0.71" y="1.08" width="0.18" height="0.1" rx="0.015"/>';
  for (let i = 0; i < 3; i++)
    s += `<g data-cup="${i}" visibility="hidden"><ellipse class="coin" cx="${f3(0.75 + i * 0.05)}" cy="${f3(1.165 - (i % 2) * 0.012)}" rx="0.026" ry="0.011"/></g>`;
  /* 取り出し口: 上半分はふた。落ちた缶は下に横たわる */
  s +=
    '<rect class="st fy" x="0.08" y="1.4" width="0.84" height="0.33" rx="0.02"/><rect class="rec" x="0.11" y="1.43" width="0.78" height="0.27" rx="0.015"/>';
  s +=
    '<g data-can visibility="hidden"><g data-canm><rect class="can" x="0.36" y="1.6" width="0.24" height="0.085" rx="0.04"/><rect class="can2" x="0.45" y="1.6" width="0.06" height="0.085"/></g></g>';
  s += '<rect class="flap" x="0.11" y="1.43" width="0.78" height="0.15" rx="0.015"/>';
  return s;
}
function machine(): string {
  let s = top('sh', -0.05, -0.05, MD + 0.12, MW + 0.06, 0);
  s += box('vm', 0, 0, 0, MD, MW, MH);
  s += `<g transform="${mX(MD, 0, MH)}">${face()}</g>`;
  s += qX('vm fy', MD, 0, MW, 0, 0.08);
  return s;
}

/* 背景: 機械の後ろの建物の壁、歩道、車道 */
function bg(): string {
  let s = '<rect class="gr" width="480" height="300"/>';
  s += box('bd', -6, -14, 0, -0.3, 14, 9);
  /* 1 階は窓のない壁、2 階に窓が並ぶ */
  s += qX('door', -0.3, -14, 14, 3.0, 3.2);
  for (let y = -13; y < 13; y += 2.6) s += qX('glw', -0.3, y, y + 1.8, 3.6, 5.2);
  /* 歩道・縁石・車道 */
  s += top('sw ft', -0.3, -14, 3.2, 14, 0);
  for (let y = -14; y <= 14; y += 0.6) s += seg('jt', pt(-0.3, y, 0), pt(3.2, y, 0));
  for (let x = 0.3; x <= 3.2; x += 0.6) s += seg('jt', pt(x, -14, 0), pt(x, 14, 0));
  s += top('rd', 3.35, -14, 12, 14, -0.12);
  s += box('cb', 3.2, -14, -0.12, 3.35, 14, 0.02);
  s += top('mk', 3.6, -14, 3.75, 14, -0.11);
  for (let y = -14; y < 14; y += 4) s += top('mk', 6.6, y, 6.75, y + 2.2, -0.11);
  return s;
}
/* 空き缶の回収箱（機械の右。機械より手前なので後で描く） */
const rbox = (): string =>
  `${box('rb', 0.05, 1.12, 0, 0.55, 1.62, 0.95)}<g transform="${mX(0.55, 1.12, 0.95)}"><ellipse class="rec" cx="0.25" cy="0.22" rx="0.08" ry="0.08"/></g>`;

/* 手のひらの上の硬貨（押すと投入口へ飛ぶ）。100 円玉と 50 円玉（穴あき） */
const coinSvg = (r: number | string, val: string, hole: boolean): string => {
  const n = Number(r);
  return (
    `<ellipse class="coin hl" rx="${r}" ry="${f3(n * 0.62)}"/><ellipse class="cedge" rx="${f3(n * 0.86)}" ry="${f3(n * 0.53)}"/>` +
    (hole
      ? `<ellipse class="rec" rx="${f3(n * 0.22)}" ry="${f3(n * 0.14)}"/><text class="cointx" y="${f3(-n * 0.25)}" text-anchor="middle" font-size="${f3(n * 0.5)}" transform="scale(1 .62)">${val}</text>`
      : `<text class="cointx" y="${f3(n * 0.2)}" text-anchor="middle" font-size="${f3(n * 0.62)}" transform="scale(1 .62)">${val}</text>`)
  );
};
/* 右手のひらを上に向けて差し出す。手の座標は cm（x は手首から指先へ、y は親指の側へ）。
   比率は成人の手の計測値の中央値に合わせた: 手の長さ 16.6・手のひらの長さ 9.2・幅 8 cm、指は中指 > 薬指 > 人さし指 > 小指。
   画面へは、面の上で回し（HR°）、上下を 0.6 に縮め（見下ろす角度）、1 cm を HU px にする */
const HU = 5.6,
  HR = 52;
const HP = { x: 0, y: 0 };
const hc = Math.cos((HR * Math.PI) / 180),
  hs = Math.sin((HR * Math.PI) / 180);
const L2S = (x: number, y: number): Pt => [HP.x + (x * hc + y * hs) * HU, HP.y + (-x * hs + y * hc) * 0.6 * HU];
const handTf = (): string =>
  `matrix(${f3(hc * HU)} ${f3(-hs * 0.6 * HU)} ${f3(hs * HU)} ${f3(hc * 0.6 * HU)} ${f1(HP.x)} ${f1(HP.y)})`;
/** 指: [付け根の x, y, 向き°, 見かけの長さ, 太さ]（少し曲げているので長さは 0.92 倍） */
const FING: readonly (readonly [number, number, number, number, number])[] = [
  [8.3, -2.95, -6, 5.4 * 0.92, 1.55],
  [9.1, -1.0, -2, 6.9 * 0.92, 1.75],
  [9.35, 0.85, 1, 7.4 * 0.92, 1.85],
  [9.05, 2.7, 4, 6.6 * 0.92, 1.8],
];
type CoinId = 'c100' | 'c50';
/** 硬貨の位置（手の座標）と半径（実物 100 円 2.26 cm・50 円 2.1 cm を 1.3 倍） */
const HC0: Record<CoinId, readonly [number, number, number]> = {
  c100: [4.6, -0.7, 1.13 * 1.3],
  c50: [7.2, 1.5, 1.05 * 1.3],
};
/** 硬貨の画面の位置と半径 [px]（placeHand で決める） */
const HC: Record<CoinId, [number, number, number]> = { c100: [0, 0, 0], c50: [0, 0, 0] };
/* 中指の先が (fx, fy) に来るように置く */
function placeHand(fx: number, fy: number): void {
  HP.x = 0;
  HP.y = 0;
  const [tx, ty] = L2S(9.3 + 7.4 * 0.92, 0.95);
  HP.x = fx - tx;
  HP.y = fy - ty;
  for (const c of ['c100', 'c50'] as const) {
    const [x, y, r] = HC0[c];
    HC[c] = [...L2S(x, y), r * HU];
  }
}
function hand(): string {
  let s = `<g transform="${handTf()}">`;
  /* 袖（手首から先は丸の外へ） */
  s +=
    '<path class="slv2" d="M-26 -3.6L0.6 -3.6Q1.2 0 0.6 3.6L-26 3.6Z"/><path class="slv" d="M-0.6 -3.9L1.0 -3.9Q1.7 0 1.0 3.9L-0.6 3.9Q0 0 -0.6 -3.9Z"/>';
  s += '<g class="skn">';
  /* 親指（手のひらの根もとの親指側から、40° ほど開いて前へ） */
  s += '<g transform="translate(4.3 3.7) rotate(54)"><rect x="-0.6" y="-1.1" width="5.6" height="2.2" rx="1.1"/></g>';
  /* 4 本の指 */
  for (const [x, y, a, L, w] of FING)
    s += `<g transform="translate(${x} ${y}) rotate(${a})"><rect x="-0.7" y="${f3(-w / 2)}" width="${f3(L + 0.7)}" height="${w}" rx="${f3(w / 2)}"/></g>`;
  /* 手のひら: 小指側（下）のふくらみ、指の付け根の弧、親指の付け根のふくらみ */
  s +=
    '<path d="M1.0 -3.0C2.6 -4.0 5.6 -4.3 8.5 -3.7Q9.3 -3.0 9.6 -2.0Q9.8 -1.0 10.1 -0.1Q10.3 0.9 10.2 1.8Q10.0 2.7 9.8 3.5C9.3 3.9 8.3 4.1 6.6 4.2C5.4 5.0 2.8 5.0 1.0 3.0Q0.5 0 1.0 -3.0Z"/></g>';
  /* しわ（生命線・感情線）と指の付け根の線 */
  s +=
    '<path class="crs" d="M6.4 4.1C4.8 3.0 3.0 2.6 1.6 2.2M8.3 -3.4C7.4 -1.6 7.4 0.6 8.2 2.6M5.8 3.6C5.4 1.4 5.0 -0.8 4.2 -2.4"/>';
  for (const [x, y, a, , w] of FING)
    s += `<g transform="translate(${x} ${y}) rotate(${a})"><line class="crs" x1="0.5" y1="${f3(-w * 0.4)}" x2="0.5" y2="${f3(w * 0.4)}"/></g>`;
  s += '</g>';
  const coins: readonly (readonly [CoinId, string, string, boolean])[] = [
    ['c100', '100 円を入れる', '100', false],
    ['c50', '50 円を入れる', '50', true],
  ];
  for (const [ev, lb, val, hole] of coins) {
    const [x, y, r] = HC[ev];
    s += `<g class="hit" data-ev="${ev}" role="button" tabindex="0" aria-label="${lb}"><g transform="translate(${f1(x)} ${f1(y)})"><circle r="${f1(r + 4)}" fill="transparent"/>${coinSvg(f3(r), val, hole)}</g></g>`;
  }
  return s;
}

/* 拡大の丸: 操作の列（金額・投入口・返却レバー・おつりの口） */
const BC = pt(MD, 0.72, MH - 0.98);
const MG = { cx: 384, cy: 124, r: 88, k: 6.6 };
function mag(): string {
  const { cx, cy, r, k } = MG;
  const dx = BC[0] - cx,
    dy = BC[1] - cy,
    L = Math.hypot(dx, dy);
  let s = `<clipPath id="${ID}mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>`;
  s += `${seg('ld', [cx + (dx / L) * r, cy + (dy / L) * r], [BC[0] - (dx / L) * 13, BC[1] - (dy / L) * 13])}<circle class="mgr" cx="${f1(BC[0])}" cy="${f1(BC[1])}" r="13"/>`;
  s += `<circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/><g clip-path="url(#${ID}mag)"><g transform="translate(${cx} ${cy}) scale(${k}) translate(${f1(-BC[0])} ${f1(-BC[1])})">${box('vm', 0, 0, 0, MD, MW, MH)}<g transform="${mX(MD, 0, MH)}">${face(true)}</g>`;
  s += `</g>${hand()}</g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/>`;
  return s;
}
/** 投入口の位置（画面、拡大の丸の中） */
const SLOT: Pt = (() => {
  const [x, y] = pt(MD, 0.755, MH - 0.93);
  return [MG.cx + (x - BC[0]) * MG.k, MG.cy + (y - BC[1]) * MG.k];
})();
placeHand(SLOT[0] - 22, SLOT[1] + 22);
/* 硬貨は寝かせたまま横の口へ入る。口より奥（−X）に入った部分を隠す範囲 */
const FRONT = (() => {
  const d = [CX / S, CY / S],
    n = [-CY / S, CX / S],
    a: Pt = [SLOT[0] + d[0] * 300, SLOT[1] + d[1] * 300],
    b: Pt = [SLOT[0] - d[0] * 300, SLOT[1] - d[1] * 300];
  return dd([a, b, [b[0] + n[0] * 300, b[1] + n[1] * 300], [a[0] + n[0] * 300, a[1] + n[1] * 300]]);
})();
/** 投入口の向き（画面の上で −X） */
const FD = [-CX / S, CY / S];

/* 買う人（機械の前の歩道） */
const PP = { x: 1.3, y: 0.42 };
const PSC = (S / 22) * 1.1;
function buyer(): string {
  const [px, py] = pt(PP.x, PP.y, 0);
  return `<g transform="translate(${f1(px)} ${f1(py)}) scale(${f3(PSC)})"><line class="pl" x1="-1.3" y1="-15.5" x2="-1.3" y2="-1.5"/><line class="pl" x1="1.3" y1="-15.5" x2="1.3" y2="-1.5"/><line class="pa" x1="-3.6" y1="-28" x2="-4.4" y2="-19"/><path class="pt" d="M-4 -28.6Q-4 -30.2 -2.4 -30.2H2.4Q4 -30.2 4 -28.6V-15H-4Z"/><line class="pa" data-arm x1="3.6" y1="-28" x2="4.4" y2="-19"/><circle class="phb" cy="-33.8" r="3.8"/></g>`;
}
/* 腕をのばす先（投入口・レバー）を人の座標で */
function armTo(X: number, Y: number, Z: number): Pt {
  const [px, py] = pt(PP.x, PP.y, 0),
    [tx, ty] = pt(X, Y, Z);
  return [(tx - px) / PSC, (ty - py) / PSC];
}
const A_SLOT = armTo(MD, 0.755, 0.9),
  A_LEV = armTo(MD, 0.88, 0.9);
const svg = (): string =>
  `${bg()}<g data-mach>${machine()}</g>${rbox()}${buyer()}${mag()}<clipPath id="${ID}front"><path d="${FRONT}"/></clipPath><g data-fly visibility="hidden"><g data-flyc></g></g>`;

/* ---------- 動き ---------- */
const AMT: Record<string, number> = { v0: 0, v1: 50, v2: 100, vo: 150 };
/** 硬貨が投入口へ飛ぶ時間 [s]。入りきったときに金額が変わる */
const FLY = 0.5;
/* 入れてから缶が出るまで・缶が底へ落ちきるまで・おつりが出るまで・受け付けない硬貨が戻るまで・返却してから硬貨が出るまで [s]。
   音もこの時間に合わせて鳴らす */
const CAN_AT = FLY + 0.25,
  CAN_FALL = 0.25,
  CHG_AT = FLY + 0.5,
  BACK_AT = FLY + 0.35,
  RET_AT = 0.3;
/** 場面の動きの値（an.vend に持つ） */
interface VendState {
  T: number;
  /** おつりの口にある硬貨 */
  cup: number[];
  /** 入れた硬貨（返却で戻す） */
  ins: number[];
  /** 飛んでいる硬貨。prev は入りきる前に見せる金額 */
  fly?: { T: number; v: number; prev?: number };
  /** おつりの口の硬貨を、時刻 T に c へ替える */
  cupAdd?: { T: number; c: number[] } | null;
  /** 缶が落ちる時刻 [s] */
  canT?: number | null;
  /** 返却レバーを押した時刻 [s] */
  lev?: number;
  lastAmt?: number;
}
interface Refs {
  arm: SVGLineElement;
  amt: Element[];
  btn: Element[];
  cup: Element[][];
  lev: Element[];
  can: Element[];
  canm: Element[];
  fly: SVGGElement;
  flyc: SVGGElement;
  sig: string;
  fk: string;
  ak?: string;
  x0: number;
  y0: number;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    arm: q<SVGLineElement>(svg, '[data-arm]'),
    amt: qa(svg, '[data-amt]'),
    btn: qa(svg, '[data-btn]'),
    cup: [0, 1, 2].map((i) => qa(svg, `[data-cup="${i}"]`)),
    lev: qa(svg, '[data-lev]'),
    can: qa(svg, '[data-can]'),
    canm: qa(svg, '[data-canm]'),
    fly: q<SVGGElement>(svg, '[data-fly]'),
    flyc: q<SVGGElement>(svg, '[data-flyc]'),
    sig: '',
    fk: '',
    x0: 0,
    y0: 0,
  };
  cache.set(svg, R);
  return R;
}
const st = (k: Kit): VendState => {
  if (!k.an.vend) k.an.vend = { T: 0, cup: [], ins: [] } satisfies VendState;
  return k.an.vend as VendState;
};
const vis = (els: readonly Element[], on: boolean): void => {
  for (const e of els) e.setAttribute('visibility', on ? 'visible' : 'hidden');
};

function frame(svg: SVGSVGElement, s: string, _now: number, k: Kit): void {
  const W = st(k);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  const T = W.T;
  if (W.cupAdd && T >= W.cupAdd.T) {
    W.cup = W.cupAdd.c;
    W.cupAdd = null;
  }
  /* 金額は硬貨が入りきってから変わる */
  const f = W.fly;
  const inFlight = !!f && T - f.T < FLY;
  let amt = AMT[s];
  if (inFlight && f.prev !== undefined) amt = f.prev;
  if (f && f.prev === undefined) f.prev = W.lastAmt ?? 0;
  if (!inFlight) W.lastAmt = AMT[s];
  const lev = W.lev !== undefined && T - W.lev < 0.35;
  const canT = W.canT;
  const canOn = canT != null && T >= canT;
  const sig = `${amt}|${s}|${W.cup.join(',')}|${lev}|${canOn}`;
  if (sig !== R.sig) {
    R.sig = sig;
    for (const e of R.amt) e.textContent = String(amt);
    for (const e of R.btn) e.classList.toggle('on', s === 'vo');
    R.cup.forEach((els, i) => {
      vis(els, i < W.cup.length);
    });
    for (const e of R.lev) e.setAttribute('transform', lev ? 'translate(0 0.03)' : '');
    vis(R.can, canOn);
  }
  /* 腕: 硬貨を入れるあいだは投入口へ、返却のあとはレバーへのばす */
  let tgt: Pt | null = null;
  if (f && T - f.T < FLY + 0.25) tgt = A_SLOT;
  else if (W.lev !== undefined && T - W.lev < 0.6) tgt = A_LEV;
  const ak = tgt ? tgt.join() : '';
  if (R.ak !== ak) {
    R.ak = ak;
    if (tgt) {
      const dx = tgt[0] - 3.6,
        dy = tgt[1] + 28,
        L = Math.hypot(dx, dy),
        r = Math.min(L, 15);
      R.arm.setAttribute('x2', f1(3.6 + (dx / L) * r));
      R.arm.setAttribute('y2', f1(-28 + (dy / L) * r));
    } else {
      R.arm.setAttribute('x2', '4.4');
      R.arm.setAttribute('y2', '-19');
    }
  }
  /* 缶が落ちる（0.25 秒で取り出し口の底へ） */
  if (canOn) {
    const p = Math.min(1, (T - canT) / CAN_FALL);
    const y = -0.12 * (1 - p * p);
    for (const e of R.canm) e.setAttribute('transform', `translate(0 ${f3(y)})`);
  }
  /* 飛ぶ硬貨: 手のひらから拡大の丸の投入口へ。最後は投入口に吸い込まれる */
  if (inFlight) {
    const p = (T - f.T) / FLY;
    const id: CoinId = f.v === 50 ? 'c50' : 'c100';
    const key = `${f.v}:${f.T}`;
    if (R.fk !== key) {
      R.fk = key;
      const [x0, y0, r0] = HC[id];
      R.flyc.innerHTML = coinSvg(r0, String(f.v), f.v === 50);
      R.x0 = x0;
      R.y0 = y0;
    }
    const r0 = HC[id][2],
      re = (f.v === 50 ? 0.0105 : 0.0113) * S * MG.k,
      se = re / r0;
    const E0 = [SLOT[0] + FD[0] * (re + 1.5), SLOT[1] + FD[1] * (re + 1.5)],
      E1 = [SLOT[0] - FD[0] * (re + 1.5), SLOT[1] - FD[1] * (re + 1.5)];
    let x: number, y: number, sc: number;
    if (p < 0.75) {
      const qq = p / 0.75,
        e = qq * qq * (3 - 2 * qq);
      x = R.x0 + (E0[0] - R.x0) * e;
      y = R.y0 + (E0[1] - R.y0) * e - Math.sin(qq * Math.PI) * 14;
      sc = 1 + (se - 1) * e;
      R.fly.removeAttribute('clip-path');
    } else {
      const qq = (p - 0.75) / 0.25;
      x = E0[0] + (E1[0] - E0[0]) * qq;
      y = E0[1] + (E1[1] - E0[1]) * qq;
      sc = se;
      R.fly.setAttribute('clip-path', `url(#${ID}front)`);
    }
    R.flyc.setAttribute('transform', `translate(${f1(x)} ${f1(y)}) scale(${f3(sc)})`);
    vis([R.fly], true);
  } else vis([R.fly], false);
}

export const VEND_ART: Pick<Scene, 'svg' | 'css' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  /* 音は絵の動きに合わせ、入力の時点から at 秒あとに鳴らす */
  event(ev, t, k) {
    const W = st(k);
    const T = W.T;
    if (ev === 'c50' || ev === 'c100') {
      /* 硬貨が投入口に入りきったとき */
      k.sfx.coin(FLY);
      const v = ev === 'c50' ? 50 : 100;
      W.fly = { T, v };
      if (t) {
        /* 新しく入れたら、前のおつりと缶は取ったことにする */
        W.cup = [];
        W.canT = null;
        W.ins.push(v);
        if (t[2] === 'vo') {
          W.canT = T + CAN_AT;
          W.ins = [];
          /* 缶が取り出し口の底に落ちたとき */
          k.sfx.drop(CAN_AT + CAN_FALL);
          if (t[3].change) {
            W.cupAdd = { T: T + CHG_AT, c: [50] };
            k.sfx.coin(CHG_AT);
          }
        }
      } else {
        /* 受け付けない硬貨はおつりの口へ戻る */
        k.sfx.coin(BACK_AT);
        W.cupAdd = { T: T + BACK_AT, c: [...(W.cupAdd && W.cupAdd.T > T ? W.cupAdd.c : W.cup), v].slice(-3) };
      }
    }
    if (ev === 'ret') {
      W.lev = T;
      if (t) {
        /* 戻した硬貨がおつりの口に出たとき。今までの場面と同じく 2 枚ぶん鳴らす */
        k.sfx.coin(RET_AT);
        k.sfx.coin(RET_AT + 0.15);
        const amt = AMT[t[0]];
        let c = W.ins;
        if (c.reduce((a, b) => a + b, 0) !== amt) c = amt === 100 ? [100] : [50];
        W.cupAdd = { T: T + RET_AT, c: [...W.cup, ...c].slice(-3) };
        W.ins = [];
      }
    }
  },
  frame,
};
