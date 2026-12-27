import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DERIVE_KEEP, deriveExpr, fakeAudio, pageClock } from '../../scripts/behavior-page';

/** fakeAudio を差し込んだ偽の大域。時刻は now で進める */
function setup() {
  let t = 0;
  const log: string[] = [];
  const g = { performance: { now: () => t } } as unknown as typeof globalThis & {
    AudioContext: typeof AudioContext;
    AudioWorkletNode: typeof AudioWorkletNode;
  };
  fakeAudio(g, log);
  return {
    g,
    log,
    at(ms: number) {
      t = ms;
    },
  };
}

describe('fakeAudio', () => {
  it('ノードの生成・接続・AudioParam の予約を、AudioContext の時刻と番号で記録する', () => {
    const { g, log, at } = setup();
    const ac = new g.AudioContext({ sampleRate: 44100 });
    const gain = ac.createGain();
    gain.connect(ac.destination);
    at(1500);
    gain.gain.setTargetAtTime(0.5, ac.currentTime, 0.01);
    expect(ac.sampleRate).toBe(44100);
    expect(log).toEqual([
      '0.0000 #1 = AudioContext({"sampleRate":44100})',
      '0.0000 #2 = destination()',
      '0.0000 #3 = listener()',
      '0.0000 #4 = Gain()',
      '0.0000 #4.connect(#2)',
      '1.5000 #4.gain.setTargetAtTime(0.5, 1.5, 0.01)',
    ]);
  });

  it('止めている間は時刻が進まない', async () => {
    const { g, at } = setup();
    const ac = new g.AudioContext();
    at(1000);
    await ac.suspend();
    at(5000);
    expect(ac.currentTime).toBe(1);
    expect(ac.state).toBe('suspended');
    await ac.resume();
    at(5500);
    expect(ac.currentTime).toBe(1.5);
  });

  it('AudioWorkletNode への送信は、型付き配列を長さとハッシュに縮め、数値を 6 桁に丸める', async () => {
    const { g, log } = setup();
    const ac = new g.AudioContext();
    await ac.audioWorklet.addModule('http://127.0.0.1:1234/tools/_astro/worklet.js');
    const node = new g.AudioWorkletNode(ac, 'model', { numberOfInputs: 0 });
    node.port.postMessage({ type: 'on', at: 1 / 3, d: new Float32Array([1, 2]) });
    node.parameters.get('vol')?.setValueAtTime(2, 0);
    expect(log.slice(3)).toEqual([
      '0.0000 addModule("/tools/_astro/worklet.js")',
      '0.0000 #4 = AudioWorkletNode("model", {"numberOfInputs":0})',
      '0.0000 #4.port.postMessage({"type":"on","at":0.333333,"d":"Float32Array(2) b82facd8"})',
      '0.0000 #4.parameters.vol.setValueAtTime(2, 0)',
    ]);
  });

  it('知らない create* もノードを返し、代入した値と波形の指定を記録する', () => {
    const { g, log } = setup();
    const ac = new g.AudioContext();
    const osc = ac.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 220;
    osc.setPeriodicWave(ac.createPeriodicWave(new Float32Array(2), new Float32Array([0, 1])));
    osc.start(0);
    expect(log.slice(3)).toEqual([
      '0.0000 #4 = Oscillator()',
      '0.0000 #4.type = "square"',
      '0.0000 #4.frequency.value = 220',
      '0.0000 createPeriodicWave("Float32Array(2) 9be17165", "Float32Array(2) 8ba42548")',
      '0.0000 #4.setPeriodicWave({})',
      '0.0000 #4.start(0)',
    ]);
  });
});

/** pageClock を差し込んだ偽の window。本物の setTimeout(0) のタスクは run で 1 つずつ流す */
function clockSetup() {
  const tasks: (() => void)[] = [];
  const w = { setTimeout: (f: () => void) => tasks.push(f) } as unknown as Window &
    typeof globalThis & { __behaviorUntil(ms: number): void; __behaviorIdle(): boolean };
  const clock = pageClock(w);
  return {
    w,
    clock,
    /** タスクが尽きるまで流し、流した数を返す */
    run(limit = 10000) {
      let n = 0;
      for (; tasks.length; n++) {
        if (n >= limit) throw new Error('タスクが尽きません');
        (tasks.shift() as () => void)();
      }
      return n;
    },
  };
}

