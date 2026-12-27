/** 問い合わせ 1 回の動きの並びと、図の中の説明・結果の文 */
import {
  AGO,
  type Ask,
  type Home,
  homeName,
  type Ks,
  ksName,
  level,
  MOVED,
  MOVER,
  type Rec,
  type Scene,
  type Srv,
  srvName,
  type World,
} from './core';

/** 図の中のサイト。www は引っ越すサイト、neo はその引っ越し先 */
export type Site = 'www' | 'neo' | 'blog' | 'net' | 'org';
export type Place = Srv | Ks | 'home' | Site;
/** q 問い合わせ、ref 次に聞くサーバの案内、ok アドレスの答え、old 引っ越し前のアドレス、ng 名前がない・応答がない、web サイトへの接続 */
export type Tone = 'q' | 'ref' | 'ok' | 'old' | 'ng' | 'web';
export interface Move {
  /** 始まりと終わり [s] */
  t0: number;
  t1: number;
  from: Place;
  to: Place;
  tone: Tone;
  /** 封筒の上に出す文字。空なら出さない */
  label: string;
  say: string;
  /** 着いたときにキャッシュに書く答え */
  put?: { at: Ks | Home; rec: Rec };
  /** その場で待つだけで、封筒は動かない */
  stay?: boolean;
}

export const toneOf = (w: World, r: Rec): Tone =>
  r.kind === 'ns' ? 'ref' : r.kind === 'no' ? 'ng' : w.stale(r) ? 'old' : 'ok';
const SITE_OF: Readonly<Record<string, Site>> = {
  [MOVER]: 'www',
  'blog.example.com': 'blog',
  'www.example.net': 'net',
  'www.example.org': 'org',
};
export const siteOf = (r: Rec): Site => (r.val === MOVED ? 'neo' : SITE_OF[r.key]);

/** 残り時間。1 分を超えたら分に切り上げる */
export function left(s: number): string {
  if (s <= 60) return `あと ${Math.ceil(s)} 秒`;
  const m = Math.ceil(s / 60),
    h = Math.floor(m / 60);
  return `あと${h ? ` ${h} 時間` : ''}${m % 60 ? ` ${m % 60} 分` : ''}`;
}

/** サーバの答えの、封筒に出す文字と説明 */
function answer(from: Srv, r: Rec): [label: string, say: string] {
  if (r.kind === 'ns')
    return [`${r.key} のサーバはこちら`, `${srvName(from)}が ${srvName(r.key as Srv)}のアドレスを教えます。`];
  return r.kind === 'a'
    ? [r.val, `${srvName(from)}がアドレスを回答します。`]
    : ['その名前はありません', `${srvName(from)}が「その名前はない」と回答します。`];
}
/** i 番目に聞くサーバへの問い合わせの説明 */
function asking(to: Srv, i: number): string {
  if (i) return `教わった${/^[a-z]/.test(srvName(to)) ? ' ' : ''}${srvName(to)}に問い合わせます。`;
  return level(to)
    ? `${srvName(to)}のアドレスはキャッシュにあるので、直接問い合わせます。`
    : 'どのサーバに問い合わせればよいか分からないので、ルートサーバから始めます。';
}

