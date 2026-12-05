'use strict';
/* しくみの工程 */
const hArr = (x0, y0, x1, y1, cls = 'hl') => {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, hl = 7;
  const bx = x1 - ux * hl, by = y1 - uy * hl;
  return `<path class="${cls}" d="M${x0} ${y0}L${(x1 - ux * 5).toFixed(1)} ${(y1 - uy * 5).toFixed(1)}"/><path class="${cls}h" d="M${x1} ${y1}L${(bx - uy * 3.5).toFixed(1)} ${(by + ux * 3.5).toFixed(1)}L${(bx + uy * 3.5).toFixed(1)} ${(by - ux * 3.5).toFixed(1)}z"/>`;
};
const hT = (x, y, t, a = 'middle') => `<text class="ht" x="${x}" y="${y}" text-anchor="${a}">${t}</text>`;
const earth = (x, y) => `<circle class="he" cx="${x}" cy="${y}" r="5"/>`;
const HOW = {
  lens: [
    ['光が曲がる', `<circle class="hm" cx="80" cy="50" r="9"/><path class="hd" d="M86 26L8 26"/><path class="hl" d="M152 26L86 26"/>${hArr(86, 26, 10, 42)}${hT(80, 68, '質量')}`, '質量のそばを通る光は内へ曲がる'],
    ['ずれた向きに見える', `${earth(12, 44)}<circle class="hm" cx="80" cy="44" r="6"/><circle class="hs" cx="148" cy="44" r="5"/><path class="hl" d="M148 44L80 24"/>${hArr(80, 24, 17, 42)}<path class="hd" d="M12 44L148 4"/><circle class="hg" cx="148" cy="5" r="5"/>${hT(148, 62, '奥')}${hT(80, 62, '手前')}${hT(12, 62, '地球')}`, '地球は光が届いた向きに像を見る'],
    ['像が 2 つ', `${earth(12, 36)}<circle class="hm" cx="80" cy="36" r="6"/><circle class="hs" cx="148" cy="30" r="5"/><path class="hl" d="M148 30L80 16"/>${hArr(80, 16, 17, 35)}<path class="hl b" d="M148 30L80 58"/>${hArr(80, 58, 17, 38, 'hl b')}<path class="hd" d="M12 36L148 -4"/><path class="hd" d="M12 36L148 102"/><circle class="hg" cx="140" cy="2" r="4"/><circle class="hg" cx="140" cy="68" r="3"/>`, '上と下を通る光で像が 2 つ'],
    ['輪と十字架', `<circle class="hr" cx="40" cy="32" r="20"/><circle class="hm" cx="40" cy="32" r="4"/><ellipse class="hm" cx="118" cy="32" rx="7" ry="4" transform="rotate(-25 118 32)"/><circle class="hq" cx="118" cy="10" r="3.5"/><circle class="hq" cx="118" cy="54" r="3.5"/><circle class="hq" cx="96" cy="32" r="3.5"/><circle class="hq" cx="140" cy="32" r="3.5"/>${hT(40, 68, '真後ろ')}${hT(118, 68, '楕円の質量')}`, '真後ろでは輪・楕円の質量では像が 4 つ'],
  ],
  micro: [
    ['像は 1 点に見える', `<circle class="hr" cx="40" cy="32" r="18" stroke-dasharray="3 3"/><path class="hq2" d="M26 18A20 20 0 0 1 56 20"/><path class="hq2" d="M44 46A13 13 0 0 1 32 44"/><circle class="hm" cx="40" cy="32" r="3"/>${hArr(70, 32, 104, 32, 'hs2')}<circle class="hq" cx="128" cy="32" r="6"/>${hT(40, 68, '拡大すると')}${hT(128, 68, '望遠鏡では')}`, '星どうしでは像の間が細かすぎる'],
    ['近づくほど明るい', `<path class="hx" d="M8 60H152"/><path class="hc" d="M8 58C50 58 62 56 70 40S78 10 80 10S88 26 92 40S110 58 152 58"/>${hT(80, 6 + 62, '時間')}`, '手前の星が近いほど像が大きく明るい'],
    ['惑星の小さな山', `<path class="hx" d="M8 60H152"/><path class="hc" d="M8 58C40 58 52 56 60 40S68 12 70 12S78 26 82 40C86 50 92 52 100 52C104 52 105 40 108 40S112 52 116 54C126 57 140 58 152 58"/>${hArr(126, 22, 110, 36, 'hs2')}${hT(128, 18, '惑星', 'start')}`, '惑星のそばを像が通ると短い山'],
  ],
  eclipse: [
    ['日食の写真', `<rect class="hk" x="0" y="0" width="160" height="70" rx="3"/><circle class="hco" cx="80" cy="35" r="17"/><circle class="hmo" cx="80" cy="35" r="11"/><circle class="hst" cx="44" cy="22" r="2.5"/><circle class="hst" cx="112" cy="50" r="2.5"/><circle class="hst" cx="104" cy="16" r="2"/><circle class="hst" cx="30" cy="54" r="2"/>`, '昼は見えない太陽のそばの星を写す'],
    ['夜の写真', `<rect class="hk" x="0" y="0" width="160" height="70" rx="3"/><circle class="hst" cx="48" cy="24" r="2.5"/><circle class="hst" cx="108" cy="47" r="2.5"/><circle class="hst" cx="102" cy="18" r="2"/><circle class="hst" cx="32" cy="53" r="2"/>`, '数か月後の夜に同じ星を写す'],
    ['2 枚を比べる', `<circle class="hmo2" cx="80" cy="35" r="11"/><circle class="hh" cx="48" cy="24" r="4"/>${hArr(48, 24, 28, 16, 'hl')}<circle class="hh" cx="108" cy="47" r="4"/>${hArr(108, 47, 128, 57, 'hl')}<circle class="hh" cx="102" cy="18" r="4"/>${hArr(102, 18, 114, 6, 'hl')}`, '太陽から外へずれた分が光の曲がり'],
  ],
};
function renderHow(key) {
  const steps = HOW[key];
  $('#how').innerHTML = `<section class="pnl"><h2>しくみ</h2><ol class="how">${steps.map(([h, svg, p], i) => `<li class="how-c"><div class="how-h"><span class="how-n">${i + 1}</span>${h}</div><svg viewBox="0 0 160 70" class="hsv" aria-hidden="true">${svg}</svg><p>${p}</p></li>`).join('')}</ol></section>`;
}

