/**
 * 経路探索のページの街（public/route-finding/<街>.json）を、OpenStreetMap のデータから作る。
 *
 *   bun run data:route-map [置き場]
 *
 * 置き場（リポジトリの外のディレクトリ。省略すると OS の一時ディレクトリの nanase-tools-route-map）に
 * <街>.osm.json がなければ、Overpass API から 1 街ずつ取る。混んでいるサーバには続けて頼まず、時間を置いてやり直す。
 * 出典と許諾、取得日は src/tools/route-finding/SOURCES.md
 *
 * - 自動車が通れる道だけを残し、交差点の間を 1 本にまとめる。長さは元の点で測り、描く点だけを間引く
 * - 川・公園・線路・駅と通りの名前も抜き出す
 * - 座標は北西の隅からの m に直し、1 m 単位に丸める
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RoadClass } from '../src/tools/route-finding/network';
import type { PlaceId, PlaceJson } from '../src/tools/route-finding/places';
import { cacheDir, cached, fetchText } from './lib/cache';
import { sleep } from './lib/sleep';

/** 切り取る範囲（南・西・北・東） */
const PLACES: Record<PlaceId, [number, number, number, number]> = {
  kyoto: [34.983, 135.736, 35.021, 135.791],
  hiroshima: [34.3745, 132.432, 34.4125, 132.4866],
  kanazawa: [36.5475, 136.629, 36.5855, 136.685],
};
const API = 'https://maps.vk.com/osm/tools/overpass/api/interpreter';
/** 続けて頼まないための間 [ms] */
const REST_MS = 10_000;
const OUT = new URL('../public/route-finding/', import.meta.url);

const query = (bbox: readonly number[]): string =>
  `[out:json][timeout:120][bbox:${bbox.join()}];(${[
    'way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|road)(_link)?$"]',
    'way[railway~"^(rail|light_rail|tram|subway)$"]',
    'way[natural=water]',
    'relation[natural=water]',
    'way[waterway~"^(river|riverbank|canal|stream)$"]',
    'nwr[leisure~"^(park|garden)$"]',
    'nwr[historic=castle]',
    'node[railway=station]',
    'nwr[natural=wood]',
  ].join(';')};);out body geom;`;

/* ---------- 読み込む形 ---------- */
interface Pos {
  lat: number;
  lon: number;
}
interface Element extends Partial<Pos> {
  type: 'node' | 'way' | 'relation';
  tags?: Record<string, string>;
  nodes?: number[];
  geometry?: (Pos | null)[];
  members?: { type: string; geometry?: (Pos | null)[] }[];
}
type XY = [x: number, y: number];
type Line = XY[];

const CLASSES: Record<string, RoadClass> = { motorway: 3, trunk: 2, primary: 2, secondary: 1, tertiary: 1 };
/** 間引いたときのずれの上限 [m]。道・面と線・名前を置く通り */
const SLACK = { road: 2, area: 3, street: 6 } as const;
const MIN_WATER = 400;
const MIN_PARK = 2500;
const MIN_NAMED_PARK = 25_000;
const MIN_STREET = 900;
const MAX_STREETS = 26;

/* ---------- 図形 ---------- */
const lengthOf = (p: Line): number =>
  p.reduce((sum, [x, y], i) => sum + (i ? Math.hypot(x - p[i - 1][0], y - p[i - 1][1]) : 0), 0);
/** 閉じた図形の、前の点と今の点の組 */
const sides = (p: Line): [XY, XY][] => p.map((b, i) => [p[(i || p.length) - 1], b]);
const cross = ([a, b]: [XY, XY]): number => a[0] * b[1] - b[0] * a[1];
const areaOf = (p: Line): number => Math.abs(sides(p).reduce((sum, s) => sum + cross(s), 0)) / 2;
function centroid(p: Line): XY {
  let a = 0,
    x = 0,
    y = 0;
  for (const s of sides(p)) {
    const c = cross(s);
    a += c;
    x += (s[0][0] + s[1][0]) * c;
    y += (s[0][1] + s[1][1]) * c;
  }
  return [x / 3 / a, y / 3 / a];
}

