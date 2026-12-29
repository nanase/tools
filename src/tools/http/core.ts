/** 水族館のサイト。サーバとブラウザの状態から、リクエストとレスポンスを 1 組ずつ作る */
export type Lang = 'ja' | 'en';
export type Mode = 'ok' | 'busy' | 'broken';
/** ヘッダ。key はこのやり取りで注目するもの */
export type Header = [name: string, value: string, key?: boolean];
export interface Exchange {
  method: 'GET' | 'POST';
  path: string;
  req: Header[];
  status: number;
  res: Header[];
  /** レスポンスの本文 [byte] */
  size: number;
  /** ブラウザのキャッシュだけで済み、送信しなかった */
  cached?: boolean;
  /** サーバの処理 */
  note: string;
  /** リクエストの本文 */
  body?: string;
}
export type Page = 'top' | 'animals' | 'jellyfish' | 'shows' | 'login' | 'member' | '404' | '500' | '503';
export const REASON: Readonly<Record<number, readonly [en: string, ja: string]>> = {
  200: ['OK', '成功'],
  301: ['Moved Permanently', '別の URL へ移転'],
  302: ['Found', '一時的に別の URL へ'],
  303: ['See Other', '結果は別の URL で'],
  304: ['Not Modified', '変更なし'],
  404: ['Not Found', '見つからない'],
  500: ['Internal Server Error', 'サーバの故障'],
  503: ['Service Unavailable', '混雑などで一時停止'],
};
const ABOUT: Readonly<Record<string, string>> = {
  Host: 'アクセス先のサイトの名前',
  'Accept-Language': '受け取りたい言語',
  'If-None-Match': 'キャッシュしたデータの ETag。サーバの ETag と同じなら 304 になる',
  Cookie: '前に受け取った Cookie。サーバはこれで利用者を見分ける',
  'Content-Type': '本文の種類',
  'Content-Length': '本文の大きさ（バイト）',
  'Content-Language': '本文の言語',
  ETag: '本文のバージョンを表す値',
  Location: '次に開く URL',
  'Set-Cookie': 'ブラウザに保存させる値',
  'Retry-After': '次に試すまでの時間の目安（秒）',
  Vary: 'このリクエストヘッダが違えばレスポンスも変わる',
};
/** ヘッダの説明。Cache-Control は値で変わる */
export function aboutHeader(name: string, value = ''): string {
  if (name !== 'Cache-Control') return ABOUT[name] ?? '';
  if (value.startsWith('max-age')) return 'キャッシュの有効期間（秒）';
  return value === 'no-store' ? 'キャッシュに保存しない' : 'キャッシュを使う前に毎回確認';
}
/** 転送。レスポンスは画面に描かず、Location の URL を続けて開く */
export const moves = (e: Exchange): boolean => [301, 302, 303].includes(e.status);
export const isImage = (e: Exchange): boolean => e.path.startsWith('/img/');

/** 画像のキャッシュの有効期間 [s] */
export const HOUR = 3600;
const SESSION = 'id=7f3a';
const HTML = 'text/html; charset=utf-8';
/** 本文の大きさ [byte] */
const SIZE: Readonly<Record<string, number>> = {
  '/': 5120,
  '/animals': 6340,
  '/animals/jellyfish': 3980,
  '/shows': 4410,
  '/login': 2260,
  '/member': 3120,
  '/img/top.png': 48200,
  '/img/jellyfish.png': 17400,
  '/img/clownfish.png': 16200,
  '/img/octopus.png': 15800,
  '/img/manta.png': 14900,
  '/img/seahorse.png': 13100,
  '/img/dolphin.png': 31600,
  '/img/card.png': 12700,
};
const PAGES: Readonly<Record<string, readonly [page: Page, ...images: string[]]>> = {
  '/': ['top', 'top'],
  '/animals': ['animals', 'jellyfish', 'clownfish', 'octopus', 'manta', 'seahorse'],
  '/animals/jellyfish': ['jellyfish', 'jellyfish'],
  '/shows': ['shows', 'dolphin'],
  '/login': ['login'],
  '/member': ['member', 'card'],
};
interface Item {
  etag: string;
  /** 保存した時刻と有効期間 [s] */
  at: number;
  age: number;
  /** 301 の移転先 */
  to?: string;
}
/** ブラウザに残るもの。読み込みを途中でやめたとき、届いた分までの状態に戻すために使う */
export interface Kept {
  cache: ReadonlyMap<string, Readonly<Item>>;
  cookie: boolean;
  seenNews: number;
}
export interface OpenOption {
  /** 再読み込み */
  reload?: boolean;
  post?: boolean;
}

export class World {
  /** サイトの時計 [s] */
  now = 0;
  lang: Lang = 'ja';
  mode: Mode = 'ok';
  /** サーバにあるお知らせのバージョンと、ブラウザが受け取ったバージョン */
  news = 0;
  seenNews = 0;
  cookie = false;
  private cache = new Map<string, Item>();

  save(): Kept {
    return {
      cache: new Map([...this.cache].map(([n, v]) => [n, { ...v }])),
      cookie: this.cookie,
      seenNews: this.seenNews,
    };
  }
  restore(s: Kept): void {
    this.cache = new Map([...s.cache].map(([n, v]) => [n, { ...v }]));
    this.cookie = s.cookie;
    this.seenNews = s.seenNews;
  }

