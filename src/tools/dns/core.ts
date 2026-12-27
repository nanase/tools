/** DNS の 3 段の階層と、家とキャッシュサーバのキャッシュ。時刻と有効期間は秒、問い合わせにかかる時間は ms */
export type Srv = '.' | 'com' | 'net' | 'org' | 'example.com' | 'example.net' | 'example.org';
export type Ks = 'k0' | 'k1';
export type Home = 0 | 1 | 2;
export type Scene = 'normal' | 'move' | 'auth' | 'tld' | 'root' | 'ks';

export const SRVS: readonly Srv[] = ['.', 'com', 'net', 'org', 'example.com', 'example.net', 'example.org'];
export const HOMES: readonly Home[] = [0, 1, 2];
/** 次に聞くサーバの案内の有効期間 [s]。ルートゾーンの com の NS は 172800 */
export const NS_TTL = 172800;
/** 「その名前はない」という答えの有効期間の上限 [s] */
export const NO_TTL = 3600;
/** 往復の時間 [ms]。家とキャッシュサーバの間と、キャッシュサーバとルート・TLD・権威の間 */
export const HOME_RTT = 10;
export const RTT = [12, 18, 32] as const;
/** 応答をあきらめるまでの時間 [ms] */
export const TIMEOUT = 5000;

export const NAMES: readonly { name: string; note?: string }[] = [
  { name: 'www.example.com' },
  { name: 'blog.example.com' },
  { name: 'www.example.net' },
  { name: 'www.example.org' },
  { name: 'wwww.example.com', note: '存在しない名前' },
];
/** 引っ越すサイト */
export const MOVER = 'www.example.com';
export const ADDR: Readonly<Record<string, string>> = {
  [MOVER]: '192.0.2.10',
  'blog.example.com': '192.0.2.25',
  'www.example.net': '198.51.100.7',
  'www.example.org': '203.0.113.5',
};
/** 引っ越し先のアドレス */
export const MOVED = '203.0.113.80';

export const SCENES: { v: Scene; name: string; note: string }[] = [
  { v: 'normal', name: 'ふだんどおり', note: 'すべてのサーバが動いている' },
  { v: 'move', name: 'サイトの引っ越し', note: 'www.example.com のアドレスが変わる' },
  { v: 'auth', name: '権威サーバの停止', note: 'example.com のアドレスを答えられない' },
  { v: 'tld', name: 'com のサーバの全停止', note: 'example.com の権威サーバが分からない' },
  { v: 'root', name: 'ルートサーバの全停止', note: 'com や org のサーバが分からない' },
  { v: 'ks', name: 'キャッシュサーバ 1 の停止', note: '家 1 と家 2 から問い合わせできない' },
];
/** もしもの場面で止めるサーバ */
export const DOWN: Partial<Record<Scene, Srv | Ks>> = { root: '.', tld: 'com', auth: 'example.com', ks: 'k0' };

/** キャッシュの 1 件 */
export interface Rec {
  key: string;
  /** ns 次に聞くサーバの案内、a アドレス、no その名前はない */
  kind: 'ns' | 'a' | 'no';
  val: string;
  ttl: number;
  /** 有効期間が過ぎる時刻 [s] */
  exp: number;
}
/** キャッシュサーバからサーバ 1 つへの問い合わせ */
export interface Step {
  to: Srv;
  /** 届いた答え。応答がなければ undefined */
  rec?: Rec;
  ms: number;
}
export interface Ask {
  home: Home;
  ks: Ks;
  name: string;
  /** 答えが見つかった所。home 家のキャッシュ、ks キャッシュサーバのキャッシュ、srv ほかのサーバ、fail 見つからない */
  by: 'home' | 'ks' | 'srv' | 'fail';
  /** キャッシュサーバから応答がない */
  ksLost: boolean;
  steps: Step[];
  /** 家に届く答え。見つからなければ undefined */
  rec?: Rec;
  ms: number;
}

/** 階層の段。0 ルート、1 TLD、2 権威 */
export const level = (s: Srv): 0 | 1 | 2 => (s === '.' ? 0 : s.includes('.') ? 2 : 1);
export const srvName = (s: Srv): string =>
  s === '.' ? 'ルートサーバ' : level(s) === 1 ? `${s} のサーバ` : `${s} の権威サーバ`;
/** 家が使うキャッシュサーバ */
export const ksOf = (h: Home): Ks => (h === 2 ? 'k1' : 'k0');
export const ksName = (k: Ks): string => `キャッシュサーバ ${k === 'k0' ? 1 : 2}`;
export const homeName = (h: Home): string => `家 ${h + 1}`;
/** 名前を答える権威サーバと、その TLD */
const zoneOf = (name: string): Srv => name.split('.').slice(1).join('.') as Srv;
const tldOf = (zone: Srv): Srv => zone.split('.')[1] as Srv;

