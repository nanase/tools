import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * 図が画面を出てすぐ戻ると、IntersectionObserver のコールバックに「見えない・見える」の 2 件がまとめて届くことがある。
 * 先頭の 1 件や some・every で決めると、図が見えているのに止まったままになる。今の状態は最後の 1 件で決める。
 * 複数の要素を見るときは、for で順に当てはめて、要素ごとに最後の 1 件を残す
 */
const SRC = new URL('../../src/', import.meta.url);
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|astro)$/.test(f));

/** new IntersectionObserver( … ) の括弧の中身 */
function observers(source: string): string[] {
  return [...source.matchAll(/new IntersectionObserver\(/g)].map((m) => {
    const from = m.index + m[0].length;
    let to = from;
    for (let depth = 1; depth && to < source.length; to++) {
      if (source[to] === '(') depth++;
      else if (source[to] === ')') depth--;
    }
    return source.slice(from, to - 1);
  });
}

/** 古い通知で決める書き方: 先頭を取り出す（引数・const・[0]・at(0)・shift）、どれか・すべてで決める（some・every・find・filter） */
const readsOld = (args: string): boolean => {
  const name = args.match(/^\s*(?:async\s*)?\(?\s*(\[|\w+)/)?.[1];
  if (!name) return false;
  if (name === '[') return true;
  const picks = `\\b${name}(?:\\?\\.)?(?:\\[0\\]|\\.?(?:at\\(0\\)|(?:shift|some|every|find|findIndex|filter)\\())`;
  return new RegExp(`${picks}|\\[\\s*\\w+[^\\]]*\\]\\s*=\\s*${name}\\b`).test(args);
};

describe('IntersectionObserver の通知の読み方', () => {
  it('古い通知で決める書き方を見分ける', () => {
    const old = [
      '([e]) => { v = e.isIntersecting; }',
      '(es) => { v = es[0].isIntersecting; }',
      '(es) => { v = es.at(0)?.isIntersecting; }',
      '(es) => { v = es?.[0].isIntersecting; }',
      '(es) => { const [e] = es; v = e.isIntersecting; }',
      '(es) => { v = es.filter((x) => x.isIntersecting).length > 0; }',
      'es => { v = es.some((x) => x.isIntersecting); }',
      '\n  (es) => {\n    v = es.every((x) => x.isIntersecting);\n  },\n  { rootMargin: "9px" },\n',
    ];
    const latest = [
      '(es) => { v = es[es.length - 1].isIntersecting; }',
      '(es) => { v = es.at(-1)?.isIntersecting; }',
      '(es) => { for (const e of es) set(e.target, e.isIntersecting); }',
      '() => { place(); }',
    ];
    expect(observers(old.map((a) => `new IntersectionObserver(${a}).observe(el);`).join('\n'))).toEqual(old);
    expect(old.map(readsOld)).toEqual(old.map(() => true));
    expect(latest.map(readsOld)).toEqual(latest.map(() => false));
  });

  it('src のどこも、最後の通知で決める', () => {
    const found = files.map((f) => ({ f, args: observers(readFileSync(new URL(f, SRC), 'utf8')) }));
    expect(found.flatMap((x) => x.args).length).toBeGreaterThan(0);
    expect(found.filter((x) => x.args.some(readsOld)).map((x) => x.f)).toEqual([]);
  });
});
