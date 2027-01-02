/** 画面から分子までを拡大する図。画面と画素は screen.ts、層と分子は lib/gfx/rods.ts で描き、拡大の途中で重ねて切り替える */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { srgbToLinear } from '@lib/gfx/color';
import { text } from '@lib/gfx/figure-marks';
import { orbit, Stack, unit, type V3 } from '@lib/gfx/rods';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { mix, smooth } from '@lib/num/mix';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { type Area, FigureNotes, type Pt, type Spot } from '@lib/ui/figure-notes';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { KEY_STEP, MAX, pinchStep, Steps, wheelStep } from '@lib/ui/zoom-steps';
import { Bench, HALF, Z } from './bench';
import { Cell, KIND } from './cell';
import { CH, Clock, CW, DIGIT, DIGIT_MID } from './clock';
import { AXES } from './light';
import { arrows, layers, roundTrip } from './marks';
import { Swarm } from './mol';
import { Screen } from './screen';
import { MOLECULE, WORDS } from './words';
import { bar, clockSpots, molecule, pixelSpots, type Rect } from './zoom-marks';

/** 図に映すもの。2 色なら時計、カラーなら写真 */
export interface Subject {
  mono: boolean;
  photo: HTMLImageElement | null;
}
/** ページが図を動かす手 */
export interface Figure {
  /** 映すものを入れ替える */
  set(s: Subject): void;
  /** 描くかどうか。隠れている間と画面の外では止める */
  run(on: boolean): void;
}

/** カラーの画面の画素の数と、1 画素の幅 [mm] */
const GRID: [number, number] = [960, 600];
const PITCH = 0.25;
/** 時計の画面の幅 [mm] */
const CLOCK_W = 60;
/** 立体を見る距離。層と分子 */
const [FAR, FAR_MOL] = [17, 14];

/** 「画面」の段での、画面の高さ */
const fitHeight = (A: Area, tall: boolean, asp: number): number =>
  Math.min((A.w - (tall ? 44 : 120)) / asp, A.h - (tall ? 130 : 96));
/** 分子の図の幅にあたる長さ [nm] */
const molWidth = (z: number, A: Area): number => (mix(8, 3.3, smooth(2.45, 3, z)) * A.w) / Math.min(A.h, A.w * 1.15);

/** 立体を見る向き [rad]。a・e は初めの横と縦の角度、lo・hi は縦の範囲。横の範囲は ±SIDE_MAX */
interface View {
  a: number;
  e: number;
  lo: number;
  hi: number;
}
const SIDE_MAX = 1.35;
const layerView = (tall: boolean): View =>
  tall ? { a: 0.5, e: 0.5, lo: 0.15, hi: Math.PI / 2 - 0.001 } : { a: -0.94, e: 0.24, lo: -0.5, hi: 1 };
const molView = (mono: boolean): View => ({ a: mono ? -1 : -0.22, e: mono ? 0.16 : 0.12, lo: -0.9, hi: 1.1 });

