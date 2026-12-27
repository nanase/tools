/**
 * 断面の図。天体は実際の円で描き、計算の範囲の中は岩の粒子をつないでなめらかに描く。飛ぶ物は粒で描く。
 * 引いていくと天体全体が見え、さらに引くと飛び去る物まで追える。テーマに依らず同じ色で描く
 */
import { pixelRatio } from '@lib/gfx/canvas';
import { IMPACTOR, SPACE } from './fig-color';
import { ATM_TOP, Raster } from './fig-raster';
import { BODIES } from './model';
import { fmtLen, fmtScale } from './params';
import { type Run, smooth } from './run';

/** 図の高さと幅の比 */
export const RATIO = 0.56;
/** 衝突の前に飛んでくる様子のコマ数 */
export const PRE_N = 12;
/** 衝突地点のマークの色（LED と同じオレンジ） */
const MARK = '#ff8a4c';
/** 表示の範囲: w は横幅 [m]、cx・cy は中心 [m]（衝突点が原点） */
export interface View {
  w: number;
  cx: number;
  cy: number;
}
export const defaultView = (run: Run): View => {
  const D = run.pl.size,
    w = 3.2 * D;
  if (run.pl.whole) return bodyView(run);
  return { w, cx: 0.05 * D * Math.cos((run.c.th * Math.PI) / 180), cy: 0.14 * w * RATIO };
};
export const craterView = (run: Run): View => {
  const v = defaultView(run);
  return { ...v, w: 1.5 * run.pl.size, cy: 0.075 * run.pl.size };
};
/** 裏側まで入る広さ。天体全体を解くときは、飛び散る物まで入れる */
export const bodyView = (run: Run): View => {
  const R = BODIES[run.c.body].R;
  return { w: (run.pl.whole ? 6 : 4.8) * R, cx: 0, cy: -0.8 * R };
};
/** 飛び去る物まで見える広さ */
export const farView = (run: Run): View => {
  const R = BODIES[run.c.body].R;
  return { w: 16 * R, cx: 0, cy: -R };
};
/** 表示できる横幅の範囲 [m] */
export const zoomLimits = (run: Run): [number, number] => [0.25 * run.pl.size, 400 * BODIES[run.c.body].R];

export interface FigOpt {
  /** 圧力の色 */
  showP: boolean;
  /** 一時的なクレーターと文献の式の形の線 */
  showLines: boolean;
  /** 衝突の閃光 */
  flash: boolean;
}

export class CrossFig {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly scr = document.createElement('canvas');
  private readonly raster = new Raster();

  constructor(private readonly cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d') as CanvasRenderingContext2D;
  }

  private size(): { W: number; H: number; dpr: number } {
    const w = Math.max(280, Math.round(this.cv.clientWidth || 800)),
      dpr = pixelRatio(2),
      W = Math.round(w * dpr),
      H = Math.round(W * RATIO);
    if (this.cv.width !== W || this.cv.height !== H) {
      this.cv.width = W;
      this.cv.height = H;
    }
    return { W, H, dpr };
  }

  /** 破片や岩と重なっても読めるように、暗い縁を付けて書く */
  private text(t: string, x: number, y: number, dpr: number): void {
    const c = this.ctx;
    c.save();
    c.strokeStyle = 'rgb(6 7 11 / .75)';
    c.lineWidth = 3 * dpr;
    c.lineJoin = 'round';
    c.setLineDash([]);
    c.strokeText(t, x, y);
    c.restore();
    c.fillText(t, x, y);
  }

  /** 計算しない条件のとき（図は空だけ） */
  clear(): void {
    const { W, H } = this.size();
    this.ctx.fillStyle = `rgb(${SPACE})`;
    this.ctx.fillRect(0, 0, W, H);
  }

