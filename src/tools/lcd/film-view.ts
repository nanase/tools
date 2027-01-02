/** 前の偏光板を画面から外し、ずらしたり回したりする図。下に、偏光板の中心にある画素を拡大して表示する */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { linearToSrgb, srgbToLinear } from '@lib/gfx/color';
import { text } from '@lib/gfx/figure-marks';
import { clamp } from '@lib/num/clamp';
import { $, setText } from '@lib/ui/dom';
import { FigureNotes, type Pt, type Spot } from '@lib/ui/figure-notes';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Toggle } from '@lib/ui/toggle';
import { FILTER, PAPER } from './bench';
import type { Cell } from './cell';
import { CH, Clock, CW } from './clock';
import { swing } from './glyph';
import { AXES, pass, ray, rgb, through } from './light';
import { Screen } from './screen';
import { FILMS } from './words';
import type { Figure } from './zoom-view';

const R0 = ray(0, 0);
const RAD = Math.PI / 180;
const css = (c: readonly number[]): string =>
  `rgb(${c.map((x) => Math.round(255 * linearToSrgb(clamp(x, 0, 1)))).join(' ')})`;
/** 拡大図に並べる分子の位置（円の半径を 1 とする） */
const RODS: readonly Pt[] = [
  [-0.5, -0.36],
  [0.02, -0.5],
  [0.52, -0.3],
  [-0.6, 0.18],
  [0.58, 0.24],
  [-0.24, 0.56],
  [0.26, 0.58],
];

/** 拡大図の 1 つの円。k は色の番号で、2 色の液晶では -1 */
interface Eye {
  name: string;
  cell: Cell;
  k: number;
}

