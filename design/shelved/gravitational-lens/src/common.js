'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.getElementById('lg');
const PLANS = {};
const cssv = (n) => getComputedStyle(root).getPropertyValue(n).trim();

/* キャンバスを枠の幅に合わせる。画素数は max までに抑える */
function fit(cv, aspect, max = 300000) {
  const w = Math.max(200, cv.parentElement.clientWidth), h = Math.round(w * aspect);
  cv.style.height = h + 'px';
  const s = Math.min(window.devicePixelRatio || 1, Math.sqrt(max / (w * h)));
  const W = Math.round(w * s), H = Math.round(h * s);
  const changed = cv.width !== W || cv.height !== H;
  if (changed) { cv.width = W; cv.height = H; }
  return { w, h, W, H, s, changed };
}
/* 暗い空の上に読める札 */
function label(ctx, s, text, x, y, o = {}) {
  const size = (o.size || 13) * s;
  ctx.font = `${o.bold ? 700 : 500} ${size}px ${o.mono ? 'ui-monospace,Consolas,monospace' : 'system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP","Yu Gothic UI",sans-serif'}`;
  ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'middle';
  if (o.halo !== false) { ctx.lineWidth = 3.2 * s; ctx.strokeStyle = o.haloColor || 'rgba(4,6,12,0.9)'; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y); }
  ctx.fillStyle = o.color || '#e9edf3'; ctx.fillText(text, x, y);
  return ctx.measureText(text).width;
}
function arrow(ctx, x0, y0, x1, y1, color, lw, head) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
  if (L < 0.5) return;
  const ux = dx / L, uy = dy / L, hl = Math.min(head, L * 0.7);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - ux * hl * 0.8, y1 - uy * hl * 0.8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * hl - uy * hl * 0.45, y1 - uy * hl + ux * hl * 0.45); ctx.lineTo(x1 - ux * hl + uy * hl * 0.45, y1 - uy * hl - ux * hl * 0.45); ctx.closePath(); ctx.fill();
}
function dashCircle(ctx, x, y, r, color, lw, dash) {
  ctx.save(); ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}
/* 連結した塊の数。小さすぎる塊は数えない */
function countBlobs(mask, W, H, minSize, mark) {
  const seen = new Uint8Array(W * H), stack = new Int32Array(W * H);
  let n = 0;
  for (let k = 0; k < W * H; k++) {
    if (!mask[k] || seen[k]) continue;
    let sp = 0, size = 0; stack[sp++] = k; seen[k] = 1;
    while (sp) {
      const p = stack[--sp]; size++;
      const x = p % W, y = (p - x) / W;
      if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < W - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && mask[p - W] && !seen[p - W]) { seen[p - W] = 1; stack[sp++] = p - W; }
      if (y < H - 1 && mask[p + W] && !seen[p + W]) { seen[p + W] = 1; stack[sp++] = p + W; }
    }
    if (size >= minSize) n++;
  }
  return n;
}

/* 部品 */
function playBtn(on) { return `<button type="button" class="tg" data-play aria-pressed="${on}"><span class="led${on ? ' on' : ''}"></span>再生</button>`; }
function setPlay(btn, on) { btn.setAttribute('aria-pressed', String(on)); btn.querySelector('.led').classList.toggle('on', on); }
function chips(key, opts, val) {
  return `<div class="chips" data-key="${key}">${opts.map(([v, t]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${v === val}">${t}</button>`).join('')}</div>`;
}
function onChips(box, fn) {
  $$('.chips[data-key]', box).forEach((c) => c.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    $$('[data-v]', c).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    fn(c.dataset.key, b.dataset.v);
  }));
}
function rangeRow(id, lb, min, max, step, val, hw) {
  return `<div class="row"><span class="lb">${lb}</span><input type="range" class="rg" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><b class="val hw" id="${id}V" data-ph="${hw}"></b></div>`;
}
function resItem(id, lb, ph) { return `<div class="ri"><span>${lb}</span><b id="${id}" class="hw" data-ph="${ph}">–</b></div>`; }
/* 動き続ける描画。表示されていない間は止める */
function loop(fn) {
  let raf = 0, last = performance.now(), alive = true;
  const step = (now) => { if (!alive) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; fn(dt); raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
  return () => { alive = false; cancelAnimationFrame(raf); };
}
function dragOn(el, fn) {
  let down = false;
  const pos = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, r.width, r.height]; };
  el.addEventListener('pointerdown', (e) => { down = true; try { el.setPointerCapture(e.pointerId); } catch (_) { /* 合成のイベント */ } fn('down', ...pos(e)); });
  el.addEventListener('pointermove', (e) => { fn(down ? 'move' : 'hover', ...pos(e)); });
  const up = (e) => { if (down) { down = false; fn('up', ...pos(e)); } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', (e) => { if (!down) fn('leave', ...pos(e)); });
}
