/** 抵抗カラーコードの表示の部品（HTML・SVG の文字列。DOM に依存しない） */
import { f1 } from '@lib/gfx/iso';
import { COLORS, type ColorKey, cssOf } from '@lib/num/colorcode';
import { fmt, parts } from '@lib/num/format';
import { esc } from '@lib/ui/dom';
import { FH, OUT, VW } from './board';
import {
  type Code,
  devTxt,
  digitsOf,
  type ERow,
  keyOf,
  meaning,
  ohmsOf,
  pct,
  type Role,
  roleLong,
  roleName,
  rolesOf,
  tolOf,
  tolSig,
} from './model';
import { backSvg, bandsSvg, frontSvg, OUTLINE, spots } from './resistor';

export { bandsSvg };

/** 色見本。帯なしは本体の色に破線の枠線 */
export const sw = (k: ColorKey): string =>
  k === 'no'
    ? '<i class="csw no" aria-hidden="true"></i>'
    : `<i class="csw" style="--c:${cssOf(k)}" aria-hidden="true"></i>`;

/** 色を選ぶチップ（色見本・名前・意味）。dis なら押せない理由を title に出す */
export const ccChip = (r: Role, k: ColorKey, on: boolean, dis = ''): string =>
  `<button type="button" class="chip cc" data-k="${k}" aria-pressed="${on}"${dis ? ` disabled title="${esc(dis)}"` : ''} aria-label="${esc(`${COLORS[k].n}、${meaning(r, k, 2)}`)}">${sw(k)}<b>${COLORS[k].n}</b>${esc(meaning(r, k, 1))}</button>`;

/* ---------- 色帯の図 ---------- */
/** 図の高さ。基板の絵の下に、選択ボタンへの引き出し線が続く */
const VH = FH + 24;

/** 図の固定部分（基板・周りの部品・リード線）。抵抗器の本体は #r-bands、引き出し線・選択のマーク・押せる範囲は #r-ov に入れる */
export const figFrame = (): string =>
  `<svg class="rsvg" id="rsvg" viewBox="0 0 ${VW} ${VH}" role="img"><defs>` +
  `<clipPath id="cc-fr"><rect x="${-OUT}" width="${VW + 2 * OUT}" height="${FH}"/></clipPath><clipPath id="cc-body"><path d="${OUTLINE}"/></clipPath></defs>` +
  `<g clip-path="url(#cc-fr)">${backSvg()}<g id="r-bands" clip-path="url(#cc-body)"></g>${frontSvg()}</g><g id="r-ov"></g></svg>`;

/** 図の読み上げ */
export function figLabel(c: Code): string {
  const names = rolesOf(c.n)
    .map((r) => keyOf(c, r))
    .filter((k) => k !== 'no')
    .map((k) => COLORS[k].n);
  return `${c.n === 4 && c.tol === 'no' ? 3 : c.n} 本の色帯の抵抗器: ${names.join('、')}（${fmt(ohmsOf(c), 'Ω', 6)} ${pct(tolOf(c))}）`;
}

/** 帯から下の選択ボタンへの引き出し線、選択中の帯のマーク、帯を押せる範囲 */
export function overlaySvg(c: Code, sel: Role): string {
  const roles = rolesOf(c.n),
    ps = spots(c);
  let lines = '',
    mark = '',
    hits = '';
  ps.forEach(({ up, lo, hit }, i) => {
    const cx = f1((VW * (i + 0.5)) / roles.length),
      x = f1(lo[0]),
      on = roles[i] === sel ? ' on' : '',
      d = `M${x} ${f1(lo[1] + 3)}V${FH}`;
    /* 基板の上では、配線や影と見分けられるよう暗い縁を付ける */
    lines += `<path class="cc-lnh${on}" d="${d}"/><path class="cc-ln${on}" d="${d}"/><path class="r-ln${on}" d="M${x} ${FH}v5L${cx} ${VH - 7}V${VH}"/>`;
    if (on) mark = `<path class="r-mk" d="M${f1(up[0] - 5.5)} ${f1(up[1] - 10)}h11l-5.5 7Z"/>`;
    hits += `<path class="r-hit" data-b="${i}" d="${hit}"/>`;
  });
  return lines + mark + hits;
}

/** 帯ごとの選択ボタン */
export const bandButtons = (c: Code, sel: Role): string =>
  rolesOf(c.n)
    .map((r, i) => {
      const k = keyOf(c, r),
        x = COLORS[k];
      return `<button type="button" class="bt" data-r="${r}" aria-pressed="${r === sel}" aria-label="${esc(`${i + 1} 本目、${roleLong(r)}: ${x.n}、${meaning(r, k, 2)}`)}"><small>${roleName(r)}</small><b>${x.n}</b><span>${esc(meaning(r, k, 0))}</span></button>`;
    })
    .join('');

