/** 宇宙のシーンの、地球に重ねる光。軌道と衛星、受信機へ進む電波、同じ距離の輪に付けるマーク */

import { solve } from './fix';
import type { Ring } from './gl';
import { type Col, FILL, type Ink, RING } from './ink';
import { add, C, cross, len, ORBIT, scale, sub, unit, type V3 } from './orbit';
import { ease, mix } from './path';
import type { Frame, Show } from './show';
import { flight, type Star } from './world';

export class Space {
  /** 信号の解説で距離を測る衛星 */
  private lead: number | null = null;

  /** 点をつなぐ線。hide なら地球に隠れる所を消す */
  private polyline(show: Show, ink: Ink, ps: readonly V3[], w: number, col: (t: number) => Col, hide = true): void {
    let a: V3 | null = null,
      ca: Col = [0, 0, 0, 0];
    ps.forEach((p, i) => {
      const c = show.cam.see(p),
        ok = c[2] > 1e5 && (!hide || show.sees(p)),
        k = col(i / (ps.length - 1)),
        cb: Col = ok ? k : [k[0], k[1], k[2], 0],
        b: V3 = [c[0], c[1], 0];
      if (a && c[2] > 1e5 && (ca[3] > 0 || cb[3] > 0)) ink.line(a, b, w, ca, cb);
      a = c[2] > 1e5 ? b : null;
      ca = cb;
    });
  }

