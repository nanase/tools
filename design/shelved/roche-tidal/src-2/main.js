// 案の切り替え・テーマ・しくみ・描画のループ
const AR = (x1, y1, x2, y2) => { const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L; return `<path class="ar" d="M${x1} ${y1} L${x2 - ux * 6} ${y2 - uy * 6}"/><path class="arh" d="M${x2} ${y2} l${-ux * 8 - uy * 4.5} ${-uy * 8 + ux * 4.5} l${uy * 9} ${-ux * 9}z"/>`; };
const HOW_LOCK = [
  ['伸び', '地球の向きに伸びる月', `<circle class="pl" cx="18" cy="48" r="16"/><ellipse class="sat" cx="128" cy="48" rx="30" ry="22"/><line class="ax" x1="34" y1="48" x2="170" y2="48"/>`],
  ['ずれ', '自転に運ばれて先へ出る膨らみ', `<circle class="pl" cx="18" cy="48" r="16"/><ellipse class="sat" cx="128" cy="48" rx="30" ry="22" transform="rotate(-24 128 48)"/><line class="ax" x1="34" y1="48" x2="170" y2="48"/>
    <path class="ar" d="M150 18 A 34 34 0 0 0 112 16"/><path class="arh" d="M104 19 l9 -7 l2 9z"/><text class="t13" x="150" y="12">自転</text>`],
  ['ブレーキ', '膨らみを引き戻す地球の引力', `<circle class="pl" cx="18" cy="48" r="16"/><ellipse class="sat" cx="128" cy="48" rx="30" ry="22" transform="rotate(-24 128 48)"/>
    ${AR(101, 61, 62, 56)}<path class="ar br" d="M112 84 A 36 36 0 0 0 152 76"/><path class="arh br" d="M158 71 l-2 10 l-8 -5z"/>`],
  ['ロック', '自転と公転がそろう', `<circle class="pl" cx="18" cy="48" r="16"/><ellipse class="sat" cx="128" cy="48" rx="30" ry="22"/><line class="mk" x1="128" y1="48" x2="98" y2="48"/><circle class="mkd" cx="98" cy="48" r="4"/>
    <text class="t13" x="112" y="88">いつも同じ面</text>`],
];
const HOW_ROCHE = [
  ['伸び', '惑星の向きに伸びる塊', `<circle class="pl" cx="14" cy="48" r="30"/><ellipse class="sat" cx="120" cy="48" rx="27" ry="14"/>${AR(92, 48, 72, 48)}${AR(148, 48, 168, 48)}`],
  ['崩れ', 'ロッシュ限界の内側で自分の重力に勝つ潮汐力', `<circle class="pl" cx="14" cy="48" r="30"/><path class="lim" d="M92 0 A 90 90 0 0 1 92 96"/>
    <ellipse class="sat" cx="125" cy="48" rx="18" ry="11"/><g class="sat"><circle cx="99" cy="45" r="3.5"/><circle cx="91" cy="52" r="3"/><circle cx="84" cy="47" r="2.5"/><circle cx="151" cy="51" r="3.5"/><circle cx="159" cy="44" r="3"/><circle cx="167" cy="49" r="2.5"/></g>`],
  ['広がり', '内側ほど速い公転', `<circle class="pl" cx="90" cy="98" r="34"/><path class="orb" d="M30 98 A 60 60 0 0 1 150 98"/><path class="orb" d="M16 98 A 74 74 0 0 1 164 98"/>
    <g class="sat"><circle cx="66" cy="43" r="3"/><circle cx="80" cy="39" r="3"/><circle cx="94" cy="38" r="3"/><circle cx="58" cy="32" r="3"/><circle cx="70" cy="27" r="3"/><circle cx="82" cy="25" r="3"/></g>
    ${AR(100, 39, 134, 54)}${AR(88, 25, 110, 26)}<text class="t13" x="138" y="46">速い</text><text class="t13" x="114" y="18">遅い</text>`],
  ['環', '一周につながったかけら', `<circle class="pl" cx="90" cy="48" r="22"/><ellipse cx="90" cy="48" rx="56" ry="38" fill="none" stroke="var(--ink-2)" stroke-width="5" stroke-dasharray="2 3"/>`],
];
const HOW_SYNC = [
  ['膨らみ', '衛星の向きに伸びる地球', `<ellipse class="pl" cx="50" cy="48" rx="30" ry="22"/><circle class="sat" cx="160" cy="48" r="9"/><line class="ax" x1="50" y1="48" x2="150" y2="48"/>`],
  ['外側', '自転に運ばれて先へ出る膨らみ', `<ellipse class="pl" cx="50" cy="48" rx="30" ry="22" transform="rotate(-24 50 48)"/><circle class="sat" cx="160" cy="48" r="9"/>${AR(160, 36, 160, 12)}
    <path class="ar" d="M78 14 A 40 40 0 0 0 34 12"/><path class="arh" d="M26 16 l9 -7 l2 9z"/><text class="t13" x="176" y="88" text-anchor="end">前へ引かれて遠ざかる</text>`],
  ['内側', '衛星に追い越されて遅れる膨らみ', `<ellipse class="pl" cx="50" cy="48" rx="30" ry="22" transform="rotate(24 50 48)"/><circle class="sat" cx="130" cy="48" r="9"/>${AR(130, 60, 130, 84)}
    <text class="t13" x="176" y="16" text-anchor="end">後ろへ引かれて近づく</text>`],
  ['ロッシュ限界', '近づいた衛星が砕けて環に', `<circle class="pl" cx="40" cy="48" r="26"/><path class="lim" d="M100 0 A 90 90 0 0 1 100 96"/><g class="sat"><circle cx="104" cy="40" r="3.5"/><circle cx="112" cy="50" r="3"/><circle cx="98" cy="58" r="2.5"/><circle cx="118" cy="36" r="2.5"/></g>`],
];

