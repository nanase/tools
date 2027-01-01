/** 接続図（canvas）: マイコンとセンサを 1 本のデータ線と GND でつないだ場面。sim.ts の記録の、時刻 t の状態を描く */
import { disc, type G, ON, type Pt, round, seg } from '@lib/gfx/board-parts';
import { desk } from '@lib/gfx/desk-board';
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { clamp } from '@lib/num/clamp';
import { COL, flow, glowWire, lineColor, text, wire } from './paint';
import { type Box, lever, lit, place, sensorBody, sensorInside } from './parts';
import { V_DIODE } from './sensor';
import { at, type Rec, readTimes, seconds, slotAt, waiting } from './sim';
import { degrees } from './story';

/** GND の線の色 */
const GROUND = '#c9ced2';
const NARROW = 560;

/** 図の中の配置 */
export interface Layout {
  narrow: boolean;
  /** データ線と GND の線の y */
  yd: number;
  yg: number;
  master: Box;
  sensors: Box[];
  /** センサの右に、温度を測る場所の絵を置けるか */
  places: boolean;
}
export function layout(w: number, h: number, n: number): Layout {
  const narrow = w < NARROW,
    pick = <T>(a: T, b: T): T => (narrow ? a : b),
    yd = pick(74, 78),
    yg = yd + pick(15, 18),
    bottom = h - pick(10, 16),
    master: Box = { x: pick(8, 20), y: 14, w: pick(100, 206), h: bottom - 14 },
    left = master.x + master.w + pick(10, 34),
    pitch = (w - left - pick(6, 16)) / n,
    places = pitch > 230,
    width = Math.min(pitch - (places ? pick(66, 96) : pick(8, 18)), 290),
    y = yg + pick(14, 18);
  return {
    narrow,
    yd,
    yg,
    master,
    places,
    sensors: Array.from({ length: n }, (_, k) => ({
      x: left + pitch * k + (places ? 0 : (pitch - width) / 2),
      y,
      w: width,
      h: bottom - y,
    })),
  };
}

/** 状態の名前のラベル。中央が (x, y) */
function pill(g: G, x: number, y: number, t: string, col: string, px: number): void {
  g.font = `700 ${px}px ${COL.sans}`;
  const w = g.measureText(t).width + px * 1.1,
    h = px * 1.65;
  round(g, x - w / 2, y - h / 2, w, h, h / 2, col);
  text(g, t, x, y + 0.5, px, '#17120c', { align: 'center' });
}
/** 受信した値の吹き出し。(x, y) は指す位置、u は受信してからの時間 [µs] */
function bubble(g: G, x: number, y: number, bit: number, col: string, u: number, px: number): void {
  const w = px * 5.6,
    h = px * 1.8,
    top = y - 11 - h,
    paper = '#fbf7ec';
  g.save();
  g.globalAlpha = clamp(u / 2, 0, 1);
  round(g, x - w / 2, top, w, h, 5, paper);
  g.beginPath();
  g.moveTo(x - 6, top + h - 1);
  g.lineTo(x, top + h + 7);
  g.lineTo(x + 6, top + h - 1);
  g.fillStyle = paper;
  g.fill();
  g.fillStyle = col;
  g.fillRect(x - w / 2 + 5, top + h - 3.5, w - 10, 2);
  text(g, 'を受信', x + px * 0.75, top + h / 2, px * 0.92, '#2a2520', { align: 'center' });
  text(g, String(bit), x - px * 1.55, top + h / 2 + 0.5, px * 1.35, '#17120c', { align: 'center', mono: true });
  /* 受信した瞬間に広がる輪 */
  if (u < 9) {
    g.beginPath();
    g.arc(x, y, 7 + u * 1.6, 0, 7);
    g.strokeStyle = '#fff';
    g.globalAlpha = 1 - u / 9;
    g.lineWidth = 2;
    g.stroke();
  }
  g.restore();
}