/** 点を間引く（Ramer–Douglas–Peucker）。端は残す */
function thin(p: Line, slack: number): Line {
  if (p.length < 3) return p;
  const [x0, y0] = p[0],
    [x1, y1] = p[p.length - 1],
    l = Math.hypot(x1 - x0, y1 - y0);
  let far = 0,
    at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = p[i],
      d = l > 1e-9 ? Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / l : Math.hypot(x - x0, y - y0);
    if (d > far) {
      far = d;
      at = i;
    }
  }
  if (far <= slack) return [p[0], p[p.length - 1]];
  return [...thin(p.slice(0, at + 1), slack).slice(0, -1), ...thin(p.slice(at), slack)];
}

/** 端どうしが重なる線をつないで輪にする */
function joinRings(lines: Pos[][]): Pos[][] {
  const same = (a: Pos, b: Pos): boolean => a.lat === b.lat && a.lon === b.lon,
    rest = lines.filter((l) => l.length > 1).map((l) => [...l]),
    out: Pos[][] = [];
  for (let c = rest.pop(); c; c = rest.pop()) {
    for (;;) {
      const end = c[c.length - 1];
      if (same(c[0], end)) break;
      const i = rest.findIndex((p) => same(p[0], end) || same(p[p.length - 1], end));
      if (i < 0) break;
      const [p] = rest.splice(i, 1);
      c.push(...(same(p[0], end) ? p : p.reverse()).slice(1));
    }
    out.push(c);
  }
  return out;
}

/** 範囲の縁での切り取り */
class Frame {
  readonly W: number;
  readonly H: number;
  private readonly kx: number;
  private readonly ky: number;

  constructor(private readonly bbox: readonly [number, number, number, number]) {
    const [south, west, north, east] = bbox,
      rad = Math.PI / 180;
    this.ky = 6371008.8 * rad;
    this.kx = this.ky * Math.cos(((south + north) / 2) * rad);
    this.W = (east - west) * this.kx;
    this.H = (north - south) * this.ky;
  }
  project = (p: Pos): XY => [(p.lon - this.bbox[1]) * this.kx, (this.bbox[2] - p.lat) * this.ky];
  has = ([x, y]: XY): boolean => x >= 0 && x <= this.W && y >= 0 && y <= this.H;

