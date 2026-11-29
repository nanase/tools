// 案の切り替え・テーマ・しくみ・描画のループ
const HOW = [
  ['潮汐力', '近い側と遠い側の引力の差', `<circle class="pl" cx="14" cy="45" r="30"/><circle class="sat" cx="120" cy="45" r="18"/>
    <path class="ar" d="M102 45 H76"/><path class="arh" d="M70 45 l8 -5 v10z"/><path class="ar" d="M138 45 H126"/><path class="arh" d="M121 45 l7 -4 v8z"/>
    <text class="t13" x="78" y="80">強い</text><text class="t13" x="132" y="80">弱い</text>`],
  ['伸び', '差の向きへ伸びる塊', `<circle class="pl" cx="14" cy="45" r="30"/><ellipse class="sat" cx="120" cy="45" rx="27" ry="14"/>
    <path class="ar" d="M92 45 H76"/><path class="arh" d="M70 45 l8 -5 v10z"/><path class="ar" d="M148 45 H160"/><path class="arh" d="M166 45 l-8 -5 v10z"/>`],
  ['崩壊', 'ロッシュ限界の内側で自分の重力に勝つ潮汐力', `<circle class="pl" cx="14" cy="45" r="30"/><path class="lim" d="M92 0 A 90 90 0 0 1 92 90"/>
    <ellipse class="sat" cx="125" cy="45" rx="18" ry="11"/><g class="sat"><circle cx="99" cy="42" r="3.5"/><circle cx="91" cy="49" r="3"/><circle cx="84" cy="44" r="2.5"/><circle cx="151" cy="48" r="3.5"/><circle cx="159" cy="41" r="3"/><circle cx="167" cy="46" r="2.5"/></g>`],
  ['広がり', '内側ほど速い公転', `<circle class="pl" cx="90" cy="96" r="34"/><path class="orb" d="M30 96 A 60 60 0 0 1 150 96"/><path class="orb" d="M16 96 A 74 74 0 0 1 164 96"/>
    <g class="sat"><circle cx="66" cy="41" r="3"/><circle cx="80" cy="37" r="3"/><circle cx="94" cy="36" r="3"/><circle cx="58" cy="30" r="3"/><circle cx="70" cy="25" r="3"/><circle cx="82" cy="23" r="3"/></g>
    <path class="ar" d="M100 37 Q 118 40 130 50"/><path class="arh" d="M135 55 l-9 -2 l5 -7z"/><path class="ar" d="M88 23 Q 98 22 106 24"/><path class="arh" d="M112 26 l-8 3 l1 -8z"/>
    <text class="t13" x="138" y="46">速い</text><text class="t13" x="112" y="16">遅い</text>`],
  ['環', '一周につながった破片', `<circle class="pl" cx="90" cy="48" r="22"/><ellipse cx="90" cy="48" rx="56" ry="38" fill="none" stroke="var(--ink-2)" stroke-width="5" stroke-dasharray="2 3"/>`],
];

function buildHow(host) {
  host.innerHTML = `<section class="pnl"><h2>しくみ</h2><div class="hows">${HOW.map(([t, d, svg], i) => `<div class="how"><svg viewBox="0 0 180 96">${svg}</svg><b><span class="n">${'①②③④⑤'[i]}</span>${t}</b><span>${d}</span></div>`).join('')}</div></section>`;
}

(function main() {
  const root = $('#ro'), bar = $('#plan'), view = $('#view');
  bar.innerHTML = PLANS.map((p) => `<button type="button" data-p="${p.k}"><b>案 ${p.k} ${p.n}</b><span>${p.s}</span></button>`).join('');
  const built = {};
  let cur = null;
  const pick = (k) => {
    for (const b of $$('button', bar)) b.setAttribute('aria-pressed', b.dataset.p === k);
    for (const el of $$('.plan', view)) el.hidden = el.dataset.p !== k;
    if (!built[k]) {
      const el = document.createElement('div'); el.className = 'plan'; el.dataset.p = k; view.appendChild(el);
      built[k] = PLANS.find((p) => p.k === k).b(el);
    }
    cur = built[k];
    try { history.replaceState(null, '', '#' + k); } catch {}
  };
  $$('button', bar).forEach((b) => (b.onclick = () => pick(b.dataset.p)));
  const th = $('#theme');
  const setTh = (t) => { root.dataset.theme = t; $$('button', th).forEach((b) => b.setAttribute('aria-pressed', b.dataset.th === t)); };
  $$('button', th).forEach((b) => (b.onclick = () => setTh(b.dataset.th)));
  setTh(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  buildHow($('#how'));
  pick(PLANS.some((p) => p.k === location.hash.slice(1)) ? location.hash.slice(1) : 'A');
  window.__ro = { pick };
  const loop = () => { try { cur && cur.tick(); } catch (e) { console.error(e); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
})();
