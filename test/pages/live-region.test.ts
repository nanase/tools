import { readdirSync, readFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import postcss, { type Rule } from 'postcss';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, ORIGIN } from '../../src/data/redirects';

/* メッセージ（aria-live の要素）が読み上げの対象から外れず、閉じたパネルでも出ること。全ページを描いて CSS と突き合わせる */
const PAGES = import.meta.glob<{ default: AstroComponentFactory }>('../../src/pages/**/*.astro');

interface El {
  page: string;
  tag: string;
  id: string;
  classes: string[];
  live: boolean;
  parent: El | null;
  fold: boolean;
}
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const TAG = /<(\/?)([a-zA-Z][^\s/>]*)((?:\s+[^\s=/>]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;

function parse(page: string, html: string): El[] {
  const out: El[] = [];
  const stack: El[] = [];
  for (const [, close, tag, attrs, self] of html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '').matchAll(TAG)) {
    if (close) {
      const i = stack.findLastIndex((e) => e.tag === tag);
      if (i >= 0) stack.length = i;
      continue;
    }
    const attr = (n: string) => attrs.match(new RegExp(`\\s${n}="([^"]*)"`))?.[1];
    const el: El = {
      page,
      tag,
      id: attr('id') ?? '',
      classes: attr('class')?.split(/\s+/).filter(Boolean) ?? [],
      live: ['polite', 'assertive'].includes(attr('aria-live') ?? ''),
      parent: stack.at(-1) ?? null,
      fold: tag === 'section' && attr('data-fold') !== undefined,
    };
    out.push(el);
    if (!self && !VOID.has(tag)) stack.push(el);
  }
  return out;
}

const els: El[] = [];
beforeAll(async () => {
  const container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
  for (const [path, load] of Object.entries(PAGES))
    els.push(...parse(path.replace('../../src/pages/', ''), await container.renderToString((await load()).default)));
});

const SRC = new URL('../../src/', import.meta.url);
const rules: { file: string; rule: Rule }[] = [];
for (const file of readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css')))
  postcss.parse(readFileSync(new URL(file.replaceAll('\\', '/'), SRC), 'utf8')).walkRules((rule) => {
    rules.push({ file, rule });
  });
const declares = (r: Rule, prop: string, value: string) =>
  r.nodes.some((n) => n.type === 'decl' && n.prop === prop && n.value === value);

/** el か祖先に、compound の id とクラスをすべて持つ要素があるか（タグ名と状態は見ない） */
function within(el: El, compound: string): boolean {
  const want = [...compound.matchAll(/([.#])([\w-]+)/g)];
  for (let p = el.parent; p; p = p.parent)
    if (want.every(([, kind, name]) => (kind === '#' ? p.id === name : p.classes.includes(name)))) return true;
  return false;
}

/** 空の間か、いつでも el を display:none（や visibility:hidden）にするセレクタか。祖先の状態で隠すもの（閉じたパネル・使わない行）は数えない */
function hidesEmpty(selector: string, el: El): boolean {
  const parts = selector
    .replace(/:has\([^)]*\)/g, ':has')
    .split(/\s*[>+~]\s*|\s+/)
    .filter(Boolean);
  let subject = parts.at(-1) ?? '';
  const empty = subject.includes(':empty');
  if (!empty && parts.length > 1) return false;
  const not = [...subject.matchAll(/:not\(\.([\w-]+)\)/g)].map((m) => m[1]);
  subject = subject.replace(/:not\(\.[\w-]+\)|:empty/g, '');
  if (/[:[]/.test(subject)) return false;
  const tag = subject.match(/^[a-zA-Z][\w-]*/)?.[0];
  const id = subject.match(/#([\w-]+)/)?.[1];
  const classes = [...subject.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  if (!id && !classes.length && parts.length > 1) return false;
  return (
    (!tag || tag === el.tag) &&
    (!id || id === el.id) &&
    classes.every((c) => el.classes.includes(c)) &&
    !not.some((c) => el.classes.includes(c)) &&
    parts.slice(0, -1).every((a) => within(el, a))
  );
}

describe('メッセージの読み上げ', () => {
  it('aria-live の要素を、空の間も display:none や visibility:hidden にしない', () => {
    const live = els.filter((e) => e.live);
    expect(live.length).toBeGreaterThan(100);
    const bad = new Set<string>();
    for (const { file, rule } of rules) {
      if (!declares(rule, 'display', 'none') && !declares(rule, 'visibility', 'hidden')) continue;
      for (const s of rule.selectors)
        for (const e of live) if (hidesEmpty(s, e)) bad.add(`${file}: ${s} → ${e.id || e.classes.join('.') || e.tag}`);
    }
    expect([...bad]).toEqual([]);
  });
});

describe('閉じたパネルの音と入力のメッセージ', () => {
  /** 開閉できるパネル（section.pnl）の中のメッセージ。details のパネルは、開いている間だけ中の計算をする */
  const notes = () =>
    els.filter((e) => {
      if (!e.classes.some((c) => c === 'snd-msg' || c === 'in-msg')) return false;
      for (let p = e.parent; p; p = p.parent) if (p.fold) return true;
      return false;
    });

  it('メッセージはパネルの直下に置く（深いと、途中の要素ごと隠れる）', () => {
    expect(notes().length).toBeGreaterThan(20);
    const deep = notes()
      .filter((e) => !e.parent?.fold)
      .map((e) => `${e.page}: ${e.id}`);
    expect(deep).toEqual([]);
  });

  it('閉じたパネルの内容を隠す規則は、メッセージを除く', () => {
    const hide = rules.filter(
      ({ rule }) => rule.selector.startsWith('.pnl.shut>') && declares(rule, 'display', 'none'),
    );
    expect(hide.map(({ rule }) => rule.selector)).toEqual(['.pnl.shut>:not(.ph,.snd-msg,.in-msg)']);
  });
});