  /** 中の点 a から外の点 b への線が、縁と交わる所 */
  edge(a: XY, b: XY): XY {
    let t = 1;
    for (const [i, max] of [
      [0, this.W],
      [1, this.H],
    ] as const) {
      if (b[i] < 0) t = Math.min(t, a[i] / (a[i] - b[i]));
      if (b[i] > max) t = Math.min(t, (max - a[i]) / (b[i] - a[i]));
    }
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  /** 面を切り取る（Sutherland–Hodgman） */
  clip(p: Line): Line {
    let cur = p;
    for (const [axis, limit, sign] of [
      [0, 0, 1],
      [0, this.W, -1],
      [1, 0, 1],
      [1, this.H, -1],
    ] as const) {
      const next: Line = [];
      for (const [a, b] of sides(cur)) {
        const inA = sign * (a[axis] - limit) >= 0,
          inB = sign * (b[axis] - limit) >= 0;
        if (inA !== inB) {
          const t = (limit - a[axis]) / (b[axis] - a[axis]);
          next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
        if (inB) next.push(b);
      }
      cur = next;
      if (!cur.length) break;
    }
    return cur;
  }

  /** 線を、範囲の中の部分に分ける */
  pieces(line: Line): Line[] {
    const out: Line[] = [];
    let cur: Line = [],
      prev: XY | undefined;
    for (const p of line) {
      if (this.has(p)) {
        if (prev && !this.has(prev)) cur = [this.edge(p, prev)];
        cur.push(p);
      } else if (prev && this.has(prev)) {
        cur.push(this.edge(prev, p));
        out.push(cur);
        cur = [];
      }
      prev = p;
    }
    return [...out, cur].filter((c) => c.length > 1);
  }

  /** way か、multipolygon の relation を面にする。穴も 1 つの輪になる */
  areas(e: Element): Line[] {
    const known = (g: Element['geometry']): Pos[] => (g ?? []).filter((p): p is Pos => !!p),
      parts =
        e.type === 'way'
          ? [known(e.geometry)]
          : (e.members ?? []).filter((m) => m.type === 'way').map((m) => known(m.geometry));
    return joinRings(parts).flatMap((ring) => {
      const [a, b] = [ring[0], ring[ring.length - 1]];
      if (ring.length < 4 || a.lat !== b.lat || a.lon !== b.lon) return [];
      const p = this.clip(ring.slice(0, -1).map(this.project));
      if (p.length < 3 || areaOf(p) <= MIN_WATER) return [];
      const q = thin([...p, p[0]], SLACK.area).slice(0, -1);
      return q.length > 2 ? [q] : [];
    });
  }
}

/* ---------- 道路網 ---------- */
interface Way {
  /** 点の id。縁で切った端は「外の点/中の点」の文字列 */
  ids: string[];
  cls: RoadClass;
  one: boolean;
  name?: string;
}

const lineOf = (e: Element, f: Frame): Line => (e.geometry ?? []).filter((p): p is Pos => !!p).map(f.project);

/** 自動車が通れる道を取り出し、範囲の縁で切る。pos に点の位置を入れる */
function readWays(elements: Element[], f: Frame, pos: Map<string, XY>): Way[] {
  const ways: Way[] = [];
  for (const e of elements) {
    const t = e.tags ?? {};
    if (e.type !== 'way' || !t.highway) continue;
    const access = t.motor_vehicle ?? t.vehicle ?? t.access ?? 'yes';
    if (t.area === 'yes' || access === 'no' || access === 'private') continue;
    const round = t.junction === 'roundabout' || t.junction === 'circular',
      oneway = t.oneway ?? (round || t.highway === 'motorway' ? 'yes' : 'no'),
      back = oneway === '-1' || oneway === 'reverse',
      one = back || oneway === 'yes' || oneway === '1' || oneway === 'true',
      cls = CLASSES[t.highway.replace('_link', '')] ?? 0;
    const ids = (e.nodes ?? []).map(String),
      points = lineOf(e, f);
    if (back) {
      ids.reverse();
      points.reverse();
    }
    let cur: string[] = [];
    const flush = (): void => {
      if (cur.length > 1) ways.push({ ids: cur, cls, one, name: t.name });
      cur = [];
    };
    const cutAt = (inner: number, outer: number): void => {
      const id = `${ids[outer]}/${ids[inner]}`;
      pos.set(id, f.edge(points[inner], points[outer]));
      cur.push(id);
    };
    points.forEach((p, i) => {
      if (!f.has(p)) {
        if (cur.length) cutAt(i - 1, i);
        flush();
        return;
      }
      if (i && !f.has(points[i - 1])) cutAt(i, i - 1);
      pos.set(ids[i], p);
      cur.push(ids[i]);
    });
    flush();
  }
  return ways;
}

type Segment = Pick<Way, 'ids' | 'cls' | 'one'>;
/** 道を交差点で区切り、種類と向きが同じ 2 本だけが集まる点では 1 本につなぐ */
function toSegments(ways: Way[]): Segment[] {
  const uses = new Map<string, number>();
  for (const { ids } of ways)
    ids.forEach((id, i) => {
      uses.set(id, (uses.get(id) ?? 0) + (i > 0 && i < ids.length - 1 ? 2 : 1));
    });
  const segments: (Segment | null)[] = [];
  for (const { ids, cls, one } of ways) {
    let cur = [ids[0]];
    for (let i = 1; i < ids.length; i++) {
      cur.push(ids[i]);
      if (i < ids.length - 1 && (uses.get(ids[i]) ?? 0) <= 2) continue;
      segments.push({ ids: cur, cls, one });
      cur = [ids[i]];
    }
  }
  const at = new Map<string, number[]>();
  const attach = (id: string, k: number): void => {
    at.set(id, [...(at.get(id) ?? []), k]);
  };
  segments.forEach((s, k) => {
    if (!s) return;
    attach(s.ids[0], k);
    attach(s.ids[s.ids.length - 1], k);
  });
  for (const id of [...at.keys()]) {
    const near = (at.get(id) ?? []).filter((k) => segments[k]);
    if (near.length !== 2 || near[0] === near[1]) continue;
    const [a, b] = near.map((k) => segments[k]);
    if (!a || !b || a.cls !== b.cls || a.one !== b.one) continue;
    const ends = (s: Segment): boolean => s.ids[s.ids.length - 1] === id;
    let head = a.ids,
      tail = b.ids;
    if (a.one) {
      if (ends(a) === ends(b)) continue;
      if (ends(b)) [head, tail] = [tail, head];
    } else {
      if (!ends(a)) head = [...head].reverse();
      if (tail[0] !== id) tail = [...tail].reverse();
    }
    const ids = [...head, ...tail.slice(1)];
    if (ids[0] === ids[ids.length - 1]) continue;
    segments[near[0]] = { ids, cls: a.cls, one: a.one };
    segments[near[1]] = null;
    for (const end of [ids[0], ids[ids.length - 1]])
      at.set(end, [...(at.get(end) ?? []).filter((k) => !near.includes(k)), near[0]]);
  }
  return segments.filter((s): s is Segment => !!s);
}

/** 最初の点のあとを、前の点からの差で並べる */
function delta(p: Line): number[] {
  let x = 0,
    y = 0;
  return p.flatMap(([a, b]) => {
    const d = [Math.round(a) - x, Math.round(b) - y];
    x += d[0];
    y += d[1];
    return d;
  });
}

function network(ways: Way[], pos: Map<string, XY>): Pick<PlaceJson, 'nodes' | 'roads'> {
  const at = (id: string): XY => pos.get(id) as XY,
    segments = toSegments(ways),
    /* 近い点を続けて並べ、差を小さくする */
    order = [...new Set(segments.flatMap((s) => [s.ids[0], s.ids[s.ids.length - 1]]))].sort(
      (a, b) => Math.floor(at(a)[1] / 150) - Math.floor(at(b)[1] / 150) || at(a)[0] - at(b)[0],
    ),
    index = new Map(order.map((id, i) => [id, i])),
    roads: number[][] = [];
  for (const { ids, cls, one } of segments) {
    const a = index.get(ids[0]) as number,
      b = index.get(ids[ids.length - 1]) as number,
      p = ids.map(at);
    if (a === b) continue;
    const mid = thin(p, SLACK.road).slice(1, -1);
    roads.push([
      a,
      b,
      cls * 2 + (one ? 1 : 0),
      Math.round(lengthOf(p)),
      ...mid.flatMap(([x, y]) => [Math.round(x - p[0][0]), Math.round(y - p[0][1])]),
    ]);
  }
  const lo = (r: number[]): number => Math.min(r[0], r[1]),
    hi = (r: number[]): number => Math.max(r[0], r[1]);
  roads.sort((a, b) => lo(a) - lo(b) || hi(a) - hi(b));
  return { nodes: delta(order.map(at)), roads };
}

/* ---------- 下地と名前 ---------- */
type GroundJson = Pick<PlaceJson, 'water' | 'parks' | 'streams' | 'rail' | 'tram' | 'labels'>;

function ground(elements: Element[], f: Frame): GroundJson {
  const water: Line[][] = [],
    parks: Line[][] = [],
    streams: Line[] = [],
    rail: Line[] = [],
    tram: Line[] = [],
    labels: PlaceJson['labels'] = [],
    stations = new Set<string>(),
    rivers = new Map<string, Line>();
  for (const e of elements) {
    const t = e.tags ?? {},
      { name } = t;
    if (t.highway) continue;
    const under =
      ['yes', 'culvert', 'building_passage'].includes(t.tunnel) ||
      t.location === 'underground' ||
      Number.parseInt(t.layer ?? '0', 10) < 0;
    if (t.natural === 'water' || t.waterway === 'riverbank') {
      const p = f.areas(e);
      if (p.length) water.push(p);
    } else if (['park', 'garden'].includes(t.leisure) || t.natural === 'wood' || t.historic === 'castle') {
      const p = f.areas(e);
      if (!p.length) continue;
      if (t.historic !== 'castle' && p.reduce((s, q) => s + areaOf(q), 0) > MIN_PARK) parks.push(p);
      const big = p.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a)),
        [x, y] = centroid(big);
      if (name && t.natural !== 'wood' && areaOf(big) > MIN_NAMED_PARK)
        labels.push([2, name, Math.round(x), Math.round(y), Math.round(areaOf(big))]);
    } else if (['river', 'canal', 'stream'].includes(t.waterway) && e.type === 'way' && !under) {
      for (const q of f.pieces(lineOf(e, f))) {
        if (t.waterway !== 'stream' || lengthOf(q) > 400) streams.push(thin(q, SLACK.area));
        if (name && t.waterway === 'river') rivers.set(name, [...(rivers.get(name) ?? []), ...q]);
      }
    } else if (
      ['rail', 'light_rail', 'tram', 'subway'].includes(t.railway) &&
      e.type === 'way' &&
      !under &&
      !t.service
    ) {
      for (const q of f.pieces(lineOf(e, f))) (t.railway === 'tram' ? tram : rail).push(thin(q, SLACK.area));
    } else if (t.railway === 'station' && name && e.lat !== undefined && e.lon !== undefined) {
      const [x, y] = f.project({ lat: e.lat, lon: e.lon });
      if (!f.has([x, y]) || stations.has(name)) continue;
      stations.add(name);
      labels.push([1, name, Math.round(x), Math.round(y), 0]);
    }
  }