  /** ページを開く。やり取りを 1 つずつ返し、最後に表示するページを返す */
  *open(path: string, o: OpenOption = {}): Generator<Exchange, Page> {
    if (o.post) {
      const e = this.make('POST', path);
      if (this.mode !== 'ok') {
        yield this.fail(e);
        return this.errorPage();
      }
      e.status = 303;
      e.note = '名前とパスワードを確認し、Cookie を発行';
      e.res = [
        ['Location', '/member', true],
        ['Set-Cookie', `${SESSION}; HttpOnly; Secure`, true],
        ['Content-Length', '0'],
      ];
      this.cookie = true;
      yield e;
      return yield* this.open('/member');
    }
    const e = this.make('GET', path),
      moved = this.cache.get(path)?.to;
    /* 301 はブラウザがキャッシュするので、次からは移転先を直接開く。言語による違いはない */
    if (moved && !o.reload) {
      yield { ...e, status: 301, res: [['Location', moved, true]], cached: true };
      return yield* this.open(moved);
    }
    if (this.mode !== 'ok') {
      yield this.fail(e);
      return this.errorPage();
    }
    if (path === '/events') {
      e.status = 301;
      e.note = '/events は /shows へ移転済み';
      e.res = [
        ['Location', '/shows', true],
        ['Content-Length', '0'],
      ];
      this.cache.set(path, { etag: '', at: this.now, age: Number.POSITIVE_INFINITY, to: '/shows' });
      yield e;
      return yield* this.open('/shows');
    }
    if (path === '/member' && !this.cookie) {
      e.status = 302;
      e.note = 'Cookie がないため、/login へ案内';
      e.res = [
        ['Location', '/login', true],
        ['Cache-Control', 'no-store'],
        ['Content-Length', '0'],
      ];
      yield e;
      return yield* this.open('/login');
    }
    const found = PAGES[path];
    if (!found) {
      e.status = 404;
      e.note = `${path} にあたるページがない`;
      e.size = 1240;
      e.res = [
        ['Content-Type', HTML],
        ['Content-Language', this.lang],
        ['Content-Length', String(e.size)],
      ];
      yield e;
      return '404';
    }
    const [page, ...images] = found;
    if (page === 'top') this.seenNews = this.news;
    yield this.get(path, page === 'member' || page === 'login' ? 'no-store' : 'no-cache');
    /* 画像は有効期間の間、確認せずに使える */
    for (const n of images) yield this.get(`/img/${n}.png`, `max-age=${HOUR}`);
    return page;
  }
  private errorPage(): Page {
    return this.mode === 'busy' ? '503' : '500';
  }
  private etag(path: string): string {
    const name = path === '/' ? 'top' : (path.split('/').pop() ?? '').replace('.png', '');
    return `"${name}-${path === '/' ? this.news + 1 : 1}${path.startsWith('/img/') ? '' : `-${this.lang}`}"`;
  }
  /** ページは言語ごとに別のデータとして保存する（Vary: Accept-Language） */
  private key(path: string): string {
    return path.startsWith('/img/') ? path : `${path} ${this.lang}`;
  }
  private make(method: 'GET' | 'POST', path: string): Exchange {
    const req: Header[] = [
      ['Host', 'www.example.com'],
      ['Accept-Language', this.lang],
    ];
    if (this.cookie) req.push(['Cookie', SESSION, path === '/member']);
    const e: Exchange = { method, path, req, status: 200, res: [], size: 0, note: '' };
    if (method === 'POST') {
      req.push(['Content-Type', 'application/x-www-form-urlencoded']);
      e.body = 'user=umi&password=••••';
    }
    return e;
  }
  private fail(e: Exchange): Exchange {
    const busy = this.mode === 'busy';
    e.status = busy ? 503 : 500;
    e.note = busy ? '混雑のため、処理を断る' : 'プログラムの故障で処理が止まる';
    e.size = 980;
    e.res = [
      ['Content-Type', HTML],
      ['Content-Length', String(e.size)],
    ];
    if (busy) e.res.unshift(['Retry-After', '120', true]);
    return e;
  }
  private get(path: string, control: string): Exchange {
    const e = this.make('GET', path),
      img = isImage(e),
      key = this.key(path),
      had = this.cache.get(key),
      etag = this.etag(path);
    if (had && img && this.now - had.at < had.age)
      return { ...e, res: [['Cache-Control', control, true]], size: SIZE[path], cached: true };
    if (had) e.req.push(['If-None-Match', had.etag, true]);
    if (had?.etag === etag) {
      had.at = this.now;
      e.status = 304;
      e.note = 'ETag が同じため、本文を省く';
      e.res = [
        ['ETag', etag, true],
        ['Cache-Control', control],
      ];
      return e;
    }
    e.note = had
      ? 'ETag が違うため、本文も送る'
      : path === '/member'
        ? 'Cookie で利用者を見分け、会員証を作成'
        : `${path} の内容を用意`;
    e.size = SIZE[path];
    e.res = [['Content-Type', img ? 'image/png' : HTML]];
    if (!img) e.res.push(['Content-Language', this.lang], ['Vary', 'Accept-Language']);
    e.res.push(['Content-Length', String(e.size)]);
    if (control !== 'no-store') {
      e.res.push(['ETag', etag, !!had]);
      this.cache.set(key, { etag, at: this.now, age: img ? HOUR : 0 });
    }
    e.res.push(['Cache-Control', control, img && !had]);
    return e;
  }
}