type Cache = Map<string, Rec>;
export class World {
  readonly homes: readonly [Cache, Cache, Cache] = [new Map(), new Map(), new Map()];
  readonly ks: Readonly<Record<Ks, Cache>> = { k0: new Map(), k1: new Map() };
  readonly down = new Set<Srv | Ks>();
  now = 0;
  /** 権威サーバがアドレスに付ける有効期間 [s] */
  ttl = 3600;
  /** サイトが引っ越した後か */
  moved = false;

  live(m: ReadonlyMap<string, Rec>, key: string): Rec | undefined {
    const r = m.get(key);
    return r && r.exp > this.now ? r : undefined;
  }
  clear(): void {
    for (const m of [...this.homes, this.ks.k0, this.ks.k1]) m.clear();
  }
  /** 引っ越した後に残っている、引っ越し前のアドレスか */
  stale(r: Rec): boolean {
    return this.moved && r.key === MOVER && r.kind === 'a' && r.val !== MOVED;
  }

  /** 問い合わせの道筋を決める。キャッシュには書かない（書くのは答えが着いたとき） */
  ask(home: Home, name: string): Ask {
    const ks = ksOf(home),
      mem = this.ks[ks],
      steps: Step[] = [],
      done = (by: Ask['by'], rec?: Rec, ksLost = false): Ask => ({
        home,
        ks,
        name,
        by,
        ksLost,
        steps,
        rec,
        ms: by === 'home' ? 0 : HOME_RTT + steps.reduce((s, x) => s + x.ms, 0),
      });
    const own = this.live(this.homes[home], name);
    if (own) return done('home', own);
    if (this.down.has(ks)) return done('fail', undefined, true);
    const hit = this.live(mem, name);
    if (hit) return done('ks', hit);
    const zone = zoneOf(name),
      tld = tldOf(zone);
    /* 案内がキャッシュにある、いちばん下の段から始める */
    let at: Srv = this.live(mem, zone) ? zone : this.live(mem, tld) ? tld : '.';
    for (;;) {
      if (this.down.has(at)) {
        steps.push({ to: at, ms: TIMEOUT });
        return done('fail');
      }
      const ms = RTT[level(at)];
      if (at === zone) {
        const rec = this.answer(name);
        steps.push({ to: at, rec, ms });
        return done('srv', rec);
      }
      const next = at === '.' ? tld : zone;
      steps.push({ to: at, rec: this.rec(next, 'ns', 'サーバのアドレス（有効期間 48 時間）', NS_TTL), ms });
      at = next;
    }
  }
  /** 権威サーバの答え */
  private answer(name: string): Rec {
    const v = this.moved && name === MOVER ? MOVED : ADDR[name];
    return v ? this.rec(name, 'a', v, this.ttl) : this.rec(name, 'no', '存在しない名前', Math.min(this.ttl, NO_TTL));
  }
  private rec(key: string, kind: Rec['kind'], val: string, ttl: number): Rec {
    return { key, kind, val, ttl, exp: this.now + ttl };
  }

  /** 開いたときにキャッシュサーバが問い合わせるサーバの数。キャッシュサーバが止まっていて聞けなければ undefined */
  need(home: Home, name: string): number | undefined {
    const a = this.ask(home, name);
    return a.ksLost ? undefined : a.steps.length;
  }
  /** 途中の動きを見せずに、答えをすべてキャッシュに書く */
  learn(a: Ask): void {
    for (const { rec } of a.steps) if (rec) this.ks[a.ks].set(rec.key, rec);
    if (a.rec) this.homes[a.home].set(a.name, a.rec);
  }
}

/** もしもの場面の前に、家 1 が www.example.com を開いてから過ぎた時間。キーは有効期間 [s] */
export const AGO: Readonly<Record<number, readonly [s: number, label: string]>> = {
  300: [60, '1 分'],
  3600: [600, '10 分'],
  86400: [14400, '4 時間'],
};
/** 場面を始める。もしもの場面では、引っ越しや停止の前に家 1 だけが www.example.com を開いている */
export function enter(w: World, v: Scene): void {
  w.clear();
  w.moved = false;
  w.down.clear();
  if (v !== 'normal') {
    w.learn(w.ask(0, MOVER));
    w.now += AGO[w.ttl][0];
  }
  w.moved = v === 'move';
  const d = DOWN[v];
  if (d) w.down.add(d);
}
