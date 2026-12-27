/** ボックス＝ミュラー法のページのエントリポイント: 地図で場所を選ぶ → 分布の計算 → 山・地図・計算結果 */
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, setHtml, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { forget, store, storeToggle } from '@lib/ui/store';
import { storedNumbers } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { P_INF, superellipse } from './curve';
import { Hill } from './hill';
import { MapFig } from './map-fig';
import { KNOWN, knownAt, nameOf, percent, radiusFormula, type Spot, Y_TOP } from './place';
import { radiusOf } from './radius';
import { Sim } from './sim';

initToolPage();

/** 保存のキー。選んだ場所を [p, y] で持つ */
const KEY = 'spot';
const saved = storedNumbers(KEY, 2),
  ok = saved && saved[0] >= 0.5 && saved[0] <= P_INF && saved[1] >= -1 && saved[1] <= Y_TOP;
const spot: Spot = { p: ok ? saved[0] : 2, y: ok ? saved[1] : 0, bent: false };
const sim = new Sim();
const hill = new Hill($('#bm-hill'), sim, {
  naming: () => nameOf(spot),
  onBend(rho) {
    spot.bent = true;
    sim.aim(rho, sim.radius, true);
    show();
  },
  onTurn: () => view.set(''),
});
const map = new MapFig($('#bm-map'), go);

/** 地図の場所を選ぶ */
function go(p: number, y: number, snap = RM.matches): void {
  Object.assign(spot, { p, y, bent: false });
  if (p === 2 && y === 0) forget(KEY);
  else store(KEY, [p, y]);
  sim.aim(superellipse(p), radiusOf(p, y), snap);
  show(snap);
}
function show(snap?: boolean): void {
  const { name, independent } = nameOf(spot);
  /* 選択は保存せず、場所（KEY）から決める。choose で空にしておかないと、前に押した分布が次に開いたときに戻る */
  known.choose(knownAt(spot)?.id ?? '');
  map.show(spot, snap);
  hill.update();
  setText('#bm-name', name);
  setText('#bm-ind', independent ? '独立' : '独立でない');
  /* 円では、曲線を広げる倍率がそのまま半径になる */
  setText('#bm-kind', spot.p === 2 && !spot.bent ? '半径' : '倍率');
  setHtml('#bm-eq', radiusFormula(spot));
  setText('#bm-far', percent(sim.far));
}

const known = choice<string>('known', (id) => {
  const k = KNOWN.find((q) => q.id === id);
  if (k) go(k.p, k.y);
});
const view = new Choice<string>($('#bm-view'), (v) => hill.look(v === 'top'));
const one = $('#bm-one');
new Toggle(one, { onChange: (on) => hill.step(on) });
storeToggle(one);
onThemeChange(() => {
  map.recolor();
  hill.wake();
});
go(spot.p, spot.y, true);
void hill.start();
