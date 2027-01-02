/** 画面から発光層の分子まで続けて拡大する図。図の下の操作と、図の上の操作もここで受ける */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { bar, text } from '@lib/gfx/figure-marks';
import { Stack } from '@lib/gfx/rods';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { mix, smooth } from '@lib/num/mix';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { type Area, FigureNotes, type Pt, type Spot } from '@lib/ui/figure-notes';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Toggle } from '@lib/ui/toggle';
import { KEY_STEP, MAX, pinchStep, Steps, wheelStep } from '@lib/ui/zoom-steps';
import { type Carry, Cell } from './cell';
import { css, type G } from './draw';
import { drawLevels } from './levels';
import { PIC_W, type Pic } from './pics';
import {
  brightest,
  current,
  GRID,
  type Kind,
  type Lamp,
  LIGHT,
  type Lit,
  lattice,
  type P2,
  PITCH,
  SUBS,
  snap,
} from './pixel';
import { drawPlane } from './plane';
import { Screen } from './screen';
import { drawActors, drawSolid, rodsOf } from './solid';
import { Space } from './space';
import { NO_CURRENT, notesFor, SUB_NOTE } from './words';

/** ページが図を動かす手 */
export interface Figure {
  /** 映す絵を入れ替える */
  set(pic: Pic): void;
  /** 描くかどうか。画面の外では止める */
  run(on: boolean): void;
  /** WebGL を失ったときに、これから先の描画をやめる */
  stop(): void;
}
const CARRY = [
  ['htl', '正孔輸送層'],
  ['etl', '電子輸送層'],
] as const;
/** この位置より先で、電子と正孔を動かす */
const INSIDE = 1.5;
/** 黒い所をクリックしたときに、光っている所を探す範囲 [px] */
const REACH = 12;
/** 分子の図の背景（線形の色） */
const DEEP = [0.012, 0.018, 0.026] as const;