export function drawBoard(cv: HTMLCanvasElement, r: Rec, t: number): void {
  const sf = clearedSurface(cv);
  if (!sf) return;
  const { g, w, h } = sf,
    { n } = r.c,
    L = layout(w, h, n),
    { narrow, yd, yg, master, sensors } = L,
    pick = <T>(a: T, b: T): T => (narrow ? a : b),
    i = slotAt(r, t),
    s = i < 0 ? null : r.slots[i],
    u = s ? t - s.t : 0,
    v = at(r.v, t),
    low = at(r.low, t),
    drive = at(r.master, t),
    sec = seconds(r, t),
    phase = (sec * 1.2) % 1,
    font = pick(11, 13),
    /* 線を Low にしている側の色。だれもしていなければ電圧の色 */
    col = drive === 1 ? ON.m : low ? ON.s : lineColor(v),
    mids = sensors.map((b) => b.x + b.w / 2),
    end = mids[n - 1],
    charging = r.vc.map((a) => v - V_DIODE > at(a, t) && v > 1);

  desk(g, w, h, COL.dark);
  g.lineCap = 'round';
  wire(
    g,
    [
      [master.x + master.w - 16, yg],
      [end + sensors[n - 1].w * 0.3, yg],
    ],
    GROUND,
    pick(3, 4),
  );

  /* マイコン */
  const { x: mx, y: my, w: mw, h: mh } = master,
    foot = my + mh;
  round(g, mx + 5, my + 11, mw, mh, 8, 'rgb(10 6 2 / .34)');
  round(g, mx, my + 5, mw, mh, 8, '#8d8565');
  round(g, mx, my, mw, mh, 8, '#2b3036');
  if (drive === 1) lit(g, master, 8, ON.m);

  /* 5 V からプルアップ抵抗を通ってデータ線へ */
  const x5 = mx + pick(16, 30),
    xr = x5 + pick(36, 62),
    rw = pick(28, 52);
  g.fillStyle = '#d0606a';
  g.fillRect(x5 - 1.5, my + 10, 3, yd - my - 10);
  g.fillRect(x5 - 1.5, yd - 1.5, 14, 3);
  text(g, '5 V', x5 + 7, my + 16, font, '#e79aa0', { mono: true });
  glowWire(
    g,
    [
      [xr, yd],
      [end, yd],
    ],
    v,
    pick(7, 9),
    col,
  );
  round(g, x5 + 8, yd - 8, rw, 16, 3, '#d8c29a');
  g.fillStyle = '#8a5a2c';
  for (const k of [0.25, 0.42, 0.62]) g.fillRect(x5 + 8 + rw * k, yd - 8, pick(2.4, 4), 16);
  if (drive === 2) {
    const strong: Pt[] = [
      [x5, my + 24],
      [xr + 4, my + 24],
      [xr + 4, yd],
    ];
    wire(g, strong, ON.ch1, pick(4, 5));
    flow(g, strong, phase, '#fff3c0', 2, 12);
  }

  /* マイコンの出力のスイッチ */
  const cx = mx + pick(7, 22),
    cw = mw - pick(14, 44),
    cy = yd + pick(22, 26),
    ch = foot - pick(24, 30) - cy,
    xl = cx + cw / 2,
    len = Math.min(pick(34, 44), ch * 0.32),
    lw = pick(4, 5);
  round(g, cx + 4, cy + 6, cw, ch, 3, 'rgb(0 0 0 / .4)');
  round(g, cx, cy, cw, ch, 3, '#434a50');
  round(g, cx + 5, cy + 5, cw - 10, ch - 10, 2, '#101315');
  wire(
    g,
    [
      [xl, yd],
      [xl, cy + 20],
    ],
    col,
    lw,
  );
  disc(g, xl, yd, pick(5, 6.5), col);
  lever(g, xl, cy + 20, len, drive === 1, ON.m, lw);
  if (drive === 1)
    flow(
      g,
      [
        [xl, yd],
        [xl, cy + 20 + len],
      ],
      phase,
      '#ffe9d6',
      2,
      11,
    );
  if (drive)
    pill(
      g,
      xl,
      cy + ch - pick(17, 22),
      drive === 2 ? '強いプルアップ' : 'Low を出力',
      drive === 2 ? ON.ch1 : ON.m,
      font,
    );
  text(g, 'マイコン', mx + mw / 2, foot - pick(12, 15), pick(13, 15), ON.ink, { align: 'center' });
  text(g, 'GND', mx + mw + pick(4, 8), yg + pick(9, 11), pick(9.5, 11), COL.dark ? '#d8cdbd' : '#3b2a17', {
    mono: true,
  });

  /* センサのコンデンサへ向かう電流 */
  if (charging.some(Boolean) && !low && drive !== 1)
    flow(
      g,
      [
        [x5, my + 24],
        [x5, yd],
        [xr, yd],
        [end, yd],
      ],
      phase,
      '#ffe79a',
      pick(1.7, 2.2),
      pick(16, 22),
    );

  sensors.forEach((b, k) => {
    const mid = mids[k],
      pulls = !!(low & (1 << k)),
      vc = at(r.vc[k], t);
    for (const x of [mid - b.w * 0.3, mid + b.w * 0.3]) {
      seg(g, x, yg, x, b.y + 4, GROUND, pick(3, 4));
      disc(g, x, yg, pick(3, 4), GROUND);
    }
    wire(
      g,
      [
        [mid, yd],
        [mid, b.y + 4],
      ],
      col,
      lw,
    );
    disc(g, mid, yd, pick(5, 6.5), col);

    const win = sensorBody(g, b, pulls ? ON.s : null),
      cap = sensorInside(g, win, { v, vc, low: pulls, charging: charging[k], phase }, mid),
      wide = win.w > 130,
      /* 狭い画面に 2 台並ぶと 1 行に入らない。名前と温度、待っている状態を 2 行に分ける */
      slim = b.w < 100;
    text(
      g,
      wide ? `${vc.toFixed(1)} V` : vc.toFixed(1),
      cap.x + cap.w / 2,
      cap.y + cap.h * 0.62,
      Math.min(font * (wide ? 1 : 0.95), cap.w * (wide ? 1 : 0.5)),
      '#2a1f04',
      { align: 'center', mono: true },
    );
    if (wide)
      text(g, 'コンデンサ', cap.x + cap.w / 2, win.y + win.h * 0.94, font * 0.88, '#d5dbde', { align: 'center' });
    if (pulls)
      pill(g, win.x + win.w * 0.26, win.y + win.h - pick(11, 14), 'Low を出力', ON.s, font * (b.w < 150 ? 0.92 : 1));

    /* 名前と、温度を測る場所 */
    const name = n === 1 ? 'センサ' : `センサ ${k + 1}`,
      yn = (win.y + win.h + b.y + b.h) / 2 + 1,
      deg = degrees(r.c.temp[k]);
    if (L.places) {
      const x = b.x + b.w + pick(32, 50),
        y = b.y + b.h * 0.42;
      text(g, name, mid, yn, pick(13, 15), ON.ink, { align: 'center' });
      place(g, k, x, y, pick(0.95, 1.2), sec);
      round(g, x - 30, y + pick(34, 42), 60, 22, 4, '#efe9da');
      text(g, `${deg} °C`, x, y + pick(45.5, 53.5), 12.5, '#2a2520', { align: 'center', mono: true });
    } else if (slim) {
      text(g, name, mid, yn - 6, 10.5, ON.ink, { align: 'center' });
      text(g, `${deg} °C`, mid, yn + 7, 10.5, ON.ink, { align: 'center' });
    } else text(g, `${name}  ${deg} °C`, mid, yn, 11, ON.ink, { align: 'center' });
    if (waiting(r, k, t)) {
      round(g, b.x, b.y, b.w, b.h, 12, 'rgb(8 10 12 / .62)');
      const y = b.y + b.h * 0.4;
      if (slim) {
        pill(g, mid, y - 9, 'リセット', '#cfd6da', 9.5);
        pill(g, mid, y + 9, 'パルス待ち', '#cfd6da', 9.5);
      } else pill(g, mid, y, 'リセットパルス待ち', '#cfd6da', pick(9.5, 12));
    }
  });

  /* 受信した値 */
  if (s) {
    const px = pick(11, 14),
      times = readTimes(r, i);
    if (s.kind === 'write')
      s.took.forEach((bit, k) => {
        if (bit !== null && u >= times[k]) bubble(g, mids[k], yd, bit, ON.s, u - times[k], px);
      });
    if (s.kind === 'read' && u >= times[0]) bubble(g, xl, yd, s.bit, ON.m, u - times[0], px);
  }

  /* 線の電圧 */
  const state = v > 3 ? 'High ' : v < 0.8 ? 'Low ' : '',
    tw = pick(88, 108),
    tx = mx + mw + pick(10, 20);
  round(g, tx, 8, tw, 22, 3, '#e8e2d2');
  round(g, tx, 8, 6, 22, [3, 0, 0, 3], col);
  text(g, `${state}${v.toFixed(1)} V`, tx + tw / 2 + 3, 19.5, pick(11.5, 13), '#17465a', {
    align: 'center',
    mono: true,
  });
}