  /** sky は濃さ（1 = 宇宙にいる）。地面に描く輪を返す */
  draw(show: Show, fr: Frame, sky: number): Ring[] {
    const { cam, w, time, tags } = show,
      { px, space, craft } = fr,
      tell = show.tell > 0,
      rings: Ring[] = [],
      S = w.s,
      rxAt = add(S.pos, S.u, 2e4),
      mode = show.scene,
      turnT = ease(0.15, 0.9, show.glide),
      inClock = mode === 'clock' ? turnT : 0,
      orbitA = mode === 'orbit' ? (tell ? 0.8 : 0.55) : mode === 'wave' ? 0.13 : 0.05 * (1 - inClock),
      rxSee = show.sees(rxAt),
      rc = cam.see(rxAt),
      seen = new Set(w.seen.map((q) => q.i)),
      mainSet = show.main.map((q) => q.i);
    /* 軌道 */
    if (orbitA > 0.01)
      for (let f = 0; f < 6; f++) {
        const set = w.sats.slice(f * 4, f * 4 + 4),
          n = unit(cross(set[0].pos, set[1].pos)),
          x = unit(set[0].pos),
          y = cross(n, x),
          h = [0.56, 0.64, 0.76] as const;
        this.polyline(
          show,
          space,
          Array.from({ length: 121 }, (_, k) =>
            add(scale(x, ORBIT * Math.cos((k / 60) * Math.PI)), y, ORBIT * Math.sin((k / 60) * Math.PI)),
          ),
          2.2 * px,
          () => [h[0], h[1], h[2], orbitA * sky],
        );
      }
    /* 信号の解説では、線が長く見える 1 機を選んで距離を測る */
    if (mode === 'wave' && tell && show.climbT >= 1 && show.glide >= 1) {
      if (this.lead === null || !seen.has(this.lead)) {
        const far = (q: Star): number => {
          const c = cam.see(q.pos);
          return Math.hypot((c[0] - rc[0]) * cam.asp, c[1] - rc[1]) + (show.tall ? 0 : 0.5 * Math.sign(c[0] - rc[0]));
        };
        this.lead = [...w.seen].sort((a, b) => far(b) - far(a))[0]?.i ?? null;
      }
    } else this.lead = null;
    const lead = this.lead;
    /* 衛星と、受信機への線 */
    for (const q of w.sats) {
      const c = cam.see(q.pos),
        dim = lead !== null && lead !== q.i ? 0.42 : 1,
        vis = c[2] > 0 && show.sees(q.pos),
        see = seen.has(q.i),
        k = mainSet.indexOf(q.i),
        use = mode === 'clock' ? k >= 0 && see : see,
        v = sub(q.pos, cam.pos),
        L = len(v),
        tint = use || (mode === 'orbit' && q.up && !w.off.has(q.i)) ? 1.05 : w.off.has(q.i) ? 0.22 : 0.42,
        full = mode === 'clock' ? (k >= 0 ? 1 : 1 - inClock) : 1;
      if (vis && Math.abs(c[0]) < 1.2 && Math.abs(c[1]) < 1.2 && full > 0.02) {
        craft(
          q,
          scale(v, 1 / L),
          100,
          (mode === 'wave' ? (show.tall ? 40 : 54) : show.tall ? 30 : 42) * (q.up ? 1 : 0.82),
          tint,
          sky * full * (mode === 'wave' && !q.up ? 0.45 : 1) * (dim < 1 ? 0.55 : 1),
        );
        if (mode !== 'clock' && q.up && sky > 0.6 && Math.abs(c[0]) < 0.96 && Math.abs(c[1]) < 0.96)
          tags.list.push({
            i: q.i,
            x: c[0],
            y: c[1] - ((mode === 'wave' ? 36 : 24) * px * 2) / cam.h,
            a: sky * dim,
            ms: mode === 'wave' && see ? Math.min(show.tau, flight(q.r)) : null,
          });
      }
      if (!use) continue;
      const h = q.hue,
        at = (s: number): V3 => add(q.pos, sub(rxAt, q.pos), s);
      if (mode === 'orbit')
        this.polyline(
          show,
          space,
          Array.from({ length: 25 }, (_, j) => at(j / 24)),
          2.4 * px,
          (s) => [
            h[0],
            h[1],
            h[2],
            ((tell ? 0.55 : 0.32) + 0.4 * Math.max(0, Math.sin((s * 3 - time * 0.45) * 6.283)) ** 6) * sky,
          ],
        );
      else if (mode === 'wave') {
        this.polyline(
          show,
          space,
          Array.from({ length: 13 }, (_, j) => at(j / 12)),
          1.6 * px,
          () => [h[0], h[1], h[2], 0.16 * sky * dim],
        );
        const T0 = flight(q.r),
          u = Math.min(1, show.tau / T0),
          a = sky * show.veil * dim,
          d = scale(sub(rxAt, q.pos), 1 / q.r),
          t = unit(cross(d, sub(at(u), cam.pos)));
        if (show.tau > 0.2) {
          this.polyline(
            show,
            space,
            Array.from({ length: 41 }, (_, j) => at(Math.max(0, u - 0.3 * (1 - j / 40)))),
            5.4 * px,
            (s) => [h[0], h[1], h[2], a * s ** 1.6 * 0.6],
          );
          const landed = show.tau - T0;
          if (lead === q.i) {
            /* 電波が進んだ長さを、衛星から測った線で見せる */
            const p0 = cam.see(q.pos),
              p1 = cam.see(at(u)),
              dx = (p1[0] - p0[0]) * cam.w,
              dy = (p1[1] - p0[1]) * cam.h,
              L = Math.hypot(dx, dy) || 1,
              nx = -dy / L,
              ny = dx / L,
              side = ny >= 0 ? 1 : -1,
              gap = 30 * px * side,
              w1: Col = [1, 0.88, 0.54, show.veil * sky];
            space.line([p0[0], p0[1], 0], [p1[0], p1[1], 0], 5 * px, w1);
            for (const p of [p0, p1])
              space.line(
                [p[0] + (nx * 9 * px * 2) / cam.w, p[1] + (ny * 9 * px * 2) / cam.h, 0],
                [p[0] - (nx * 9 * px * 2) / cam.w, p[1] - (ny * 9 * px * 2) / cam.h, 0],
                4 * px,
                w1,
              );
            show.km = {
              x: (p0[0] + p1[0]) / 2 + (nx * gap * 2) / cam.w,
              y: (p0[1] + p1[1]) / 2 + (ny * gap * 2) / cam.h,
              v: (Math.min(show.tau, T0) / 1000) * C,
              done: show.tau >= T0,
            };
          }
          if (landed < 0) {
            const hp = cam.see(at(u));
            space.spot([hp[0], hp[1], 0], 13 * px, [mix(h[0], 1, 0.5), mix(h[1], 1, 0.5), mix(h[2], 1, 0.5), a]);
          }
          /* 広がる波の面 */
          for (let j = 0; j < 4; j++) {
            const r = q.r * u - j * 1.5e6;
            if (r < 5e5) continue;
            const fade = landed > 0 ? Math.max(0, 1 - landed / 9) : 1;
            this.polyline(
              show,
              space,
              Array.from({ length: 23 }, (_, m) => {
                const b = ((m - 11) / 11) * 0.3;
                return add(add(q.pos, d, r * Math.cos(b)), t, r * Math.sin(b));
              }),
              (j ? 2 : 3.6) * px,
              (s) => [h[0], h[1], h[2], a * fade * [0.8, 0.42, 0.24, 0.12][j] * Math.sin(s * Math.PI) ** 0.8],
            );
          }
          if (landed > 0 && landed < 16 && rxSee)
            space.spot([rc[0], rc[1], 0], (8 + landed * 4) * px, [h[0], h[1], h[2], a * (1 - landed / 16)], RING);
        }
      } else if (mode === 'clock' && k >= 0) {
        const lk = show.locks[k],
          m = flight(q.r) + w.err * 1000;
        this.polyline(
          show,
          space,
          Array.from({ length: 41 }, (_, j) => at(1 - (1 - j / 40) ** 2)),
          3 * px,
          (s) => [
            h[0],
            h[1],
            h[2],
            sky *
              inClock *
              (tell ? 0.22 : 1) *
              (0.14 +
                0.3 * lk +
                (lk < 1 || !show.solved ? 0.35 : 0.2) * Math.max(0, Math.sin((s * 26 - time * 0.9) * 6.283)) ** 2) *
              (show.solved ? 1 : 1 - ease(0.3, 0.72, s)),
          ],
        );
        if (lk > 0)
          rings.push({
            c: q.pos,
            r: Math.max(0, (m / 1000) * C) * (0.9 + 0.1 * ease(0, 1, lk)),
            a: ease(0, 0.7, lk) * inClock * sky,
            hue: h,
          });
        if (inClock > 0.6 && lk > 0.2) tags.ring(q, lk >= 1 ? m : null, (m / 1000) * C, rc, (p) => show.sees(p), px);
      }
    }
    /* 3 機のとき: 時計の誤差で動く場所の候補 */
    const three = show.main.filter((q) => seen.has(q.i));
    if (inClock > 0.9 && three.length === 3 && show.locks.filter((v) => v >= 1).length === 3) {
      const at = (b: number): V3 =>
          solve(
            three.map((q) => q.pos),
            three.map((q) => q.r + b),
            S.pos,
          )?.x ?? S.pos,
        ps = Array.from({ length: 41 }, (_, j) => at(((j - 20) / 20) * 0.0032 * C));
      this.polyline(show, space, ps, 5 * px, (s) => [1, 1, 1, 0.75 * Math.sin(s * Math.PI)], false);
      const c = cam.see(at(w.err * C));
      if (Math.abs(w.err) < 0.004) space.spot([c[0], c[1], 0], 15 * px, [1, 1, 1, 1]);
    }
    /* 受信機 */
    if (rxSee && rc[2] > 0) {
      const at = inClock > 0.5 && show.solved && show.found ? cam.see(add(show.found, S.u, 2e4)) : rc,
        p = [at[0], at[1], 0];
      if (show.solved && inClock > 0.5) {
        const t = time - show.solvedAt;
        if (t < 1.2) space.spot(p, (12 + 46 * t) * px, [1, 1, 1, (1 - t / 1.2) * 0.9], RING);
        space.spot(p, 34 * px, [0.45, 0.8, 1, 0.8]);
        /* 解説では、交わった所を文の中の言葉と同じ色で囲む */
        if (show.tell === 2) show.spot = [p[0], p[1]];
      }
      /* 時刻のシーンでは、場所が決まるまで出さない */
      const known = mode === 'clock' && !show.solved ? 1 - inClock : 1;
      space.spot(p, 9.5 * px, [1, 1, 1, sky * known], FILL);
      space.spot(p, 6.6 * px, [0.13, 0.47, 0.95, sky * known], FILL);
    }
    if (mode === 'wave') tags.part(px);
    return rings;
  }
}
