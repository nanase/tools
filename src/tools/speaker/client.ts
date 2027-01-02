/** スピーカのページのエントリポイント: 選んだ箱・見え方・電流と、鳴っている音 → 立体図・グラフ */
import { watchGLLoss } from '@lib/gfx/context-loss';
import { glFailText } from '@lib/gfx/gl';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, setHtml, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { cssVars } from '@lib/ui/theme';
import { Turn } from '@lib/ui/turn';
import { Desk } from './desk';
import { BOX_SAY, FEED_SAY, type Feed } from './labels';
import { type Box, type BoxId, boxOf, level, PEAK } from './model';
import type { Now } from './motion';
import { Mover } from './mover';
import { drawCurve, RATE, Trace } from './plot';
import { HOME, LIMIT, placeOf, Theater, travel } from './theater';

initToolPage();

/* ---------- 状態 ---------- */
const stage = $('#spk-stage'),
  cv = $<HTMLCanvasElement>('#spk-gl'),
  chart = $<HTMLCanvasElement>('#spk-cv'),
  sans = cssVars()('--sans', 'sans-serif'),
  /** グラフを図の下へ置く幅。style.css の境目と同じ */
  small = widthQuery('--max-720');
/** スピーカユニットだけを見ているか */
let unit = false,
  pick: BoxId = 'twoway',
  cut = false,
  /** 切り開いた割合 0〜1 */
  open = 0,
  feed: Feed = 'slow',
  /** 図に使う、動きの倍率 */
  gain = 1,
  /** グラフを描き直すか */
  dirty = true;
const box = (): Box => boxOf(unit ? 'bare' : pick);

/* ---------- 音 ---------- */
let wired = false;
const desk: Desk = new Desk(box(), () => {
  if (wired) heard();
});
const mover = new Mover(desk.sound, box(), desk.hz);
/** 再生・音源・周波数が変わった */
function heard(): void {
  mover.tune(box(), desk.hz);
  if (unit && desk.sound.on && feed !== 'sound') setFeed('sound');
  show();
}

/* ---------- 文とグラフ ---------- */
function show(): void {
  setText($('#spk-say'), unit ? FEED_SAY[feed] : BOX_SAY[pick]);
  const d = Math.round(level(box(), desk.hz));
  setHtml($('#spk-db'), `${desk.hz} Hz <b>${d < 0 ? '−' : '+'}${Math.abs(d)} dB</b>`);
  dirty = true;
}
const trace = new Trace(),
  /** 記録に入れる値。コーンは、図と同じ位置を使い、動きの幅を 1 とする */
  mark = (n: Now, boost: number): [number, number] => [
    (n.i / PEAK) * 0.85,
    placeOf(n.x, boost, 'bare', open) / travel(open),
  ];
/** 最後に記録した値 */
let last: readonly [number, number] | null = null,
  owed = 0;
/** 記録を、同じ電流が前から続いていた形で始める。電池と曲は、止まった所から始める */
function rewind(): void {
  const steady = !desk.live && (feed === 'slow' || feed === 'sound'),
    at = (ago: number): [number, number] => {
      const { now, boost } = mover.before(ago, feed);
      gain = boost;
      return mark(now, boost);
    };
  trace.fill(steady ? at : undefined);
  last = steady ? at(0) : null;
}
function record(now: Now, boost: number, dt: number): void {
  const to = mark(now, boost),
    from = last ?? to;
  owed += dt * RATE;
  const n = Math.floor(owed);
  owed -= n;
  if (!n) return;
  /* 1 コマに 2 点以上を入れるときは、前のコマとの間を直線でつなぐ */
  for (let k = 1; k <= n; k++) trace.put(from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n);
  last = to;
}

