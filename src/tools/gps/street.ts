/** 受信のシーンの、街に重ねる光。衛星からの電波の線と、地面に広がる場所の候補 */
import { depth } from './camera';
import { type Col, DOT, FILL, RING } from './ink';
import { add, dot, len, scale, sub, unit, type V3 } from './orbit';
import { ease, mix } from './path';
import type { Frame, Show } from './show';
import type { Box } from './tags';
import { hit, LAMP } from './town';
import type { Star } from './world';

/** 地上で衛星と光の線を描く距離 [m] */
export const DOME = 380;

export class Street {
  /** 位置が決まった後のマークの表示の進み方 */
  private fix = 0;
  /** 候補の点の濃さ */
  private thin = 1;

  /** 街灯の柱と腕が画面で占める所 */
  private lamps(show: Show, { eye, px }: Frame): Box[] {
    const { cam } = show,
      out: Box[] = [],
      at = (p: V3): V3 => {
        const c = cam.seen(show.rel(p, eye));
        return [((c[0] + 1) / 2) * cam.w, ((1 - c[1]) / 2) * cam.h, c[2]];
      };
    for (let z = 48; z > -120; z -= LAMP.gap)
      for (const e of [-1, 1]) {
        const x = e * LAMP.x,
          a = at([x, LAMP.y + 0.62, z]),
          b = at([x, 0.1, z]),
          c = at([x - e * 1.95, LAMP.y + 0.62, z]);
        if (a[2] < 1 || b[2] < 1 || c[2] < 1) continue;
        const m = 5 * px;
        out.push(
          [Math.min(a[0], b[0]) - m, a[1] - m, Math.max(a[0], b[0]) + m, b[1]],
          [Math.min(a[0], c[0]) - m, Math.min(a[1], c[1]) - m, Math.max(a[0], c[0]) + m, Math.max(a[1], c[1]) + m],
        );
      }
    return out;
  }