/** 問い合わせからサイトへ着くまでの動き */
export function plan(w: World, a: Ask): { moves: Move[]; end: number } {
  const moves: Move[] = [],
    h = homeName(a.home),
    q = `${a.name} は？`,
    { ks, rec, by } = a;
  let at = 0.15;
  const add = (d: number, m: Omit<Move, 't0' | 't1'>): void => {
    moves.push({ t0: at, t1: at + d, ...m });
    at += d;
  };
  const wait = (p: Place, d: number, say: string): void =>
    add(d, { from: p, to: p, tone: 'ng', label: '', say, stay: true });

  if (by !== 'home')
    add(0.75, { from: 'home', to: ks, tone: 'q', label: q, say: `${h} がキャッシュサーバに問い合わせます。` });
  if (a.ksLost) wait(ks, 1.6, 'キャッシュサーバから応答がありません。');
  a.steps.forEach((s, i) => {
    add(0.9, { from: ks, to: s.to, tone: 'q', label: q, say: asking(s.to, i) });
    if (!s.rec) {
      wait(s.to, 1.6, `${srvName(s.to)}から応答がありません。`);
      return;
    }
    const [label, say] = answer(s.to, s.rec);
    add(0.9, { from: s.to, to: ks, tone: toneOf(w, s.rec), label, say, put: { at: ks, rec: s.rec } });
  });
  if (by !== 'home' && !a.ksLost)
    add(
      0.75,
      rec
        ? {
            from: ks,
            to: 'home',
            tone: toneOf(w, rec),
            label: rec.val,
            say: by === 'ks' ? 'キャッシュにあるアドレスをそのまま返します。' : `調べた結果を ${h} に返します。`,
            put: { at: a.home, rec },
          }
        : {
            from: ks,
            to: 'home',
            tone: 'ng',
            label: '調べられませんでした',
            say: `調べられなかったことを ${h} に伝えます。`,
          },
    );
  if (rec?.kind === 'a') {
    const old = w.stale(rec),
      mine = `${by === 'home' ? `${h} ` : 'キャッシュサーバ'}のキャッシュ`;
    add(1.1, {
      from: 'home',
      to: siteOf(rec),
      tone: old ? 'old' : 'web',
      label: rec.val,
      say: old
        ? `${mine}が古いので、引っ越し前のサイトへ接続します。`
        : by === 'home'
          ? `${mine}にあるアドレスへ接続します。`
          : 'サイトへ接続します。',
    });
  } else if (by === 'home') wait('home', 1, `${h} のキャッシュに「その名前はない」という回答が残っています。`);
  return { moves, end: at + 0.35 };
}

/** 結果の一覧に出す行き先 */
export function outcome(w: World, a: Ask): [text: string, tone: Tone] {
  if (!a.rec) return ['開けなかった', 'ng'];
  if (a.rec.kind === 'no') return ['存在しない名前', 'ng'];
  if (w.stale(a.rec)) return ['引っ越し前のサイト', 'old'];
  return [a.rec.val === MOVED ? '引っ越し先のサイト' : '開けた', 'ok'];
}
/** 結果の一覧に出す、回答の見つかった所 */
export const foundAt = (a: Ask): string =>
  a.by === 'home'
    ? '家のキャッシュ'
    : a.ksLost
      ? 'キャッシュサーバの応答なし'
      : a.by === 'ks'
        ? 'キャッシュサーバのキャッシュ'
        : `${a.steps.length} か所に問い合わせ`;

/** 終わった後の説明 */
export function ending(w: World, a: Ask): string {
  const h = homeName(a.home),
    k = ksName(a.ks),
    n = a.steps.length;
  if (a.rec && w.stale(a.rec))
    return `${a.by === 'home' ? h : k} のキャッシュに古いアドレスが残っていたので、引っ越し前のサイトにつながりました。`;
  if (a.by === 'home') return `${h} のキャッシュにあったので、問い合わせずに済みました。`;
  if (a.ksLost) return `キャッシュサーバから応答がなく、${h} では開けませんでした。`;
  if (a.by === 'ks') return `${k} のキャッシュにあったので、ほかのサーバには問い合わせませんでした。`;
  if (a.rec)
    return `${k} が ${n} か所に問い合わせた結果、${a.rec.kind === 'no' ? 'その名前はないと分かりました。' : 'アドレスが分かりました。'}`;
  return `${srvName(a.steps[n - 1].to)}から応答がなく、アドレスが分かりませんでした。`;
}

