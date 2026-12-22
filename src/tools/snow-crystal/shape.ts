/** 結晶の形の名前（菊地ほか 2012 の分類の呼び名）を、大きさ・面の埋まり方・くぼみから決める。境目はこのツールで決めた目安 */
import type { Crystal, Moment } from './grower';

export interface Shape {
  name: string;
  /** 形の説明 */
  note: string;
}

const S = (name: string, note: string): Shape => ({ name, note });

/** 条件の種類: 枝が伸びる・板になる・柱になる */
type Kind = 'branch' | 'plate' | 'column';

/** 空気の条件で主に育つ形 */
export function kindOf(t: number, g: number): Kind {
  if ((t > -7.4 && t < -3.6) || t < -28) return 'column';
  if (g > 0.12 && (t >= -3.6 || (t < -10.5 && t > -17.6))) return 'branch';
  return 'plate';
}

/** 途中で条件の種類が変わった結晶の名前: 初めの種類 → 今の種類 */
const COMBINED: Readonly<Record<Kind, Partial<Record<Kind, Shape>>>> = {
  plate: {
    branch: S('樹枝付角板', '角板の先に枝が伸びた結晶'),
    column: S('板と柱の組み合わせ', '板の縁に柱が付いた結晶'),
  },
  branch: {
    plate: S('角板付樹枝', '枝の先に板が付いた結晶'),
    column: S('枝と柱の組み合わせ', '枝の先に柱が付いた結晶'),
  },
  column: {
    plate: S('つづみ型', '角柱の両端に板が付いた結晶'),
    branch: S('つづみ型', '角柱の両端に枝が付いた結晶'),
  },
};

/** 初めの種類で育った分と、今の種類で育った分がどちらも十分に大きければ、組み合わせの名前を返す */
function combined(history: readonly Moment[]): Shape | undefined {
  if (!history.length) return undefined;
  const size = (m: Moment): number => Math.max(m.r, m.z),
    first = kindOf(history[0].t, history[0].g),
    end = size(history[history.length - 1]);
  let last = first,
    since = 0,
    core = 0;
  for (const m of history) {
    const k = kindOf(m.t, m.g);
    if (k === last) continue;
    last = k;
    since = size(m);
    if (!core && k !== first) core = since;
  }
  if (last === first || core <= end * 0.12 || end - since <= end * 0.16) return undefined;
  return COMBINED[first][last];
}

/** 今の形だけから決める名前 */
function single({ r, z, t, measure: m }: Crystal): Shape {
  if (Math.max(r, z) < 6 || !m.area) return S('氷の芽', '六角柱の小さな結晶');
  const tall = (2 * z + 1) / (2 * r + 1),
    /* 外接する六角形に占める面積・縁の入り組み・中の空いた割合 */
    fill = m.area / (3 * r * (r + 1) + 1),
    ragged = m.edge / (r * 12),
    hollow = 1 - m.volume / (m.area * (z + 1));
  if (tall > 0.25 && m.end > m.middle * 1.9 && m.middle < r * 0.5 && z > 12)
    return S('つづみ型', '角柱の両端に板が付いた結晶');
  if (tall > 3.2 && t > -10) return hollow > 0.25 ? S('さや', '中が空いた細長い柱') : S('針', '細長い六角の柱');
  if (tall > 1) return hollow > 0.16 ? S('中空の角柱', '両端がくぼんだ六角の柱') : S('角柱', '六角の柱');
  if (tall > 0.42)
    return hollow > 0.2 ? S('くぼみのある厚い角板', '面の中央が育ちにくい結晶') : S('厚い角板', '厚みのある六角の板');
  if (ragged > 4 || fill < 0.42) return S('樹枝六花', '横枝の付いた 6 本の枝');
  if (fill > 0.84) return S('角板', '六角の薄い板');
  return fill > 0.6 ? S('扇六花', '扇形の枝が 6 本') : S('広幅六花', '幅の広い枝が 6 本');
}

export const shapeOf = (c: Crystal): Shape => combined(c.history) ?? single(c);