function buildHow(host, how) {
  host.innerHTML = `<section class="pnl"><h2>しくみ</h2><div class="hows">${how.map(([t, d, svg], i) => `<div class="how"><svg viewBox="0 0 180 96">${svg}</svg><b><span class="n">${'①②③④⑤'[i]}</span>${t}</b><span>${d}</span></div>`).join('')}</div></section>`;
}

const PLANS = [
  { k: 'A', n: '月の自転が止まるまで', s: '自転が遅くなりロックするまで', b: planA, how: HOW_LOCK },
  { k: 'B', n: '3 つのロック', s: '月・水星・冥王星とカロン', b: planB, how: HOW_LOCK },
  { k: 'C', n: '投げて砕く砂場', s: 'ドラッグで衛星を投げる', b: planC, how: HOW_ROCHE },
  { k: 'D', n: '静止軌道の内と外', s: '落ちる衛星と遠ざかる衛星', b: planD, how: HOW_SYNC },
];

(function main() {
  const root = $('#ro'), bar = $('#plan'), view = $('#view'), how = $('#how');
  bar.innerHTML = PLANS.map((p) => `<button type="button" data-p="${p.k}"><b>案 ${p.k} ${p.n}</b><span>${p.s}</span></button>`).join('');
  const built = {};
  let cur = null;
  const pick = (k) => {
    for (const b of $$('button', bar)) b.setAttribute('aria-pressed', b.dataset.p === k);
    for (const el of $$('.plan', view)) el.hidden = el.dataset.p !== k;
    const P = PLANS.find((p) => p.k === k);
    if (!built[k]) {
      const el = document.createElement('div'); el.className = 'plan'; el.dataset.p = k; view.appendChild(el);
      built[k] = P.b(el);
    }
    buildHow(how, P.how);
    cur = built[k];
    try { history.replaceState(null, '', '#' + k); } catch {}
  };
  $$('button', bar).forEach((b) => (b.onclick = () => pick(b.dataset.p)));
  const th = $('#theme');
  const setTh = (t) => { root.dataset.theme = t; $$('button', th).forEach((b) => b.setAttribute('aria-pressed', b.dataset.th === t)); };
  $$('button', th).forEach((b) => (b.onclick = () => setTh(b.dataset.th)));
  setTh(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  pick(PLANS.some((p) => p.k === location.hash.slice(1)) ? location.hash.slice(1) : 'A');
  window.__ro = { pick };
  const loop = () => { try { cur && cur.tick(); } catch (e) { console.error(e); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
})();
