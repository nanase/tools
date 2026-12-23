/**
 * 望遠鏡の中の光の通り道（DOM に依存しない）。図の座標は、光軸が y = 0、マスクの面が x = 0、右が鏡筒の奥で、下が正。
 * 開口の高さは半径を 1 とし、上が正。鏡筒の長さと太さは形式ごとに決まった値で、口径と焦点距離では変えない
 */
import type { ScopeKind } from './params';

export type P2 = readonly [number, number];

export interface Tube {
  form: ScopeKind;
  /** 有効な口の半径、鏡筒の内と外の半径 */
  R: number;
  ri: number;
  ro: number;
  /** 鏡筒の後ろの端 */
  end: number;
  /** 光を集める面（屈折は対物レンズ、ほかは主鏡）の位置 */
  xp: number;
  /** 副鏡の位置と半径（屈折は 0） */
  xs: number;
  rs: number;
  /** 焦点の位置 */
  F: P2;
  /** 焦点へ向かう光の向き（右か上） */
  up: boolean;
  /** 最後の面から焦点までの長さと、その間の光の細り方（開口の高さ 1 あたり） */
  L: number;
  k: number;
  /** ピントのずれの最大を図で動かす長さ */
  trav: number;
}

/**
 * 副鏡の大きさの下限（口径に対する比）。これより小さいと、主鏡で集めた光が副鏡からはみ出す。
 * 図の鏡筒は長さと太さが決まっているので、実際の焦点距離とは関わらずこの値になる
 */
export const SEC_MIN: Record<ScopeKind, number> = { refr: 0, newt: 0.29, sct: 0.28 };
/** ニュートンの斜めの副鏡の中心を、光軸から主鏡の側と下へずらす長さ。光は主鏡の側ほど太いので、下の光ほど軸から遠くに当たる */
export const SEC_OFF = 1.8;

/** 形式ごとの鏡筒。obs は中央遮蔽の径の比で、副鏡の大きさだけに効く */
export function tubeOf(form: ScopeKind, obs: number): Tube {
  const rs = Math.max(SEC_MIN[form], obs);
  if (form === 'refr') {
    const R = 60,
      L = 260;
    return {
      ...{ form, R, ri: 64, ro: 68, end: 225, xp: 44, xs: 0, rs: 0 },
      ...{ F: [304, 0], up: false, L, k: R / L, trav: 32 },
    };
  }
  if (form === 'newt') {
    const R = 46,
      L = 98,
      D = 248;
    return {
      ...{ form, R, ri: 50, ro: 54, end: 349, xp: 67 + D, xs: 67, rs: rs * R },
      ...{ F: [67, -L], up: true, L, k: R / (D + L), trav: 15 },
    };
  }
  const R = 74,
    L = 228;
  return {
    ...{ form, R, ri: 79, ro: 84, end: 216, xp: 172, xs: 44, rs: rs * R },
    ...{ F: [272, 0], up: false, L, k: (0.27 * R) / L, trav: 30 },
  };
}

/** 主鏡の面のくぼみ: 高さ y（半径を 1）での、頂点から手前への張り出し */
export const sag = (t: Tube, y: number): number => (t.form === 'refr' ? 0 : (t.form === 'sct' ? 9 : 5) * y * y);

/** 焦点の付近の点: 焦点からの距離 d（奥が正）と、開口の高さ y の光線の上 */
export function near(t: Tube, y: number, d: number): P2 {
  const q = y * t.k * d;
  /* 焦点の手前（d < 0）では上の光が上にある。上へ折った光は、上が左になる */
  return t.up ? [t.F[0] + q, t.F[1] - d] : [t.F[0] + d, t.F[1] + q];
}

/** 開口の高さ y の光線の折れ線。マスクの面から、最後の面まで */
export function ray(t: Tube, y: number): P2[] {
  const h = -y * t.R;
  if (t.form === 'refr')
    return [
      [0, h],
      [t.xp, h],
    ];
  const a: P2[] = [
    [0, h],
    [t.xp - sag(t, y), h],
  ];
  if (t.form === 'newt') {
    /* 45° の副鏡との交点。副鏡の面は左上から右下 */
    const v = (-y * t.k * t.L) / (1 + y * t.k);
    a.push([t.xs + v, v]);
  } else a.push([t.xs, near(t, y, -t.L)[1]]);
  return a;
}

