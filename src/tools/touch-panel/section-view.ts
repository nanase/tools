/**
 * 「断面」の図。最後に動かした指の中心を通って画面を縦に切り、指を横から見る。
 * 画面の上の端が右で、指の付け根は左へ続く。数字は「画面」の図の同じ列の交点と同じ値で、送信電極の下に表示する
 */
import type { Area, FigureNotes, Pt, Spot } from '@lib/ui/figure-notes';
import { C, digit, font, type G, hint, label, mono, ramp, round, signed, text } from './draw';
import { BASE, D, DROP, Field, GLASS, type Line, MID, NX, NY, skin, type Thing } from './field';
import { side } from './finger-side';
import type { Finger, Hold } from './hold';
import { spread } from './marks';
import { CM0, DROP_MAX, type Found, type Grid, type Kind, PITCH } from './model';
import { GAP_MAX } from './params';
import { ROW, rows, state } from './relief';
import { NAIL, OUTLINE } from './shape';

/** 断面に直角な向きに、この距離より近いものを描く [mm] */
const REACH: Readonly<Record<Kind, number>> = { finger: 8, thin: 8, thick: 8, pen: 2, water: DROP - 0.3 };
/** 狭い画面で、検出の結果を表示する上の段の高さ。この段ではページがスクロールする */
export const HEAD = 96;
/** 電極の下の余白 */
const FOOT = 52;
/** 開いたときに解く回数と、1 コマに解く回数。開いたときの分は数コマに分け、操作を止めない */
const FIRST = 200;
const BURST = 50;
const EACH = 11;

export interface SectionOpts {
  w: number;
  h: number;
  /** 解説の文に隠れない範囲 */
  area: Area;
  wide: boolean;
  grid: Grid;
  found: readonly Found[];
  notes: FigureNotes;
  /** 前のコマからの時間 [s] */
  dt: number;
  /** 動きを減らす設定 */
  still: boolean;
}
/** 図の座標への変換。x は断面に沿う位置、y は電極の面からの高さ [mm] */
interface View {
  k: number;
  x(mm: number): number;
  y(mm: number): number;
  /** ガラスの下の端 */
  deep: number;
}

export class Section {
  /** 電位の計算。断面を初めて開いたときに作る */
  private field: Field | null = null;
  private readonly im = document.createElement('canvas');
  private readonly data = new ImageData(NX, NY);
  /** 図の中央に置く、断面に沿う位置 [mm] */
  private cam = 0;
  /** 電位を解いている範囲の中央にある、受信電極の番号 */
  private col = 0;
  /** 前に解いたときの、触れているものの位置 */
  private was: string | null = null;
  /** 開いたときに解く回数の残り */
  private left = 0;
  /** 次のコマで、図を動かさずに指を中央へ置くか */
  private jump = true;
  /** 1 mm の px と、図の中央の px */
  private k = 40;
  private cx = 0;
  /** つかんだ指と、押した位置との差 */
  private held: { id: number; f: Finger; dx: number; dz: number; px: number } | null = null;

  /** @param lift パネルとの距離を変える */
  constructor(
    private readonly hold: Hold,
    private readonly lift: (v: number) => void,
  ) {
    this.im.width = NX;
    this.im.height = NY;
  }

  /** 断面に沿う指の位置 [mm] */
  private along(f: Finger): number {
    return this.hold.h - f.y;
  }
  private slide(f: Finger, v: number): void {
    [, f.y] = this.hold.clip(f.x, this.hold.h - v);
  }
  /** 断面に描く指か */
  private near(f: Finger): boolean {
    return Math.abs(f.x - this.hold.main.x) < REACH[f.kind];
  }
  private mm(px: number): number {
    return this.cam + (px - this.cx) / this.k;
  }