/* ---------- 計算結果 ---------- */
/** 色の並び（帯なしは出さない） */
export const colorSeq = (c: Code): string =>
  rolesOf(c.n)
    .map((r) => [r, keyOf(c, r)] as const)
    .filter(([, k]) => k !== 'no')
    .map(([r, k]) => `<span>${sw(k)}${COLORS[k].n}<small>${esc(meaning(r, k, 2))}</small></span>`)
    .join('');

/* ---------- E 系列 ---------- */
const CHECK = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 7.5L5.5 11L12 3.5"/></svg>';

/** E 系列の一覧。該当しなければ前後の近い値を押せるチップで出す */
export const eRowsHtml = (rows: readonly ERow[], R: number): string =>
  rows
    .map(({ s, tol, hit, near }) => {
      const head = `<span class="en">E${s}<small>${pct(tol)}</small></span>`;
      if (hit) return `<div class="erow">${head}<span class="ev"><span class="ok">${CHECK}該当あり</span></span></div>`;
      return (
        `<div class="erow">${head}<span class="ev"><span class="nx">該当なし · 近い値</span>` +
        near
          .map(
            (x) =>
              `<button type="button" class="chip nb" data-v="${x}" aria-label="${esc(`${fmt(x, 'Ω', 6)}（${devTxt(x, R)}）にする`)}"><b>${esc(fmt(x, 'Ω', 3))}</b><small>${devTxt(x, R)}</small></button>`,
          )
          .join('') +
        '</span></div>'
      );
    })
    .join('');

/* ---------- 代入した式 ---------- */
/** MathML の量。計算した値（keep）は末尾の 0 を残す */
const qty = (v: number, u: string, sig = 6, keep = false) => {
  const [n, x] = parts(v, u, sig, keep);
  return `<mn>${n}</mn><mspace width="0.17em"/><mi mathvariant="normal">${x}</mi>`;
};
const mexp = (x: number) => (x < 0 ? `<mrow><mo>&#x2212;</mo><mn>${-x}</mn></mrow>` : `<mn>${x}</mn>`);
const X = '<mo>&#xD7;</mo>',
  LP = '<mo stretchy="false">(</mo>',
  RP = '<mo stretchy="false">)</mo>';

/** いまの色帯の値を代入した式（MathML） */
export function substHtml(c: Code): string {
  const R = ohmsOf(c),
    t = tolOf(c),
    d = c.d,
    rs = digitsOf(c),
    ts = tolSig(t);
  const coef =
    d.length === 2
      ? `<mn>10</mn>${X}<mn>${d[0]}</mn><mo>+</mo><mn>${d[1]}</mn>`
      : `<mn>100</mn>${X}<mn>${d[0]}</mn><mo>+</mo><mn>10</mn>${X}<mn>${d[1]}</mn><mo>+</mo><mn>${d[2]}</mn>`;
  const tt = `<mn>${Number((t / 100).toPrecision(6))}</mn>`;
  const tc = COLORS[c.tc].tc ?? 0;
  return (
    `<math display="block"><mi>R</mi><mo>=</mo>${LP}${coef}${RP}${X}<msup><mn>10</mn>${mexp(c.m)}</msup><mspace width="0.17em"/><mi mathvariant="normal">Ω</mi><mo>=</mo>${qty(R, 'Ω', rs, true)}</math>` +
    `<math display="block"><msub><mi>R</mi><mi>min</mi></msub><mo>=</mo>${qty(R, 'Ω', rs, true)}${X}${LP}<mn>1</mn><mo>&#x2212;</mo>${tt}${RP}<mo>=</mo>${qty(R * (1 - t / 100), 'Ω', ts, true)}</math>` +
    `<math display="block"><msub><mi>R</mi><mi>max</mi></msub><mo>=</mo>${qty(R, 'Ω', rs, true)}${X}${LP}<mn>1</mn><mo>+</mo>${tt}${RP}<mo>=</mo>${qty(R * (1 + t / 100), 'Ω', ts, true)}</math>` +
    (c.n === 6
      ? `<math display="block"><mfrac><mrow><mi mathvariant="normal">&#x394;</mi><mi>R</mi></mrow><mrow><mi mathvariant="normal">&#x394;</mi><mi>T</mi></mrow></mfrac><mo>=</mo><mi>R</mi><mi>&#x3B1;</mi><mo>=</mo>${qty(R, 'Ω', rs, true)}${X}<mn>${tc}</mn>${X}<msup><mn>10</mn><mrow><mo>&#x2212;</mo><mn>6</mn></mrow></msup><mspace width="0.17em"/><mi mathvariant="normal">/K</mi><mo>=</mo>${qty(R * tc * 1e-6, 'Ω/K', rs, true)}</math>`
      : '')
  );
}