interface Todo {
  h: Home;
  n: string;
  /** 済んだと見なす、回答の取得元 */
  by: readonly Ask['by'][];
  text: string;
}
/** 答えが見つかった */
const FOUND: readonly Ask['by'][] = ['home', 'ks', 'srv'];
/** 次に試すことと、すべて済んだ後の文。場面の前提どおりに開けた・開けなかったときだけ、済んだことにする。{T} は有効期間 */
export const TRY: Readonly<Record<Scene, { todo: readonly Todo[]; end: string }>> = {
  normal: {
    todo: [
      { h: 1, n: 'www.example.com', by: FOUND, text: '家 2 から www.example.com を開く' },
      { h: 0, n: 'blog.example.com', by: FOUND, text: '家 1 から blog.example.com を開く' },
    ],
    end: 'キャッシュが増えるほど、問い合わせる回数が減ります。',
  },
  move: {
    todo: [
      { h: 2, n: 'www.example.com', by: FOUND, text: '家 3 から www.example.com を開く' },
      {
        h: 0,
        n: 'www.example.com',
        by: ['ks'],
        text: '家 1 のキャッシュから www.example.com を削除してもう一度開く',
      },
      { h: 0, n: 'www.example.com', by: ['srv'], text: '時間を {T}進めて家 1 から www.example.com を開く' },
    ],
    end: '有効期間が過ぎると改めて問い合わせるので、新しいアドレスに切り替わります。',
  },
  auth: {
    todo: [
      { h: 2, n: 'www.example.com', by: ['fail'], text: '家 3 から www.example.com を開く' },
      { h: 0, n: 'www.example.com', by: ['fail'], text: '時間を {T}進めて家 1 から www.example.com を開く' },
    ],
    end: '有効期間が過ぎると停止中の権威サーバに問い合わせることになり、開けなくなります。',
  },
  tld: {
    todo: [
      { h: 2, n: 'www.example.com', by: ['fail'], text: '家 3 から www.example.com を開く' },
      { h: 0, n: 'blog.example.com', by: FOUND, text: '家 1 から blog.example.com を開く' },
    ],
    end: 'example.com の権威サーバのアドレスがキャッシュにあれば、com のサーバが止まっていても開けます。',
  },
  root: {
    todo: [
      { h: 0, n: 'blog.example.com', by: FOUND, text: '家 1 から blog.example.com を開く' },
      { h: 0, n: 'www.example.org', by: ['fail'], text: '家 1 から www.example.org を開く' },
    ],
    end: 'org のサーバのアドレスはキャッシュにないので、www.example.org は開けません。',
  },
  ks: {
    todo: [
      { h: 0, n: 'blog.example.com', by: ['fail'], text: '家 1 から blog.example.com を開く' },
      { h: 2, n: 'www.example.com', by: FOUND, text: '家 3 から www.example.com を開く' },
    ],
    end: '影響を受けるのは停止したキャッシュサーバを使う家だけです。',
  },
};
/** 場面ごとの試すことの進み具合。後のものを先に済ませたら、それより前も済んだことにする */
export class Todos {
  private n = 0;
  constructor(private scene: Scene = 'normal') {}
  reset(scene: Scene): void {
    this.scene = scene;
    this.n = 0;
  }
  did(a: Ask): void {
    TRY[this.scene].todo.forEach((x, i) => {
      if (i >= this.n && x.h === a.home && x.n === a.name && x.by.includes(a.by)) this.n = i + 1;
    });
  }
  /** lead は場面の初めだけに出す前置き、next は次に試すこと。すべて済んだら end だけを返す */
  text(ttl: number): { lead?: string; next?: string; end?: string } {
    const s = TRY[this.scene];
    if (this.n >= s.todo.length) return { end: s.end };
    return {
      lead:
        this.scene !== 'normal' && !this.n
          ? `家 1 は ${AGO[ttl][1]}前に www.example.com を開いたので、キャッシュが残っています。`
          : undefined,
      next: s.todo[this.n].text.replace('{T}', ttl === 300 ? '5 分' : ttl === 3600 ? '1 時間' : '1 日'),
    };
  }
}