/* ---------- 選択 ---------- */
/** ゆっくりの電流の始まりの位相。動きを減らす設定では、いちばん前へ出た所で止めて見せる */
const from = (): number => (RM.matches ? 0 : -Math.PI / 2);
const feeds = new Choice<Feed>($('#spk-feed'), (v) => setFeed(v));
function setFeed(v: Feed): void {
  const was = feed;
  feed = v;
  feeds.set(v);
  if (v !== 'sound' && desk.sound.on) desk.play(false);
  if (v !== was) mover.restart(from());
  rewind();
  show();
}
function setView(): void {
  stage.classList.toggle('spk-unit', unit);
  $('#spk-box').hidden = unit;
  $('#spk-feed').hidden = !unit;
  setText($('#spk-cap'), unit ? '電流とコーンの動き' : '低音の出方');
  desk.sound.setBox(box());
  mover.tune(box(), desk.hz);
  mover.restart(from());
  if (unit) setFeed(desk.sound.on ? 'sound' : 'slow');
  show();
}
new Choice<'enc' | 'unit'>($('#spk-tab'), (v) => {
  unit = v === 'unit';
  setView();
});
new Choice<BoxId>($('#spk-box'), (v) => {
  pick = v;
  setView();
});
new Choice<'out' | 'cut'>($('#spk-cut'), (v) => {
  cut = v === 'cut';
  dirty = true;
});
const turn = new Turn(stage, HOME, LIMIT, { prefix: 'spk', perPx: -0.006, perKey: 0.08 });

/* ---------- 図 ---------- */
const theater = new Theater(cv, $<HTMLCanvasElement>('#spk-ov'), sans);
let drawable = false;
const gl = watchGLLoss(
  cv,
  { msg: $('#spk-msg'), view: stage, busy: $('#spk-busy') },
  {
    kept: () => false,
    stop: () => {
      drawable = false;
    },
  },
);
const frames = frameLoop(
  (dt) => {
    const w = cv.clientWidth,
      h = cv.clientHeight,
      b = box(),
      live = desk.live,
      /* 動きを減らす設定では、音を鳴らす間だけ動かす */
      still = RM.matches && !desk.sound.on,
      battery = unit && (feed === 'plus' || feed === 'minus'),
      /* 止めた図の電池は、落ち着いた所まで一度に進める */
      m = mover.step(still ? (battery ? 10 : 0) : dt, { feed: unit ? feed : null, live, cut }),
      now = m.at(0);
    /* 倍率が替わるときは、コーンの位置が跳ばないように寄せる */
    gain += (m.boost - gain) * (still || !dt ? 1 : 1 - Math.exp(-dt * 6));
    open = RM.matches ? Number(cut) : Math.max(0, Math.min(1, open + (cut ? dt : -dt) / 0.9));
    if (drawable)
      theater.draw({
        id: b.id,
        unit,
        open,
        at: m.at,
        boost: gain,
        heat: unit ? Math.min(1, Math.abs(now.i) / PEAK) : 0,
        pose: turn.pose,
        w,
        h,
        pad: small.matches
          ? { left: 6, right: 6, top: unit ? 96 : 150, bottom: 66 }
          : { left: 20, right: 330, top: 92, bottom: 34 },
        dt,
      });
    setText($('#spk-rate'), `図の速さ 1/${m.slow}・コーンの動き ${m.boost} 倍`);
    /* 外観では空気を描かないので、凡例も場所を残して隠す（style.css の [inert]） */
    $('#spk-air').inert = open <= 0.9;
    $('#spk-db').hidden = live || unit;
    $('#spk-liv').hidden = !desk.sound.on;
    desk.pitch(!live && (!unit || feed === 'sound'));
    if (unit) {
      if (!still) record(now, gain, dt);
      else if (dirty) {
        /* 止めた図では、選んだ条件が続いている形で引き直す */
        if (battery) trace.fill(() => mark(now, gain));
        else rewind();
        dirty = false;
      }
      trace.draw(chart);
    } else if (dirty || desk.sound.on) {
      drawCurve(chart, b, live ? null : desk.hz, desk.sound.spectrum(), sans);
      dirty = false;
    }
  },
  { maxDt: 0.05 },
);
new ResizeObserver(() => {
  dirty = true;
}).observe(chart);
/* 図が画面の外にある間は描かない */
new IntersectionObserver((es) => {
  if (es.at(-1)?.isIntersecting) frames.resume();
  else frames.cancel();
}).observe(stage);

wired = true;
setView();
theater.init().then(
  () => {
    if (gl.lost) return;
    drawable = true;
    $('#spk-busy').hidden = true;
  },
  (e: unknown) => gl.fail(e, glFailText(e, '立体図', '音とグラフは使えます。')),
);
