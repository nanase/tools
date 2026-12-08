import { afterEach, describe, expect, it, vi } from 'vitest';
import { cssVars, onThemeChange } from '../../src/lib/ui/theme';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('onThemeChange', () => {
  /** 監視の登録先の代わり。呼び出し側は mutate と change で変化を起こす */
  function watching() {
    const root = {},
      w = {
        root,
        query: '',
        observed: [] as unknown[],
        mutate: (..._args: unknown[]) => {},
        change: (..._args: unknown[]) => {},
      };
    vi.stubGlobal('document', { documentElement: root });
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(cb: (...args: unknown[]) => void) {
          w.mutate = cb;
        }
        observe(...args: unknown[]) {
          w.observed = args;
        }
      },
    );
    vi.stubGlobal('matchMedia', (query: string) => {
      w.query = query;
      return {
        addEventListener: (type: string, cb: (...args: unknown[]) => void) => {
          if (type === 'change') w.change = cb;
        },
      };
    });
    return w;
  }

  it('ルート要素の data-theme と端末の配色を監視する', () => {
    const w = watching();
    onThemeChange(() => {});
    expect(w.observed).toEqual([w.root, { attributes: true, attributeFilter: ['data-theme'] }]);
    expect(w.query).toBe('(prefers-color-scheme: dark)');
  });

  it('登録した時点では呼ばず、変化 1 回につき引数なしで 1 回呼ぶ', () => {
    const w = watching(),
      fn = vi.fn();
    onThemeChange(fn);
    expect(fn).not.toHaveBeenCalled();
    w.mutate([], {});
    w.change({ matches: true });
    expect(fn.mock.calls).toEqual([[], []]);
  });
});

describe('cssVars', () => {
  function styled(values: Record<string, string>) {
    const root = {},
      computed = vi.fn(() => ({ getPropertyValue: (name: string) => values[name] ?? '' }));
    vi.stubGlobal('document', { documentElement: root });
    vi.stubGlobal('getComputedStyle', computed);
    return { root, computed };
  }

  it('省くとルート要素を、渡すとその要素を読む', () => {
    const { root, computed } = styled({});
    cssVars();
    const el = {} as Element;
    cssVars(el);
    expect(computed.mock.calls).toEqual([[root], [el]]);
  });

  it('前後の空白を除き、空なら代わりの値を返す', () => {
    styled({ '--ink': ' #123456 ', '--blank': '  ' });
    const v = cssVars();
    expect(v('--ink')).toBe('#123456');
    expect(v('--ink', '#000')).toBe('#123456');
    expect(v('--blank')).toBe('');
    expect(v('--blank', '#000')).toBe('#000');
    expect(v('--none', '#000')).toBe('#000');
  });

  it('返した関数は呼んだ時点の値を読む', () => {
    const values = { '--ink': 'black' };
    const { computed } = styled(values);
    const v = cssVars();
    values['--ink'] = 'white';
    expect(v('--ink')).toBe('white');
    expect(computed).toHaveBeenCalledTimes(1);
  });
});
