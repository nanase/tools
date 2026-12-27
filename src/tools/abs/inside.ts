/** ブレーキの中の図。車の前半分を右から見て、ペダルから前輪までの液の通り道を切り口で描く。右が車の前 */
import { surface } from '@lib/gfx/wave-canvas';
import { cssVars } from '@lib/ui/theme';
import { chart } from './gauge';
import { along, back, box, type G, heat, type Ink, label, len, type P, PHASE, pipe, SANS, TAU, trace } from './ink';
import { type Inside, type Lay, tall, WIDE, X1, X2, XP, YJ } from './layout';
import { backdrop, corner, pedal, tyre, unit } from './parts';
import { type Stream, streamOf } from './record';

/** これより狭い図では、縦に積んだ配置にする [px] */
const NARROW = 868;
/** 縦に積んだ配置が、重ならずに収まる高さ */
const TALL_MIN = 650;
const LAMPS = [
  ['up', '上げる'],
  ['hold', '保つ'],
  ['down', '下げる'],
] as const;

/** 1 コマの間、部品の描き方が分け合う値 */
interface Pen {
  g: G;
  L: Lay;
  k: Ink;
  o: Inside;
  s: Stream;
  /** 文字の大きさ */
  F: number;
  /** ペダルの側・前輪の側・抜いた液の色 */
  cl: string;
  cw: string;
  c0: string;
}

/** 部品の座標の点を、図の座標へ移す */
const onUnit = ({ unit: [x, y, k] }: Lay, u: number, w: number): P => [x + (u - 30) * k, y + (w - 156) * k];
const onCorner = ({ corner: [x, y, k] }: Lay, u: number, w: number): P => [x + u * k, y + w * k];

/** ふち取りのある線。外側の色と太さから順に重ねる */
function strokes(g: G, path: () => void, lines: readonly (readonly [string, number])[]): void {
  for (const [c, w] of lines) {
    path();
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke();
  }
}

/** a を左上、(bx, by) を原点として、倍率つきで描く */
function into(g: G, [x, y, k]: readonly [number, number, number], bx: number, by: number, draw: () => void): void {
  g.save();
  g.translate(x - bx * k, y - by * k);
  g.scale(k, k);
  draw();
  g.restore();
}

export function inside(cv: HTMLCanvasElement, o: Inside): void {
  const q = surface(cv);
  if (!q) return;
  const { g, w, h } = q,
    v = cssVars(cv),
    bg = v('--surface'),
    dark = Number.parseInt(bg.slice(1, 3), 16) < 128,
    k: Ink = {
      ink: v('--ink'),
      ink2: v('--ink-2'),
      bg,
      line: v('--line'),
      dark,
      col: v(o.abs ? '--ab-on' : '--ab-off'),
      good: v('--ab-good'),
      bad: v('--ab-bad'),
      halo: dark ? '#1b2125' : '#eef1ef',
    },
    small = w < NARROW,
    L = small ? tall(Math.max(TALL_MIN, (h * 388) / w)) : WIDE,
    z = Math.min(w / L.W, h / L.H),
    ox = (w - L.W * z) / 2,
    oy = (h - L.H * z) / 2,
    p: Pen = {
      g,
      L,
      k,
      o,
      s: streamOf(o),
      /* 図を縮めても、文字は小さくしすぎない */
      F: (small ? 12 : 12.5) / Math.min(1.1, Math.max(small ? 0.94 : 0.86, z)),
      cl: heat(o.pedal),
      cw: heat(o.p),
      c0: heat(0),
    };
  g.clearRect(0, 0, w, h);
  g.save();
  g.translate(ox, oy);
  g.scale(z, z);
  const [wx, wy, R] = L.wheel,
    [bx, by, bw, bh] = L.panel;
  backdrop(g, L, k, o, -ox / z, L.W + ox / z, wy + R);
  box(g, bx, by, bw, bh, 10, dark ? 'rgb(16 22 26 / .5)' : 'rgb(255 255 255 / .62)', k.ink2, 1.2);
  tyre(g, wx, wy, R, o, k, p.cw);
  plumbing(p);
  section(p);
  if (o.abs) signals(p);
  names(p);
  if (o.abs) lamps(p);
  readings(p);
  chart(g, L, o, k, p.F);
  g.restore();
}

