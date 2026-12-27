/** 核種の詳細（右のパネル、狭い画面では系列の下）の HTML */
import { esc } from '@lib/ui/dom';
import { css, deep, fg, rgb } from './colors';
import { grp, MAGIC, type Nuclide, type Table } from './data';
import { qValue } from './decay';
import { hl, hlOf, mname, name, pct, sup, YEAR } from './format';
import { JA } from './names';

/** 半減期のものさしの目盛り [log₁₀ 秒, 文字]。10⁻²¹〜10³⁰ 秒 */
const TICKS: readonly (readonly [number, string])[] = [
  [-21, '10⁻²¹ 秒'],
  [-9, '1 ns'],
  [0, '1 秒'],
  [Math.log10(YEAR), '1 年'],
  [Math.log10(1.38e10 * YEAR), '宇宙の年齢'],
  [30, ''],
];
const rulX = (e: number): string => (((e + 21) / 51) * 100).toFixed(1);

/** 割合の表記（表の値をそのまま。0.001 % 未満は指数。表が 0 なら 0 % のまま記号を付ける） */
function rawPct(op: string, v: number | null): string {
  if (op === '?') return '可能だが未観測';
  if (v == null) return '観測済み・割合は不明';
  let s: string;
  if (v > 0 && v < 0.001) {
    const e = Math.floor(Math.log10(v) + 1e-9);
    s = `${+(v / 10 ** e).toFixed(2)}×10${sup(e)} %`;
  } else s = `${v} %`;
  return `${op === '~' ? '約 ' : ''}${s}${op === '<' ? ' 未満' : op === '>' ? ' より多い' : ''}`;
}

export interface DetailOpts {
  dark: boolean;
  /** 崩壊の型の一覧と表のあいだに入れる HTML（「この核種を起点にした系列」のボタン） */
  mid?: string;
  /** 核異性体の一覧を開いておく（核異性体を検索したとき） */
  isoOpen?: boolean;
}

/** エネルギー keV を読みやすく */
const energy = (q: number): string =>
  Math.abs(q) < 100 ? `${q.toPrecision(4)} keV` : `${(q / 1000).toPrecision(4)} MeV`;
/** 電子 2 個分の静止エネルギー keV（陽電子を出すときに使われる分） */
const TWO_ME = 1021.998;

