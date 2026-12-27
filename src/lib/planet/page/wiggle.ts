/**
 * 衛星の動き（#wig）: 夜の前後の衛星の東西の離れを、時間を縦にして描く。押すとその時刻へ移る
 */
import type { Obs } from '../../astro/observer';
import { $, esc } from '../../ui/dom';
import type { Ephem, PlanetModel } from '../ephem';
import { skyOffset } from '../events';
import { WIG, wiggle, wiggleTime } from '../figs';
import type { PageClock } from './clock';
import type { LocalTime } from './local-time';
import { moonState } from './moon-state';
import { type Nights, visibleAt } from './night';

export interface WiggleOptions {
  M: PlanetModel;
  E: Ephem;
  clock: PageClock;
  time: LocalTime;
  nights: Nights;
  obs(): Obs;
  /** 衛星の名前 */
  names: string[];
  /** 前後の日数 */
  days(): number;
  /** 夜のほかに、変わったら作り直すもの（観測地・時刻帯など） */
  key(): string;
  /** 横の軸の端（赤道半径） */
  xMax: number;
  /** 環の外縁（赤道半径）。省くと環を描かない */
  ring?: number;
  /** 凡例の衛星の後ろに足す HTML */
  legend: string;
  /** [t0, t1] でマークを付けるイベント（時刻 tm と、マークを置く衛星 b）。表示範囲の中のイベントだけにマークを付ける */
  events?(t0: number, t1: number): Promise<{ tm: number; b: number }[]>;
}

export class MoonWiggle {
  private readonly wig = $<SVGSVGElement>('#wig');
  private key = '';
  private base = '';
  private win = { t0: 0, t1: 1 };

  constructor(private readonly o: WiggleOptions) {
    const { wig } = this;
    wig.addEventListener('click', (e) => {
      const pt = wig.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const m = wig.getScreenCTM();
      if (!m) return;
      const q = pt.matrixTransform(m.inverse());
      if (q.y < WIG.top || q.y > WIG.top + WIG.h) return;
      o.clock.setJd(wiggleTime(this.win, q.y));
    });
  }

  /** 次に描くときに作り直す */
  reset(): void {
    this.key = '';
  }

  draw(): void {
    const { M, E, clock, time, names, xMax, ring } = this.o;
    const days = this.o.days();
    const n = this.o.nights.get();
    const c0 = n.n0 + 0.5;
    const base = `${days}|${this.o.key()}`;
    const key = `${c0}|${base}`;
    /* 再生中は、今の時刻が窓の中央から離れるまで作り直さない */
    const keep =
      clock.playing && base === this.base && Math.abs(clock.jd - (this.win.t0 + this.win.t1) / 2) < days * 0.6;
    if (key !== this.key && !keep) {
      this.key = key;
      this.base = base;
      const t0 = c0 - days,
        t1 = c0 + days;
      this.win = { t0, t1 };
      const step = days === 1 ? 1 / 144 : days === 3 ? 1 / 72 : 1 / 36;
      const series: [number, number, boolean][][] = names.map(() => []);
      for (let t = t0; t <= t1 + 1e-9; t += step) {
        const g = E.at(t);
        g.moons.forEach((m, k) => {
          const s = moonState(M, g, k);
          series[k].push([t, skyOffset(g, m, M.re)[0], s.oc || s.ec]);
        });
      }
      const dticks: { t: number; label: string }[] = [];
      for (let d = time.dayStart(t0) + 1; d < t1; d += 1) {
        if (days === 8 && Math.round(time.local(d + 0.01).day) % 2) continue;
        dticks.push({ t: d, label: time.md(d + 0.01) });
      }
      if (this.o.events) {
        const o = this.o.obs();
        const marks: { t: number; x: number }[] = [];
        void this.o.events(t0, t1).then((ev) => {
          if (this.key !== key) return;
          for (const m of ev) {
            if (!visibleAt(E, m.tm, o)) continue;
            const g = E.at(m.tm);
            marks.push({ t: m.tm, x: skyOffset(g, g.moons[m.b], M.re)[0] });
          }
          this.wig.innerHTML = wiggle({ t0, t1, xMax, series, days: dticks, marks, ring });
          this.placeNow();
        });
      }
      this.wig.innerHTML = wiggle({ t0, t1, xMax, series, days: dticks, marks: [], ring });
      $('#wkey').innerHTML =
        names.map((nm, k) => `<span class="pn-k${k + 1}"><i class="pn-iln"></i>${esc(nm)}</span>`).join('') +
        this.o.legend;
    }
    this.placeNow();
  }

  /** 今の時刻の線 */
  private placeNow(): void {
    const { t0, t1 } = this.win;
    const jd = this.o.clock.jd;
    const p = document.getElementById('wnow');
    const tt = document.getElementById('wnowt');
    if (!p || !tt) return;
    const y = WIG.top + ((jd - t0) / (t1 - t0)) * WIG.h;
    const inside = jd >= t0 && jd <= t1;
    p.setAttribute('d', inside ? `M0 ${y.toFixed(1)}H${WIG.w}` : '');
    tt.setAttribute('y', (y + 4).toFixed(1));
    tt.textContent = inside ? this.o.time.hm(jd) : '';
  }
}
