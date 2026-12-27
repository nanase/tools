/**
 * 白金触媒カイロのページのエントリポイント（src/pages/catalytic-warmer.astro）。毎フレーム時間を進め、図を描き直す。
 * グラフと数値は 1 秒に約 15 回にする
 */
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { reserveHeight } from '@lib/ui/keep-height';
import { ParamGroup } from '@lib/ui/param';
import { balanceSvg, type Kind } from './balance';
import { IronFig } from './iron-fig';
import { PARAMS, type PKey } from './params';
import { type Outlook, Session } from './session';
import { CUP, FULL, type Place } from './sim';
import { Surface } from './surface';
import { tempSvg } from './temp-plot';
import { type View, WarmerFig } from './warmer-fig';

initToolPage();

const s = new Session(),
  fig = new WarmerFig($<SVGGElement>('#cw-pt')),
  ironFig = new IronFig($<SVGGElement>('#cw-fe')),
  surface = new Surface($<HTMLCanvasElement>('#cw-surf'));
let kind: Kind = 'pt';

/* ---------- 入力 ---------- */
const params = new ParamGroup<PKey>(PARAMS, (v) => {
  s.V = v.vol;
});
s.V = params.get('vol');

const viewC = new Choice<View>($('#cw-view'), (v) => fig.setView(v));
fig.setView(viewC.value);
const speedC = new Choice($('#cw-speed'), (v) => {
  s.speed = Number(v);
});
s.speed = Number(speedC.value);
const placeC = new Choice<Place>($('#cw-place'), (v) => s.move(v));

/** 隠しても場所を取っておく要素の出し入れ */
const hide = (sel: string, on: boolean): void => $(sel).setAttribute('aria-hidden', String(on));
const setKind = (k: Kind): void => {
  s.light(false);
  kind = k;
  const fe = k === 'fe';
  /* 使い捨てカイロは、袋を開けたときから発熱が始まる */
  if (fe) s.run = true;
  $('#cw-pt').setAttribute('display', fe ? 'none' : '');
  $('#cw-fe').setAttribute('display', fe ? '' : 'none');
  hide('#cw-view', fe);
  hide('#cw-key-pt', fe);
  hide('#cw-key-fe', !fe);
  $('#cw-key-cat').hidden = fe;
  hide('#cw-surf-k', fe);
  $('#cw-no').hidden = !fe;
  txt('#hd-surf', fe ? '使い捨てカイロの反応' : '触媒の表面');
  txt('#cw-fuel-l', fe ? '鉄の残り' : 'ベンジン');
};
const kindC = new Choice<Kind>($('#cw-kind'), setKind);
setKind(kindC.value);

/* あぶるボタン: 押している間だけ炎を当てる */
const AUTO_MS = 3000;
const fire = $<HTMLButtonElement>('#cw-fire'),
  isPress = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Enter';
fire.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || fire.disabled) return;
  e.preventDefault();
  fire.setPointerCapture(e.pointerId);
  s.light(true);
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'] as const)
  fire.addEventListener(ev, () => s.light(false));
fire.addEventListener('keydown', (e) => {
  if (!isPress(e)) return;
  e.preventDefault();
  if (!e.repeat) s.light(true);
});
fire.addEventListener('keyup', (e) => {
  if (isPress(e)) s.light(false);
});
/* 押し続けられない支援技術のクリック（detail が 0）では、決まった時間だけあぶる */
fire.addEventListener('click', (e) => {
  if (e.detail !== 0 || s.flame) return;
  s.light(true);
  setTimeout(() => s.light(false), AUTO_MS);
});
/* タッチの長押しでメニューを出さない */
fire.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => s.light(false));

const bagBtn = $<HTMLButtonElement>('#cw-bag'),
  refuel = $<HTMLButtonElement>('#cw-refuel');
bagBtn.addEventListener('click', () => {
  s.toggleBag();
  values();
});
refuel.addEventListener('click', () => {
  s.refuel();
  values();
});
$('#cw-reset').addEventListener('click', () => {
  s.reset();
  s.run = kind === 'fe';
  values();
});

/* 広い画面以外では、操作をグラフのすぐ下に置く（初めの 1 回はページの中のスクリプトが移す） */
const ctl = $('#cw-ctl'),
  wideHome = $('.cw-figp'),
  narrow = widthQuery('--not-pc');
narrow.addEventListener('change', () => (narrow.matches ? $('#cw-ctl-at') : wideHome).append(ctl));