describe('pageClock', () => {
  it('期限の早い順（同じなら先に仕掛けた順）に呼び、呼ぶ前に時計をその期限へ進め、渡した時刻で止まる', () => {
    const { w, clock, run } = clockSetup();
    const seen: string[] = [];
    w.setTimeout(() => seen.push(`b@${clock()}`), 20);
    w.setTimeout(() => seen.push(`a@${clock()}`), 10);
    w.setTimeout(() => seen.push(`c@${clock()}`), 20);
    w.setTimeout(() => seen.push(`d@${clock()}`), 60);
    run();
    expect(seen).toEqual([]);
    w.__behaviorUntil(50);
    run();
    expect(seen).toEqual(['a@10', 'b@20', 'c@20']);
    expect(clock()).toBe(50);
    expect(w.__behaviorIdle()).toBe(true);
    w.__behaviorUntil(100);
    run();
    expect(seen.at(-1)).toBe('d@60');
  });

  it('呼んだ中での取り消し・自分を消す setInterval・文字列のコールバックを扱う', () => {
    const { w, run } = clockSetup();
    const seen: number[] = [];
    const later = w.setTimeout(() => seen.push(2), 20);
    w.setTimeout(() => {
      seen.push(1);
      w.clearTimeout(later);
    }, 10);
    const iv = w.setInterval(() => {
      seen.push(3);
      w.clearInterval(iv);
    }, 15);
    const g = globalThis as { __pageClockTest?: number };
    w.setTimeout('globalThis.__pageClockTest = 4', 5);
    w.__behaviorUntil(100);
    run();
    expect(seen).toEqual([1, 3]);
    expect(g.__pageClockTest).toBe(4);
    delete g.__pageClockTest;
  });

  it('0 ms のタイマーを掛け続けても、入れ子が 5 段を超えたら 4 ms ずつ進み、渡した時刻で止まる', () => {
    const { w, clock, run } = clockSetup();
    const at: number[] = [];
    const again = () => {
      at.push(clock());
      w.setTimeout(again, 0);
    };
    w.setTimeout(again, 0);
    w.__behaviorUntil(20);
    run();
    expect(at.slice(0, 7)).toEqual([0, 0, 0, 0, 0, 4, 8]);
    expect(clock()).toBe(20);
    expect(w.__behaviorIdle()).toBe(true);
  });
});

/**
 * 選択肢の群（id）ごとにボタンを並べた偽の DOM で deriveExpr の式を評価し、押されたボタンの群を返す。
 * 群の 1 つ目のボタンを押している状態から始める
 */
function clickedGroups(page: string, ids: string[], dir: 1 | -1, times: number): string[] {
  const clicked: string[] = [];
  const buttons = ids.flatMap((id) => {
    const group = { id, hasAttribute: () => false };
    const bs = [0, 1, 2].map((i) => ({
      disabled: false,
      parentElement: { closest: () => group },
      pressed: i === 0,
      getAttribute(name: string) {
        return name === 'aria-pressed' ? String(this.pressed) : null;
      },
      click() {
        clicked.push(id);
        for (const b of bs) b.pressed = b === this;
      },
    }));
    return bs;
  });
  const main = { querySelectorAll: (sel: string) => (sel === 'button[data-v]' ? buttons : []) };
  const g = {
    document: { querySelector: () => main, body: main },
    dispatchEvent: () => true,
    Event: class {},
    KeyboardEvent: class {},
    localStorage: { getItem: () => '{}' },
  };
  const names = Object.keys(g);
  new Function(...names, `return ${deriveExpr(page, 'k', dir, times)}`)(...Object.values(g));
  return clicked;
}

describe('deriveExpr', () => {
  it('impact では計算の細かさ（p-q）を動かさず、ほかの群は動かす', () => {
    expect(clickedGroups('impact', ['p-q', 'p-body'], -1, 1)).toEqual(['p-body']);
    expect(clickedGroups('impact', ['p-q', 'p-body'], 1, 2)).toEqual(['p-body', 'p-body']);
  });

  it('DERIVE_KEEP に挙げていないページでは、同じ id の群も動かす', () => {
    expect(clickedGroups('index', ['p-q'], -1, 1)).toEqual(['p-q']);
  });

  it('DERIVE_KEEP の id は、そのページの選択肢の行（ChoiceRow の k）にある', () => {
    for (const [page, ids] of Object.entries(DERIVE_KEEP)) {
      const astro = readFileSync(new URL(`../../src/pages/${page}.astro`, import.meta.url), 'utf8');
      for (const id of ids)
        expect(astro, `${page} の ${id}`).toMatch(new RegExp(`<ChoiceRow\\b[^>]*\\bk="${id.replace(/^p-/, '')}"`));
    }
  });
});
