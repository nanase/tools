/** ページのエントリポイント（client.ts）をそのまま読み込むテストで、画面の部品の代わりにする偽の要素 */
export interface Fake {
  // biome-ignore lint/suspicious/noExplicitAny: 偽物はどの型の要素の代わりにもなる
  [k: string]: any;
  (...a: unknown[]): Fake;
}

/**
 * 何を読んでも呼んでも通る偽の要素。書いた値は残り、読んでいない名前は同じ偽物を返す。
 * addEventListener で登録した処理は fire で呼ぶ
 */
export function fakeElement(): Fake {
  const kept = new Map<PropertyKey, unknown>();
  const on = new Map<string, (e: unknown) => void>();
  const self: Fake = new Proxy((() => {}) as unknown as Fake, {
    get(_, k) {
      if (k === 'addEventListener') return (type: string, f: (e: unknown) => void) => on.set(type, f);
      if (k === 'fire') return (type: string, e?: unknown) => on.get(type)?.(e);
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return [][Symbol.iterator].bind([]);
      if (k === 'then') return undefined;
      if (!kept.has(k)) kept.set(k, fakeElement());
      return kept.get(k);
    },
    set(_, k, v) {
      kept.set(k, v);
      return true;
    },
    apply: () => fakeElement(),
  });
  return self;
}
