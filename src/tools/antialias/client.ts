/**
 * アンチエイリアスのページの入口。選んだ手法で映像を CPU で描き、比較では境目の左右に 2 つの手法を描く。
 * 映像の下の工程のボタンで、同じ映像に重ねるもの（拡大鏡・明るさ・縁・混ぜる量・揺らした 1 枚）を変える。
 * 全画面では設定を図の隅の浮かぶ枠へ移す
 */
import { Choice } from '../../lib/choice';
import { $, $$ } from '../../lib/dom';
import { initFullscreen } from '../../lib/fullscreen';
import { RM } from '../../lib/motion';
import { initToolPage } from '../../lib/tool-page';
import { COST_NOTE, cost, label, METHODS, type Method, steps, usesN } from './data';
import type { SceneKey } from './scenes';
import { AAView } from './view';

initToolPage();

const page = $('#aa'),
  view = $('#aa-view'),
  cv = $<HTMLCanvasElement>('#aa-cv'),
  cap = $('#aa-cap'),
  tagL = $('#aa-tl'),
  tagR = $('#aa-tr'),
  lpw = $('#aa-lpw'),
  hint = $('#aa-hint'),
  splitL = $('#aa-sp'),
  stepBox = $('#aa-steps'),
  outSh = $('#o-sh'),
  outShs = $('#o-shs'),
  outMem = $('#o-mem');

const SCENE_LABEL: Record<SceneKey, string> = {
  hill: '夕方の丘の景色',
  map: 'ゆっくり回る地図',
  metal: '波板の床と金属の球',
};

const V = new AAView(cv, $<HTMLCanvasElement>('#aa-lp'), () => RM.matches);
let step = 0;

function show(el: HTMLElement, s: string): void {
  if (el.textContent !== s) el.textContent = s;
}
const two = () => V.s.mode === 'cmp';

/* ---------- 工程 ---------- */
/** 工程のボタンを手法に合わせて作り直す。比較では「映像」だけ */
function buildSteps(): void {
  const st = steps(V.s.m[0], V.s.n).slice(0, two() ? 1 : undefined);
  if (step >= st.length) step = 0;
  stepBox.replaceChildren(
    ...st.map(([h, s], i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'how-c';
      b.dataset.i = String(i);
      b.setAttribute('aria-pressed', String(i === step));
      b.innerHTML = `<span class="how-h"><b class="how-n${i ? '' : ' aa-n0'}">${i ? i : '▶'}</b><span></span></span><small></small>`;
      (b.querySelector('.how-h span') as HTMLElement).textContent = h;
      (b.querySelector('small') as HTMLElement).textContent = s;
      b.addEventListener('click', () => setStep(i));
      return b;
    }),
  );
}
function setStep(i: number): void {
  step = i;
  sync();
}

/** 表示をそろえる（札・説明・工程・重ね・年表の行） */
function sync(): void {
  const [mL, mR] = V.s.m,
    n = V.s.n,
    st = steps(mL, n);
  buildSteps();
  const cur = two() ? null : st[step];
  /* 英字の名前の前は空ける（なしは空けない） */
  const nm = (m: Method) => (m === 'none' ? '' : ' ') + label(m, n);
  show(cap, two() ? `左は${nm(mL)}、右は${nm(mR)}、境目はドラッグで移動` : (cur as (typeof st)[0])[2]);
  const ov = cur?.[3] ?? 'none';
  V.loupeOn = ov === 'loupe';
  lpw.hidden = hint.hidden = !V.loupeOn;
  view.classList.toggle('split', two() && !V.loupeOn);
  view.classList.toggle('loupe', V.loupeOn);
  splitL.hidden = !two();
  splitL.style.left = `${V.s.split * 100}%`;
  V.set({ ov: ov === 'loupe' ? 'none' : ov });
  show(tagL, label(mL, n));
  show(tagR, label(mR, n));
  tagR.hidden = !two();
  nC.setOff(!(usesN(mL) || (two() && usesN(mR))), 'SSAA と MSAA のときだけ使います');
  for (const r of $$<HTMLTableRowElement>('#aa-hist tbody tr')) r.classList.toggle('sel', r.dataset.m === mL);
  lastCost = '';
}