/** ペダルから前輪までの配管と、その間の部品 */
function plumbing({ g, L, k, o, s, F, cl, cw, c0 }: Pen): void {
  const [ux, uy, us] = L.unit,
    [px, py, ps] = L.pedal,
    [cx, cy, cs] = L.corner,
    top = onUnit(L, X1, 190)[0],
    out = onUnit(L, 348, YJ),
    inlet: P = [cx + 22 * cs, cy + 63 * cs],
    size = 9.5 * Math.max(0.8, us),
    /* 狭い画面では、マスターシリンダーの真下から出す */
    from: P[] = L.small
      ? [[top, py + 48 * ps]]
      : [
          [px + 318 * ps, py + 38 * ps],
          [top, py + 38 * ps],
        ],
    down: P[] = [[L.riser, out[1]], [L.riser, inlet[1]], inlet];
  into(g, L.pedal, 0, 0, () => pedal(g, o.pedal, cl, k));
  if (o.abs) {
    into(g, L.unit, 30, 156, () => unit(g, o, k, cl, cw, c0, s));
    const mouth: P[] = [...from, [top, uy + 2]],
      toWheel: P[] = [[out[0] + 1, out[1]], ...down];
    pipe(g, s.back ? back(mouth) : mouth, cl, s.back ? o.flowPump : s.filling ? o.flowIn : null, size, true);
    pipe(g, s.dumping ? back(toWheel) : toWheel, cw, s.dumping ? o.flowOut : s.filling ? o.flowIn : null, size, true);
  } else {
    /* ABS のない車は、マスターシリンダーからまっすぐつながる */
    g.save();
    g.setLineDash([7, 6]);
    g.strokeStyle = k.ink2;
    g.globalAlpha = 0.6;
    g.lineWidth = 1.4;
    g.beginPath();
    g.roundRect(ux, uy, 318 * us, 336 * us, 12);
    g.stroke();
    g.restore();
    label(g, 'ABS なし', ux + 159 * us, uy + 172 * us, k.ink2, 'center', F + 2, true);
    pipe(g, [...from, [top, out[1]], ...down], cw, s.filling ? o.flowIn : null, size, true);
  }
  into(g, L.corner, 0, 0, () => corner(g, o, k, cw, o.abs));
  /* 配管の口を、断面の中の液につなぐ */
  g.fillStyle = cw;
  g.fillRect(inlet[0] - 13 * cs, inlet[1] - size / 2, 16 * cs, size);
}

/** 断面にした所を、車輪の側で丸く囲んで結ぶ */
function section({ g, L, k, F }: Pen): void {
  const [wx, wy, R] = L.wheel,
    [bx, by, bw, bh] = L.panel,
    x = wx - R * 0.47,
    y = wy - R * 0.09,
    r = R * 0.24,
    a = Math.PI * (L.small ? -0.45 : 0.95),
    from: P = L.small ? [bx + 24, by + bh] : [bx + bw, by + 154];
  strokes(g, () => {
    g.beginPath();
    g.moveTo(...from);
    g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    g.moveTo(x + r, y);
    g.arc(x, y, r, 0, TAU);
  }, [
    [k.dark ? '#0f1416' : '#fff', 5],
    [k.ink, 2],
  ]);
  label(g, '前輪の断面', bx + bw - (L.small ? 16 : 4), by - 6, k.ink, 'right', F, true, k.halo);
}

