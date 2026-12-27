/**
 * ステートマシンのページのエントリポイント。場面を選び、入力のボタン（絵の中の部品も）を押すと、場面の絵が動き、
 * 状態遷移図の今の状態と、たどった矢印が光る。時間で移る状態は円の周りの輪が減り、なくなると次の状態へ移る。
 * 「自動」の間は場面ごとに決めた順で入力を押し続ける。手で押すと「自動」を切る
 */
import { perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { $, $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { forget, store } from '@lib/ui/store';
import { storedString } from '@lib/ui/stored';
import { setSound, sfx, soundHidden, soundOn, unlockSound } from './audio';
import { diagramSvg, lightDiagram, ringPath } from './diagram';
import type { Anim, Kit, Scene, Tr } from './kit';
import { DEF_ID, onInput, onTime, SCENE, shownEdge, stateName } from './scenes';
import { evButtons, pickerFace, sceneSvg } from './view';

initToolPage();

const root = $('#sm'),
  pickBtn = $<HTMLButtonElement>('#sm-pick'),
  menu = $('#sm-menu'),
  scn = $('#sm-scn'),
  scss = $('#sm-scss'),
  evs = $('#sm-evs'),
  sdw = $('#sm-sd'),
  nowEl = $('#sm-now'),
  evEl = $('#sm-ev'),
  ncEl = $('#sm-nc'),
  autoBtn = $<HTMLButtonElement>('#sm-auto'),
  sndBtn = $<HTMLButtonElement>('#sm-snd');

const A = {
  sc: SCENE[DEF_ID] as Scene,
  /** 今の状態と、入った時刻 [ms] */
  s: '',
  t0: 0,
  auto: true,
  an: {} as Anim,
  /** 最後に状態を動かした（動かそうとした）入力か時間のラベル */
  ev: '',
  /** 受け付けない入力を受けた時刻（0 はなし） */
  nc: 0,
  nextAuto: 0,
  ai: -1,
  tl: 0,
  sd: null as SVGSVGElement | null,
  svg: null as SVGSVGElement | null,
};
const kit = (dt = 0): Kit => ({ an: A.an, t0: A.t0, dt, sfx });

/* ---------- 動き ---------- */
function fire(ev: string, manual: boolean): void {
  if (manual && A.auto) setAuto(false);
  const sc = A.sc,
    k = onInput(sc, A.s, ev),
    t: Tr | null = k >= 0 ? sc.tr[k] : null;
  A.ev = sc.evs.find((e) => e.id === ev)?.lb ?? ev;
  sc.event?.(ev, t, kit());
  const b = evs.querySelector<HTMLElement>(`[data-ev="${ev}"]`);
  if (b && !RM.matches) {
    b.classList.remove('fl', 'nc');
    void b.offsetWidth;
    b.classList.add(t ? 'fl' : 'nc');
  }
  if (k >= 0) go(k);
  else {
    A.nc = perfNow();
    status(true);
  }
}
function go(k: number): void {
  const t = A.sc.tr[k];
  A.s = t[2];
  A.t0 = perfNow();
  A.nc = 0;
  if (A.sd) lightDiagram(A.sd, A.s, shownEdge(A.sc, k));
  A.sc.enter?.(A.s, t, kit());
  status(false);
}
function status(none: boolean): void {
  nowEl.textContent = stateName(A.sc, A.s);
  evEl.textContent = A.ev || '—';
  ncEl.style.visibility = none ? 'visible' : 'hidden';
}
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(60, now - (A.tl || now));
  A.tl = now;
  const sd = A.sd,
    svg = A.svg;
  if (!sd || !svg) return;
  const sc = A.sc,
    st = sc.states.find((x) => x.id === A.s);
  if (!st) return;
  /* 時間で移る状態: 輪を減らし、なくなったら移る */
  const k = onTime(sc, A.s),
    ring = $<SVGPathElement>('[data-tmr]', sd);
  if (k >= 0) {
    const t = sc.tr[k],
      p = Math.min(1, (now - A.t0) / (t[1].after ?? 1));
    ring.setAttribute('d', ringPath(st.x, st.y, 1 - p));
    ring.style.visibility = 'visible';
    if (p >= 1) {
      A.ev = t[3].lb ?? '';
      go(k);
    }
  } else ring.style.visibility = 'hidden';
  /* 受け付けない入力: 今の状態の円を揺らし、上に「変化なし」 */
  const nc = $<SVGTextElement>('[data-nc]', sd),
    on = A.nc > 0 && now - A.nc < 1100;
  nc.style.visibility = on ? 'visible' : 'hidden';
  const g = $<SVGGElement>(`[data-st="${A.s}"]`, sd);
  if (on) {
    nc.setAttribute('x', String(st.x));
    nc.setAttribute('y', String(st.y - 50));
    const e = now - A.nc,
      dx = RM.matches ? 0 : Math.sin(e / 30) * 3 * Math.max(0, 1 - e / 400);
    g.setAttribute('transform', `translate(${st.x + dx} ${st.y})`);
  } else g.setAttribute('transform', `translate(${st.x} ${st.y})`);
  sc.frame?.(svg, A.s, now, kit(dt));
  if (A.auto && now > A.nextAuto) {
    const list = sc.auto;
    A.ai = (A.ai + 1) % list.length;
    fire(list[A.ai][0], false);
    A.nextAuto = now + list[(A.ai + 1) % list.length][1];
  }
}

/* ---------- 場面 ---------- */
function setScene(sc: Scene, save: boolean): void {
  sfx.humOff();
  A.sc = sc;
  A.an = {};
  A.ev = '';
  A.ai = -1;
  A.nc = 0;
  A.s = sc.states[0].id;
  A.t0 = perfNow();
  scn.className = `sm-scn edge sc-${sc.id}`;
  scss.textContent = sc.css ?? '';
  scn.innerHTML = sceneSvg(sc);
  evs.innerHTML = evButtons(sc);
  sdw.innerHTML = diagramSvg(sc);
  pickBtn.innerHTML = pickerFace(sc);
  for (const c of $$('[data-sc]', menu)) c.setAttribute('aria-pressed', String(c.dataset.sc === sc.id));
  A.sd = $<SVGSVGElement>('svg', sdw);
  A.svg = $<SVGSVGElement>('svg', scn);
  lightDiagram(A.sd, A.s, -1);
  status(false);
  A.nextAuto = perfNow() + sc.auto[0][1];
  sc.enter?.(A.s, null, kit());
  if (!save) return;
  if (sc.id === DEF_ID) forget('sid');
  else store('sid', sc.id);
}
function setAuto(v: boolean): void {
  A.auto = v;
  A.nextAuto = perfNow() + 600;
  autoBtn.setAttribute('aria-pressed', String(v));
}

/* ---------- 場面のメニュー ---------- */
function openMenu(v: boolean): void {
  menu.hidden = !v;
  pickBtn.setAttribute('aria-expanded', String(v));
  if (v) menu.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
}
pickBtn.addEventListener('click', () => openMenu(menu.hasAttribute('hidden')));
menu.addEventListener('click', (e) => {
  const c = (e.target as Element).closest<HTMLElement>('[data-sc]');
  if (!c) return;
  openMenu(false);
  pickBtn.focus();
  const sc = SCENE[c.dataset.sc ?? ''];
  if (sc && sc !== A.sc) setScene(sc, true);
});
document.addEventListener('click', (e) => {
  if (!menu.hasAttribute('hidden') && !(e.target as Element).closest('.sm-pk')) openMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !menu.hasAttribute('hidden')) {
    openMenu(false);
    pickBtn.focus();
  }
});
/* メニューの中は矢印キーで移る */
menu.addEventListener('keydown', (e) => {
  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
  const cs = $$<HTMLElement>('[data-sc]', menu),
    i = cs.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
  cs[(i + d + cs.length) % cs.length].focus();
});

/* ---------- 入力 ---------- */
root.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('#sm-evs [data-ev], #sm-scn [data-ev]');
  if (b?.dataset.ev) fire(b.dataset.ev, true);
});
scn.addEventListener('keydown', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-ev]');
  if (b?.dataset.ev && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    fire(b.dataset.ev, true);
  }
});
autoBtn.addEventListener('click', () => setAuto(!A.auto));
sndBtn.addEventListener('click', () => {
  const v = !soundOn();
  setSound(v);
  sndBtn.setAttribute('aria-pressed', String(v));
});
document.addEventListener('visibilitychange', () => soundHidden(document.hidden));
/* 音はページで最初に何か操作した時点で鳴り始める（音のボタンで切った後は鳴らさない） */
for (const t of ['pointerdown', 'keydown', 'click'] as const)
  document.addEventListener(t, unlockSound, { capture: true, once: true });

const saved = storedString('sid');
setScene(saved !== undefined && SCENE[saved] ? SCENE[saved] : SCENE[DEF_ID], false);
requestAnimationFrame(frame);