export function mountZoom(): Figure {
  const box = $('#lcd-zoom');
  const hit = $('#lcd-zoom-hit');
  const [screenCv, layerCv, molCv, over] = ['screen', 'layer', 'mol', 'ov'].map((k) =>
    $<HTMLCanvasElement>(`#lcd-zoom-${k}`),
  );
  const screen = new Screen(screenCv);
  const st = new Stack(layerCv);
  const sm = new Stack(molCv, true);
  const bench = new Bench(st, box.clientWidth < 560);
  const clock = new Clock();
  const swarm = new Swarm([5, 4, 5]);
  const notes = new FigureNotes($('#lcd-zoom-note'), () => loop.start());
  const zoomer = $<HTMLInputElement>('#lcd-z');
  const volter = $<HTMLInputElement>('#lcd-v');
  /** 電圧がないときの、層の中央の分子の向き */
  const rest = { mono: new Cell('tn').at(0.5), color: new Cell('ips').at(0.5) };

  let running = false;
  let mono = false;
  let photo: HTMLImageElement | null = null;
  /** 拡大の位置（lib/ui/zoom-steps.ts）と、その行き先 */
  let z = 0;
  let goal = 0;
  /** 行き先を追う速さ [1/s]。手で拡大している間は速くする */
  let pace = 3.4;
  /** 拡大する画素の、画面の中の位置（0〜1）と、その色 */
  let pick: Pt = [480.5 / GRID[0], 300.5 / GRID[1]];
  /** 画面の中で拡大の中心にしている位置。拡大の途中で pick が変わったら、少しずつ追う */
  let look: Pt = pick;
  /** 最後に描いた画面の位置と大きさ */
  let shown: Rect = [0, 0, 1, 1];
  let vals = [0, 0, 0];
  let level = 1;
  /** 立体を見る向きの、初めの向きからの差 [rad] */
  let az = 0;
  let el = 0;
  /** 分子の図を見る向き */
  let eye: V3 = [0, 0, 1];
  /** 映すものを替えた直後。分子の向きがつり合うまで一度に進める */
  let fresh = true;
  let near = '0';
  const steps = new Steps();

  const one = document.createElement('canvas');
  one.width = one.height = 1;
  /** 選んだ画素の色を読む。画面の絵は、写真を画素の数に合わせて置いている */
  function read(): void {
    const c = one.getContext('2d', { willReadFrequently: true });
    if (!c || !photo) return;
    c.drawImage(photo, pick[0] * photo.width - 0.5, pick[1] * photo.height - 0.5, 1, 1, 0, 0, 1, 1);
    vals = [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }
  /** 分子の図で見る部分。電圧のいちばん高いセグメントか副画素 */
  const top = (): number => {
    const v = bench.volt.slice(0, mono ? 7 : 3);
    return Math.max(0, v.indexOf(Math.max(...v)));
  };
  /** 分子にかかる電圧を決める。時計の表示が変わっている間は true */
  function setVolts(dt: number): boolean {
    if (mono) {
      clock.time();
      const on = clock.step(dt);
      if (on) screen.image(clock.draw());
      bench.volt = Array.from({ length: 8 }, (_, i) => (i < 7 ? clock.lv[DIGIT * 7 + i] * level * KIND.tn.vmax : 0));
      return on;
    }
    const t = screen.tone;
    if (!t) return false;
    screen.volts(level);
    bench.volt = vals.map((v, k) => {
      const tone = screen.map[k][Math.round(srgbToLinear(v / 255) * 64)];
      return t[Math.round(tone * 64)] * level;
    });
    return false;
  }

  /** 図の中心と、立体の投影をずらす量 */
  interface Frame {
    w: number;
    h: number;
    tall: boolean;
    A: Area;
    mid: Pt;
    shift: Pt;
    dpr: number;
  }
  /** 画面から画素（数字）まで。画面の位置と、拡大する点を返す */
  function drawScreen({ w, h, tall, A, mid, dpr }: Frame): { R: Rect; at: Pt; mm: number } {
    const asp = mono ? CW / CH : GRID[0] / GRID[1];
    const fit = fitHeight(A, tall, asp) * (mono ? 0.55 : 1) * asp;
    /* 1 画素（2 色では 1 桁）が図の 6 割ほどになるまで広げる */
    const last = Math.min(A.w, A.h) * 0.62 * (mono ? 1.25 : 1);
    const part = mono ? (2 * HALF.mono[1] * 164) / CW : 1 / GRID[0];
    const W = fit * (last / part / fit) ** clamp(z, 0, 1);
    const cen: Pt = mono ? [DIGIT_MID[0] / CW, DIGIT_MID[1] / CH] : look;
    /* 選んだ点を、拡大しながら図の中央へ寄せる */
    const k = Math.max(1, W / fit);
    const at: Pt = [mid[0] + ((cen[0] - 0.5) * fit) / k, mid[1] + ((cen[1] - 0.5) * (fit / asp)) / k];
    const R: Rect = [at[0] - cen[0] * W, at[1] - (cen[1] * W) / asp, W, W / asp];
    shown = R;
    const alpha = 1 - smooth(1.02, 1.16, z);
    screenCv.style.opacity = String(alpha);
    if (alpha > 0)
      screen.draw(
        {
          rect: R,
          grid: GRID,
          axis: AXES[mono ? 'tn' : 'ips'][1],
          film: [mid[0], mid[1], 0, 1],
          fsz: [9999, 9999],
          on: [1, mono ? level : 1, 1, 1],
          mono,
          bezel: (mono ? 18 : 14) * k ** 0.9,
          hold: 0,
          soft: 1,
        },
        w,
        h,
        dpr,
      );
    return { R, at, mm: (mono ? CLOCK_W : PITCH * GRID[0]) / W };
  }
  function drawLayers({ w, h, tall, A, shift, dpr }: Frame): void {
    const alpha = smooth(1, 1.08, z) * (1 - smooth(2.42, 2.62, z));
    layerCv.style.opacity = String(alpha);
    if (alpha <= 0) return;
    [st.w, st.h] = [w, h];
    /* 正面から見た画素を、傾けながら層に分ける。その後、分子の群れへ近づく */
    const tilt = smooth(1.08, 1.9, z);
    const fly = smooth(2, 2.6, z);
    const fz = Z.front[bench.look];
    const spot = bench.spots()[top()] ?? { x: 0, y: 0 };
    const at: V3 = [spot.x * fly, (mono ? spot.y : 0) * fly, mix(mix(fz, fz / 2, tilt), (Z.lo + Z.hi) / 2, fly)];
    const v = layerView(tall);
    const a = clamp((v.a + az) * tilt, -SIDE_MAX, SIDE_MAX);
    const e = clamp(mix(tall ? Math.PI / 2 : 0, v.e + el, tilt), v.lo, v.hi);
    const o = orbit(at, a, e, FAR, tall);
    /* 真上から見る始まりでは、上の向きを図の上に合わせる */
    const up: V3 = tall ? [o.up[0] * tilt, mix(1, o.up[1], tilt), o.up[2] * tilt] : o.up;
    const need = Math.max(tall ? 5.5 : mono ? 3.6 : 3.3, ((tall ? 3.7 : 4.5) * A.h) / A.w);
    const last = Math.min(A.w, A.h) * 0.62 * (mono ? 1.25 : 1);
    const flat = ((mono ? 2 * HALF.mono[1] : 1.8) * A.h) / last;
    const high = (mix(mix(flat, need, tilt), 0.55, fly) * h) / A.h;
    const aside = tilt * (1 - fly);
    st.camera(
      o.eye,
      at,
      up,
      2 * Math.atan(high / 2 / FAR),
      shift[0] + (tall ? 0.24 * aside : 0),
      shift[1] + (tall ? 0.07 : -0.07) * aside,
    );
    bench.draw(dpr, tilt);
  }
  function drawMolecules({ w, h, tall, A, shift, dpr }: Frame, dt: number): boolean {
    const alpha = smooth(2.4, 2.62, z);
    molCv.style.opacity = String(alpha);
    if (alpha <= 0) return false;
    [sm.w, sm.h] = [w, h];
    swarm.step(RM.matches ? 0 : dt);
    /* 層を見る向きから、変わり方の分かる向きへ回り込む。カラーは画面に平行な面の中で回り、2 色は前後に起き上がる */
    const t = smooth(2.45, 3, z);
    const [u, v] = [layerView(tall), molView(mono)];
    const from = orbit([0, 0, 0], u.a, u.e, 1, tall);
    const to = orbit([0, 0, 0], clamp(v.a + az, -SIDE_MAX, SIDE_MAX), clamp(v.e + el, v.lo, v.hi), 1, false);
    const blend = (a: V3, b: V3): V3 => unit([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
    eye = blend(from.eye, to.eye);
    const high = (molWidth(z, A) * h) / A.w;
    sm.camera(
      [eye[0] * FAR_MOL, eye[1] * FAR_MOL, eye[2] * FAR_MOL],
      [0, 0, 0],
      blend(from.up, to.up),
      2 * Math.atan(high / 2 / FAR_MOL),
      shift[0],
      shift[1] + (tall ? 70 / h : 0),
    );
    sm.draw([], swarm.rods(bench.parts[top()].cell.at(0.5), eye), dpr);
    return !RM.matches;
  }
  /** 名前・矢印・目盛り */
  function drawMarks(f: Frame, { R, at, mm }: { R: Rect; at: Pt; mm: number }): void {
    const { w, h, tall, A, dpr } = f;
    const g = fitContext(over, w, h, dpr);
    if (!g) return;
    g.clearRect(0, 0, w, h);
    const spots: Spot[] = [];
    const width = (id: string): number => notes.width(id);
    if (z < 0.35 && !mono) {
      g.globalAlpha = 1 - z / 0.35;
      for (const [lw, c] of [
        [4, 'rgb(8 11 15/.8)'],
        [2, '#fff'],
      ] as const) {
        g.lineWidth = lw;
        g.strokeStyle = c;
        g.strokeRect(at[0] - 8, at[1] - 8, 16, 16);
      }
      g.globalAlpha = 1;
    }
    if (z <= 1.1) {
      bar(g, mm, A);
      spots.push(...(mono ? clockSpots(clock, R, A, z) : pixelSpots(R, GRID, A, at, z)));
    }
    const layer = smooth(1.75, 1.95, z) * (1 - smooth(2.05, 2.25, z));
    if (layer > 0) {
      g.globalAlpha = layer;
      if (mono) {
        /* 電圧のない部分と、右側の縦のセグメント。右下は 2 のときだけ消えているので、そのときは右上を使う */
        const lit = clock.lv[DIGIT * 7 + 2] > 0.5 ? 2 : 1;
        roundTrip(g, bench, [HALF.mono[0] - 0.1, 0.62], false);
        const s = bench.spots()[lit];
        roundTrip(g, bench, [s.x, s.y - 0.24], bench.parts[lit].t[1] < 0.5);
      }
      arrows(g, bench);
      const um = (KIND[bench.mode].d * 1e6).toFixed(1);
      text(g, `厚さを広げた図（液晶の層は約 ${um} µm）`, tall ? 104 : 112, tall ? 30 : 35, 12.5, 'left');
      g.globalAlpha = 1;
      if (layer === 1) spots.push(...layers(bench, tall, A, width));
    }
    if (z > 2.6) {
      const nm = molWidth(z, A) / A.w;
      bar(g, nm * 1e-6, A);
      if (z === goal || z > 2.95) {
        const mean = bench.parts[top()].cell.at(0.5);
        spots.push(
          ...molecule(g, A, { st: sm, swarm, bench, nm, mean, rest: rest[mono ? 'mono' : 'color'], mono, width }),
        );
      }
    }
    notes.place(spots);
    notes.paint(g);
  }

  function draw(dt: number): boolean {
    const [w, h] = [box.clientWidth, box.clientHeight];
    if (!w) return false;
    z += (goal - z) * (RM.matches ? 1 : Math.min(1, dt * pace));
    if (Math.abs(goal - z) < 0.002) z = goal;
    const [dx, dy] = [pick[0] - look[0], pick[1] - look[1]];
    const pan = Math.hypot(dx, dy) * shown[2] > 0.3;
    const q = pan && !RM.matches ? Math.min(1, dt * 12) : 1;
    look = [look[0] + dx * q, look[1] + dy * q];
    zoomer.value = String(z);
    zoomer.style.setProperty('--p', String(z / MAX));
    notes.set(z >= 2.45 ? MOLECULE : WORDS[mono ? 'mono' : 'color'][z < 0.5 ? 0 : z < 1.15 ? 1 : 2]);
    const slide = notes.step(dt);
    const A = notes.area(w, h);
    const mid: Pt = [A.x + A.w / 2, A.y + A.h / 2];
    const f: Frame = {
      w,
      h,
      tall: w < 560,
      A,
      mid,
      shift: [1 - (mid[0] / w) * 2, (mid[1] / h) * 2 - 1],
      dpr: pixelRatio(2),
    };
    const tick = setVolts(dt);
    const move = bench.step(fresh ? 0.3 : dt);
    fresh = false;
    const at = drawScreen(f);
    drawLayers(f);
    const sway = drawMolecules(f, dt);
    drawMarks(f, at);
    setText('#lcd-vo', mono ? `${(level * KIND.tn.vmax).toFixed(2)} V` : `${Math.round(level * 100)}%`);
    if (z === goal && near !== String(Math.round(z))) {
      near = String(Math.round(z));
      stage.set(near);
    }
    const more = running && (tick || move || slide || sway || pan || z !== goal);
    if (running && mono && !more) clock.next(() => loop.start());
    return more;
  }
  const loop = frameLoop(draw, { maxDt: 0.05, noNegative: true });

  /* ---------- 図の下の操作 ---------- */
  const stage = new Choice<string>($('#lcd-stage'));
  /* 段の途中で止まっているときは、選択中のボタンを押してもその段へ動かす。Choice は値が変わったときしか知らせない */
  stage.root.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('button')) return;
    near = stage.value;
    goal = Number(near);
    pace = 3.4;
    loop.start();
  });
  zoomer.addEventListener('input', () => {
    z = goal = Number(zoomer.value);
    loop.start();
  });
  const showVolt = (): void => {
    level = Number(volter.value) / 100;
    volter.style.setProperty('--p', String(level));
    loop.start();
  };
  volter.addEventListener('input', showVolt);

  /* ---------- 図の上の操作 ---------- */
  const point = (e: { clientX: number; clientY: number }): Pt => {
    const b = box.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  /** 図の点 p にある画素を拡大の対象にする。画面の外なら false */
  function pickAt(p: Pt): boolean {
    const [u, v] = [(p[0] - shown[0]) / shown[2], (p[1] - shown[1]) / shown[3]];
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
    pick = [(Math.floor(u * GRID[0]) + 0.5) / GRID[0], (Math.floor(v * GRID[1]) + 0.5) / GRID[1]];
    if (!z) look = pick;
    read();
    return true;
  }
  /** ホイール・2 本指・キーの拡大。p は拡大を始めるときに対象にする点 */
  function zoomBy(d: number, p?: Pt): void {
    const to = steps.move(goal, d, perfNow());
    if (to === goal) return;
    if (goal === 0 && !mono && p) pickAt(p);
    goal = to;
    pace = 9;
    loop.start();
  }
  box.addEventListener(
    'wheel',
    (e) => {
      /* 解説の文の上では、ページのスクロールに使う */
      if ((e.target as Element).closest('.fnote-box')) return;
      const d = wheelStep(e);
      if (!d || (!e.ctrlKey && steps.passes(goal, d, perfNow()))) return;
      e.preventDefault();
      zoomBy(d, point(e));
    },
    { passive: false },
  );
  addEventListener(
    'scroll',
    () => {
      steps.scrolled = perfNow();
    },
    { passive: true },
  );

  /** 見る向きを変える。端を越えた分はためず、逆へ動かすとすぐに戻る */
  function turnBy(da: number, de: number): void {
    const v = z > 2.5 ? molView(mono) : layerView(box.clientWidth < 560);
    az = clamp(az + da, -SIDE_MAX - v.a, SIDE_MAX - v.a);
    el = clamp(el + de, v.lo - v.e, v.hi - v.e);
    loop.start();
  }

  /** 触れている指（マウスでは押している間のポインタ）の位置 */
  const down = new Map<number, Pt>();
  let from: Pt = [0, 0];
  /** 2 本の指で触れた。指をすべて離すまで、回転と選択をしない */
  let pinched = false;
  const spread = (): number => {
    const [a, b] = [...down.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  /* 名前と目印のボタンに触れた指も、拡大縮小と回転に使う。マウスではボタンを押す操作を優先する */
  box.addEventListener('pointerdown', (e) => {
    if (e.button || (e.target !== hit && (e.pointerType === 'mouse' || !(e.target as Element).closest('.fnote-mark'))))
      return;
    const p = point(e);
    if (!down.size) {
      from = p;
      pinched = false;
    }
    down.set(e.pointerId, p);
    if (down.size > 1) pinched = true;
    if (e.target === hit) hit.setPointerCapture(e.pointerId);
  });
  box.addEventListener('touchmove', (e) => down.size > 1 && e.cancelable && e.preventDefault(), {
    passive: false,
  });
  box.addEventListener('pointermove', (e) => {
    const p = point(e);
    const old = down.get(e.pointerId);
    if (!old) {
      if (e.pointerType === 'mouse' && e.target === hit)
        hit.dataset.t = notes.hover(p) ? 'note' : z > 1.2 ? 'turn' : '';
      return;
    }
    if (down.size > 1) {
      const was = spread();
      down.set(e.pointerId, p);
      const [a, b] = [...down.values()];
      zoomBy(pinchStep(was, spread()), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      return;
    }
    down.set(e.pointerId, p);
    if (z < 1.2 || pinched) return;
    turnBy((old[0] - p[0]) * 0.006, (p[1] - old[1]) * 0.005);
  });
  hit.addEventListener('pointerleave', () => notes.hover(null));
  box.addEventListener('pointercancel', (e) => down.delete(e.pointerId));
  box.addEventListener('pointerup', (e) => {
    const p = point(e);
    if (!down.delete(e.pointerId) || pinched || e.target !== hit || Math.hypot(p[0] - from[0], p[1] - from[1]) >= 6)
      return;
    /* 「画面」の段では、クリックした位置を拡大の対象にする。解説は表示しているときだけ替える */
    if (z < 0.35 && !mono) {
      if (pickAt(p) && notes.on) notes.show('screen');
      loop.start();
      return;
    }
    const id = notes.at(p);
    if (id) notes.show(id);
  });
  hit.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const turn = { ArrowLeft: 0.12, ArrowRight: -0.12 }[e.key];
    const grow = { '+': KEY_STEP, ';': KEY_STEP, '=': KEY_STEP, '-': -KEY_STEP }[e.key];
    if (grow) zoomBy(grow);
    else if (turn && z > 1.2) turnBy(turn, 0);
    else return;
    e.preventDefault();
  });
  new ResizeObserver(() => loop.start()).observe(box);
  RM.addEventListener('change', () => loop.start());
  showVolt();

  return {
    set(s) {
      ({ mono, photo } = s);
      setText('#lcd-stage [data-v="1"]', mono ? '数字' : '画素');
      bench.set(mono ? 'mono' : 'color', mono ? 'tn' : 'ips');
      screen.mode(mono ? 'tn' : 'ips', mono);
      fresh = true;
      if (mono) {
        clock.time();
        clock.step(9);
        screen.image(clock.draw());
      } else if (photo) {
        screen.image(photo);
        read();
      }
      loop.start();
    },
    run(on) {
      running = on;
      if (on) loop.resume();
      else loop.cancel();
    },
  };
}