/* 案の切り替え */
let stopPlan = null, cur = null;
function goPlan(id) {
  if (stopPlan) stopPlan();
  cur = id;
  $$('#plans button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === id)));
  const P = PLANS[id];
  $('#pts').innerHTML = P.pts.map((t) => `<li>${t}</li>`).join('');
  const view = $('#view'); view.innerHTML = '';
  stopPlan = P.mount(view);
  renderHow(P.how);
  try { localStorage.setItem('lens-plan', id); } catch (_) { /* 保存できなくてもよい */ }
}
$('#plans').innerHTML = Object.entries(PLANS).map(([id, p]) => `<button type="button" data-p="${id}"><b>案 ${id} ${p.name}</b><span>${p.sub}</span></button>`).join('');
$('#plans').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b && b.dataset.p !== cur) goPlan(b.dataset.p); });

/* 明るい・暗い */
function bodyBg() { const c = getComputedStyle(root).getPropertyValue('--bg'); document.body.style.background = c; document.documentElement.style.background = c; }
function syncTheme() { bodyBg(); $$('#theme button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.th === root.dataset.theme))); $('#view').dispatchEvent(new Event('theme')); }
function setTheme(t) { root.dataset.theme = t; syncTheme(); }
$('#theme').addEventListener('click', (ev) => { const b = ev.target.closest('[data-th]'); if (b) setTheme(b.dataset.th); });
(function theme() {
  let dark = matchMedia('(prefers-color-scheme: dark)').matches;
  try {
    const p = document.createElement('div');
    p.style.color = 'var(--background, rgb(1,2,3))';
    document.body.appendChild(p);
    const c = getComputedStyle(p).color;
    p.remove();
    const n = (c.match(/[\d.]+/g) || []).map(Number);
    if (c !== 'rgb(1, 2, 3)') {
      if (c.startsWith('rgb') && n.length >= 3) dark = 0.299 * n[0] + 0.587 * n[1] + 0.114 * n[2] < 128;
      else if (/^okl(ch|ab)/.test(c)) dark = (n[0] > 1 ? n[0] / 100 : n[0]) < 0.5;
    }
  } catch (_) { /* 既定のまま */ }
  setTheme(dark ? 'dark' : 'light');
})();
/* data-theme を外から変えたときも背景を合わせる */
new MutationObserver(syncTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
let first = 'A';
try { const s = localStorage.getItem('lens-plan'); if (s && PLANS[s]) first = s; } catch (_) { /* 既定 */ }
goPlan(first);
window.__lens = { goPlan };
