/**
 * AudioContext の時計が、実際の時間と同じ速さで進むようになるまで待つ。
 * 音のスレッドは、動き始めた直後や重い処理の後で遅れると、遅れた分をまとめて計算する。その間は currentTime が
 * 実際の時間より速く進むので、currentTime に合わせて予約した曲は速いテンポで鳴る
 */
import { nowS } from '../num/clock';

/** 見る間隔 [ms] と、速さを求める区間の長さ [s] */
const STEP_MS = 20;
const SPAN = 0.1;
/** 等速とみなす、速さの 1 との差。currentTime は数 ms〜数十 ms ずつ進むので、区間の端の分だけずれる */
const TOL = 0.2;

/**
 * ac の時計が等速になるまで待ち、時計が動き始めてから等速と分かるまでの時間 [s] を返す。
 * max [s] を過ぎたら、等速にならなくても終えて null を返す
 */
export async function steadyClock(ac: { readonly currentTime: number }, max: number): Promise<number | null> {
  const t0 = nowS(),
    a0 = ac.currentTime,
    seen: [number, number][] = [];
  /** 時計が動いているのを初めて見た時刻の、1 つ前に見た時刻 */
  let from: number | null = null,
    last = t0;
  for (let t = t0; t - t0 < max; t = nowS()) {
    const a = ac.currentTime;
    if (a > a0) from ??= last;
    last = t;
    /* 区間の長さだけ前の、一番新しい記録と比べる */
    while (seen.length > 1 && t - seen[1][0] >= SPAN) seen.shift();
    const [p, q] = seen[0] ?? [t, a];
    if (from !== null && t - p >= SPAN && Math.abs((a - q) / (t - p) - 1) <= TOL) return t - from;
    seen.push([t, a]);
    await new Promise((ok) => setTimeout(ok, STEP_MS));
  }
  return null;
}