export function mountView(): Figure {
  const box = $('#oel-fig');
  const hit = $('#oel-hit');
  const screenCv = $<HTMLCanvasElement>('#oel-pix');
  const molCv = $<HTMLCanvasElement>('#oel-mol');
  const under = $<HTMLCanvasElement>('#oel-slab');
  const over = $<HTMLCanvasElement>('#oel-ov');
  const gauge = $('#oel-lum');
  const zoomer = $<HTMLInputElement>('#oel-z');
  const dimmer = $<HTMLInputElement>('#oel-l');

  const screen = new Screen(screenCv);
  const stack = new Stack(molCv, true);
  const notes = new FigureNotes($('#oel-note'), () => loop.start());
  const cell = new Cell();
  const space = new Space(cell, stack);
  const rods = new Float32Array(cell.full.n * 10);
  const steps = new Steps();

  let running = false;
  let stopped = false;
  let pic: Pic | null = null;
  /** 拡大の位置（lib/ui/zoom-steps.ts）と、その行き先、近づく速さ [1/s] */
  let z = 0;
  let goal = 0;
  let pace = 3.4;
  /** 画面の明るさ */
  let level = 1;
  /** 拡大する位置と、今の図の中心にある位置（0〜1）。中心は少しずつ追う */
  let pick: P2 = [0.5, 0.5];
  let eye: P2 = pick;
  /** 最後に描いた画面の位置と大きさ [px] */
  let shown: readonly [number, number, number, number] = [0, 0, 1, 1];
  /** 拡大する位置のまわりの副画素 */
  let lamps: Lit[] = [];
  /** 副画素を自分で選んだか。選んでいなければ、いちばん明るいものにする */
  let chosen = false;
  /** エネルギー準位の図を選んでいるか（「層」だけで使う）と、その濃さ 0〜1 */
  let wantLevels = false;
  let lev = 0;
  let near = '0';
  let gated = -1;

  /* ---------- 素子 ---------- */
  const amp = (): number => (pic ? current(cell.kind, cell.lamp, pick, pic.at, level) : 0);
  function report(): void {
    const { amp: a, out } = cell;
    setText('#oel-ao', `${Math.round(a * 100)}%`);
    setText('#oel-vo', a ? `${out.v.toFixed(1)} V` : '—');
    setText('#oel-share', a ? `${Math.round(out.share * 100)}%` : '—');
    gauge.setAttribute('aria-valuenow', String(Math.round(a * out.share * 100)));
  }
  function rebuild(): void {
    cell.build(amp(), RM.matches);
    report();
    loop.start();
  }
  /** 拡大する位置の副画素を読み直す */
  function read(): void {
    if (!pic) return;
    const { kind } = cell;
    lamps = lattice(kind, pick, pic.at, 5);
    if (!chosen || !SUBS[kind].some((s) => s.k === cell.lamp)) cell.lamp = brightest(kind, lamps);
    subs[kind].set(cell.lamp);
    rebuild();
  }
  function choose(k: Lamp): void {
    cell.lamp = k;
    chosen = true;
    subs[cell.kind].set(k);
    rebuild();
  }

  /* ---------- 描画 ---------- */
  interface Frame {
    w: number;
    h: number;
    A: Area;
    mid: P2;
    dpr: number;
  }
  /** 画面から画素まで。拡大する点と、1 画素の幅 [px] を返す */
  function drawScreen({ w, h, A, mid, dpr }: Frame): { at: P2; unit: number } {
    const { kind, health } = cell;
    const { tall } = space;
    const [gx, gy] = GRID[kind];
    const asp = gx / gy;
    const fit = Math.min(A.w - (tall ? 40 : 120), (A.h - (tall ? 130 : 104)) * asp);
    const phone = kind === 'phone';
    /* 選んだ画素の副画素がすべて入る大きさまで広げる */
    const last = Math.min(A.w * (phone ? 0.44 : 0.8), A.h * (phone ? 0.62 : 0.72));
    const W = fit * ((last * gx) / fit) ** clamp(z, 0, 1);
    /* 選んだ点を、拡大しながら図の中央へ寄せる */
    const k = Math.max(1, W / fit);
    const at: P2 = [mid[0] + ((eye[0] - 0.5) * fit) / k, mid[1] + ((eye[1] - 0.5) * (fit / asp)) / k];
    shown = [at[0] - eye[0] * W, at[1] - (eye[1] * W) / asp, W, W / asp];
    const alpha = 1 - smooth(1.02, 1.1, z);
    screenCv.style.opacity = String(alpha);
    if (alpha > 0) {
      const bezel = (tall ? 9 : 12) * (phone ? 1 : 0.6) * k ** 0.9;
      screen.draw({ rect: shown, kind, level: level * health, bezel, off: smooth(0.6, 0.95, z) }, w, h, dpr);
    }
    return { at, unit: W / gx };
  }
  /** 層と分子。settle は輸送層を出し入れしている途中か */
  function drawInside(ug: G, g: G, { w, h, A, dpr }: Frame, dt: number, settle: boolean): Spot[] {
    const spots: Spot[] = [];
    const still = RM.matches;
    if (!still && !settle) cell.step(dt);
    cell.warm(dt);
    molCv.style.opacity = String(smooth(1.6, 1.86, z) * (1 - lev));
    if (lev < 1) {
      const a = smooth(1.66, 1.9, z) * (1 - lev);
      stack.draw([], [rodsOf(space, rods)], dpr, DEEP);
      spots.push(...drawSolid(ug, g, space, { w, h, a, A, width: (id) => notes.width(id) }));
      if (!settle && a > 0) spots.push(...drawActors(g, space, a, A, notes.on || still));
    }
    if (lev > 0) spots.push(...drawLevels(ug, space, { w, h, a: smooth(0, 1, lev), A, named: notes.on }));
    cell.fly(still ? 0 : dt);
    return spots;
  }
  /** 「画面」と「画素」の名前と、拡大する位置を示す四角 */
  function screenSpots(g: G, { A }: Frame, at: P2, unit: number): Spot[] {
    const { kind } = cell;
    if (z < 0.35) {
      g.globalAlpha = 1 - z / 0.35;
      for (const [width, c] of [
        [4, 'rgb(8 11 15/.8)'],
        [2, '#fff'],
      ] as const) {
        g.lineWidth = width;
        g.strokeStyle = c;
        g.strokeRect(at[0] - 9, at[1] - 9, 18, 18);
      }
      g.globalAlpha = 1;
    }
    if (z < 0.3) {
      const [x, y, W, H] = shown;
      const m = x + W * 0.5;
      return [
        { id: 'screen', at: [m, y - 4], to: [m, y + H * 0.12 + 10] },
        { id: 'black', at: [m, y + H * 0.8], to: [m, y + H * 0.7] },
      ];
    }
    if (z <= 0.9) return [];
    return SUBS[kind].map((s, i) => {
      const c: P2 = [at[0] + s.at[0] * unit, at[1] + s.at[1] * unit];
      /* 緑の長円は上、ひし形は下に付ける。狭い画面のテレビでは、隣の名前と重ならないよう 1 つおきに上げる */
      const dy = kind === 'tv' ? 0.5 : s.k === 'g' ? -0.34 : 0.52;
      const up = kind === 'tv' && space.tall && i % 2 ? 38 : 0;
      return {
        id: SUB_NOTE[s.k],
        at: [c[0], Math.min(A.y + A.h - 20, c[1] + dy * unit - up)],
        to: c,
        dot: c,
        shape: s.poly.map(([x, y]): Pt => [at[0] + x * unit, at[1] + y * unit]),
      };
    });
  }
  /** 図の上に出す文。外した輸送層と、電流が流れていないこと */
  function drawMessages(g: G, { A, mid }: Frame): void {
    const { tall } = space;
    const lack = CARRY.filter(([id]) => !cell.have[id]).map(([, s]) => s);
    if (z < 1.4 && lack.length)
      text(g, `${lack.join('と')}を外した画面`, A.x + (tall ? 98 : 112), tall ? 30 : 19, 13, 'left');
    if (z <= INSIDE || cell.amp) return;
    const x = mid[0] - (tall && lev < 0.5 ? 40 : 0);
    const y = A.y + (tall ? A.h * 0.4 : lev > 0.5 ? 92 : 34);
    const half = tall ? 124 : 134;
    g.fillStyle = 'rgb(8 12 17/.86)';
    g.beginPath();
    g.roundRect(x - half, y - 17, half * 2, 34, 8);
    g.fill();
    text(g, NO_CURRENT, x, y, tall ? 13.5 : 15);
  }

  function draw(dt: number): boolean {
    const [w, h] = [box.clientWidth, box.clientHeight];
    if (!w || !pic || stopped) return false;
    const still = RM.matches;
    /** 1 秒あたり k の速さで近づく割合 */
    const ease = (k: number): number => (still ? 1 : Math.min(1, dt * k));
    space.tall = w < 560;
    z += (goal - z) * ease(pace);
    if (Math.abs(goal - z) < 0.002) z = goal;
    space.z = z;
    const [dx, dy] = [pick[0] - eye[0], pick[1] - eye[1]];
    const pan = Math.hypot(dx, dy) * shown[2] > 0.3;
    const q = pan ? ease(12) : 1;
    eye = [eye[0] + dx * q, eye[1] + dy * q];
    const settle = cell.slide(ease(4.5));
    const to = wantLevels && goal === 2 ? 1 : 0;
    lev += (to - lev) * ease(6.3);
    if (Math.abs(to - lev) < 0.01) lev = to;
    const heal = cell.glowTo(ease(3));
    zoomer.value = String(z);
    zoomer.style.setProperty('--p', String(z / MAX));
    gauge.style.setProperty('--w', String(Math.min(1, cell.bright)));
    gauge.style.setProperty('--c', css(LIGHT[cell.lamp]));

    notes.set(notesFor(cell.kind, z, lev > 0.5, cell.lamp));
    const slide = notes.step(dt);
    const A = notes.area(w, h);
    const f: Frame = { w, h, A, mid: [A.x + A.w / 2, A.y + A.h / 2], dpr: pixelRatio(2) };
    const { at, unit } = drawScreen(f);
    const ug = fitContext(under, w, h, f.dpr);
    const g = fitContext(over, w, h, f.dpr);
    if (!ug || !g) return false;
    ug.clearRect(0, 0, w, h);
    g.clearRect(0, 0, w, h);
    const spots: Spot[] = [];
    if (z > 1) {
      space.camera(w, h, A, f.mid, unit);
      drawPlane(ug, space, lamps, level * cell.health, w, h);
    }
    if (z > INSIDE) spots.push(...drawInside(ug, g, f, dt, settle));
    else molCv.style.opacity = '0';
    g.globalAlpha = 1;
    if (lev < 0.5) {
      const mm = z <= 1 ? PITCH[cell.kind] / unit : (space.nm * 1e-6) / space.scale;
      /* 狭い画面の「層」では、基板に重ならない長さに縮める */
      bar(g, mm, A.x + 14, A.y + A.h - 16, space.tall && z > 1.6 ? 30 : 120);
    }
    if (z <= 1.05) spots.push(...screenSpots(g, f, at, unit));
    drawMessages(g, f);
    notes.place(spots);
    notes.paint(g);
    if (z === goal && near !== String(Math.round(z))) {
      near = String(Math.round(z));
      stage.set(near);
    }
    gate();
    return running && (slide || pan || settle || heal || z !== goal || (z > INSIDE && !still));
  }
  const loop = frameLoop(draw, { maxDt: 0.034, noNegative: true });

  /* ---------- 図の下の操作 ---------- */
  const bars = $('#oel-bar');
  const [far, deep] = [$$('[data-far]', bars), $$('[data-near]', bars)];
  /** 段に合わせて操作を出し入れする。data-far は「画面」と「画素」、data-near は「層」と「発光層」（値があればその段だけ） */
  function gate(): void {
    const s = goal < INSIDE ? 0 : Math.round(goal);
    if (s === gated) return;
    gated = s;
    for (const e of far) e.hidden = !!s;
    for (const e of deep) e.hidden = !s || (!!e.dataset.near && e.dataset.near !== String(s));
  }
  const stage = new Choice<string>($('#oel-stage'));
  /* 段の途中で止まっているときは、選択中のボタンを押してもその段へ動かす。Choice は値が変わったときしか知らせない */
  stage.root.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('button')) return;
    near = stage.value;
    goal = Number(near);
    pace = 2.6;
    loop.start();
  });
  zoomer.addEventListener('input', () => {
    z = goal = Number(zoomer.value);
    loop.start();
  });
  const dim = (): void => {
    level = Number(dimmer.value) / 100;
    dimmer.style.setProperty('--p', String(level));
    setText('#oel-lo', `${dimmer.value}%`);
    cell.feed(amp());
    report();
    loop.start();
  };
  dimmer.addEventListener('input', dim);
  const subs: Record<Kind, Choice<Lamp>> = {
    phone: new Choice<Lamp>($('#oel-sub-phone'), choose),
    tv: new Choice<Lamp>($('#oel-sub-tv'), choose),
  };
  for (const [id] of CARRY)
    new Toggle($(`#oel-${id}`), {
      onChange: (on) => {
        cell.have[id satisfies Carry] = on;
        rebuild();
      },
    });
  new Choice<string>($('#oel-scene'), (v) => {
    wantLevels = v === 'lev';
    loop.start();
  });
  new Choice<Kind>($('#oel-kind'), (v) => {
    cell.kind = v;
    for (const k of ['phone', 'tv'] as const) subs[k].root.hidden = k !== v;
    pick = snap(v, ...pick);
    if (z >= 1) eye = pick;
    read();
  });

  /* ---------- 図の上の操作 ---------- */
  const point = (e: { clientX: number; clientY: number }): P2 => {
    const b = box.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  /** 図の点 p を拡大の対象にする。画面の外なら何もしない */
  function pickAt(p: Pt): void {
    const [u, v] = [(p[0] - shown[0]) / shown[2], (p[1] - shown[1]) / shown[3]];
    if (!pic || u < 0 || u >= 1 || v < 0 || v >= 1) return;
    pick = snap(cell.kind, ...pic.lit(u, v, (REACH / shown[2]) * PIC_W));
    if (!z) eye = pick;
    chosen = false;
    read();
  }
  /** ホイール・2 本指・キーの拡大。p は拡大を始めるときに対象にする点 */
  function zoomBy(d: number, p?: Pt): void {
    const to = steps.move(goal, d, perfNow());
    if (to === goal) return;
    if (goal === 0 && p) pickAt(p);
    goal = to;
    pace = 9;
    loop.start();
  }
  const turn = (da: number, de: number): void => {
    space.turn(da, de);
    loop.start();
  };
  /** 見る向きを変えられる図か */
  const turns = (): boolean => z > 1.2 && lev < 0.5;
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

  /** 触れている指（マウスでは押している間のポインタ）の位置 */
  const down = new Map<number, P2>();
  let from: P2 = [0, 0];
  /** 2 本の指で触れた。指をすべて離すまで、回転と選択をしない */
  let pinched = false;
  const pair = (): { gap: number; mid: P2 } => {
    const [a, b] = [...down.values()];
    return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [mix(a[0], b[0], 0.5), mix(a[1], b[1], 0.5)] };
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
  box.addEventListener('touchmove', (e) => down.size > 1 && e.cancelable && e.preventDefault(), { passive: false });
  box.addEventListener('pointermove', (e) => {
    const p = point(e);
    const old = down.get(e.pointerId);
    if (!old) {
      if (e.pointerType === 'mouse' && e.target === hit)
        hit.dataset.t = notes.hover(p) ? 'note' : turns() ? 'turn' : '';
      return;
    }
    if (down.size > 1) {
      const was = pair().gap;
      down.set(e.pointerId, p);
      const { gap, mid } = pair();
      zoomBy(pinchStep(was, gap), mid);
      return;
    }
    down.set(e.pointerId, p);
    if (!pinched && turns()) turn((old[0] - p[0]) * 0.005, (p[1] - old[1]) * 0.005);
  });
  hit.addEventListener('pointerleave', () => notes.hover(null));
  box.addEventListener('pointercancel', (e) => down.delete(e.pointerId));
  box.addEventListener('pointerup', (e) => {
    const p = point(e);
    if (!down.delete(e.pointerId) || pinched || e.target !== hit || Math.hypot(p[0] - from[0], p[1] - from[1]) > 6)
      return;
    /* 「画面」では、クリックした位置を拡大の対象にする */
    if (z < 0.35) {
      pickAt(p);
      return;
    }
    const id = notes.at(p);
    if (!id) return;
    const s = z < INSIDE ? SUBS[cell.kind].find((q) => SUB_NOTE[q.k] === id) : undefined;
    if (s) choose(s.k);
    notes.show(id);
  });
  hit.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const grow = { '+': KEY_STEP, ';': KEY_STEP, '=': KEY_STEP, '-': -KEY_STEP }[e.key];
    const side = { ArrowLeft: 0.12, ArrowRight: -0.12 }[e.key];
    if (grow) zoomBy(grow);
    else if (side && turns()) turn(side, 0);
    else return;
    e.preventDefault();
  });
  new ResizeObserver(() => loop.start()).observe(box);
  /* 止めて見せる設定に変わったら、電子と正孔が行き渡った状態を作り直す */
  RM.addEventListener('change', rebuild);
  dim();

  return {
    set(p) {
      pic = p;
      screen.image(p.image);
      pick = p.start(cell.kind);
      if (!z) eye = pick;
      chosen = false;
      read();
    },
    run(on) {
      running = on;
      if (on) loop.resume();
      else loop.cancel();
    },
    stop() {
      stopped = true;
      loop.cancel();
    },
  };
}