  /* 川の名前は、川幅のある所に書く。候補をいくつか並べ、重ならない所をページが選ぶ */
  const wet = ([x, y]: XY): boolean =>
    water
      .flat()
      .flatMap(sides)
      .filter(([a, b]) => a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])).length %
      2 ===
    1;
  for (const [name, all] of rivers) {
    const p = all.filter(wet).sort((a, b) => a[1] - b[1]);
    if (p.length < Math.max(3, all.length * 0.4)) continue;
    for (const u of p.length > 8 ? [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9] : [0.5]) {
      const [x, y] = p[Math.floor(p.length * u)];
      labels.push([3, name, Math.round(x), Math.round(y), p.length]);
    }
  }
  const deltas = (areas: Line[][]): number[][][] => areas.map((rings) => rings.map(delta));
  return {
    water: deltas(water),
    parks: deltas(parks),
    streams: streams.map(delta),
    rail: rail.map(delta),
    tram: tram.map(delta),
    labels,
  };
}

/** 名前を書く通り。幹線と長い通りを先にする */
function streets(ways: Way[], pos: Map<string, XY>): PlaceJson['streets'] {
  const by = new Map<string, { cls: RoadClass; line: Line }[]>();
  for (const { name, cls, ids } of ways) {
    if (!name || (cls !== 1 && cls !== 2) || name.endsWith('線') || name.includes('橋')) continue;
    by.set(name, [...(by.get(name) ?? []), { cls, line: ids.map((id) => pos.get(id) as XY) }]);
  }
  return [...by]
    .map(([name, parts]) => {
      const total = parts.reduce((s, p) => s + lengthOf(p.line), 0),
        cls = Math.max(...parts.map((p) => p.cls)) as RoadClass;
      return { name, cls, parts, total, rank: cls * 1500 + total };
    })
    .filter((s) => s.total > MIN_STREET)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, MAX_STREETS)
    .map(({ name, cls, parts }) => [
      name,
      cls,
      parts.filter((p) => lengthOf(p.line) > 60).map((p) => delta(thin(p.line, SLACK.street))),
    ]);
}

