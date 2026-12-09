/**
 * 夜の区切り（表示の時刻帯の正午から次の正午まで）と、惑星が見えるかどうか
 */
import type { Obs } from '../../astro/observer';
import type { Ephem } from '../ephem';
import { altFast, SUN_SET, sunAlt } from '../sky';

export interface Night {
  /** 夜と観測地などの組。変わったら夜ごとの計算をやり直す */
  key: string;
  /** 夜の始まりの JD */
  n0: number;
}

export interface NightOptions {
  /** 表示する日時の JD */
  jd(): number;
  /** jd を含む夜の始まり */
  nightStart(jd: number): number;
  /** 夜のほかに、変わったら夜ごとの計算をやり直すもの（観測地・時刻帯など） */
  key(): string;
  /** 夜が変わったときに呼ぶ */
  onNew(n0: number): void;
}

/** 今の夜。夜か key が変わったら作り直す */
export class Nights {
  private night: Night | null = null;

  constructor(private readonly o: NightOptions) {}

  get(): Night {
    const n0 = this.o.nightStart(this.o.jd());
    const key = `${n0}|${this.o.key()}`;
    if (!this.night || this.night.key !== key) {
      this.night = { key, n0 };
      this.o.onNew(n0);
    }
    return this.night;
  }

  reset(): void {
    this.night = null;
  }
}

/** 時刻 t に惑星が見えるか（日の入り後で、高度 5° より上） */
export function visibleAt(E: Ephem, t: number, o: Obs): boolean {
  return sunAlt(t, o) < SUN_SET && altFast(E, t, o) > 5;
}