  /** fi はコマの番号（小数はコマの間を補う。負は衝突の前） */
  draw(run: Run, fi: number, view: View, opt: FigOpt): void {
    const I = run.info;
    if (!I) return;
    const { W, H, dpr } = this.size(),
      ctx = this.ctx,
      rw = Math.min(W, 900),
      rh = Math.round(rw * RATIO),
      s = rw / view.w,
      frames = run.frames,
      i0 = Math.max(0, Math.min(frames.length - 1, Math.floor(fi))),
      i1 = Math.min(frames.length - 1, i0 + 1),
      u = fi < 0 ? 0 : Math.max(0, Math.min(1, fi - i0)),
      f = frames[i0],
      g = frames[i1],
      D = I.D,
      airy = run.pl.e.kind !== 'none',
      tNow = fi < 0 || !f ? 0 : f.t + (g.t - f.t) * u,
      scr = this.scr;
    if (!f) {
      this.clear();
      return;
    }
    if (scr.width !== rw || scr.height !== rh) {
      scr.width = rw;
      scr.height = rh;
    }
    const at = { rw, rh, s, Ox: rw / 2 - view.cx * s, Oy: rh / 2 + view.cy * s };
    scr.getContext('2d')?.putImageData(this.raster.draw(run, at, f, g, u, fi < 0, opt.showP), 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(scr, 0, 0, W, H);

    /* 重ねて描く物 */
    const sc = W / view.w,
      ox = W / 2 - view.cx * sc,
      oy = H / 2 + view.cy * sc,
      th = (run.c.th * Math.PI) / 180,
      cth = Math.cos(th),
      sth = Math.sin(th),
      body = BODIES[run.c.body],
      /* 天体全体を解くときは、計算に使う円柱の大きさで描く */
      whole = run.pl.whole,
      rr = Math.max(((whole ? run.pl.Lc : run.c.L) / 2) * sc, 3 * dpr),
      lift = whole ? run.pl.Lc / 2 : 0,
      tPen = run.c.L / run.pl.vS;
    ctx.save();
    /* 大気の上端の目安 */
    if (airy && !(whole && tNow > 0)) {
      const zTop = ATM_TOP * body.H,
        cy0 = oy + I.R * sc,
        rad = (I.R + zTop) * sc,
        /* 衝突地点のマークと重ならないよう、図の上の方の円の上で少しずらす */
        a = Math.atan2(W / 2 - ox + 0.22 * W, cy0 - H * 0.16),
        lx = ox + rad * Math.sin(a),
        ly = cy0 - rad * Math.cos(a);
      if (rad < 1e7 && lx > 0 && lx < W && ly > 0 && ly < H) {
        ctx.strokeStyle = 'rgb(180 210 240 / .55)';
        ctx.lineWidth = dpr;
        ctx.setLineDash([5 * dpr, 5 * dpr]);
        ctx.beginPath();
        ctx.arc(ox, cy0, rad, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgb(200 225 250 / .9)';
        ctx.textAlign = 'center';
        ctx.font = `${11 * dpr}px system-ui,sans-serif`;
        /* 引いた図では線が地表と重なるので、ラベルは出さない */
        if (zTop * sc > 14 * dpr)
          this.text(
            `大気の上端の目安（高度 ${fmtLen(zTop)}）`,
            Math.max(100 * dpr, Math.min(W - 100 * dpr, lx)),
            ly - 6 * dpr,
            dpr,
          );
      }
    }
    /* 衝突体の尾: 大気の中だけに残る。先が細く、衝突のあとは煙のように広がりながら薄れる */
    if (airy && !(whole && fi >= 0)) {
      const zTop = ATM_TOP * body.H,
        path = zTop / Math.max(sth, 0.1),
        dist = fi < 0 ? Math.max(view.w, whole ? 2 * I.R : D * 2) * 0.62 * (-fi / PRE_N) : 0,
        fade = fi < 0 ? 1 : Math.max(0, 1 - tNow / (0.6 * I.Tg));
      if (fade > 0 && dist < path) {
        /* 見える長さ: 図の幅より長くても、先の方は図の外へ細く消える */
        const len = Math.min(path - dist, Math.max(view.w * 0.9, 12 * run.c.L)),
          bx = ox - cth * dist * sc,
          by = oy - sth * dist * sc,
          tx = bx - cth * len * sc,
          ty = by - sth * len * sc,
          nx = sth,
          ny = -cth,
          spread = 1 + 3 * (1 - fade),
          w0 = rr * 0.9 * spread,
          w1 = rr * 0.12 * (1 + 8 * (1 - fade)),
          gr = ctx.createLinearGradient(bx, by, tx, ty),
          al = fade * fade,
          /* 衝突の前は熱い色、あとは灰色の煙へ */
          k = 1 - fade,
          r0 = Math.round(255 - 70 * k),
          g0 = Math.round(205 - 30 * k),
          b0 = Math.round(140 + 30 * k);
        if (fi >= 0) {
          /* 衝突のあとは地面の近くから消える */
          gr.addColorStop(0, `rgb(${r0} ${g0} ${b0} / 0)`);
          gr.addColorStop(0.1, `rgb(${r0} ${g0} ${b0} / ${0.5 * al})`);
        } else gr.addColorStop(0, `rgb(${r0} ${g0} ${b0} / ${0.5 * al})`);
        gr.addColorStop(0.4, `rgb(${r0} ${Math.round(g0 * 0.8)} ${Math.round(b0 * 0.75)} / ${0.22 * al})`);
        gr.addColorStop(1, `rgb(${r0} ${Math.round(g0 * 0.7)} ${Math.round(b0 * 0.6)} / 0)`);
        ctx.fillStyle = gr;
        /* 幅を変えて重ね、縁をぼかす */
        for (const m of [1, 0.75, 0.5, 0.25]) {
          ctx.beginPath();
          ctx.moveTo(bx + nx * w0 * m, by + ny * w0 * m);
          ctx.lineTo(tx + nx * w1 * m, ty + ny * w1 * m);
          ctx.lineTo(tx - nx * w1 * m, ty - ny * w1 * m);
          ctx.lineTo(bx - nx * w0 * m, by - ny * w0 * m);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    if (opt.flash && f && fi >= 0 && run.pl.vS > 3000) {
      const uu = 1 - tNow / (0.05 * I.Tg);
      if (uu > 0) {
        const rad = run.pl.size * sc * (0.32 + 0.8 * (1 - uu)),
          gr = ctx.createRadialGradient(ox, oy, 0, ox, oy, rad);
        gr.addColorStop(0, `rgb(255 244 214 / ${uu})`);
        gr.addColorStop(0.35, `rgb(255 170 70 / ${uu * 0.6})`);
        gr.addColorStop(1, 'rgb(255 110 30 / 0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.font = `${11 * dpr}px system-ui,sans-serif`;
    const isLast = run.res && i0 === frames.length - 1;
    if (opt.showLines && run.tr?.surf && f && f.t > run.tr.t) {
      ctx.strokeStyle = '#52c4dd';
      ctx.lineWidth = 1.6 * dpr;
      ctx.beginPath();
      const ss = smooth(run.tr.surf);
      let on = false;
      for (let i = 0; i < ss.length; i++) {
        if (ss[i] < -1e8) {
          on = false;
          continue;
        }
        const X = ox + (-I.Rw / 2 + (i + 0.5) * I.dx) * sc,
          Y = oy - ss[i] * sc;
        if (on) ctx.lineTo(X, Y);
        else ctx.moveTo(X, Y);
        on = true;
      }
      ctx.stroke();
    }
    if (opt.showLines && isLast && run.pl.f.Dfr < I.R) {
      const L = run.pl.f,
        RR = L.Dfr / 2,
        xc = run.mt ? run.mt.xc : 0;
      ctx.strokeStyle = '#f2c230';
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      for (let i = -160; i <= 160; i++) {
        const a = i / 100,
          y = Math.abs(a) < 1 ? L.hfr - L.dfr * (1 - a * a) : L.hfr * Math.abs(a) ** -3,
          xw = xc + a * RR,
          X = ox + xw * sc,
          Y = oy - (y - (xw * xw) / (2 * I.R)) * sc;
        if (i === -160) ctx.moveTo(X, Y);
        else ctx.lineTo(X, Y);
      }
      ctx.stroke();
    }
    /* 衝突体: 飛んできて、地面にめり込みながら消える */
    if (fi < 0 || (!whole && tNow < tPen)) {
      const dist = fi < 0 ? Math.max(view.w, whole ? 2 * I.R : D * 2) * 0.62 * (-fi / PRE_N) : -run.pl.vS * tNow,
        bx = ox - cth * dist * sc,
        by = oy - (sth * dist + lift) * sc;
      ctx.globalAlpha = fi < 0 ? 1 : Math.max(0, 1 - tNow / tPen);
      if (airy) {
        const gl = ctx.createRadialGradient(bx, by, rr * 0.6, bx, by, rr * 2.2);
        gl.addColorStop(0, 'rgb(255 190 110 / .85)');
        gl.addColorStop(1, 'rgb(255 120 40 / 0)');
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.arc(bx, by, rr * 2.2, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = `rgb(${IMPACTOR})`;
      ctx.beginPath();
      ctx.arc(bx, by, rr, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    /* クレーターが小さく見えるときの衝突地点のマーク */
    const craterPx = (run.mt ? run.mt.D : run.pl.f.Dfr) * sc;
    if (!whole && craterPx < 44 * dpr && fi >= 0) {
      const gap = Math.max(craterPx / 2, 3 * dpr) + 3 * dpr,
        tip = oy - gap;
      ctx.strokeStyle = MARK;
      ctx.fillStyle = MARK;
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.arc(ox, oy, gap, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ox, tip);
      ctx.lineTo(ox, tip - 16 * dpr);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `600 ${11.5 * dpr}px system-ui,sans-serif`;
      this.text('衝突地点', ox, tip - 21 * dpr, dpr);
      ctx.font = `${11 * dpr}px system-ui,sans-serif`;
    }
    /* 縮尺。右上は全画面のボタンが重なるので、左下に置く */
    const e10 = 10 ** Math.floor(Math.log10(view.w * 0.18)),
      m10 = (view.w * 0.18) / e10,
      bar = (m10 < 2 ? 1 : m10 < 5 ? 2 : 5) * e10,
      bw = bar * sc,
      bx0 = 12 * dpr,
      by0 = H - 12 * dpr;
    ctx.fillStyle = '#e8e6df';
    for (const [w, c] of [
      [4, 'rgb(6 7 11 / .75)'],
      [2, '#e8e6df'],
    ] as const) {
      ctx.lineWidth = w * dpr;
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.moveTo(bx0, by0);
      ctx.lineTo(bx0 + bw, by0);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    this.text(fmtScale(bar), bx0 + bw / 2, by0 - 6 * dpr, dpr);
    const arc = run.mt && whole && isLast && view.w < 12 * I.R;
    /* 弧の寸法の文字と重なるので、寸法を出すコマでは案内を出さない */
    if (run.c.th < 90 && view.w < 12 * D && !arc) {
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgb(232 230 223 / .85)';
      this.text('← 飛んできた側', 10 * dpr, 44 * dpr, dpr);
      ctx.textAlign = 'right';
      this.text('進む側 →', W - 12 * dpr, 56 * dpr, dpr);
    }
    /* くぼみの直径: 地表に沿った弧で示す。天体の自転に合わせて回す */
    if (run.mt && arc) {
      const m = run.mt,
        rot = f.rot ?? 0,
        cx = ox + (f.cx ?? 0) * sc,
        cy = oy - (f.cy ?? -I.R) * sc,
        rad = 1.1 * I.R * sc,
        a0 = m.xL / I.R + rot - Math.PI / 2,
        a1 = m.xR / I.R + rot - Math.PI / 2,
        am = (a0 + a1) / 2,
        tick = (a: number): void => {
          ctx.moveTo(cx + (rad - 5 * dpr) * Math.cos(a), cy + (rad - 5 * dpr) * Math.sin(a));
          ctx.lineTo(cx + (rad + 5 * dpr) * Math.cos(a), cy + (rad + 5 * dpr) * Math.sin(a));
        };
      ctx.strokeStyle = '#fff';
      ctx.fillStyle = '#fff';
      ctx.lineWidth = dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, a0, a1);
      tick(a0);
      tick(a1);
      ctx.stroke();
      ctx.textAlign = Math.cos(am) > 0.3 ? 'left' : Math.cos(am) < -0.3 ? 'right' : 'center';
      ctx.font = `600 ${12.5 * dpr}px system-ui,sans-serif`;
      this.text(
        `直径 ${fmtLen(m.D)}`,
        cx + (rad + 10 * dpr) * Math.cos(am),
        cy + (rad + 10 * dpr) * Math.sin(am) + (Math.sin(am) > 0.3 ? 10 * dpr : 0),
        dpr,
      );
    }
    if (run.mt && !whole && isLast && view.w < 12 * D) {
      const m = run.mt,
        y = oy - m.rim * sc - 18 * dpr,
        xa = ox + m.xL * sc,
        xb = ox + m.xR * sc;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = dpr;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(xa, y - 4 * dpr);
      ctx.lineTo(xa, y + 4 * dpr);
      ctx.moveTo(xa, y);
      ctx.lineTo(xb, y);
      ctx.moveTo(xb, y - 4 * dpr);
      ctx.lineTo(xb, y + 4 * dpr);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `600 ${12.5 * dpr}px system-ui,sans-serif`;
      this.text(`直径 ${fmtLen(m.D)}`, (xa + xb) / 2, y - 7 * dpr, dpr);
    }
    ctx.restore();
  }
}