/* ---------- 速さの根拠 ---------- */
/** 道の種類ごとの、登録されている最高速度の中央値（道の長さで重み付け）と、登録のある割合 */
function speeds(all: { e: Element; f: Frame }[]): void {
  const total = [0, 0, 0, 0],
    by = total.map(() => new Map<number, number>());
  for (const { e, f } of all) {
    const t = e.tags ?? {};
    if (e.type !== 'way' || !t.highway) continue;
    const cls = CLASSES[t.highway.replace('_link', '')] ?? 0,
      l = lengthOf(lineOf(e, f)) / 1000,
      v = Number(t.maxspeed);
    total[cls] += l;
    if (v) by[cls].set(v, (by[cls].get(v) ?? 0) + l);
  }
  for (const [cls, name] of ['細い道', '主な道', '幹線道路', '自動車専用道路'].entries()) {
    const rows = [...by[cls]].sort((a, b) => a[0] - b[0]),
      known = rows.reduce((s, [, l]) => s + l, 0);
    let left = known / 2,
      median = 0;
    for (const [v, l] of rows) {
      median = v;
      left -= l;
      if (left <= 0) break;
    }
    console.log(
      `${name}: 全長 ${total[cls].toFixed(0)} km・登録 ${((known / total[cls]) * 100).toFixed(0)} %・中央値 ${median} km/h`,
    );
  }
}