  /** 押した位置に近い指をつかむ。断面で動かせるのは 1 本だけで、つかんでいる間にほかの指が触れても替えない */
  down(id: number, px: number, py: number): void {
    if (this.held) return;
    const x = this.mm(px),
      { hold } = this,
      far = (f: Finger): number => Math.abs(this.along(f) - x),
      f = [...hold.list].sort((a, b) => far(a) - far(b)).find((q) => this.near(q)) ?? hold.main;
    hold.pick(f);
    this.held = { id, f, dx: this.along(f) - x, dz: hold.gap + py / this.k, px };
  }
  /** つかんだ指を動かす。つかんでいなければ false */
  move(id: number, px: number, py: number): boolean {
    const h = this.held;
    if (h?.id !== id) return false;
    h.px = px;
    this.slide(h.f, this.mm(px) + h.dx);
    if (this.hold.kind !== 'water') this.lift(Math.round(Math.max(0, Math.min(GAP_MAX, h.dz - py / this.k)) * 10) / 10);
    return true;
  }
  up(id: number): void {
    if (this.held?.id === id) this.held = null;
  }
  /** 開いたとき、指を図の中央に置く */
  enter(): void {
    this.cam = this.along(this.hold.main);
    this.jump = true;
    this.was = null;
    this.left = FIRST;
  }

  /** 図を描く。on は、続きを描くために次のコマが必要か */
  draw(g: G, o: SectionOpts): { on: boolean; spots: Spot[] } {
    const { area: a, wide } = o,
      half = (wide ? 30 : 22) / 2,
      room = a.h - (wide ? 0 : HEAD) - FOOT,
      k = Math.max(12, Math.min(Math.max(o.w, a.w) / (half * 2), room / 19.6)),
      deep = Math.max(1, 27 / k),
      y0 = a.y + a.h - FOOT - deep * k;
    this.k = k;
    this.cx = a.x + a.w / 2;
    this.field ??= new Field();
    const go = this.follow(a, wide, half, o.dt, o.still),
      { field } = this,
      v: View = { k, deep, x: (x) => this.cx + (x - this.cam) * k, y: (y) => y0 - y * k };
    const { things, x0, moving } = this.solve(field);

    this.ground(g, v, o.w, o.h, field, x0);
    const lines = field.lines(field.base / 14);
    strands(g, lines, things, (x) => v.x(x + x0), v.y);
    this.pads(g, v, o);
    if (!o.notes.on) text(g, '数字は静電容量の変化', this.cx, a.y + a.h - 14, font(12), C.sub, 'center');
    /* 右にある指から描き、左の指を手前に重ねる。どちらの指先も見える */
    for (const t of [...things].sort((p, q) => q.x - p.x))
      side(g, t, { x: (u) => v.x(t.x + u + x0), y: (h) => v.y(GLASS + t.z + h) });
    this.guide(g, v, o.notes.on);
    /* 解説の名前と重なるので、解説の間は描かない */
    if (!o.notes.on) heading(g, a.x + a.w - 12, v.y(GLASS + 3));
    this.panel(g, o);
    return { on: go || moving, spots: this.marks(v, o, lines, x0) };
  }

  /** 指が端へ寄ったら図を横へ動かす。動いている間は true */
  private follow(a: Area, wide: boolean, half: number, dt: number, still: boolean): boolean {
    const mid = this.along(this.hold.main),
      free = half - (wide ? 9.5 : 8),
      /* 広い画面では、右上の表示と指が重ならないようにする */
      right = wide ? Math.max(-4, Math.min(free, a.w / 2 / this.k - 15.6)) : free,
      aim = Math.max(mid - Math.min(right, 5), Math.min(mid + 3, this.cam)),
      go = Math.abs(aim - this.cam) > 0.01;
    this.cam = go ? this.cam + (aim - this.cam) * (still || this.jump ? 1 : 1 - Math.exp(-dt * 5)) : aim;
    this.jump = false;
    if (go && this.held) this.slide(this.held.f, this.mm(this.held.px) + this.held.dx);
    return go;
  }

  /** 触れているものを電位の計算に反映し、少し解く。x0 は計算の範囲の左の端 */
  private solve(field: Field): { things: Thing[]; x0: number; moving: boolean } {
    const { hold } = this,
      col = Math.round(this.cam / PITCH);
    if (col !== this.col) {
      field.pan(col - this.col);
      this.col = col;
      this.was = null;
    }
    const x0 = col * PITCH - MID,
      things = hold.list
        .filter((f) => this.near(f))
        .map((f): Thing => ({ kind: f.kind, x: this.along(f) - x0, z: f.z, dy: hold.main.x - f.x })),
      key = things.map((t) => [t.kind, t.x.toFixed(3), t.z.toFixed(3), t.dy.toFixed(3)].join()).join();
    if (key !== this.was) {
      field.set(things);
      this.was = key;
    }
    const n = this.left > 0 ? BURST : EACH;
    this.left = Math.max(0, this.left - n);
    const moving = field.solve(n) > 2e-5 || this.left > 0;
    return { things, x0, moving };
  }