/** 車輪速センサーから制御装置へ届く信号と、制御装置から 2 つの弁への線 */
function signals({ g, L, k, o, F }: Pen): void {
  const [ex, ey, ew, eh] = L.ecu,
    s = onCorner(L, 30, 160),
    path: P[] = [s, [L.wire, s[1]], [L.wire, ey + eh]],
    hold = onUnit(L, X1 + 25, 232),
    dump = onUnit(L, X2 + 25, 312),
    turn = onUnit(L, 226, 0)[0],
    lit = o.working && o.phase !== 'up',
    wires: readonly (readonly [readonly P[], boolean])[] = [
      [[[ex + 4, ey + eh * 0.5], [hold[0], ey + eh * 0.5], hold], lit],
      [[[ex + 4, ey + eh * 0.22], [turn, ey + eh * 0.22], [turn, dump[1]], dump], o.outlet > 0.5],
    ];
  for (const [ps, hot] of wires)
    strokes(g, () => trace(g, ps, 6), [
      ['#2b3338', 4.4],
      [hot ? '#ffe03a' : '#8d989e', 2.4],
    ]);
  strokes(g, () => trace(g, path, 8), [
    [k.dark ? '#0f1416' : '#fff', 5.5],
    [k.ink, 2],
  ]);
  /* 歯が 1 つ通るたびの信号。車輪が速いほど間が詰まって流れる */
  const L0 = len(path);
  /* ブレーキを掛ける前は回った角が負なので、余りを正に直す */
  for (let d = (((o.ang * 9) % 20) + 20) % 20; d < L0; d += 20) {
    const a = along(path, d);
    if (!a) continue;
    g.beginPath();
    g.arc(a.x, a.y, 3.7, 0, TAU);
    g.fillStyle = '#f3c53a';
    g.fill();
    g.strokeStyle = '#3d3210';
    g.lineWidth = 1;
    g.stroke();
  }
  box(g, ex, ey, ew, eh, 5, '#27323a', lit ? '#ffe03a' : '#11181c', lit ? 2.4 : 1.2);
  label(g, '制御装置', ex + ew / 2, ey + eh / 2 + F * 0.36, '#f2f5f5', 'center', F);
}

/** 部品の名前 */
function names({ g, L, k, o, F }: Pen): void {
  const { small } = L,
    onMetal = k.dark ? '#f1f4f4' : '#1a2125',
    [px, py] = L.pedal,
    [ux, uy, us] = L.unit,
    [bx, by, bw, bh] = L.panel,
    say = (s: string, x: number, y: number, al: CanvasTextAlign = 'left'): void =>
      label(g, s, x, y, k.ink, al, F, true, k.halo),
    wide = (s: string): number => {
      g.font = `700 ${F}px ${SANS}`;
      return g.measureText(s).width;
    },
    lead = (a: P, b: P): void => {
      strokes(g, () => {
        g.beginPath();
        g.moveTo(...a);
        g.lineTo(...b);
      }, [
        [k.halo, 3.6],
        [k.ink, 1.2],
      ]);
      g.fillStyle = k.ink;
      g.beginPath();
      g.arc(...b, 2.2, 0, TAU);
      g.fill();
    },
    /* 名前を面の内側に 1 行で並べ、それぞれから部品へ線を引く */
    row = (items: readonly (readonly [string, P])[], y: number, from: number): void => {
      const ws = items.map(([s]) => wide(s)),
        pad = small ? 6 : 7,
        gap = (bw - pad * 2 - ws.reduce((a, b) => a + b, 0)) / Math.max(1, items.length - 1);
      let x = bx + pad;
      items.forEach(([s, to], i) => {
        const mid = x + ws[i] / 2,
          end = onCorner(L, ...to);
        /* 線は、名前の幅の中で部品にいちばん近い所から出す */
        lead([Math.max(mid - ws[i] * 0.3, Math.min(mid + ws[i] * 0.3, end[0])), y + from], end);
        say(s, x, y);
        x += ws[i] + gap;
      });
    };
  if (small) {
    say('マスターシリンダー', 118, py + 10);
    say('ペダル', px + 46, py + 98);
  } else {
    say('ブレーキペダル', px + 6, py + 222);
    say('倍力装置', px + 156, py + 116);
    say('マスターシリンダー', px + 194, py + 14);
  }
  row(
    [...(small ? [] : [['ピストン', [62, 50]] as const]), ['パッド', [95, 44]], ['キャリパー', [148, 20]]],
    by + F + 4,
    4,
  );
  const disc = ['ディスク', [140, 200]] as const;
  if (o.abs) row([[small ? 'センサー' : '車輪速センサー', [36, 166]], disc], by + bh - 7, -F + 1);
  else {
    const w = wide(disc[0]);
    lead([bx + bw - 6 - w / 2, by + bh - 6 - F], onCorner(L, ...(disc[1] as unknown as P)));
    say(disc[0], bx + bw - 6, by + bh - 7, 'right');
  }
  if (!o.abs) return;
  const valve = (s: string, open: boolean, x: number, y: number, al: 'left' | 'right'): void => {
    const [a, b] = onUnit(L, x, y),
      w = F + 10,
      left = al === 'left' ? a : a - w;
    label(g, s, a, b, onMetal, al, F);
    box(g, left, b + 4, w, F + 5, 4, open ? '#fff' : '#20292e', '#20292e', 1.2);
    label(g, open ? '開' : '閉', left + w / 2, b + 4 + F, open ? '#1a2125' : '#fff', 'center', F);
  };
  valve('保持弁', o.inlet > 0.5, X1 + 13, 318, 'left');
  valve('減圧弁', o.outlet > 0.5, X2 - 30, 304, 'right');
  label(g, 'ポンプ', ...onUnit(L, XP + 28, 352), onMetal, 'left', F);
  label(g, 'リザーバー', ...onUnit(L, X2 + 50, 450), onMetal, 'left', F);
  if (small) say('ABS ユニット', ux + 2, uy + 336 * us + 17);
  else label(g, 'ABS ユニット', ...onUnit(L, 218, 482), onMetal, 'left', F);
}

