/** 計器と、着地した後の結果の表示 */
import { $, $$, setText } from '@lib/ui/dom';
import { forget, store } from '@lib/ui/store';
import { storedBoolean } from '@lib/ui/stored';
import { drawAttitude } from './attitude';
import { arrival } from './events';
import { clock } from './line';
import type { Flight, State } from './track';
import { len } from './vec';

const C = 273.15;
const minus = (s: string): string => s.replace('-', '−');
/** 小数 1 桁。3 桁ごとに区切る */
const num1 = (v: number): string => v.toLocaleString('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export class Gauges {
  /** 速度を km/h で表す */
  kmh = storedBoolean('kmh') ?? false;
  private readonly out: Record<string, HTMLElement>;
  private readonly unit = $<HTMLButtonElement>('#srk-unit');
  private readonly att = $<HTMLCanvasElement>('#srk-att');
  private readonly tank = $('#srk-tank');

  /** @param onUnit 速度の単位を変えたときに呼ぶ */
  constructor(
    private readonly fig: HTMLElement,
    onUnit: () => void,
  ) {
    this.out = Object.fromEntries(
      $$('.srk-tele [data-v],.srk-att [data-v]', fig).map((e) => [e.dataset.v as string, e]),
    );
    this.unit.addEventListener('click', () => {
      this.kmh = !this.kmh;
      if (this.kmh) store('kmh', true);
      else forget('kmh');
      this.units();
      onUnit();
    });
    this.units();
  }

  private units(): void {
    const [a, b] = this.kmh ? ['km/h', 'm/s'] : ['m/s', 'km/h'],
      n = `速度の単位を ${b} に変更`;
    for (const e of $$('[data-u]', this.fig)) setText(e, a);
    this.unit.setAttribute('aria-label', n);
    this.unit.title = n;
  }

  private speed(v: number): string {
    return num1(v * (this.kmh ? 3.6 : 1));
  }

  /** 長さ。10 km から km で表す */
  private far(k: string, v: number): void {
    const m = v < 9999.95;
    setText(this.out[k], num1(m ? Math.max(0, v) : v / 1e3));
    setText(this.out[`${k}u`], m ? 'm' : 'km');
  }

  /** @param wait 打ち上げまでの残り [s]。秒読みのほかは 0 */
  draw(f: Flight, s: State, flying: boolean, wait: number): void {
    const { out } = this,
      /* 高度 100 km より上は、気温が意味を持たないほど空気が薄い */
      thin = s.pos[1] > 100e3;
    this.far('h', s.alt);
    this.far('path', s.path);
    this.far('away', len(s.pos));
    setText(out.v, this.speed(len(s.vel)));
    setText(out.g, flying ? s.g.toFixed(1) : '1.0');
    setText(out.ta, thin ? '—' : minus((s.Ta - C).toFixed(1)));
    setText(out.ts, minus((s.Ts - C).toFixed(1)));
    setText(out.q, (s.q / 1e3).toFixed(1));
    setText(out.p, (s.p / 100).toFixed(1));
    /* 推進薬は燃えている間だけ */
    const burn = f.marks.find((m) => m.k === 'burn')?.t ?? 0,
      left = flying ? burn - s.t : 0;
    this.tank.hidden = left <= 0;
    if (left > 0) {
      setText(out.f, s.fuel.toFixed(1));
      /* 燃え終わる前に着くときも、燃え尽きるまでの時間を出す */
      setText(out.fs, (burn < f.land ? left : f.set.burn - s.t).toFixed(1));
      this.tank.style.setProperty('--f', String(s.fuel / f.set.fuel));
    }
    const a = drawAttitude(this.att, s);
    setText(out.ab, `${minus(a.body.toFixed(1))}°`);
    setText(out.aw, a.way === null ? '—' : `${minus(a.way.toFixed(1))}°`);
    setText('#srk-t', wait > 0 ? `発射まで ${Math.ceil(wait)} 秒` : clock(s.t));
  }

  /** 着地した後の結果 */
  score(f: Flight): void {
    setText('#srk-e-name', f.stuck ? '離陸できませんでした' : arrival(f));
    setText('#srk-e-hn', f.soft ? `${arrival(f)}速度` : '到達時の速度');
    setText('#srk-e-top', (f.top / 1e3).toFixed(1));
    setText('#srk-e-v', this.speed(f.vmax));
    setText('#srk-e-m', `マッハ ${f.mach.toFixed(1)}`);
    setText('#srk-e-far', (f.range / 1e3).toFixed(1));
    setText('#srk-e-hit', this.speed(f.hit));
    setText('#srk-e-t', clock(f.land));
  }
}