/* ---------- 値と状態 ---------- */
const outHtml = (o: Outlook): string =>
  `${o.lead}${o.key ? `<b${o.tone ? ` class="cw-${o.tone}"` : ''}>${o.key}</b>` : ''}${o.tail ?? ''}`;
const out = $('#cw-out');
reserveHeight(
  out,
  [
    '<b>あぶる</b>ボタンを 3 秒ほど長押しすると反応が始まる',
    '<b>あぶる</b>ボタンを 3 秒ほど長押しすると室内に出して反応を始める',
    '今、袋から出してポケットに入れても<b>あぶり直しが必要な見込み</b>',
  ],
  { html: true },
);

const BAG_IN = 'M5 6h14v14H5zM5 9h14M9 4h6';
const BAG_OUT = 'M5 9v11h14V9M12 15V3M8 7l4-4 4 4';
/** 「袋に残す空気」を使えない表示にしているか */
let volOff = false;
function values(): void {
  const { w, iron } = s,
    fe = kind === 'fe',
    st = fe ? s.ironStatus : s.status,
    bagged = !!w.bag;
  $('#cw-st').classList.toggle('on', st.on);
  txt('#cw-st-t', st.text);
  html(out, outHtml(fe ? s.ironOutlook : s.outlook));
  if (placeC.value !== w.place) placeC.set(w.place);

  txt('#cw-fire-t', s.flame ? `${s.flameT.toFixed(1)} 秒` : '長押し');
  fire.disabled = bagged || fe;
  txt('#cw-bag-t', bagged ? '袋から出す' : '袋に入れる');
  $('#cw-bag-i').setAttribute('d', bagged ? BAG_OUT : BAG_IN);
  const no = s.noRefuel;
  refuel.disabled = fe || !!no;
  txt('#cw-refuel-t', fe ? '' : no || `+${Math.min(CUP, FULL - w.fuel).toFixed(1)} mL`);
  /* 毎回呼ぶと入力のメッセージが消えるので、変わったときだけにする */
  if (bagged !== volOff) {
    volOff = bagged;
    params.setOff('vol', bagged, bagged ? '袋から出すと変更可' : '');
  }

  html('#cw-body', `${Math.round(fe ? iron.T : w.Tb)}<small>℃</small>`);
  html('#cw-fuel-v', fe ? `${Math.round(iron.left * 100)}<small>%</small>` : `${w.fuel.toFixed(1)}<small>mL</small>`);
  html('#cw-air', `${((fe ? iron : w).x * 100).toFixed(1)}<small>%</small>`);
}

/** 前に描いたときの値。同じなら描き直さない */
const last = new Map<string, string>();
/** 表示領域いっぱいにグラフを描く。of は、グラフを決める値 */
function plot(id: string, of: readonly unknown[], draw: (W: number, H: number) => string): void {
  if (away.has($(`#${id}-w`))) return;
  const box = $(`#${id}-w`),
    W = box.clientWidth,
    H = box.clientHeight;
  if (!W || !H) return;
  const key = [W, H, kind, ...of].join();
  if (last.get(id) === key) return;
  last.set(id, key);
  const svg = $(`#${id}`);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = draw(W, H);
}

/* ---------- 毎フレーム ---------- */
/** 画面の外にある図。描かずに時間だけ進める */
const away = new Set<Element>();
const watch = new IntersectionObserver(
  (es) => {
    for (const e of es) {
      if (e.isIntersecting) away.delete(e.target);
      else away.add(e.target);
    }
  },
  { rootMargin: '200px' },
);
const figBox = $('.cw-fig'),
  surfBox = $('#cw-surf-w');
for (const el of [figBox, surfBox, $('#cw-bal-w'), $('#cw-temp-w')]) watch.observe(el);

const PLOT_MS = 66;
let drawn = Number.NEGATIVE_INFINITY;
values();
frameLoop(
  (dt, now) => {
    s.tick(dt);
    if (!away.has(figBox)) {
      if (kind === 'fe') ironFig.draw(s.iron);
      else fig.draw(s.w, dt, s.flame);
    }
    if (kind === 'pt' && !away.has(surfBox)) surface.draw(s.w, dt);
    if (now - drawn < PLOT_MS) return;
    drawn = now;
    values();
    const { w, iron } = s;
    plot('cw-bal', [w.T, w.Tb, w.x, w.fuel, w.place, iron.T, iron.x, iron.left], (W, H) => balanceSvg(s, kind, W, H));
    plot('cw-temp', [w.t, s.speed, s.hist.length, s.marks.length], (W, H) => tempSvg(s, kind, W, H));
  },
  { maxDt: 0.1 },
).start();