export function detailHtml(t: Table, r: Nuclide, o: DetailOpts): string {
  const c = rgb(r, 'decay', o.dark),
    rows: string[] = [],
    add = (a: string, b: string | null | undefined) => {
      if (b != null && b !== '') rows.push(`<div><dt>${a}</dt><dd>${b}</dd></div>`);
    };
  add('陽子の数 Z・中性子の数 N', `${r.z}・${r.n}`);
  if (r.ab != null) add('天然の同位体比', `${r.ab} %`);
  if (r.be != null) add('核子あたりの結合エネルギー', `${r.be.toFixed(3)} MeV${r.mx ? '（推定）' : ''}`);
  const b = r.br[0],
    ch = b && t.child(r, b.m);
  if (b && ch) {
    const q = qValue(r, b.m, ch),
      est = r.mx || ch.mx ? '（推定）' : '';
    /* 中心値の差が 0 以下なら、質量の不確かさや仮定した経路のため放出量は決められない */
    if (q != null)
      add(
        /^(2?B|EC)/.test(b.m) ? '主な崩壊で出るエネルギー（ニュートリノなどを含む全体）' : '主な崩壊で出るエネルギー',
        q <= 0
          ? '質量の値からは決められない'
          : b.m === 'B+'
            ? `${energy(q)}${est}<small class="nc-asm">電子捕獲での値。${q > TWO_ME ? `陽電子を出すときは ${energy(q - TWO_ME)}` : '陽電子は出せない'}</small>`
            : `${energy(q)}${est}`,
      );
  }
  if (r.jp)
    add('スピンとパリティ', esc(r.jp.replace(/#/g, '').replace(/-/g, '−')) + (r.jp.includes('#') ? '（推定）' : ''));
  if (r.y) add('発見された年', `${r.y} 年`);
  const mg = [MAGIC.includes(r.z as never) && `陽子 ${r.z}`, MAGIC.includes(r.n as never) && `中性子 ${r.n}`].filter(
    Boolean,
  );
  if (mg.length) add('魔法数', mg.join('・'));
  const assumption = (m: string): string => {
    const g = r.br.find((x) => x.m === m && x.g);
    return g ? `<small class="nc-asm">計算上の仮定 ${pct(g.p)}</small>` : '';
  };
  const rest = r.br.find((x) => x.m === '?');
  const ms =
    r.raw
      .map(([m, op, v]) => {
        const sub =
          (/^B[+-]./.test(m) && r.raw.some((x) => x[0] === m.slice(0, 2))) ||
          ((m === 'EC' || m === 'e+') && r.raw.some((x) => x[0] === 'B+'));
        return `<li${sub ? ' class="nc-sub"' : ''}><i style="background:${deep(grp(m), o.dark)}"></i><span>${sub ? 'うち ' : ''}${mname(m)}</span><b>${rawPct(op, v)}${assumption(m)}</b></li>`;
      })
      .join('') +
    (rest
      ? `<li><i style="background:${deep('U', o.dark)}"></i><span>${mname('?')}</span><b>表の合計が 100 % に届かない分${assumption('?')}</b></li>`
      : '');
  const x = r.s ? Math.max(0, Math.min(1, (Math.log10(r.s) + 21) / 51)) : null;
  const ruler =
    r.k === 'S'
      ? ''
      : `<div class="nc-rul" aria-hidden="true"><i class="nc-bar"></i>${x == null ? '' : `<b style="left:${(x * 100).toFixed(1)}%"></b>`}${TICKS.map(([e, l]) => `<span style="left:${rulX(e)}%">${l}</span>`).join('')}</div>`;
  /* 表の状態の記号が m・n なら名前に付ける（p 以降は慣用の名前とずれるので付けず、励起エネルギーで見分ける） */
  const iso = r.iso
    .map(
      (i) =>
        `<li><span>${r.sy}-${r.a}${i[0] === 'm' || i[0] === 'n' ? i[0] : ''}${i[4] ? `<small>${esc(i[4].replace(/#/g, ''))} keV${i[4].includes('#') ? '（推定）' : ''}</small>` : ''}</span><b>${i[1] === 'S' ? '崩壊は未観測' : hlOf(i[1], i[2], i[3])}</b></li>`,
    )
    .join('');
  const wiki = r.z
    ? `https://ja.wikipedia.org/wiki/${encodeURIComponent(`${JA[r.z]}の同位体`)}`
    : 'https://ja.wikipedia.org/wiki/%E4%B8%AD%E6%80%A7%E5%AD%90';
  return `<div class="nc-dh"><span class="nc-tile" style="background:${css(c)};color:${fg(c)}"><small title="質量数">${r.a}</small>${r.sy}<em title="陽子の数">${r.z}</em></span><div class="nc-dn"><h3>${name(r)}</h3><p>${r.z ? `${JA[r.z]}の同位体` : '原子核をつくる粒子'}</p></div><a class="nc-w" href="${wiki}" target="_blank" rel="noopener" aria-label="ウィキペディアで${r.z ? `${JA[r.z]}の同位体` : '中性子'}を開く" title="ウィキペディア">W</a><button type="button" class="nc-x" data-close aria-label="選択解除" title="選択解除">×</button></div>
<div class="nc-db"><div class="nc-big"><span>${r.k === 'S' ? '安定性' : '半減期'}</span><strong>${hl(r)}</strong></div>${ruler}${ms ? `<ul class="nc-ms">${ms}</ul>` : ''}${o.mid ?? ''}<dl class="nc-dl">${rows.join('')}</dl>${iso ? `<details class="nc-iso"${o.isoOpen ? ' open' : ''}><summary>核異性体（半減期 1 ミリ秒以上）</summary><ul>${iso}</ul></details>` : ''}</div>`;
}
