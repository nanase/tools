/** 「音の位置」の図: 声を出す頭とスピーカを動かし、指向性と距離で録れる音がどう変わるかを聴く */
import { clamp } from '@lib/num/clamp';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { Toggle } from '@lib/ui/toggle';
import { Turn } from '@lib/ui/turn';
import { CM } from './params';
import { mixOf, PATS, type PatId, type Place } from './pickup';
import { drawNear } from './room-plot';
import { PUFF_LIFE, type Puff, posOf, RoomView, type Spot } from './room-view';
import type { Sound } from './sound';
import type { Scene, Stage } from './stage';

const SAY: Record<PatId, string> = {
  omni: 'どの向きの音も同じように拾う',
  card: '正面の音をよく拾う',
  eight: '正面と後ろの音をよく拾う',
};
/** 置き方の例: 口からの距離 [cm]、マイクからスピーカまでの距離 [cm] と正面からの角 [°]、指向性 */
type Example = readonly [cm: number, box: number, deg: number, pat: PatId];
const EXAMPLES: Readonly<Record<string, Example>> = {
  mid: [30, 60, 143, 'card'],
  lip: [5, 60, 143, 'card'],
  far: [200, 60, 143, 'card'],
  back: [30, 60, 180, 'card'],
  side: [30, 60, 90, 'eight'],
};
/** 動かせる距離の範囲 [mm] */
const REACH: Record<'man' | 'box', readonly [number, number]> = { man: [CM.min * 10, CM.max * 10], box: [300, 2000] },
  /** 頭とスピーカの中心が、これより近づかないようにする [mm] */
  APART = 300,
  /** 矢印キーで動かす長さ [mm] */
  STEP = 40,
  /** 音の輪を出す間隔 [s] と、輪を出す最小の大きさ */
  PUFF = 0.42,
  QUIET = 0.08,
  /** 重なりを避けてスピーカを回すときの刻み [rad] */
  AROUND = Math.PI / 36,
  /** 大きさのグラフの左端と右端 [dB] */
  LOW = -40,
  HIGH = 20;
const KEYS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};
const sign = (v: number): string => (v < 0 ? '−' : v > 0 ? '+' : ''),
  dbText = (v: number): string => {
    const d = Math.round(Math.min(v, -LOW));
    if (d <= LOW) return 'ほぼなし';
    return `${sign(d)}${Math.abs(d)} dB`;
  };