/* ---------- 作る ---------- */
const dir = cacheDir('route-map');
mkdirSync(OUT, { recursive: true });
const seen: { e: Element; f: Frame }[] = [];
let asked = false;
for (const [id, bbox] of Object.entries(PLACES)) {
  const text = await cached(join(dir, `${id}.osm.json`), async () => {
    if (asked) await sleep(REST_MS);
    asked = true;
    console.log(`取得 ${id}`);
    const body = await fetchText(API, {
      method: 'POST',
      headers: { 'User-Agent': 'map-data-client/1.0' },
      body: new URLSearchParams({ data: query(bbox) }),
    });
    /* 時間切れでも 200 で返り、中身が空か、理由が remark に入る */
    const { elements, remark } = JSON.parse(body) as { elements: Element[]; remark?: string };
    if (!elements.length || remark) throw new Error(`${id}: ${remark ?? '中身がない'}`);
    return body;
  });
  const { elements, osm3s } = JSON.parse(text) as { elements: Element[]; osm3s: { timestamp_osm_base: string } },
    f = new Frame(bbox),
    pos = new Map<string, XY>(),
    ways = readWays(elements, f, pos);
  seen.push(...elements.map((e) => ({ e, f })));
  const { nodes, roads } = network(ways, pos),
    { labels, ...areas } = ground(elements, f);
  const out: PlaceJson = {
    source: '© OpenStreetMap contributors',
    copyright: 'https://www.openstreetmap.org/copyright',
    license: 'ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/',
    date: osm3s.timestamp_osm_base,
    changes:
      'bbox で切り抜き、自動車の道と地図の下地だけを残し、交差点の間を 1 本にまとめ、1 m 単位に丸めた（scripts/route-map.ts）',
    bbox,
    w: Math.round(f.W),
    h: Math.round(f.H),
    nodes,
    roads,
    ...areas,
    labels,
    streets: streets(ways, pos),
  };
  const json = `${JSON.stringify(out)}\n`;
  writeFileSync(new URL(`${id}.json`, OUT), json);
  console.log(
    `${id}: 交差点 ${nodes.length / 2}・道 ${roads.length}・一方通行 ${roads.filter((r) => r[2] & 1).length}・${(json.length / 1000).toFixed(0)} KB・${out.date}`,
  );
}
speeds(seen);