  /** ディスプレイの画素・基板・ガラスと、電位の高い範囲 */
  private ground(g: G, v: View, w: number, h: number, field: Field, x0: number): void {
    const cell = 0.42,
      colors = ['#7a3440', '#2f6a4a', '#335a8c'],
      low = v.y(-v.deep);
    g.fillStyle = '#0a0d11';
    g.fillRect(0, low, w, h);
    for (let i = Math.floor((this.cam - this.cx / v.k) / cell); v.x(i * cell) < w; i++) {
      g.fillStyle = colors[((i % 3) + 3) % 3];
      g.fillRect(v.x((i + 0.16) * cell), low + 6, cell * 0.68 * v.k, 12);
    }
    g.fillStyle = '#18222b';
    g.fillRect(0, v.y(0), w, v.deep * v.k);
    const c = g.createLinearGradient(0, v.y(GLASS), 0, v.y(0));
    c.addColorStop(0, '#2b4654');
    c.addColorStop(1, '#1d323e');
    g.fillStyle = c;
    g.fillRect(0, v.y(GLASS), w, GLASS * v.k);
    this.shade(field.p);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.im, v.x(x0), v.y((NY - BASE) * D), NX * D * v.k, NY * D * v.k);
    g.fillStyle = 'rgb(200 232 244/.75)';
    g.fillRect(0, v.y(GLASS) - 0.8, w, 1.6);
  }
  /** 電位の高い範囲を橙色にした画像を作る。上の端では薄くする */
  private shade(p: Float32Array): void {
    const d = this.data.data;
    for (let j = 0; j < NY; j++) {
      const up = NY - 1 - j,
        fade = 135 * Math.min(1, up / 44);
      for (let i = 0; i < NX; i++) {
        const o = (up * NX + i) * 4;
        d[o] = 224;
        d[o + 1] = 164;
        d[o + 2] = 88;
        d[o + 3] = Math.max(0, p[j * NX + i]) ** 1.5 * fade;
      }
    }
    this.im.getContext('2d')?.putImageData(this.data, 0, 0);
  }

  /** 電極と、送信電極ごとの値 */
  private pads(g: G, v: View, { grid, w }: SectionOpts): void {
    const half = PITCH / 2,
      col = Math.min(grid.nx - 1, Math.floor(this.hold.main.x / PITCH)),
      y = v.y(0) + 7 + (v.deep * v.k - 7) / 2,
      f = mono(13, 700);
    for (let n = Math.floor((this.cam - this.cx / v.k) / half) - 1; v.x(n * half) < w + v.k * 2; n++) {
      const tx = n % 2 !== 0,
        x = v.x(n * half),
        /* 図の左が画面の下の端なので、送信電極の番号は逆に数える */
        row = grid.ny - 1 - (n - 1) / 2;
      round(g, x - 1.125 * v.k, v.y(0) - 3, 2.25 * v.k, 9, 3);
      g.fillStyle = tx ? C.tx : C.rx;
      g.fill();
      if (!tx || row < 0 || row >= grid.ny) continue;
      const c = grid.at(col, row),
        q = Math.round((c / CM0) * 100),
        t = c / DROP_MAX;
      if (!q) {
        label(g, '0%', x, y + 0.5, f, C.sub);
        continue;
      }
      round(g, x - 25, y - 9.5, 50, 19, 5);
      g.fillStyle = c < 0 ? C.rise : ramp(t);
      g.globalAlpha = Math.min(1, 0.45 + Math.abs(t));
      g.fill();
      g.globalAlpha = 1;
      digit(g, `${signed(q)}%`, x, y + 0.5, f, t);
    }
  }

  private guide(g: G, v: View, notes: boolean): void {
    const { hold } = this;
    if (hold.touched || notes) return;
    const s = hold.kind === 'water' ? '左右にドラッグして動かせます。' : 'ドラッグして動かせます。';
    hint(g, s, v.x(this.along(hold.main)), v.y(GLASS + hold.main.z + 2.6), 14);
  }

  /** 右上の検出の結果と、断面の位置を示す小さな図 */
  private panel(g: G, { area: a, wide, grid, found }: SectionOpts): void {
    const { hold } = this,
      right = a.x + a.w - (wide ? 20 : 14),
      tall = Math.max(1, Math.min(found.length, rows(wide))) * ROW,
      s = wide ? 2.4 : 1.4,
      w = grid.w * s,
      h = grid.h * s,
      x = right - w,
      y = a.y + (wide ? 50 : 38) + tall,
      pw = wide ? 214 : 176;
    const plate = (...[px, py, W, H]: [number, number, number, number]): void => {
      round(g, px, py, W, H, 10);
      g.fillStyle = 'rgb(9 14 20/.96)';
      g.fill();
    };
    plate(right - pw + 10, a.y + 8, pw, wide ? y + h + 20 - a.y : 28 + tall);
    if (!wide) plate(x - 6, y - 6, w + 12, h + 30);
    state(g, right, a.y, found, wide);
    round(g, x - 1, y - 1, w + 2, h + 2, 5);
    g.lineWidth = 1.5;
    g.strokeStyle = '#5a6874';
    g.stroke();
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    for (const f of hold.list) small(g, f, x + f.x * s, y + f.y * s, s);
    const cut = x + hold.main.x * s,
      head = wide ? 5 : 4;
    g.strokeStyle = g.fillStyle = C.key;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cut, y + head);
    g.lineTo(cut, y + h);
    g.stroke();
    g.beginPath();
    g.moveTo(cut, y + 1);
    g.lineTo(cut - head, y + 1 + head * 1.7);
    g.lineTo(cut + head, y + 1 + head * 1.7);
    g.closePath();
    g.fill();
    g.restore();
    label(g, '断面の位置', x + w / 2, y + h + (wide ? 14 : 10), font(wide ? 12 : 11), C.sub);
  }

  /** 解説の名前と目印の位置 */
  private marks(v: View, o: SectionOpts, lines: readonly Line[], x0: number): Spot[] {
    const { area: a, wide } = o,
      { hold, cam } = this,
      m = hold.main,
      mid = this.along(m),
      low = v.y(-v.deep),
      /* 図の中央に最も近い送信電極と、その隣の受信電極 */
      near = (n: number): number => Math.round((cam - n) / PITCH) * PITCH + n,
      tx = near(2.5),
      rx = near(0) === tx + 2.5 ? tx + 2.5 : tx - 2.5,
      to = Math.sign(rx - tx);
    const spots: Spot[] = [
      { id: 'tx', at: [v.x(tx), low + 20], to: [v.x(tx), v.y(0) + 3] },
      {
        id: 'rx',
        at: [v.x(tx) + to * Math.max(84, 3.55 * v.k), low + 20],
        to: [v.x(rx + to), v.y(0) + 3],
        dot: [v.x(rx + 0.7 * to), v.y(0) + 1],
      },
    ];
    /* 見えている電気力線のうち、最も長いもの */
    const point = (l: Line): Pt => {
      const i = Math.floor(l.pts.length / 4) * 2;
      return [v.x(l.pts[i] + x0), v.y(l.pts[i + 1])];
    };
    const line = lines
      .filter((l) => l.end && l.pts.length > 26)
      .filter((l) => point(l)[0] > a.x + 70 && point(l)[0] < a.x + a.w - 70)
      .sort((p, q) => q.pts.length - p.pts.length)[0];
    let away = mid > cam ? -1 : 1;
    if (line) {
      const [x, y] = point(line);
      spots.push({ id: 'line', at: [x + (x < v.x(mid) ? -52 : 52), y - 44], to: [x, y] });
      away = x > v.x(mid) ? -1 : 1;
    }
    /* ガラスの名前は、電気力線と反対の側に置く */
    const edge = cam + away * Math.min(wide ? 12 : 9.6, (a.w / 2 - 62) / v.k),
      over = a.y + (wide ? 0 : HEAD) + 20;
    spots.push(
      {
        id: 'lcd',
        at: [Math.min(v.x(tx) - to * Math.max(98, 5 * v.k), a.x + a.w - 56), low + 20],
        to: [v.x(tx) - to * Math.max(74, 4 * v.k), low + 12],
      },
      { id: 'glass', at: [v.x(edge), v.y(GLASS) - 30], to: [v.x(edge), v.y(GLASS * 0.5)] },
    );
    if (hold.kind !== 'water')
      spots.push({
        id: 'tip',
        at: [v.x(mid - 2), Math.max(over, Math.min(v.y(GLASS + m.z + 4), v.y(GLASS) - 74))],
        dot: [v.x(mid + (hold.kind === 'pen' ? 0 : -4.6)), Math.max(over + 4, v.y(GLASS + m.z + 4.8))],
      });
    /* 目印どうしが重なるときは、同じ部品の別の位置に置く */
    const more = (x: number, y: number, step: number): Pt[] =>
      [step, -step, 2 * step, -2 * step].map((d) => [v.x(x + d), y]);
    return spread(
      spots,
      {
        tx: more(tx, v.y(0) + 3, 5),
        rx: more(rx + 0.7 * to, v.y(0) + 1, 5),
        glass: more(edge, v.y(GLASS * 0.5), 1.5),
        lcd: more(cam, low + 12, 2),
      },
      [],
      a,
    );
  }
}