  /** gnd は濃さ（1 = 地上にいる） */
  draw(show: Show, fr: Frame, gnd: number): void {
    const { cam, w, time, tags } = show,
      { F, eye, px, still, shade, street, craft } = fr,
      tell = show.tell > 0,
      P = show.phone(),
      toCam = (p: V3): V3 => cam.seen(show.rel(p, eye)),
      pt = (p: V3): V3 | null => {
        const c = toCam(p);
        return c[2] > 0.35 ? [c[0], c[1], depth(c[2])] : null;
      },
      glow = show.flash,
      lamps = this.lamps(show, fr);
    /* 人の影 */
    {
      const n = 26,
        m: V3 = [show.man.x, 0.17, show.man.z],
        c = pt(m);
      if (c)
        for (let k = 0; k < n; k++) {
          const a = (k / n) * 2 * Math.PI,
            b = ((k + 1) / n) * 2 * Math.PI,
            p = pt(add(m, [Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55])),
            q = pt(add(m, [Math.cos(b) * 0.55, 0, Math.sin(b) * 0.55]));
          if (p && q) street.tri(c, p, q, [0, 0, 0, 0.2]);
        }
    }
    /** ラベルを衛星のそばに置けなかった衛星 */
    const rest: { q: Star; from: V3 }[] = [];
    for (const q of w.sats) {
      if (!q.up) continue;
      const d = show.dirOf(q),
        off = w.off.has(q.i),
        wall = hit(show.town.blocks, P, d),
        stop = wall < DOME,
        far = add(eye, d, DOME),
        c = toCam(far),
        e = add(add(scale(F[0], d[0]), F[1], d[1]), F[2], d[2]);
      let tagged = false;
      if (c[2] > 1 && Math.abs(c[0]) < 1.3 && Math.abs(c[1]) < 1.3) {
        craft(q, e, DOME, 62, off ? 0.25 : 1, gnd);
        if (Math.abs(c[0]) < 0.97 && c[1] < 0.95 && gnd > 0.5 && hit(show.town.blocks, eye, d) > DOME)
          tagged = tags.sky(q, c, lamps, px);
      }
      if (off) continue;
      const start = show.sent.get(q.i),
        end = stop ? add(P, d, wall) : P,
        n = 44,
        live = stop ? 1 : ease(0, 0.6, time - (start ?? 1e9)),
        fresh = show.got.has(q.i) ? 1 : 0;
      if (live <= 0) continue;
      if (!tagged && !stop && gnd > 0.5) rest.push({ q, from: far });
      /* 途中の明るさ: 届いている間の弱い線と、降りてくる信号 */
      const cyc = 3.4,
        tt = stop ? time + q.i * 1.37 : time - (start ?? 0),
        u = still ? 2 : tt > cyc ? ((tt - cyc) % cyc) / 2.4 : tt / 2.4,
        bright = (s: number): number => {
          const v = u - s;
          const pulse =
            v > 0 && v < 0.34
              ? Math.exp(-v * 11) * (Math.sin(v * 330) > -0.25 ? 1 : 0.35)
              : v <= 0 && v > -0.012
                ? 1
                : 0;
          return (
            (stop ? (tell ? 0.05 : 0.1) : 0.1 + (tell ? 0.5 : 0.16) * fresh) +
            pulse * (stop ? (tell ? 0.15 : 0.45) : 0.9)
          );
        };
      let a: V3 | null = null,
        ca: Col = [0, 0, 0, 0];
      for (let k = 0; k <= n; k++) {
        const s = k / n,
          /* 手前ほど細かく分ける */
          v = 1 - (1 - s) ** 2.2,
          p: V3 = add(far, sub(end, far), v),
          b = pt(p),
          z = Math.max(0.35, toCam(p)[2]),
          hue = stop ? ([0.62, 0.66, 0.72] as const) : q.hue,
          cb: Col = [hue[0], hue[1], hue[2], bright(v) * live * gnd * Math.min(1, z / 6)];
        if (a && b) street.line(a, b, (tell && !stop ? 5 : 3.4) * px, ca, cb);
        a = b;
        ca = cb;
      }
      if (stop) {
        const c2 = pt(add(end, d, -0.25));
        if (c2)
          street.spot(c2, (5 + 5 * Math.max(0, Math.sin(time * 1.8 + q.i))) * px, [0.8, 0.84, 0.9, 0.55 * gnd], DOT);
      } else {
        const g = show.got.get(q.i),
          t = g === undefined ? 9 : time - g,
          c2 = pt(P);
        if (c2 && t < 1.3)
          street.spot(c2, (10 + 60 * t) * px, [q.hue[0], q.hue[1], q.hue[2], (1 - t / 1.3) * 0.9 * gnd], RING);
      }
    }
    /* 画面の外や物の後ろの衛星は、見えている線の上に番号を出す */
    for (const { q, from } of rest)
      tags.line(
        q,
        (s) => {
          const p = add(from, sub(P, from), 1 - (1 - s) ** 2.2),
            v = sub(p, eye),
            c = toCam(p);
          return c[2] > 1 && hit(show.town.blocks, eye, unit(v)) > len(v) ? c : null;
        },
        lamps,
        px,
      );
    /* 場所の候補: 地面の上の青い点と、点が広がる範囲。受信した衛星が増えるほど縮む */
    const p = show.dots.now,
      n = show.dots.n,
      near = 0.45,
      [px0, pz0] = [show.man.x, show.man.z],
      err = show.dots.error;
    this.fix += ((err !== null ? 1 : 0) - this.fix) * 0.028;
    let mx = 0,
      mz = 0,
      xx = 0,
      xz = 0,
      zz = 0;
    const thin = this.thin;
    for (let k = 0; k < n; k++) {
      const x = p[k * 3],
        z = p[k * 3 + 2];
      mx += x / n;
      mz += z / n;
      xx += (x * x) / n;
      xz += (x * z) / n;
      zz += (z * z) / n;
      const c = toCam([px0 + x, 0.2, pz0 + z]);
      if (c[2] < 1.2 || Math.abs(c[0]) > 1.1 || Math.abs(c[1]) > 1.1) continue;
      const r = Math.min(5.5, Math.max(1.6, 48 / c[2] + 0.8)) * px;
      street.spot(
        [c[0], c[1], depth(c[2] * 0.95)],
        r * (1 + glow * 0.35),
        [
          mix(0.24, 0.75, glow * 0.6),
          mix(0.58, 0.88, glow * 0.6),
          1,
          thin * (0.85 - 0.62 * this.fix) * gnd * Math.min(1, (c[2] - 1.2) / 4),
        ],
        FILL,
      );
    }
    /* 狭い所に集まるほど 1 つずつを薄くする */
    xx -= mx * mx;
    xz -= mx * mz;
    zz -= mz * mz;
    {
      const h = Math.hypot((xx - zz) / 2, xz),
        m = (xx + zz) / 2,
        A = Math.max(1.1, 1.45 * Math.sqrt(m + h)),
        B = Math.max(1.1, 1.45 * Math.sqrt(Math.max(0, m - h))),
        t = Math.atan2(xz, (xx - zz) / 2 + h || 1e-9),
        c: V3 = [px0 + mx, 0.2, pz0 + mz],
        N = 72,
        ring: V3[] = Array.from({ length: N }, (_, k) => {
          const a = (k / N) * 2 * Math.PI,
            u = A * Math.cos(a),
            v = B * Math.sin(a);
          return add(c, [u * Math.cos(t) - v * Math.sin(t), 0, u * Math.sin(t) + v * Math.cos(t)]);
        }),
        /* カメラの後ろへ回る部分を切り落とす */
        zs = ring.map((q) => dot(show.rel(q, eye), scale(cam.ax[2], -1))),
        cut: { p: V3; edge: boolean }[] = [];
      for (let k = 0; k < N; k++) {
        const l = (k + 1) % N;
        if (zs[k] > near) cut.push({ p: ring[k], edge: zs[l] > near });
        if (zs[k] > near !== zs[l] > near)
          cut.push({
            p: add(ring[k], sub(ring[l], ring[k]), (near + 0.01 - zs[k]) / (zs[l] - zs[k])),
            edge: zs[l] > near,
          });
      }
      this.thin = Math.max(0.3, Math.min(1, Math.sqrt(A * B) / 34));
      const q = cut.map((v) => pt(v.p));
      for (let k = 0; k < q.length; k++) {
        const a = q[0],
          b = q[k],
          d = q[(k + 1) % q.length];
        if (!b || !d) continue;
        if (a && k && k < q.length - 1) shade.tri(a, b, d, [0.16, 0.5, 0.95, (tell ? 0.32 : 0.22) * gnd]);
        if (cut[k].edge) shade.line(b, d, (tell ? 5 : 2.6) * px, [0.5, 0.82, 1, 0.9 * gnd]);
      }
      const o = pt(c);
      if (o) {
        const m1 = ease(0.5, 0.95, this.fix) * gnd;
        const o2: V3 = [o[0], o[1], depth(dot(show.rel(c, eye), scale(cam.ax[2], -0.95)))];
        street.spot(o2, 8.5 * px, [1, 1, 1, m1], FILL);
        street.spot(o2, 6 * px, [0.13, 0.47, 0.95, m1], FILL);
      }
    }
  }
}