/* ---------- 計算結果（描くたびに。変わったときだけ書く） ---------- */
let lastCost = '';
V.onFrame = (L, R) => {
  const [mL, mR] = V.s.m,
    n = V.s.n,
    a = cost(mL, n, L.shades),
    b = R ? cost(mR, n, R.shades) : null,
    key = `${a.shade}|${a.mem}|${b?.shade}|${b?.mem}`;
  if (key === lastCost) return;
  lastCost = key;
  show(outSh, b ? `${a.shade} / ${b.shade}` : a.shade);
  show(outShs, b ? '左 / 右' : COST_NOTE[mL]);
  show(outMem, b ? `${a.mem} / ${b.mem}` : a.mem);
};

/* ---------- 入力 ---------- */
const modeC = new Choice<'one' | 'cmp'>($('#aa-mode'), (v) => setMode(v));
function setMode(v: 'one' | 'cmp'): void {
  page.dataset.mode = v;
  $('#aa-s1').hidden = v !== 'cmp';
  V.set({ mode: v });
  step = 0;
  sync();
}
const isM = (v: string): v is Method => (METHODS as readonly string[]).includes(v);
const mC = [0, 1].map(
  (k) =>
    new Choice($(`#p-m${k}`), (v) => {
      if (!isM(v)) return;
      const m = V.s.m.slice() as [Method, Method];
      m[k] = v;
      if (k === 0) step = 0;
      V.set({ m });
      sync();
    }),
);
const nC = new Choice($('#p-n'), (v) => {
  V.set({ n: Number(v) });
  sync();
});
const scC = new Choice<SceneKey>($('#p-sc'), (v) => setScene(v));
function setScene(v: SceneKey): void {
  V.set({ scene: v });
  cv.setAttribute('aria-label', SCENE_LABEL[v]);
}
const pxC = new Choice($('#p-px'), (v) => V.set({ px: Number(v) }));
const mvC = new Choice<'1' | '0'>($('#p-mv'), (v) => V.set({ moving: v === '1' }));

/* 保存した設定を戻す */
{
  const m0 = mC[0].value,
    m1 = mC[1].value;
  V.set({
    m: [isM(m0) ? m0 : 'none', isM(m1) ? m1 : 'fxaa'],
    n: Number(nC.value),
    px: Number(pxC.value),
    moving: mvC.value === '1',
  });
  setScene(scC.value);
}

/* ---------- 図の上のドラッグ: 拡大鏡を出しているときは拡大する所、比較では境目 ---------- */
let down = false;
function act(e: PointerEvent): void {
  const b = cv.getBoundingClientRect(),
    x = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)),
    y = Math.max(0, Math.min(1, (e.clientY - b.top) / b.height));
  if (V.loupeOn) V.s.loupe = { x, y };
  else if (two()) {
    V.s.split = Math.max(0.02, Math.min(0.98, x));
    splitL.style.left = `${V.s.split * 100}%`;
  }
  V.redraw();
}
const draggable = () => V.loupeOn || two();
cv.addEventListener('pointerdown', (e) => {
  cv.focus({ preventScroll: true });
  if (!draggable()) return;
  down = true;
  cv.setPointerCapture(e.pointerId);
  act(e);
});
cv.addEventListener('pointermove', (e) => {
  if (down) act(e);
});
for (const n of ['pointerup', 'pointercancel'] as const)
  cv.addEventListener(n, () => {
    down = false;
  });
/* キーボード: ← → で境目か拡大する所、↑ ↓ で拡大する所を上下に */
cv.addEventListener('keydown', (e) => {
  const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0,
    dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0,
    k = e.shiftKey ? 0.1 : 0.02;
  if (!(dx || dy) || !draggable()) return;
  e.preventDefault();
  if (V.loupeOn) {
    const p = V.s.loupe;
    V.s.loupe = { x: Math.max(0, Math.min(1, p.x + dx * k)), y: Math.max(0, Math.min(1, p.y + dy * k)) };
  } else if (dx) {
    V.s.split = Math.max(0.02, Math.min(0.98, V.s.split + dx * k));
    splitL.style.left = `${V.s.split * 100}%`;
  }
  V.redraw();
});

/* ---------- 全画面: 表示の切り替えと設定を浮かぶ枠へ ---------- */
initFullscreen({
  root: $('#aa-stage'),
  btn: $<HTMLButtonElement>('#aa-fs'),
  focus: cv,
  popTitle: '設定',
  pop: () => [$('#aa-aux'), $('#aa-sets'), [$('#p-sc'), $('#p-n'), $('#p-px'), $('#p-mv')]],
});

setMode(modeC.value);
