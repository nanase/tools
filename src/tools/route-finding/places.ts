/** 地図の街と、public/route-finding/ のデータ（scripts/route-map.ts が作る）から見える範囲を切り出す処理 */
import { connect, mainGroup, type Network, nearNode, type Road, type RoadClass, SPEEDS } from './network';

type LatLon = readonly [lat: number, lon: number];

export interface Place {
  v: PlaceId;
  name: string;
  note: string;
  /** 初めの出発点と目的地 */
  start: LatLon;
  goal: LatLon;
  /** 見える範囲の中心 */
  center: LatLon;
}
export type PlaceId = 'kyoto' | 'hiroshima' | 'kanazawa';

export const PLACES: readonly Place[] = [
  {
    v: 'kyoto',
    name: '京都',
    note: '碁盤の目と鴨川',
    start: [35.00247, 135.75364],
    goal: [34.99888, 135.774],
    center: [35.0035, 135.7635],
  },
  {
    v: 'hiroshima',
    name: '広島',
    note: '川で分かれたデルタ',
    start: [34.39915, 132.44849],
    goal: [34.39507, 132.47157],
    center: [34.3935, 132.4593],
  },
  {
    v: 'kanazawa',
    name: '金沢',
    note: '曲がった道の城下町',
    start: [36.57106, 136.64595],
    goal: [36.56944, 136.66992],
    center: [36.5712, 136.657],
  },
];

/** 見える範囲の幅と高さ [m]。パソコンでは横長、スマートフォンでは縦長にする（style.css の --rtf-ar と合わせる） */
export const VIEW = { wide: [5000, 2460], tall: [2960, 4070] } as const;

/** 地図の名前の種類。1 駅・2 公園・3 川 */
export type LabelKind = 1 | 2 | 3;

/**
 * 街 1 つのファイル。座標は北西の隅からの m で、点の並びは最初の点のあとを前の点からの差で書く。
 * 道は [端 a, 端 b, 種類 × 2 + 一方通行なら 1, 長さ, ...途中の点（a からの差）]
 */
export interface PlaceJson {
  source: string;
  copyright: string;
  license: string;
  changes: string;
  date: string;
  /** 南・西・北・東 */
  bbox: number[];
  w: number;
  h: number;
  nodes: number[];
  roads: number[][];
  water: number[][][];
  parks: number[][][];
  streams: number[][];
  rail: number[][];
  tram: number[][];
  labels: [kind: LabelKind, name: string, x: number, y: number, size: number][];
  streets: [name: string, cls: RoadClass, lines: number[][]][];
}

/** 道路網の下と上に描くもの */
export interface Ground {
  water: number[][][];
  parks: number[][][];
  streams: number[][];
  rail: number[][];
  tram: number[][];
  /** 探索に使わない道。行き止まりの一方通行のように、行き来できない道 */
  unused: { cls: RoadClass; line: number[] }[];
  labels: { kind: LabelKind; name: string; x: number; y: number }[];
  streets: { name: string; lines: number[][] }[];
}

export interface Town {
  net: Network;
  ground: Ground;
  start: number;
  goal: number;
  /** 切り出した範囲の北西の隅（データの座標） */
  origin: readonly [x: number, y: number];
  /** net.roads の、データの中での番号 */
  source: number[];
}

/** 差で書いた並びを座標に戻す */
function undelta(d: readonly number[]): number[] {
  const o = [...d];
  for (let i = 2; i < o.length; i++) o[i] += o[i - 2];
  return o;
}

/** 幅 W・高さ H [m] の範囲を切り出す。道は両端が範囲の中にあるものだけを探索に使う */
export function cut(d: PlaceJson, place: Place, W: number, H: number): Town {
  const [south, west, north, east] = d.bbox,
    toXY = ([lat, lon]: LatLon): [number, number] => [
      ((lon - west) / (east - west)) * d.w,
      ((north - lat) / (north - south)) * d.h,
    ],
    [cx, cy] = toXY(place.center),
    X = Math.max(0, Math.min(d.w - W, cx - W / 2)),
    Y = Math.max(0, Math.min(d.h - H, cy - H / 2)),
    shift = (p: readonly number[]): number[] => undelta(p).map((v, i) => v - (i % 2 ? Y : X)),
    P = shift(d.nodes),
    size = P.length / 2,
    inside = (v: number): boolean => P[2 * v] >= 0 && P[2 * v] <= W && P[2 * v + 1] >= 0 && P[2 * v + 1] <= H;

  const all = d.roads.map(([a, b, kind, len, ...mid]) => ({
    a,
    b,
    cls: (kind >> 1) as RoadClass,
    one: !!(kind & 1),
    len,
    mid: mid.map((v, i) => v + P[2 * a + (i % 2)]),
  }));
  const keep = mainGroup(
    size,
    all.filter((r) => inside(r.a) && inside(r.b)),
  );
  const id = new Int32Array(size).fill(-1);
  let n = 0;
  for (let i = 0; i < size; i++) if (keep[i]) id[i] = n++;
  const xs = new Float64Array(n),
    ys = new Float64Array(n);
  for (let i = 0; i < size; i++)
    if (keep[i]) {
      xs[id[i]] = P[2 * i];
      ys[id[i]] = P[2 * i + 1];
    }

  const roads: Road[] = [],
    source: number[] = [],
    unused: Ground['unused'] = [];
  all.forEach(({ a, b, cls, one, len, mid }, k) => {
    const ax = P[2 * a],
      ay = P[2 * a + 1],
      bx = P[2 * b],
      by = P[2 * b + 1];
    if (keep[a] && keep[b]) {
      source.push(k);
      roads.push({
        a: id[a],
        b: id[b],
        cls,
        one,
        mid,
        /* 座標も長さも 1 m に丸めてある。直線距離より短くなると、見積もりが実際の道より大きくなる */
        len: Math.max(len, Math.hypot(ax - bx, ay - by)),
        kmh: SPEEDS[cls],
      });
    } else unused.push({ cls, line: [ax, ay, ...mid, bx, by] });
  });
  const net = connect({ W, H, xs, ys, roads }),
    near = (at: LatLon): number => {
      const [x, y] = toXY(at);
      return nearNode(net, x - X, y - Y);
    };
  return {
    net,
    ground: {
      water: d.water.map((rings) => rings.map(shift)),
      parks: d.parks.map((rings) => rings.map(shift)),
      streams: d.streams.map(shift),
      rail: d.rail.map(shift),
      tram: d.tram.map(shift),
      unused,
      labels: d.labels.map(([kind, name, x, y]) => ({ kind, name, x: x - X, y: y - Y })),
      streets: d.streets.map(([name, , lines]) => ({ name, lines: lines.map(shift) })),
    },
    start: near(place.start),
    goal: near(place.goal),
    origin: [X, Y],
    source,
  };
}

/** 切り出す範囲を替えたあとも、2 つのピンと通行止めを同じ場所に残す。範囲の外に出た通行止めは消える */
export function carry(
  from: Town,
  to: Town,
  closed: ReadonlySet<number>,
): Pick<Town, 'start' | 'goal'> & { closed: number[] } {
  const same = (v: number): number =>
      nearNode(to.net, from.net.xs[v] + from.origin[0] - to.origin[0], from.net.ys[v] + from.origin[1] - to.origin[1]),
    start = same(from.start),
    goal = same(from.goal),
    ids = new Set([...closed].map((k) => from.source[k]));
  return {
    ...(start === goal ? { start: to.start, goal: to.goal } : { start, goal }),
    closed: to.source.flatMap((id, k) => (ids.has(id) ? [k] : [])),
  };
}