/** 電気力線。終点ごとに色を変える */
function strands(
  g: G,
  lines: readonly Line[],
  things: readonly Thing[],
  fx: (x: number) => number,
  fy: (y: number) => number,
): void {
  g.lineCap = g.lineJoin = 'round';
  for (const { pts, end } of lines) {
    const n = pts.length;
    if (n < 22) continue;
    if (end === 'skin')
      /* 格子の粗さで残る、皮膚とのわずかなすき間を埋める */
      for (const t of things) {
        const h = GLASS + t.z + (skin(t, pts[n - 2] - t.x)?.[0] ?? 99);
        if (Math.abs(h - pts[n - 1]) < 0.3) pts[n - 1] = h;
      }
    g.beginPath();
    for (let i = 0; i < n; i += 2) g.lineTo(fx(pts[i]), fy(pts[i + 1]));
    g.lineWidth = end ? 1.8 : 1.2;
    g.strokeStyle = end === 'rx' ? C.rx : end === 'skin' ? C.hit : 'rgb(170 182 192/.5)';
    g.stroke();
  }
}

/** 画面の上の端がある向きの矢印。小さな図の、断面の位置の線に付けた矢印と同じ色にする */
function heading(g: G, right: number, y: number): void {
  const left = right - 30;
  g.lineCap = g.lineJoin = 'round';
  for (const [w, c] of [
    [5.5, 'rgb(8 11 15/.8)'],
    [2.5, C.key],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(right, y);
    g.moveTo(right - 8, y - 6);
    g.lineTo(right, y);
    g.lineTo(right - 8, y + 6);
    g.stroke();
  }
}

/** 断面の位置を示す小さな図の、触れるもの。(x, y) は触れている中心、s は 1 mm の px */
function small(g: G, f: Finger, x: number, y: number, s: number): void {
  const wet = f.kind === 'water';
  g.beginPath();
  if (f.kind === 'water' || f.kind === 'pen') g.arc(x, y, (wet ? DROP : 1.7) * s, 0, 7);
  else
    OUTLINE[f.kind].forEach(([b, a], i, all) => {
      const end = !i || i === all.length - 1;
      g.lineTo(x + b * s, y + (a + (end ? 40 : 0)) * s);
    });
  g.fillStyle = wet ? 'rgb(199 155 255/.45)' : 'rgb(246 214 196/.4)';
  g.fill();
  if (f.kind !== 'finger') return;
  round(g, x - NAIL.w * s, y + NAIL.from * s, NAIL.w * 2 * s, (NAIL.to - NAIL.from) * s, 4 * s);
  g.fillStyle = 'rgb(255 236 226/.45)';
  g.fill();
}