export function mountFilm(): Figure {
  const root = $('#lcd-film');
  const box = $('#lcd-film-fig');
  const hit = $('#lcd-film-hit');
  const over = $<HTMLCanvasElement>('#lcd-film-ov');
  const lensCv = $<HTMLCanvasElement>('#lcd-film-lens');
  const turner = $<HTMLInputElement>('#lcd-turn');
  const screen = new Screen($<HTMLCanvasElement>('#lcd-film-screen'));
  const clock = new Clock();
  const notes = new FigureNotes($('#lcd-film-note'), () => loop.start());
  /** 部品を切り替えたら、表示している解説もその部品に替える */
  const toggle = (q: string, id: string): Toggle =>
    new Toggle($(q), {
      onChange: () => {
        if (notes.on) notes.show(id);
        loop.start();
      },
    });
  const filter = toggle('#lcd-cf', 'cf');
  const power = toggle('#lcd-volt', 'volt');
  const rear = toggle('#lcd-rear', 'rear');
  const lamp = toggle('#lcd-lamp', 'lamp');

  let running = false;
  let mono = false;
  let photo: HTMLImageElement | null = null;
  /** 偏光板の中心（画面の中心からのずれを、画面の大きさで割った値）と回転 [°] */
  let pos: Pt = [-0.16, 0.04];
  let deg = 0;
  /** 電圧の割合。オン・オフを少しずつ追う */
  let volt = 1;
  /** 画面の左上と大きさ、偏光板の幅と高さの半分 [px] */
  const lay = { x: 0, y: 0, w: 1, h: 1, fw: 1, fh: 1 };
  const center = (): Pt => [lay.x + lay.w * (0.5 + pos[0]), lay.y + lay.h * (0.5 + pos[1])];
  /** 前の偏光板の透過軸の向き [rad] */
  const axis = (): number => AXES[mono ? 'tn' : 'ips'][1] + deg * RAD;
  /** 回すつまみの位置 */
  const knob = (): Pt => {
    const [cx, cy] = center();
    const r = lay.fh + 24;
    return [cx - Math.sin(deg * RAD) * r, cy - Math.cos(deg * RAD) * r];
  };

  function measure(w: number, h: number): void {
    const asp = mono ? CW / CH : 1.6;
    /* 狭い図では解説を拡大図の下に出すので、図は動かさない */
    const free = notes.area(w, h);
    const A = w >= 860 ? free : { x: 0, w };
    const k = Math.min((A.w - (w < 560 ? 44 : 120)) / asp, h - 110, mono ? 330 : Number.POSITIVE_INFINITY);
    [lay.w, lay.h] = [k * asp, k];
    lay.x = A.x + (A.w - lay.w) / 2;
    lay.y = (h - lay.h) / 2 + (w < 560 ? 14 : 0);
    lay.fw = lay.w * 0.36;
    lay.fh = Math.min(lay.h * 0.5, lay.fw * 0.86);
  }
  function drawKnob(g: CanvasRenderingContext2D): void {
    const [cx, cy] = center();
    const [x, y] = knob();
    const a = Math.atan2(cy - y, cx - x);
    g.strokeStyle = '#9fb6c3';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 24, y + Math.sin(a) * 24);
    g.stroke();
    g.beginPath();
    g.arc(x, y, 10, 0, 7);
    g.fillStyle = '#ff8a4c';
    g.fill();
    g.strokeStyle = '#0b0e12';
    g.stroke();
    /* 回せることを示す矢印 */
    g.lineWidth = 1.8;
    g.beginPath();
    g.arc(x, y, 5, -0.6, 4.2);
    g.moveTo(x + 1, y - 6.5);
    g.lineTo(x + 4.3, y - 2.7);
    g.lineTo(x + 7.2, y - 6);
    g.stroke();
    if (mono) return;
    /* 下に拡大する画素の位置 */
    for (const [lw, c] of [
      [4, 'rgb(8 11 15/.8)'],
      [2, '#fff'],
    ] as const) {
      g.lineWidth = lw;
      g.strokeStyle = c;
      g.strokeRect(cx - 6, cy - 6, 12, 12);
    }
  }
  function spots(w: number, h: number): Spot[] {
    const [cx, cy] = center();
    const [ca, sa] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
    const turn = (u: number, q: number): Pt => [cx + u * ca + q * sa, cy - u * sa + q * ca];
    const film = [turn(-lay.fw, -lay.fh), turn(lay.fw, -lay.fh), turn(lay.fw, lay.fh), turn(-lay.fw, lay.fh)];
    const low = Math.max(...film.map((p) => p[1]));
    /* 偏光板のない部分の名前は、画面の左右のうち広く空いた側に置く */
    const left = cx - lay.fw - lay.x > lay.x + lay.w - cx - lay.fw;
    const [x0, y0, x1, y1] = [lay.x, lay.y, lay.x + lay.w, lay.y + lay.h];
    return [
      {
        id: 'front',
        at: [clamp(cx, 60, w - 60), Math.min(low + 24, h - 24)],
        to: [cx, Math.min(cy + lay.fh, low) - 4],
        shape: film,
      },
      {
        id: 'bare',
        at: [left ? x0 + 54 : x1 - 54, y0 + 26],
        shape: [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ],
        plain: true,
      },
    ];
  }

  /* ---------- 画素の拡大 ---------- */
  const one = document.createElement('canvas');
  one.width = one.height = 1;
  function eyes(): Eye[] {
    if (mono)
      return [
        { name: 'まわり', cell: screen.cells[0], k: -1 },
        { name: '数字', cell: screen.cells[Math.round(64 * volt)], k: -1 },
      ];
    const c = one.getContext('2d', { willReadFrequently: true });
    if (!c || !photo) return [];
    const [u, v] = pos.map((p) => 0.5 + p);
    c.drawImage(photo, u * (photo.width - 1), v * (photo.height - 1), 1, 1, 0, 0, 1, 1);
    const d = c.getImageData(0, 0, 1, 1).data;
    return ['赤', '緑', '青'].map((name, k) => {
      const tone = screen.map[k][Math.round(srgbToLinear(d[k] / 255) * volt * 64)];
      return { name, cell: screen.cells[Math.round(tone * 64)], k };
    });
  }
  function drawLens(): void {
    const [w, h] = [lensCv.clientWidth, lensCv.clientHeight];
    const g = fitContext(lensCv, w, h, pixelRatio(2));
    if (!g) return;
    g.fillStyle = '#0b0e12';
    g.fillRect(0, 0, w, h);
    const list = eyes();
    if (!list.length) return;
    text(g, mono ? '液晶の拡大' : '□ の画素の拡大', w / 2 - 142, 17, 12.5, 'left');
    g.lineCap = 'round';
    g.strokeStyle = '#7fc4e8';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(w / 2 - 22, 17);
    g.lineTo(w / 2 - 10, 17);
    g.stroke();
    text(g, '分子', w / 2, 17, 12.5, 'left');
    swing(g, { px: (q) => [w / 2 + 62 + q[0], 17, 0] }, 0, 0, 0, [1, 0, 0, 0], 13);
    text(g, '光の振動', w / 2 + 82, 17, 12.5, 'left');
    const step = Math.min(200, w / list.length);
    const r = Math.min(46, step / 2 - 12);
    for (const [i, o] of list.entries()) drawEye(g, o, w / 2 + (i - (list.length - 1) / 2) * step, 34 + r, r);
  }
  function drawEye(g: CanvasRenderingContext2D, { name, cell, k }: Eye, x: number, y: number, r: number): void {
    const back = AXES[cell.mode][0];
    const ax = axis();
    let t: readonly number[] = rear.on ? rgb(cell, R0, [back, ax]) : [0.5, 0.5, 0.5];
    /* 2 色の液晶では、反射板で戻る光が同じ層を 2 回通る */
    if (mono) t = t.map((v) => v * v);
    const tint = mono ? PAPER : filter.on ? FILTER[k] : [1, 1, 1];
    const light = lamp.on ? 1 : mono ? 0.13 : 0;
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = css(tint.map((v, i) => v * t[i] * light + 0.004));
    g.fill();
    g.clip();
    /* 前の偏光板の透過軸 */
    g.strokeStyle = 'rgb(205 220 230/.42)';
    g.lineWidth = 1;
    const [c, s] = [Math.cos(ax), Math.sin(ax)];
    for (let n = -9; n <= 9; n++) {
      const [px, py] = [x - s * n * 9, y - c * n * 9];
      g.beginPath();
      g.moveTo(px - c * 99, py + s * 99);
      g.lineTo(px + c * 99, py - s * 99);
      g.stroke();
    }
    /* 層の中央の分子の向き。手前へ起き上がると丸く見える */
    g.lineCap = 'round';
    const n = cell.at(0.5);
    const [u, v] = [n[0] * r * 0.2, n[1] * r * 0.2];
    for (const [dx, dy] of RODS)
      for (const [lw, color] of [
        [r * 0.2, '#0b0e12'],
        [r * 0.14, '#7fc4e8'],
      ] as const) {
        g.lineWidth = lw;
        g.strokeStyle = color;
        g.beginPath();
        g.moveTo(x + dx * r - u, y + dy * r + v);
        g.lineTo(x + dx * r + u + 0.01, y + dy * r - v);
        g.stroke();
      }
    g.restore();
    g.strokeStyle = '#8d9ba4';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
    if (lamp.on) {
      const flat = { px: (q: readonly number[]): [number, number, number] => [x + q[0], y - q[1], 0] };
      if (rear.on) {
        const p = pass(R0, back);
        swing(g, flat, 0, 0, 0, through(cell, R0, 550, [p[0], 0, p[1], 0]), r * 0.62);
      } else
      /* 後ろの偏光板がないと、振動の向きがそろわない */
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 4 + 0.2;
          swing(g, flat, 0, 0, 0, [Math.cos(a), 0, Math.sin(a), 0], r * 0.5);
        }
    }
    text(g, name, x, y + r + 15, 12.5);
  }

  function draw(dt: number): boolean {
    const [w, h] = [box.clientWidth, box.clientHeight];
    if (!w) return false;
    notes.set(FILMS[mono ? 'mono' : 'color']);
    const slide = notes.step(dt);
    measure(w, h);
    let tick = false;
    if (mono) {
      clock.time();
      tick = clock.step(dt);
      if (tick) screen.image(clock.draw());
    }
    const to = power.on ? 1 : 0;
    volt += (to - volt) * (RM.matches ? 1 : Math.min(1, dt / 0.03));
    if (Math.abs(volt - to) < 0.005) volt = to;
    const [cx, cy] = center();
    screen.draw(
      {
        rect: [lay.x, lay.y, lay.w, lay.h],
        grid: [640, 400],
        axis: axis(),
        film: [cx, cy, deg * RAD, 1],
        fsz: [lay.fw, lay.fh],
        on: [filter.on ? 1 : 0, volt, rear.on ? 1 : 0, lamp.on ? 1 : 0],
        mono,
        bezel: mono && w >= 560 ? 26 : 14,
        hold: 0.35,
      },
      w,
      h,
      pixelRatio(2),
    );
    drawLens();
    const g = fitContext(over, w, h, pixelRatio(2));
    if (g) {
      g.clearRect(0, 0, w, h);
      drawKnob(g);
      notes.place(spots(w, h));
      notes.paint(g);
    }
    setText('#lcd-turn-o', `${Math.round(deg)}°`);
    turner.value = String(deg);
    turner.style.setProperty('--p', String(deg / 180));
    const more = running && (tick || slide || volt !== to);
    if (running && mono && !more) clock.next(() => loop.start());
    return more;
  }
  const loop = frameLoop(draw, { maxDt: 0.05, noNegative: true });

  /* ---------- 操作 ---------- */
  turner.addEventListener('input', () => {
    deg = Number(turner.value);
    loop.start();
  });
  const point = (e: PointerEvent): Pt => {
    const b = box.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  /** 図の点で始まる操作。つまみなら回転、偏光板の上なら移動 */
  const zone = ([x, y]: Pt): '' | 'move' | 'turn' => {
    const [kx, ky] = knob();
    if (Math.hypot(x - kx, y - ky) < 24) return 'turn';
    const [cx, cy] = center();
    const [dx, dy] = [x - cx, y - cy];
    const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
    return Math.abs(dx * c - dy * s) < lay.fw && Math.abs(dx * s + dy * c) < lay.fh ? 'move' : '';
  };
  let from: Pt = [0, 0];
  let last: Pt = [0, 0];
  let grab: '' | 'move' | 'turn' = '';
  /** 図をつかんでいるポインタの id。ほかの指は使わない。なければ null */
  let held: number | null = null;
  hit.addEventListener('pointerdown', (e) => {
    if (e.button || held !== null) return;
    held = e.pointerId;
    from = last = point(e);
    grab = zone(from);
    hit.setPointerCapture(e.pointerId);
  });
  /* 偏光板を動かしている間は、指でスクロールさせない */
  hit.addEventListener('touchmove', (e) => grab && e.cancelable && e.preventDefault(), { passive: false });
  hit.addEventListener('pointermove', (e) => {
    const p = point(e);
    if (held === null) {
      hit.dataset.z = zone(p) || (notes.at(p) ? 'note' : '');
      return;
    }
    if (!grab || e.pointerId !== held) return;
    if (grab === 'move') {
      /* 中心の画素を下に拡大するので、中心は画面の外へ出さない */
      pos = [clamp(pos[0] + (p[0] - last[0]) / lay.w, -0.5, 0.5), clamp(pos[1] + (p[1] - last[1]) / lay.h, -0.5, 0.5)];
      last = p;
    } else {
      const [cx, cy] = center();
      const d = (-Math.atan2(p[0] - cx, cy - p[1]) / RAD + 360) % 360;
      /* 0°〜180° の外では、近いほうの端で止める */
      deg = d <= 180 ? d : d > 270 ? 0 : 180;
      const n = Math.round(deg / 45) * 45;
      if (Math.abs(n - deg) < 2.5) deg = n;
    }
    loop.start();
  });
  const release = (): void => {
    held = null;
    grab = '';
  };
  hit.addEventListener('pointercancel', (e) => e.pointerId === held && release());
  hit.addEventListener('pointerup', (e) => {
    if (e.pointerId !== held) return;
    const p = point(e);
    const id = grab !== 'turn' && Math.hypot(p[0] - from[0], p[1] - from[1]) < 6 ? notes.at(p) : '';
    release();
    if (id) notes.show(id);
  });
  hit.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: 5, ArrowRight: -5 }[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    deg = clamp(deg + d, 0, 180);
    loop.start();
  });
  new ResizeObserver(() => loop.start()).observe(root);
  RM.addEventListener('change', () => loop.start());

  return {
    set(s) {
      ({ mono, photo } = s);
      $('#lcd-cf').hidden = mono;
      setText($('#lcd-lamp').lastChild, mono ? '部屋の明かり' : 'バックライト');
      screen.mode(mono ? 'tn' : 'ips', mono);
      if (mono) {
        clock.time();
        clock.step(9);
        screen.image(clock.draw());
      } else if (photo) screen.image(photo);
      loop.start();
    },
    run(on) {
      running = on;
      if (on) loop.resume();
      else loop.cancel();
    },
  };
}
