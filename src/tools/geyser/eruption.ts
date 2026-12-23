/**
 * 噴出の間の計算。縦穴の下の部分を、狭い所を口とする容器とみなす。
 * 中の水は沸騰したまま、狭い所を通る流れ（steam.ts の jet）で上へ出ていく
 */
import { CP, GRAVITY, jet, latentHeat, psat, steamDensity, tsat } from './steam';

/** 下から順に積んだ水の塊。温度は、沸いていないとみなしたときの値（熱の量を表す） */
export interface Parcel {
  mass: number;
  temp: number;
}

/** 計算の刻み [s] */
export const ERUPT_DT = 0.1;
/** 蒸気が水と別に抜ける割合。水だけが冷えて残る */
const SLIP = 0.8;
/** 中の水が混ざり合う速さ [s] */
const STIR_S = 25;
/** 噴出のはじめに底から余分に入る熱（ふだんの熱の倍数）と、それが衰える速さ [s] */
const SURGE = 20,
  SURGE_S = 60,
  SURGE_HEAT = 0.5e6;
/** 噴き始めに圧力が高まるまで待つ時間 [s]。この間は、勢いが弱くても終わりにしない */
const BUILD_S = 10;
/** 噴き上がる勢いのうち、高さになる割合 */
const EFFICIENCY = 0.82;

export interface EruptionSetup {
  /** 容器の体積 [m³] */
  volume: number;
  /** 狭い所の断面積 [m²] */
  neck: number;
  /** 気圧 [Pa] */
  patm: number;
  /** 地下の熱 [W] */
  heat: number;
}

export class Eruption {
  t = 0;
  /** 気圧を上回る圧力 [Pa] */
  pressure = 0;
  /** 口から出る水 [kg/s] */
  rate = 0;
  /** 出た水と蒸気の合計 [kg] */
  out = 0;
  /** 水の柱の高さ [m] */
  height = 0;
  done = false;

  /** upper は狭い所より上に残っていた水 [kg]、steam は噴く前に抜けていた蒸気 [kg/s] */
  constructor(
    private readonly c: EruptionSetup,
    readonly parcels: Parcel[],
    public upper: number,
    public steam: number,
  ) {}

  /** 残っている水の質量 [kg] */
  get mass(): number {
    return this.parcels.reduce((s, q) => s + q.mass, 0);
  }

  /** 上の圧力が pressure のときに、中の水と蒸気が占める体積 [m³] */
  private volumeAt(pressure: number): number {
    let v = 0,
      above = 0;
    for (let i = this.parcels.length - 1; i >= 0; i--) {
      const { mass, temp } = this.parcels[i],
        p = this.c.patm + pressure + ((above + mass / 2) * GRAVITY) / 2,
        ts = tsat(p),
        x = Math.max(0, (CP * (temp - ts)) / latentHeat(ts));
      v += mass * ((1 - x) / 955 + x / steamDensity(p, ts));
      above += mass * Math.max(0, 1 - 40 * x);
    }
    return v;
  }

  /** 中の水と蒸気がちょうど容器に収まる圧力 */
  private filling(): number {
    if (this.volumeAt(0) < this.c.volume) return 0;
    let lo = 0,
      hi = 4e5;
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2;
      if (this.volumeAt(m) > this.c.volume) lo = m;
      else hi = m;
    }
    return hi;
  }

  private meanTemp(): number {
    const m = this.mass;
    return m ? this.parcels.reduce((s, q) => s + q.mass * q.temp, 0) / m : 0;
  }

  step(dt: number): void {
    const { c, parcels } = this;
    this.t += dt;
    const ceiling = parcels.length ? this.meanTemp() + 1.5 : 90,
      target = Math.min(this.filling(), Math.max(0, psat(ceiling) - c.patm));
    this.pressure += (target - this.pressure) * Math.min(1, dt / 1.5);

    const p0 = c.patm + Math.max(0, this.pressure),
      temp = parcels.length ? parcels[parcels.length - 1].temp : 90,
      ts = tsat(p0),
      t0 = Math.min(temp, ts),
      boil = tsat(c.patm),
      x0 = Math.max(0, (CP * (temp - ts)) / latentHeat(ts)),
      flow = jet(p0, t0, x0, c.patm),
      ramp = Math.min(1, this.t / 6 + 0.15),
      through = flow.flux * c.neck * ramp;
    /* 口を出た後の乾き度と、水と別に抜ける蒸気 */
    const x = Math.min(0.5, x0 + (CP * Math.max(0, t0 - boil)) / latentHeat(95)),
      extra = x * SLIP * through * dt,
      before = this.mass;
    if (before > 1) {
      const f = Math.min(0.02, extra / before);
      for (const q of parcels)
        if (q.temp > boil) {
          q.mass *= 1 - f;
          q.temp -= (f * latentHeat(100)) / CP;
        }
    }
    let got = this.take(through * dt);
    const mean = this.meanTemp();
    for (const q of parcels) q.temp += (mean - q.temp) * Math.min(1, dt / STIR_S);
    /* 狭い所より上の水は、はじめに飛ばされる */
    const upper = this.upper * Math.min(1, dt / 3);
    this.upper -= upper;
    got += upper;

    this.rate += (got / dt - this.rate) * Math.min(1, dt);
    this.out += got + extra;
    const speed = flow.speed * Math.sqrt(EFFICIENCY * Math.min(1, 0.08 + this.t / 30));
    /* 量が少ないときと、ほとんど蒸気になったときは、水の柱が立たない */
    this.height = (((speed ** 2 / (2 * GRAVITY)) * (got / dt)) / (got / dt + 40)) * Math.max(0, 1 - x / 0.25);
    this.steam += (extra / dt + x * through - this.steam) * Math.min(1, dt);
    const heat = c.heat + Math.min(c.heat, SURGE_HEAT) * SURGE * ramp * Math.exp(-this.t / SURGE_S);
    for (const q of parcels) q.temp += (heat * dt) / (Math.max(before, 2000) * CP);
    this.done = !parcels.length || x > 0.25 || (this.t > BUILD_S && (this.pressure < 2500 || through < 6));
  }

  /** 上の塊から mass kg を抜き、抜けた量を返す */
  private take(mass: number): number {
    const { parcels } = this;
    let left = mass;
    while (left > 0 && parcels.length) {
      const q = parcels[parcels.length - 1];
      if (q.mass > left) {
        q.mass -= left;
        return mass;
      }
      left -= q.mass;
      parcels.pop();
    }
    return mass - left;
  }

  /** 噴出の後に残る水の質量 [kg] と温度 [°C] */
  rest(): { mass: number; temp: number } {
    const boil = tsat(this.c.patm + 2000),
      m = this.mass,
      temp = m ? this.meanTemp() : boil,
      x = Math.max(0, (CP * (temp - boil)) / latentHeat(boil));
    return { mass: Math.max(m * (1 - x), 200), temp: Math.min(boil, temp) };
  }
}