/** 光束: 開口の縦の範囲（半径を 1、上が正）と、上の区画を通る光か */
export interface Beam {
  top: boolean;
  y0: number;
  y1: number;
}
/** 区画の縦の範囲から光束を作る。同じ色で重なる範囲はつなぎ、離れた穴の間のふさがった高さは空ける */
export function beamsOf(S: readonly { w: number; y0: number; y1: number }[], tops: readonly boolean[]): Beam[] {
  const out: Beam[] = [];
  for (const top of [true, false]) {
    const L = S.filter((s, i) => tops[i] === top && s.w > 0 && s.y1 > s.y0).sort((a, b) => a.y0 - b.y0);
    let last: Beam | null = null;
    for (const { y0, y1 } of L)
      if (last && y0 <= last.y1 + 0.02) last.y1 = Math.max(last.y1, y1);
      else {
        last = { top, y0, y1 };
        out.push(last);
      }
  }
  return out;
}

/**
 * センサに当たる範囲: 光束の下の端 y0 と上の端 y1 の、光軸からの位置（図の座標。正は下、上へ折った光では右）。
 * d は焦点からのセンサの距離で、奥（d > 0）では上の光が下に来る。geometry.ts の spot と同じ向き
 */
export const hitSpan = (t: Tube, b: { y0: number; y1: number }, d: number): P2 => [b.y0 * t.k * d, b.y1 * t.k * d];
/** 幅が min より狭い範囲を、光軸から遠い側へ広げる。隣の光束と重ねず、どちらの側に当たるかを残す */
export function widen([a, b]: P2, min: number): P2 {
  const lo = Math.min(a, b),
    hi = Math.max(a, b);
  if (hi - lo >= min) return [lo, hi];
  return lo >= 0 && hi > 0
    ? [lo, lo + min]
    : hi <= 0 && lo < 0
      ? [hi - min, hi]
      : [(lo + hi - min) / 2, (lo + hi + min) / 2];
}

/**
 * 副鏡の裏に当たって止まる光を、光束から除く。中央をまたぐ光束は上下の 2 つに分かれる。
 * 残らないときは、副鏡の脇にある穴の光なので、そのまま通す
 */
export function pass(t: Tube, beams: readonly Beam[]): Beam[] {
  const e = t.rs / t.R;
  if (!e) return [...beams];
  return beams.flatMap((b) => {
    const cut = [
      { ...b, y0: Math.max(b.y0, e) },
      { ...b, y1: Math.min(b.y1, -e) },
    ].filter((v) => v.y1 - v.y0 > 0.005);
    return cut.length ? cut : [b];
  });
}
/** 2 つの範囲の組で、重なる所 */
export function shared(A: readonly P2[], B: readonly P2[]): P2[] {
  return A.flatMap((a) =>
    B.map((b): P2 => [Math.max(a[0], b[0]), Math.min(a[1], b[1])]).filter(([lo, hi]) => hi - lo > 1e-6),
  );
}

export interface BeamPoly {
  /** 区間ごとの四角形: 平行な光、（反射なら）主鏡から副鏡 */
  legs: P2[][];
  /** 最後の面から、焦点からの距離 d まで */
  tail(d0: number | null, d1: number): P2[];
}
/** 光束（開口の高さ y0〜y1）の多角形 */
export function beam(t: Tube, y0: number, y1: number): BeamPoly {
  const a = ray(t, y1),
    b = ray(t, y0),
    legs: P2[][] = [];
  for (let i = 0; i + 1 < a.length; i++) legs.push([a[i], a[i + 1], b[i + 1], b[i]]);
  return {
    legs,
    tail(d0, d1) {
      const s0 = d0 == null ? a[a.length - 1] : near(t, y1, d0),
        s1 = d0 == null ? b[b.length - 1] : near(t, y0, d0);
      /* 焦点をまたぐときは 2 つの三角形になる */
      const F = near(t, 0, 0),
        c = (d0 ?? -t.L) < 0 && d1 > 0;
      return c ? [s0, F, near(t, y1, d1), near(t, y0, d1), F, s1] : [s0, near(t, y1, d1), near(t, y0, d1), s1];
    },
  };
}
