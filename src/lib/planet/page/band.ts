/**
 * 時刻のバー（#band）: 衛星の現象と夜の明るさを時間の軸に並べ、つかんで流すと日時が動く
 */
import type { Obs } from '../../astro/observer';
import { $ } from '../../ui/dom';
import type { Ephem } from '../ephem';
import { findPhen } from '../events';
import { BAND_W, bandAxisY, bandRows, timeBand } from '../figs';
import { altFast, SUN_DARK, SUN_SET, sunAlt } from '../sky';
import type { PageClock } from './clock';
import type { LocalTime } from './local-time';

export interface BandOptions {
  E: Ephem;
  clock: PageClock;
  time: LocalTime;
  obs(): Obs;
  /** 行の名前（衛星） */
  names: string[];
  /** 変わったら中身を作り直すもの（観測地・時刻帯など） */
  key(): string;
  /** [t0, t1] の大赤斑の見え始め・南中・見え終わり。省くと大赤斑の行を出さない */
  grs?(t0: number, t1: number): { a: number; t: number; b: number }[];
}

/** バーの内容は今の時刻の前後 1.6 日を先に作り、横に動かす。今の時刻が 0.9 日離れたら作り直す */
interface Span {
  key: string;
  anchor: number;
}
const HALF = 1.6;

/** 真の区間をつなぐ */
function runs(ts: number[], ok: boolean[]): [number, number][] {
  const out: [number, number][] = [];
  let a: number | null = null;
  ok.forEach((v, i) => {
    if (v && a === null) a = ts[i];
    if (!v && a !== null) {
      out.push([a, ts[i]]);
      a = null;
    }
  });
  if (a !== null) out.push([a, ts[ts.length - 1]]);
  return out;
}

export class TimeBand {
  private readonly band = $<SVGSVGElement>('#band');
  private span: Span | null = null;
  /** バーの座標の幅（24 時間）。スマホでは実際の幅にして、文字を読める大きさに保つ */
  private bandW = BAND_W;
  private drag: { x: number; jd: number; moved: boolean } | null = null;

  constructor(private readonly o: BandOptions) {
    const { band } = this;
    const { clock } = o;
    /* つかんで流す: 左へ動かすと時刻が進む。動かさずに離すと、押した位置の時刻へ移る */
    const bandX = (e: PointerEvent) => {
      const r = band.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width) * this.bandW;
    };
    band.addEventListener('pointerdown', (e) => {
      band.setPointerCapture(e.pointerId);
      this.drag = { x: bandX(e), jd: clock.jd, moved: false };
      if (clock.playing) clock.stop();
    });
    band.addEventListener('pointermove', (e) => {
      const drag = this.drag;
      if (!drag) return;
      const dx = bandX(e) - drag.x;
      if (!drag.moved && Math.abs(dx) < 4) return;
      drag.moved = true;
      band.classList.add('drag');
      clock.setJd(drag.jd - dx / this.bandW);
    });
    const bandEnd = (e: PointerEvent) => {
      if (this.drag && !this.drag.moved && e.type === 'pointerup')
        clock.setJd(clock.jd + (bandX(e) - this.bandW / 2) / this.bandW);
      this.drag = null;
      band.classList.remove('drag');
    };
    band.addEventListener('pointerup', bandEnd);
    band.addEventListener('pointercancel', bandEnd);
    band.addEventListener('keydown', (e) => {
      const k = e.key;
      const d =
        k === 'ArrowRight'
          ? 1 / 144
          : k === 'ArrowLeft'
            ? -1 / 144
            : k === 'PageUp'
              ? 1 / 24
              : k === 'PageDown'
                ? -1 / 24
                : 0;
      if (!d) return;
      e.preventDefault();
      clock.setJd(clock.jd + d);
    });
  }

  /** 次に描くときに中身を作り直す */
  reset(): void {
    this.span = null;
  }

  draw(): void {
    const { band } = this;
    const { clock, time } = this.o;
    const jd = clock.jd;
    const cw = Math.round(band.clientWidth);
    this.bandW = cw > 0 && cw < 600 ? cw : BAND_W;
    const bandW = this.bandW;
    const key = `${this.o.key()}|${bandW}`;
    if (!this.span || this.span.key !== key || Math.abs(jd - this.span.anchor) > 0.9) {
      this.span = { key, anchor: Math.round(jd * 4) / 4 };
      this.build(this.span.anchor);
    }
    $('#bscroll').setAttribute('transform', `translate(${(bandW / 2 - (jd - this.span.anchor) * bandW).toFixed(2)} 0)`);
    const t = clock.live ? `現在 ${time.md(jd)} ${time.hm(jd)}` : `${time.md(jd)} ${time.hm(jd)}`;
    const tw = [...t].reduce((w, c) => w + (c.charCodeAt(0) > 0xff ? 11.5 : 6.7), 14);
    const tag = $('#btag');
    tag.setAttribute('x', (bandW / 2 - tw / 2).toFixed(1));
    tag.setAttribute('width', tw.toFixed(1));
    $('#btagt').textContent = t;
    tag.classList.toggle('pn-on', clock.live);
    $('#bcur').classList.toggle('pn-on', clock.live);
    band.setAttribute('aria-valuetext', `${time.dateStr(jd)} ${time.hm(jd)}`);
  }

  private build(anchor: number): void {
    const { E, time, names, grs } = this.o;
    const { band, bandW } = this;
    const o = this.o.obs();
    const t0 = anchor - HALF,
      t1 = anchor + HALF;
    const ts: number[] = [];
    const sun: number[] = [];
    const alt: number[] = [];
    for (let t = t0; t <= t1 + 1e-9; t += 1 / 144) {
      ts.push(t);
      sun.push(sunAlt(t, o));
      alt.push(altFast(E, t, o));
    }
    const ticks: { t: number; label: string }[] = [];
    const every = bandW < 600 ? 4 : 2;
    const tzh = time.tzh();
    const first = Math.ceil((t0 + tzh / 24) * 24) / 24 - tzh / 24;
    for (let t = first; t <= t1; t += 1 / 24) {
      const hr = Math.round(time.local(t).hour) % 24;
      if (hr % every === 0) ticks.push({ t, label: hr === 0 ? time.md(t + 0.01) : `${hr}:00` });
    }
    /* 大赤斑の行は衛星の行の下に足す */
    const ay = bandAxisY(grs ? names.length + 1 : names.length);
    band.setAttribute('viewBox', `0 -24 ${bandW} ${ay + 48}`);
    band.innerHTML =
      `<defs><clipPath id="bclip"><rect x="0" y="-24" width="${bandW}" height="${ay + 48}"></rect></clipPath></defs>` +
      `<g clip-path="url(#bclip)"><g id="bscroll">${timeBand({
        anchor,
        t0,
        t1,
        rows: names,
        phen: findPhen(E, t0, t1, 5 / 1440),
        grs: grs ? grs(t0, t1) : null,
        dark: runs(
          ts,
          ts.map((_, i) => alt[i] <= 0 || sun[i] >= SUN_SET),
        ),
        twi: runs(
          ts,
          ts.map((_, i) => sun[i] < SUN_SET && sun[i] >= SUN_DARK),
        ),
        ticks,
        w: bandW,
      })}</g></g>` +
      bandRows(names, !!grs) +
      `<path class="pn-cur" id="bcur" d="M${bandW / 2} 2V${ay}"></path><rect class="pn-tag" id="btag" y="-22" height="19" rx="3"></rect><text class="pn-tagt" id="btagt" x="${bandW / 2}" y="-8"></text>`;
  }
}