/** 圧力を上げる・保つ・下げる のランプ */
function lamps({ g, L, k, o, F }: Pen): void {
  const [sx, sy, gap] = L.state,
    size = L.small ? 12.5 : 14,
    y = sy + (L.small ? 11 : 13.5),
    now = o.pedal > 0.02 && o.v > 0.05 ? (o.working ? o.phase : 'up') : null;
  let x = sx + 9;
  for (const [id, name] of LAMPS) {
    const hot = id === now;
    if (hot) {
      g.beginPath();
      g.arc(x, y, 9, 0, TAU);
      g.globalAlpha = 0.28;
      g.fillStyle = PHASE[id];
      g.fill();
      g.globalAlpha = 1;
    }
    g.beginPath();
    g.arc(x, y, 5.6, 0, TAU);
    g.fillStyle = hot ? PHASE[id] : k.dark ? '#3a454b' : '#c3cccd';
    g.fill();
    g.strokeStyle = hot ? '#fff' : k.ink2;
    g.lineWidth = hot ? 1.6 : 0.8;
    g.stroke();
    label(g, name, x + 11, y + F * 0.38, hot ? k.ink : k.ink2, 'left', size, hot, k.halo);
    x += 11 + name.length * size + gap;
  }
}

/** 滑り・摩擦・衝突したときの速さと、色の見方 */
function readings({ g, L, k, o, F }: Pen): void {
  const [wx, wy, R] = L.wheel,
    gy = wy + R,
    ink = o.road.id === 'dry' || o.road.id === 'wet' ? '#fff' : '#1a2125',
    still = o.v <= 0.05,
    slip = still
      ? '停止'
      : o.slip > 0.98
        ? '車輪が止まって滑る'
        : `滑り ${(o.slip * 100).toFixed(0).padStart(2, '\u2007')} %`;
  label(g, slip, wx, gy + (L.small ? 46 : 53), ink, 'center', F + (L.small ? 2 : 3.5));
  if (!still && o.mu > 0.01) label(g, '摩擦', wx + R * 0.36 + 9, gy + R * 0.137 + F * 0.36, ink, 'left', F);
  if (o.hit !== null) {
    const w = L.small ? 110 : 132,
      x = L.small ? 90 : L.W - 12 - w,
      y = L.small ? L.unit[1] + 336 * L.unit[2] + 3 : 56;
    box(g, x, y, w, F + 9, 5, k.dark ? '#b8321f' : k.bad, '', 0);
    label(g, `衝突時 ${o.hit.toFixed(0)} km/h`, x + w / 2, y + F + 2, '#fff', 'center', F);
  }
  if (!L.heat) return;
  const [x, y, w] = L.heat,
    m = g.createLinearGradient(x, 0, x + w, 0),
    edge = x + w * o.edge;
  for (let i = 0; i <= 10; i++) m.addColorStop(i / 10, heat(i / 10));
  label(g, '液の圧力', x, y - 7, k.ink, 'left', F);
  box(g, x, y, w, 9, 4.5, m, '', 0);
  label(g, '低い', x, y + 13 + F, k.ink2, 'left', F - 0.5, false);
  /* 色は路面ごとの割合なので、基準になる圧力を示す */
  g.fillStyle = k.ink;
  g.fillRect(edge - 1, y - 3, 2, 16);
  label(g, '滑り出す圧力', edge, y + 13 + F, k.ink, 'center', F - 0.5, false);
}