export function roomScene(stage: Stage, sound: Sound, hz: () => number): Scene {
  const layer = $('#mph-s-room'),
    plot = $<HTMLCanvasElement>('#mph-fr2'),
    man: Spot = { r: CM.v * 10, a: 0 },
    box: Spot = { r: 600, a: (143 * Math.PI) / 180 },
    hands = { man: $('#mph-man'), box: $('#mph-box') },
    view = new RoomView(stage, PATS.card),
    puffs: Puff[] = [],
    /** 次の輪を出す時刻 [s] */
    next: [number, number] = [0, 0];
  let pat: PatId = 'card',
    noisy = true,
    held: Spot | null = null,
    /** 頭を動かした距離を数値の行へ書いている間 */
    own = false,
    dirty = true;
  const place = (s: Spot): Place => ({ r: s.r / 1000, cos: Math.cos(s.a) });
  const touch = (): void => {
      dirty = true;
    },
    turn = new Turn(
      layer,
      { yaw: -0.12, pitch: 0.62 },
      { yaw: 1.2, low: 0.32, high: 1.45 },
      { prefix: 'mph', perPx: 0.008, perKey: 0.1, changed: touch },
    );
  const pats = new Choice<PatId>($('#mph-pat'), (v) => {
    pat = v;
    change();
  });
  const noise = new Toggle($('#mph-noise'), {
    onChange: (on) => {
      noisy = on;
      part();
      change();
    },
  });
  const group = new ParamGroup<'cm'>(
    [CM],
    ({ cm }) => {
      /* 図で動かした細かい位置は、丸めた値で上書きしない */
      if (own) return;
      man.r = cm * 10;
      part();
      change();
    },
    null,
    { save: false },
  );
  for (const b of $$<HTMLButtonElement>('[data-ex]', $('.mph-ex')))
    b.addEventListener('click', () => {
      const [cm, far, deg, p] = EXAMPLES[b.dataset.ex ?? ''];
      Object.assign(man, { r: cm * 10, a: 0 });
      Object.assign(box, { r: far * 10, a: (deg * Math.PI) / 180 });
      pat = p;
      pats.set(p);
      noisy = true;
      noise.set(true);
      group.set('cm', cm);
      change();
    });

  /** 位置・指向性・スピーカが変わったら、音とグラフを合わせる */
  function change(): void {
    const m = mixOf(PATS[pat], place(man), noisy ? place(box) : null);
    sound.set(m);
    for (const [row, v] of [
      [$('#mph-hall'), m.hall],
      [$('#mph-nz'), m.noiseDb],
    ] as const) {
      const x = v === null ? 0 : clamp((v - LOW) / (HIGH - LOW), 0, 1);
      row.style.setProperty('--x', `${x * 100}%`);
      setText($('output', row), v === null ? 'なし' : dbText(v));
    }
    setText($('#mph-way'), SAY[pat]);
    curve();
    dirty = true;
  }
  function curve(): void {
    const { r, cos } = place(man);
    drawNear(plot, stage.sans, PATS[pat], r, cos, sound.src === 'tone' ? hz() : null);
  }
  /** 朗読のほかは「声」と呼ばない */
  function names(): void {
    const said = sound.src === 'voice' ? '声' : '口からの音';
    setText($('#mph-main'), said);
    setText($('#mph-zero'), `${said}を 0 dB とした大きさ`);
  }

  /* ---------- 頭とスピーカを動かす ---------- */
  /** 頭とスピーカの中心の間の長さ [mm] */
  function gap(a: Spot, b: Spot): number {
    const [p, q] = [a, b].map((s) => posOf({ r: s.r + 95, a: s.a }));
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  }
  /** 頭とスピーカが重なっていたら、マイクからの距離を変えずにスピーカを離す */
  function part(): void {
    const way = Math.sin(box.a - man.a) < 0 ? -1 : 1;
    for (let i = 0; noisy && i < 36 && gap(man, box) < APART; i++) box.a += way * AROUND;
  }
  function moveTo(who: 'man' | 'box', x: number, y: number): void {
    const s = who === 'man' ? man : box,
      to: Spot = { r: clamp(Math.hypot(x, y), ...REACH[who]), a: Math.atan2(y, -x) },
      other = who === 'man' ? box : man,
      far = gap(to, other);
    if (noisy && far < APART && far <= gap(s, other)) return;
    Object.assign(s, to);
    if (who === 'man') {
      own = true;
      group.set('cm', Math.round(to.r / 10));
      own = false;
    }
    change();
  }
  for (const who of ['man', 'box'] as const) {
    const el = hands[who],
      s = who === 'man' ? man : box,
      point = (e: PointerEvent): [number, number] => {
        const b = layer.getBoundingClientRect();
        return view.floorAt(e.clientX - b.left, e.clientY - b.top);
      };
    /** つかんだ所から、口かスピーカの前の面までのずれ */
    let off: readonly [number, number] = [0, 0];
    el.addEventListener('pointerdown', (e) => {
      if (e.button || held) return;
      const [x, y] = point(e),
        [sx, sy] = posOf(s);
      off = [sx - x, sy - y];
      held = s;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (held !== s) return;
      const [x, y] = point(e);
      moveTo(who, x + off[0], y + off[1]);
    });
    for (const k of ['pointerup', 'pointercancel'] as const)
      el.addEventListener(k, () => {
        if (held === s) held = null;
        dirty = true;
      });
    el.addEventListener('keydown', (e) => {
      const d = KEYS[e.key];
      if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const [x, y] = posOf(s);
      moveTo(who, x + d[0] * STEP, y + d[1] * STEP);
    });
  }
  /** つかむ所を、描いた頭とスピーカに重ねる */
  function follow(): void {
    for (const who of ['man', 'box'] as const) {
      const { x, y, size } = view.frameOf(who === 'man' ? man : box, who),
        { style } = hands[who];
      style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
      style.width = style.height = `${Math.round(size)}px`;
    }
    hands.box.hidden = !noisy;
  }

  change();
  return {
    frame(dt, now) {
      if (!RM.matches)
        for (const who of [0, 1] as const) {
          if (now <= next[who]) continue;
          next[who] = now + PUFF;
          const k = sound.level(who);
          if (k > QUIET) puffs.push({ who, t: now, k });
        }
      while (puffs.length && now - puffs[0].t > PUFF_LIFE) puffs.shift();
      if (RM.matches && !dirty) return;
      dirty = view.draw(
        {
          man,
          box: noisy ? box : null,
          pat: PATS[pat],
          pose: turn.pose,
          puffs,
          held: !!held,
          said: sound.src === 'voice' ? '声' : '音',
        },
        dt,
        now,
      );
      follow();
    },
    redraw() {
      names();
      curve();
      dirty = true;
    },
  };
}
