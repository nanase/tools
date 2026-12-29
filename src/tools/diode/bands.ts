/**
 * 電圧の入力欄を、図で電流の粒が流れる範囲と流れない範囲の 2 色で塗る。選局の電圧だけは受信できる範囲を塗る。
 * 今の値は三角の印だけで示す。境目の値は読み上げに入れる
 */
import { flowSpeed } from '@lib/circuit/flow';
import { minus } from '@lib/num/format';
import { posOf } from '@lib/ui/param-core';
import { best, HEARD, type Row, S, SWING, tuned } from './demos';
import { type Kind, series } from './device';

/** 電流 i [A] → 粒の速さ。full は上限とみなす電流で、その約 0.2 % 未満なら 0（粒を出さない） */
export const dotSpeed = (i: number, full: number): number => Math.min(260, flowSpeed((i * 0.0069) / full, 1.4e-5, 9));

/** 図に電流の粒が流れるか */
export const flows = (i: number, full: number): boolean => dotSpeed(i, full) > 0;

export interface Band {
  /** 範囲を決める条件。同じ間は計算し直さない */
  key: string;
  /** 電圧 v のときに流れるか */
  on: (v: number) => boolean;
  /** 読み上げに足す状態の名前: 流れる・流れない */
  say: readonly [string, string];
  /** 電波の受信を示す */
  air?: boolean;
}
/** 「中を見る」で、r [Ω] を通して電源につないだとき */
export const insideBand = (k: Kind, r: number, lx: number): Band => ({
  key: `${k.id} ${lx}`,
  on: (v) => flows(series(k, v, r, lx).i, k.full),
  say: ['電流が流れる', '電流は流れない'],
});
/** 回路例の入力欄 k。塗らない欄は null */
export function demoBand(k: Row, full: number): Band | null {
  const on = (e: number, r: number): boolean => flows(series(S.kind, e, r).i, full),
    say = ['ダイオードに電流が流れる', 'ダイオードに電流は流れない'] as const;
  if (k === 'vin') {
    /* 100 Ω と 120 Ω の電球で分けた電圧を、1 つの電源と抵抗に置き換える */
    const q = S.load ? 120 / 220 : 1,
      d = S.dirs[0],
      /* 入力が変わる間に一度でも流れれば、流れるとする */
      up = S.wave ? SWING : 0;
    return { key: `vin ${S.load} ${d} ${up}`, on: (v) => on(-d * (v + up) * q, 100 * q), say };
  }
  /* 波は正と負の両方に振れるので、向きによらず流れる */
  if (k === 'amp') return { key: 'amp', on: (v) => on(v, 1000), say };
  if (k === 'vt')
    return {
      key: `vt ${S.dirs[0]}`,
      on: (v) => S.dirs[0] === 1 && best(tuned(v)).g > HEARD,
      say: ['受信できる', '受信できない'],
      air: true,
    };
  return null;
}

/** 値の並びの、同じ状態が続く範囲 [最初の番号, 最後の番号, 流れるか] */
export function spans(list: readonly number[], on: (v: number) => boolean): [number, number, boolean][] {
  const out: [number, number, boolean][] = [];
  list.forEach((v, n) => {
    const o = on(v),
      last = out.at(-1);
    if (last && last[2] === o) last[1] = n;
    else out.push([n, n, o]);
  });
  return out;
}
/** 範囲ごとの色を並べた背景。隣の値との中央で色を切り替える */
export function gradient(list: readonly number[], ss: readonly [number, number, boolean][], on: string): string {
  const at = (n: number): number => posOf(list, (y) => y, list[n]),
    edge = (n: number): string =>
      `${n < 0 ? 0 : n >= list.length - 1 ? 100 : (((at(n) + at(n + 1)) / 2) * 100).toFixed(2)}%`;
  return `linear-gradient(90deg,${ss
    .map(([a, z, o]) => `var(--dio-${o ? on : 'off'}) ${a ? edge(a - 1) : '0%'} ${edge(z)}`)
    .join(',')})`;
}

const last = new Map<Row | 'e' | 'vr', { key: string; ss: [number, number, boolean][] }>();
/** 入力の行 row の欄 k を塗る。読み上げの文は値が変わるたびに戻るので、そのたびに呼ぶ */
export function paint(row: HTMLElement, k: Row | 'e' | 'vr', list: readonly number[], v: number, b: Band): void {
  const sc = row.querySelector('.sc') as HTMLElement;
  let q = last.get(k);
  if (q?.key !== b.key) {
    q = { key: b.key, ss: spans(list, b.on) };
    last.set(k, q);
    sc.style.setProperty('--dio-band', gradient(list, q.ss, b.air ? 'air' : 'on'));
    sc.classList.add('dio-sc');
  }
  /* 並びの間の値（打ち込んだ値）は、最も近い値の範囲とする */
  const n = list.reduce((m, x, i) => (Math.abs(x - v) < Math.abs(list[m] - v) ? i : m), 0),
    [a, z, o] = q.ss.find(([p, r]) => n >= p && n <= r) as [number, number, boolean],
    now = (sc.getAttribute('aria-valuetext') ?? '').split('、')[0];
  const s = `${now}、${b.say[o ? 0 : 1]}（${minus(String(list[a]))}〜${minus(String(list[z]))} V）`;
  if (sc.getAttribute('aria-valuetext') !== s) sc.setAttribute('aria-valuetext', s);
}
