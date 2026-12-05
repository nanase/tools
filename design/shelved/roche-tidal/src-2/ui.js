// 画面の部品（数値の行・選択肢・再生のトグル・計算結果）
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** 数値の欄。左右にドラッグすると並び vals を移る */
function numRow(host, o) {
  host.className = 'nrow';
  host.innerHTML = `<span class="nl">${o.label}</span><div class="nf" tabindex="0" role="slider" aria-label="${o.label}"><div class="fill"></div><button type="button" class="pv" tabindex="-1">‹</button><span class="v"></span><button type="button" class="nx" tabindex="-1">›</button></div><span class="un">${o.unit || ''}</span>`;
  const nf = $('.nf', host), fill = $('.fill', nf), v = $('.v', nf);
  const vals = o.vals, n = vals.length;
  for (const p of o.presets || []) {
    const t = document.createElement('i'); t.className = 'tick';
    t.style.left = `${(vals.indexOf(p) / (n - 1)) * 100}%`; nf.appendChild(t);
  }
  let idx = 0;
  const near = (x) => { let b = 0; for (let i = 1; i < n; i++) if (Math.abs(vals[i] - x) < Math.abs(vals[b] - x)) b = i; return b; };
  const show = () => { fill.style.width = `${(idx / (n - 1)) * 100}%`; v.textContent = o.fmt(vals[idx]); nf.setAttribute('aria-valuetext', o.fmt(vals[idx])); };
  const go = (i, fire = true) => { i = Math.max(0, Math.min(n - 1, i)); if (i === idx && fire) return; idx = i; show(); if (fire) o.onChange(vals[idx]); };
  $('.pv', nf).onclick = (e) => { e.stopPropagation(); go(idx - 1); };
  $('.nx', nf).onclick = (e) => { e.stopPropagation(); go(idx + 1); };
  const stepPx = Math.max(2, Math.min(14, 300 / n));
  let drag = null;
  nf.addEventListener('pointerdown', (e) => { if (e.target.tagName === 'BUTTON') return; drag = { x: e.clientX, i: idx, on: false }; try { nf.setPointerCapture(e.pointerId); } catch {} });
  nf.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x; if (!drag.on && Math.abs(dx) < 4) return; drag.on = true; go(drag.i + Math.round(dx / stepPx)); });
  nf.addEventListener('pointerup', () => { drag = null; });
  nf.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { go(idx - 1); e.preventDefault(); } if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { go(idx + 1); e.preventDefault(); } });
  go(near(o.value), false); show();
  return { set: (x) => go(near(x), false), get: () => vals[idx] };
}
const range = (a, b, s) => { const r = []; for (let x = a; x <= b + 1e-9; x += s) r.push(+x.toFixed(4)); return r; };

/** 選択肢（チップ） */
function chipRow(host, o) {
  host.className = 'crow';
  host.innerHTML = `<span class="nl">${o.label}</span><div class="chips">${o.items.map(([k, t, sub]) => `<button type="button" class="chip" data-k="${k}">${t}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
  const set = (k) => $$('.chip', host).forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k));
  $$('.chip', host).forEach((b) => (b.onclick = () => { set(b.dataset.k); o.onChange(b.dataset.k); }));
  set(o.value);
  return { set };
}

/** 枠の右上の再生トグル */
function playToggle(host, get, set) {
  host.innerHTML = '<span class="led"></span>再生';
  host.className = 'tg'; host.type = 'button';
  const show = () => { host.setAttribute('aria-pressed', get()); $('.led', host).classList.toggle('on', get()); };
  host.onclick = () => { set(!get()); show(); };
  show();
  return show;
}

function segRow(host, items, value, onChange) {
  host.className = 'seg'; host.setAttribute('role', 'group');
  host.innerHTML = items.map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join('');
  const set = (k) => $$('button', host).forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k));
  $$('button', host).forEach((b) => (b.onclick = () => { set(b.dataset.k); onChange(b.dataset.k); }));
  set(value);
}

/** 計算結果の枠。cells は [キー, 名前, big?] */
function resBox(host, cells) {
  host.className = 'res';
  host.innerHTML = cells.map(([k, t, big]) => `<div class="${big ? 'big' : ''}"><span class="k">${t}</span><span class="v" data-r="${k}">—</span></div>`).join('');
  const el = Object.fromEntries(cells.map(([k]) => [k, $(`[data-r="${k}"]`, host)]));
  return (k, html) => { if (el[k]._h !== html) { el[k].innerHTML = html; el[k]._h = html; } };
}
