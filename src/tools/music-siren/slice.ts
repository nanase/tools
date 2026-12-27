/** 筒を軸に直角に切った 3D モデルと、その中を通る空気。ダイアフォンは軸に沿って切る */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { $, setText } from '@lib/ui/dom';
import { overlap } from './core';
import type { Machine } from './machine';
import { drag, Pane } from './pane';
import {
  BLADES,
  bend,
  fillSlice,
  H,
  lidAt,
  MOUTH,
  MX,
  P,
  R0,
  R1,
  S0,
  S1,
  sliceParts,
  slotAt,
  solidOf,
  world,
} from './slice-shapes';
import type { P3 } from './solid';
import { TONES, widthOf } from './spec';

const TAU = Math.PI * 2;
interface Puff {
  /** 半径・角度・軸方向の位置（ダイアフォンでは軸方向の位置・上下・軸からの距離を r・t・x に入れる） */
  r: number;
  t: number;
  x: number;
  age: number;
  life: number;
  v: number;
  k: number;
}
const CYAN = '142 218 255',
  PALE = '232 244 250',
  INK = '#eef2f4';

export class Slice {
  private readonly over = $<HTMLCanvasElement>('#msr-cover');
  private readonly key = $('#msr-ckey');
  private readonly pane: Pane;
  /** 図の動きの遅さ。0 で止める */
  pace = 1;
  /** 回る筒の角度と、穴の間隔で数えた位置 */
  private ang = 0.12;
  pass = 0;
  private yaw = 0.52;
  private pitch = 0.3;
  private puffs: Puff[] = [];
  /** 穴の内側の空気（霧笛とダイアフォンでは外側の圧縮空気） */
  private readonly inner = Array.from({ length: 120 }, () => ({
    u: Math.random(),
    b: Math.floor(Math.random() * BLADES),
    j: Math.random(),
  }));
  /** 穴ごとの、次の粒が出るまでの進み */
  private due: number[] = [];
  private t = 0;
  constructor(private readonly c: Machine) {
    const face = $('#msr-cface');
    this.pane = new Pane(
      { view: $('#msr-slice'), gl: $<HTMLCanvasElement>('#msr-cgl'), face, busy: $('#msr-cbusy'), msg: $('#msr-cmsg') },
      (put) => fillSlice(c, put),
    );
    void this.pane.start();
    drag(face, (dx, dy) => {
      this.yaw = clamp(this.yaw - dx * 0.006, -0.9, 1.1);
      this.pitch = clamp(this.pitch + dy * 0.005, -0.5, 1);
    });
  }
  private get along(): boolean {
    return this.c.kind === 'piston';
  }
  /** 機械・穴の数・映す筒が変わった */
  shape(): void {
    this.puffs = [];
    this.due = [];
    this.place();
    this.pane.shape();
  }
  /** 穴が重なった所で止めた絵にする（動きを減らす設定） */
  still(): void {
    if (this.along) this.pass = 0;
    else this.ang = (0.12 / this.c.n()) * TAU;
    this.place();
    for (let i = 0; i < 40; i++) this.flow(1 / 30, clamp(this.c.rps / 10, 0, 1));
  }
  private place(): void {
    if (!this.along) this.pass = (this.ang * this.c.n()) / TAU;
  }
  /** ピストンのずれ。0 で溝がそろう */
  private get sway(): number {
    return (0.5 - 0.5 * Math.cos(TAU * this.pass)) * P.pit * 0.5;
  }
  private camera(): void {
    const { pane } = this,
      { w, h } = pane,
      k = Math.cos(this.pitch),
      half = 0.24,
      to: P3 = [this.along ? 1.6 : 0.6, H, 0],
      need = this.along ? 19 : this.c.kind === 'music' ? 16.6 : 14.4,
      /* 横に入り切る距離まで離れる */
      r = (need / Math.tan(half)) * Math.max(1, (this.along ? 1 : 0.98) * (h / w)) * (w < 440 ? 1.02 : 1),
      a = this.along ? this.yaw - 0.2 : this.yaw,
      /* 輪切りは軸の手前（x の負の側）から、縦の断面は横（z の正の側）から見る */
      d: P3 = this.along
        ? [-Math.sin(a) * k, Math.sin(this.pitch), Math.cos(a) * k]
        : [-Math.cos(a) * k, Math.sin(this.pitch), Math.sin(a) * k];
    pane.aim([to[0] + r * d[0], to[1] + r * d[1], to[2] + r * d[2]], to, half, 5, 400);
  }
  /** 図の動きは実際の何分の 1 か。低い音の霧笛は、遅くする割合を小さくする */
  private get slow(): number {
    return (this.c.hz() > 330 || !this.c.fog ? 1000 : 300) / (this.pace || 1);
  }
  draw(real: number): void {
    const { c, pane } = this,
      dt = this.pace ? real * this.pace ** 0.7 : 0,
      turn = this.pace ? ((c.rps * c.ratio()) / this.slow) * real : 0;
    this.t += dt;
    if (this.along) this.pass += turn;
    else this.ang += turn * TAU;
    this.place();
    this.flow(dt, clamp(c.rps / 10, 0, 1));
    if (!pane.measure()) return;
    this.camera();
    const g = fitContext(this.over, pane.w, pane.h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, pane.w, pane.h);
    if (!pane.gl) return;
    pane.gl.draw(pane.vp, pane.eye, sliceParts(c, this.ang, this.sway), pane.w, pane.h, pixelRatio(2));
    this.paint(g);
  }
  /** 空気を進める。穴の重なった面積に合わせて、噴き出す粒の数が増える。run は勢い 0〜1 */
  private flow(dt: number, run: number): void {
    const { c } = this,
      wd = widthOf(c.kind),
      ov = overlap(this.pass, wd, wd),
      n = this.along ? P.n * 2 : c.n(),
      rate = run * ov ** 1.5 * Math.min(26, 210 / n);
    for (const q of this.inner) {
      q.u += dt * (0.16 + 0.12 * q.j) * run;
      if (q.u > 1) {
        q.u = 0;
        q.b = Math.floor(Math.random() * 400);
        q.j = Math.random();
      }
    }
    const off = this.pass - Math.round(this.pass),
      lo = Math.max(-wd / 2, -wd / 2 + off),
      hi = Math.min(wd / 2, wd / 2 + off);
    for (let k = 0; k < n; k++) {
      this.due[k] = (this.due[k] ?? Math.random()) + rate * dt;
      while (this.due[k] > 1) {
        this.due[k]--;
        const u = lo + (hi - lo) * (0.15 + 0.7 * Math.random());
        if (this.along) {
          const g = slotAt(k >> 1) + clamp(this.sway, 0, P.slot) / 2;
          this.puffs.push({
            r: g + (Math.random() - 0.5) * Math.max(0.1, P.slot - this.sway) * 0.6,
            t: k & 1 ? 1 : -1,
            x: P.r1 + 0.3,
            age: 0,
            life: 4.2 + Math.random() * 0.3,
            v: 5 + Math.random(),
            k,
          });
        } else
          this.puffs.push({
            r: c.kind === 'rotor' ? S1 + 0.2 : R0 - 0.2,
            t: ((k + u) / n) * TAU,
            x: (Math.random() - 0.5) * 0.5,
            age: 0,
            life: c.kind === 'rotor' ? 2.2 : 1.9 + Math.random() * 0.5,
            v: 5.4 + Math.random() * 1.2,
            k,
          });
      }
    }
    for (const p of this.puffs) {
      p.age += dt;
      if (this.along) {
        /* 溝を通って中へ入り、ラッパのほうへ曲がる */
        const deep = clamp((P.q0 - p.x) / 3, 0, 1);
        p.x -= p.v * dt * (1 - deep) * (0.5 + 0.5 * clamp(p.age * 3, 0, 1));
        p.r += p.v * 1.5 * dt * deep ** 0.7;
        /* 流れの中で散り、ラッパの中では広がる */
        const end = solidOf(P.n)[1];
        p.x += (((p.k * 7 + p.life * 1000) % 7) / 7 - 0.62) * dt * deep * (p.r > end ? 3.4 : 1.6);
      } else if (c.kind === 'rotor') {
        const deep = clamp((R0 - p.r) / 4, 0, 1);
        p.r -= p.v * dt * (1 - 0.85 * deep);
        p.x += p.v * 0.9 * dt * deep;
      } else {
        const lim = lidAt(c, p.t),
          free = p.r < lim - 0.7;
        if (free) p.r += p.v * dt * (p.r > S1 ? 0.85 : 1);
        else {
          /* ふたの内側に沿って、上か下のすき間へ */
          const s = Math.sin(p.t) >= 0 ? 1 : -1,
            dir = Math.cos(p.t) >= 0 ? s : -s;
          p.t += (dir * p.v * 0.75 * dt) / p.r;
          p.r = Math.min(p.r, lidAt(c, p.t) - 0.7);
        }
      }
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
  }
  /** 尾を引く空気の粒 */
  private drop(g: CanvasRenderingContext2D, a: P3, b: P3, al: number, r: number, col = CYAN): void {
    if (al < 0.02) return;
    const [x0, y0] = this.pane.project(a),
      [x1, y1] = this.pane.project(b),
      f = g.createLinearGradient(x0, y0, x1, y1);
    f.addColorStop(0, `rgb(${col} / 0)`);
    f.addColorStop(1, `rgb(${col} / ${al * 0.75})`);
    g.strokeStyle = f;
    g.lineWidth = r * 1.5;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.fillStyle = `rgb(${col} / ${al})`;
    g.beginPath();
    g.arc(x1, y1, r, 0, TAU);
    g.fill();
  }
  /** 点をつないだ、太さのある矢印 */
  private arrow(g: CanvasRenderingContext2D, ps: P3[], al: number, w: number, col = CYAN): void {
    if (al < 0.02) return;
    const q = ps.map((p) => this.pane.project(p)),
      n = q.length - 1,
      t = Math.atan2(q[n][1] - q[n - 1][1], q[n][0] - q[n - 1][0]);
    g.strokeStyle = g.fillStyle = `rgb(${col} / ${al})`;
    g.lineWidth = w;
    g.beginPath();
    for (const p of q) g.lineTo(...p);
    g.stroke();
    const [x, y] = q[n],
      L = w * 2.5;
    g.beginPath();
    g.moveTo(x + L * Math.cos(t), y + L * Math.sin(t));
    for (const e of [-1, 1])
      g.lineTo(x + w * 1.6 * Math.cos(t + (e * TAU) / 4), y + w * 1.6 * Math.sin(t + (e * TAU) / 4));
    g.fill();
  }
  private paint(g: CanvasRenderingContext2D): void {
    const { c, over } = this,
      { w, h } = this.pane;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const z = Math.min(w, h) / 480,
      run = clamp(c.rps / 10, 0, 1),
      font = getComputedStyle(over).fontFamily;
    if (this.along) this.paintLong(g, z, run);
    else this.paintRing(g, z, run);
    /* 見出しの後ろでは、空気を薄くする */
    const f = g.createLinearGradient(0, 50, 0, 84);
    f.addColorStop(0, 'rgb(0 0 0 / 1)');
    f.addColorStop(1, 'rgb(0 0 0 / 0)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = f;
    g.fillRect(0, 0, w, 84);
    const f2 = g.createLinearGradient(0, h - 58, 0, h - 86);
    f2.addColorStop(0, 'rgb(0 0 0 / 1)');
    f2.addColorStop(1, 'rgb(0 0 0 / 0)');
    g.fillStyle = f2;
    g.fillRect(0, h - 86, w, 86);
    g.globalCompositeOperation = 'source-over';
    this.names(g, font);
  }
  private paintRing(g: CanvasRenderingContext2D, z: number, run: number): void {
    const { c } = this,
      n = c.n(),
      wd = widthOf(c.kind),
      ov = overlap(this.pass, wd, wd);
    /* 開いているすき間を光らせる */
    if (ov > 0.02) {
      const off = this.pass - Math.round(this.pass),
        lo = Math.max(-wd / 2, -wd / 2 + off),
        hi = Math.min(wd / 2, wd / 2 + off);
      g.fillStyle = `rgb(${CYAN} / ${0.42 * ov * run})`;
      for (let k = 0; k < n; k++) {
        g.beginPath();
        for (const [r, u] of [
          [R0, lo],
          [S1, lo],
          [S1, (lo + hi) / 2],
          [S1, hi],
          [R0, hi],
          [R0, (lo + hi) / 2],
        ])
          g.lineTo(...this.pane.project(world(r, ((k + u) / n) * TAU, -0.05)));
        g.fill();
      }
    }
    if (c.kind === 'rotor') {
      /* 箱の中の圧縮空気。穴のほうへ寄ってくる */
      for (const [i, q] of this.inner.entries()) {
        const r = S1 + 0.4 + (1 - q.u) * 2.7,
          t = ((q.b + i) % n) * (TAU / n) + (q.j - 0.5) * (0.35 + 0.4 * (1 - q.u));
        this.drop(g, world(r + 0.7, t, 0), world(r, t, 0), 0.7 * Math.min(1, q.u * 4, (1 - q.u) * 5) * run, 2.1 * z);
      }
    } else {
      /* 羽根と羽根の間を、外へ押し出される空気。外ほど詰まる */
      for (const q of this.inner) {
        const e = 1 - (1 - q.u) ** 1.5,
          r = 2.6 + (R0 - 0.3 - 2.6) * e,
          t = this.ang + ((q.b % BLADES) + 0.14 + 0.72 * q.j) * (TAU / BLADES) + TAU / BLADES / 2,
          l = 0.25 + 0.7 * (1 - q.u);
        this.drop(
          g,
          world(r - l, t + bend(r - l), -0.1),
          world(r, t + bend(r), -0.1),
          (0.45 + 0.5 * q.u) * run * Math.min(1, q.u * 8),
          2.2 * z,
        );
      }
      /* 手前の板にある口から、中心へ吸い込む空気 */
      g.strokeStyle = 'rgb(232 244 250 / .8)';
      g.lineWidth = 1.8;
      g.setLineDash([6, 5]);
      g.beginPath();
      for (let k = 0; k <= 48; k++) g.lineTo(...this.pane.project(world(MOUTH, (k / 48) * TAU, MX)));
      g.stroke();
      g.setLineDash([]);
      for (let i = 0; i < 4; i++) {
        const t = 0.35 + (i * TAU) / 4,
          sh = 0.5 + 0.5 * Math.sin(this.t * 2.4 - 0.4 * i),
          ps: P3[] = [];
        for (let k = 0; k <= 10; k++) {
          const u = k / 10;
          ps.push(world(2.9 + 0.7 * u ** 2, t, MX - 3 + (2.6 - MX) * u));
        }
        this.arrow(g, ps, (0.6 + 0.35 * sh) * run, 3.4 * z, PALE);
      }
    }
    if (c.kind === 'rotor') this.arrow(g, [world(0, 0, 0), world(0, 0, 5.5)], 0.85 * run, 5 * z);
    for (const p of this.puffs) {
      const fade = 1 - p.age / p.life,
        inn = c.kind === 'rotor';
      const slide = !inn && p.r >= lidAt(c, p.t) - 0.75,
        l = inn ? -1.1 : 1.1,
        a = slide
          ? world(p.r, p.t - 0.11 * (Math.sin(p.t) >= 0 ? 1 : -1) * (Math.cos(p.t) >= 0 ? 1 : -1), p.x)
          : world(p.r - l, p.t, p.x);
      this.drop(g, a, world(p.r, p.t, p.x), Math.min(1, fade * 1.7), (2.5 + 1.1 * (1 - fade)) * z);
    }
    /* 穴から出る向き。重なっている間だけ出す */
    if (ov > 0.05)
      for (let k = 0; k < n; k++) {
        const off = this.pass - Math.round(this.pass),
          t = ((k + off / 2) / n) * TAU,
          inn = c.kind === 'rotor',
          a = world(inn ? S1 + 0.9 : R0 - 0.4, t, -0.1),
          b = world(inn ? R0 - 1.1 : S1 + 1, t, -0.1);
        this.arrow(g, [a, b], clamp((ov - 0.35) * 2.2, 0, 1) * run, Math.min(4.2, 40 / n) * z);
      }
  }
  private paintLong(g: CanvasRenderingContext2D, z: number, run: number): void {
    const xy = (x: number, y: number): P3 => [x, H + y, 0.3],
      sw = this.sway,
      ov = clamp(1 - sw / P.slot, 0, 1);
    for (const [i, q] of this.inner.entries()) {
      const s = i & 1 ? 1 : -1,
        x = slotAt(q.b % P.n) + (q.j - 0.5) * (1 + 2.4 * (1 - q.u)),
        y = P.r1 + 0.5 + (1 - q.u) * 3.4;
      this.drop(g, xy(x, s * (y + 0.7)), xy(x, s * y), 0.7 * Math.min(1, q.u * 4, (1 - q.u) * 5) * run, 2.1 * z);
    }
    for (const p of this.puffs) {
      const fade = 1 - p.age / p.life,
        deep = clamp((P.q0 - p.x) / 3, 0, 1);
      this.drop(
        g,
        xy(p.r - 1.2 * deep, p.t * (p.x + 1.1 * (1 - deep))),
        xy(p.r, p.t * p.x),
        Math.min(1, fade * 2),
        2.7 * z,
      );
    }
    if (ov > 0.05)
      for (let k = 0; k < P.n; k++)
        for (const s of [-1, 1])
          this.arrow(
            g,
            [xy(slotAt(k) + sw / 2, s * (P.r1 + 0.9)), xy(slotAt(k) + sw / 2, s * (P.q0 - 1))],
            clamp((ov - 0.35) * 2.2, 0, 1) * run,
            4 * z,
          );
  }
  private names(g: CanvasRenderingContext2D, font: string): void {
    const { c } = this,
      { w, h } = this.pane,
      n = c.n(),
      wall = (want: number, a: number): number => a + ((Math.round(((want - a) / TAU) * n - 0.5) + 0.5) / n) * TAU,
      small = w < 440,
      list: [string, P3, number, number][] = [];
    if (this.along) {
      list.push(
        ['外側の筒', [(solidOf(2)[0] + solidOf(2)[1]) / 2, H + (P.r1 + P.r0) / 2, 0.1], w * 0.36, 58],
        ['ピストン', [P.x0 - 0.4 + this.sway, H + 0.5, 0.1], w * 0.13, h * 0.8],
        ['ラッパ', [solidOf(P.n)[1] + 9, H - 7.6, 0], w * 0.8, h - (small ? 62 : 52)],
      );
    } else {
      list.push(
        ['外側の筒', world((S0 + S1) / 2, wall(-0.95, 0), 0), 52, h - 52],
        ['回る筒', world((R0 + R1) / 2, wall(-2.2, this.ang), 0), w - 46, h - 52],
      );
      if (c.kind === 'music') list.push(['ふた', world(lidAt(c, 2.45) + 0.3, 2.45, 0), w - 30, 58]);
      if (c.kind !== 'rotor') list.push(['吸い込み口', world(MOUTH, -TAU / 4, MX), w / 2, h - 52]);
      else list.push(['ラッパへ', [4, H, 0], w / 2 + 10, h * 0.42]);
      if (c.kind !== 'rotor')
        list.push([
          '羽根',
          world(
            5.4,
            this.ang +
              (0.5 / BLADES) * TAU +
              bend(5.4) +
              Math.round((1.1 - this.ang) / (TAU / BLADES)) * (TAU / BLADES),
            0,
          ),
          32,
          74,
        ]);
    }
    g.font = `700 ${small ? 12.5 : 14}px ${font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [s, p, X, Y] of list) {
      const [x, y] = this.pane.project(p),
        up = Y < y,
        ye = Y + (up ? 11 : -11);
      g.strokeStyle = 'rgb(238 242 244/.75)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(X, ye);
      g.lineTo(x, y);
      g.stroke();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(x, y, 3, 0, TAU);
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = 'rgb(47 55 69/.9)';
      g.strokeText(s, X, Y);
      g.fillText(s, X, Y);
    }
    g.textAlign = 'left';
    g.font = `500 12.5px ${font}`;
    g.fillStyle = 'rgb(222 230 236/.92)';
    g.fillText(
      this.pace
        ? `${c.kind === 'music' ? 'ふたを開けたとき・' : ''}実際の 1/${Math.round(this.slow)} の速さ`
        : '停止中',
      12,
      small ? 42 : 46,
    );
    g.fillStyle = INK;
    setText(
      this.key,
      c.rps < 0.5
        ? '下のボタンを押している間、筒が回る'
        : c.kind === 'rotor' || this.along
          ? '青い粒: 筒のまわりから入る圧縮空気'
          : '白い矢印: 吸い込む空気　青い粒: 押し出される空気',
    );
    /* 見出しと、音の高さの式 */
    g.textAlign = 'left';
    g.font = `700 ${small ? 16 : 19}px ${font}`;
    g.fillText(
      c.kind === 'music'
        ? `「${TONES[c.view].name}」の筒`
        : c.kind === 'hand'
          ? '手回しの筒'
          : c.kind === 'rotor'
            ? '霧笛の筒'
            : 'ダイアフォン',
      12,
      22,
    );
    g.textAlign = 'right';
    const hz = `${Math.round(c.hz())} Hz`;
    g.font = `700 15px ${font}`;
    g.fillText(hz, w - 12, 22);
    const q = g.measureText(hz).width;
    g.font = `500 ${small ? 12.5 : 13.5}px ${font}`;
    g.fillStyle = 'rgb(222 230 236/.92)';
    const k = Number((c.rps * c.ratio()).toFixed(1));
    g.fillText(this.along ? `毎秒 ${Math.round(c.rps)} 往復 =` : `${n} 個 × 毎秒 ${k} 回転 =`, w - 17 - q, 22);
  }
}
