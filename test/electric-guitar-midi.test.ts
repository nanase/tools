/**
 * エレキギターのページの打鍵・離鍵・消音が、音の準備の間も順のとおりに効くことと、ダンパーペダルで鳴らし続けた弦を消音すること。ページの入口（client.ts）を
 * そのまま読み込み、画面の部品・音・MIDI の枠だけを偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MidiSink } from '../src/lib/music/midi';

const fake = vi.hoisted(() => ({
  sink: null as unknown as MidiSink,
  /** MIDI の枠が止まったときの後始末 */
  stopped: (() => undefined) as () => void,
  /** 音の経路ができたか。できる前の指示は捨てられる */
  built: false,
  waiting: [] as (() => void)[],
  /** ワークレットへ届いた打弦と消音 */
  posted: [] as string[],
  /** 指板で押した所の弦（消音の所） */
  muteAt: 0,
}));

vi.mock('../src/lib/ui/dom', async () => (await import('./helpers/fake-page')).fakeDom());
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/theme', () => ({ onThemeChange: () => undefined }));
vi.mock('../src/lib/music/auto-pause', () => ({ autoPause: () => undefined }));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value = '';
    set(): void {}
    choose(): void {}
  },
}));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    set(): void {}
    setOff(): void {}
  },
}));
vi.mock('../src/lib/music/transport', () => ({
  evenLine: () => ({}),
  Transport: class {
    setLine(): void {}
  },
}));
vi.mock('../src/tools/electric-guitar/view', () => ({
  layout: () => ({ slots: [] }),
  rigSvg: () => '',
  readColors: () => undefined,
  drawChar: () => undefined,
  fretHit: () => ({ si: fake.muteAt, fr: 0, mute: true }),
}));
vi.mock('../src/lib/music/midi', async (original) => ({
  ...(await original<typeof import('../src/lib/music/midi')>()),
  MidiBox: class {
    constructor(sink: MidiSink, opt: { stopped?: () => void }) {
      fake.sink = sink;
      fake.stopped = opt.stopped ?? (() => undefined);
    }
    show(): void {}
  },
}));
vi.mock('../src/tools/electric-guitar/audio', () => ({
  EgAudio: class {
    get live(): boolean {
      return fake.built;
    }
    ready(): Promise<boolean> {
      if (fake.built) return Promise.resolve(true);
      return new Promise((ok) => fake.waiting.push(() => ok(true)));
    }
    post(m: { t: string; si: number }): void {
      if (fake.built && (m.t === 'pluck' || m.t === 'mute')) fake.posted.push(`${m.t} ${m.si}`);
    }
    vol(): void {}
  },
}));

async function openPage() {
  fake.built = false;
  fake.waiting = [];
  fake.posted = [];
  vi.stubGlobal('document', { addEventListener: () => undefined, createElement: () => ({}) });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.resetModules();
  await import('../src/tools/electric-guitar/client');
  return fake.sink;
}

/** 待っている処理を進める */
const settle = () => new Promise((ok) => setTimeout(ok));

/** 音の準備を終える */
async function prepare(): Promise<void> {
  fake.built = true;
  for (const f of fake.waiting.splice(0)) f();
  await settle();
}

/* E4 は 1 弦の開放、B3 は 2 弦の開放に当たる */
const E4 = 64,
  B3 = 59;
const pedal = (m: MidiSink, down: boolean) => m.cc?.(64, down ? 127 : 0, 1);

afterEach(() => vi.unstubAllGlobals());

/** ページの要素を押す（偽の要素は、登録した処理を fire で呼ぶ） */
async function press(sel: string, type: string, e?: unknown): Promise<void> {
  const { $ } = (await import('../src/lib/ui/dom')) as unknown as {
    $: (s: string) => { fire: (type: string, e?: unknown) => void };
  };
  $(sel).fire(type, e);
}

describe('音の準備の間の打鍵・離鍵・消音', () => {
  it('離した音は鳴らさず、押したままの音は鳴らす', async () => {
    const m = await openPage();
    m.on(E4, 100, 1);
    m.on(B3, 100, 1);
    m.off(E4, 1);
    await prepare();
    expect(fake.posted).toEqual(['pluck 1']);
  });

  it('離して押し直した音は、1 回だけ鳴らす', async () => {
    const m = await openPage();
    m.on(E4, 100, 1);
    m.off(E4, 1);
    m.on(E4, 100, 1);
    await prepare();
    expect(fake.posted).toEqual(['pluck 0']);
  });

  it('ダンパーペダルを踏んでいる間に離した音は鳴らす', async () => {
    const m = await openPage();
    pedal(m, true);
    m.on(E4, 100, 1);
    m.off(E4, 1);
    await prepare();
    expect(fake.posted).toEqual(['pluck 0']);
  });

  it('離したあとにペダルも離した音は鳴らさない', async () => {
    const m = await openPage();
    pedal(m, true);
    m.on(E4, 100, 1);
    m.off(E4, 1);
    pedal(m, false);
    await prepare();
    expect(fake.posted).toEqual([]);
  });

  it('消音を押したら、待っていた音はどの弦も鳴らさない', async () => {
    const m = await openPage();
    m.on(E4, 100, 1);
    m.on(B3, 100, 1);
    await press('#muteBtn', 'click');
    await prepare();
    expect(fake.posted).toEqual([]);
  });

  it('指板の消音の所を押したら、その弦の待っていた音は鳴らさない', async () => {
    const m = await openPage();
    m.on(E4, 100, 1);
    m.on(B3, 100, 1);
    fake.muteAt = 0;
    await press('#fret', 'pointerdown', { clientX: 0, clientY: 0 });
    await prepare();
    expect(fake.posted).toEqual(['pluck 1']);
  });

  it('消音の後に押した音は鳴らす', async () => {
    const m = await openPage();
    await press('#muteBtn', 'click');
    m.on(E4, 100, 1);
    await prepare();
    expect(fake.posted).toEqual(['pluck 0']);
  });

  it('準備ができたあとは、押してすぐ離しても、鳴らしてから消音する', async () => {
    const m = await openPage();
    await prepare();
    m.on(E4, 100, 1);
    m.off(E4, 1);
    expect(fake.posted).toEqual(['pluck 0', 'mute 0']);
  });

  it('待っていた音は、同じ弦を後から弾いたら鳴らさない', async () => {
    const m = await openPage();
    /* E2 と F2 は 6 弦でしか出せない */
    m.on(40, 100, 1);
    /* 音の経路はできたが、先の打鍵はまだ準備を待っている */
    fake.built = true;
    m.on(41, 100, 1);
    await prepare();
    expect(fake.posted).toEqual(['pluck 5']);
  });
});

describe('ダンパーペダルと弦の消音', () => {
  /** ワークレットへ届いた打弦（pluck）か消音（mute）の弦 */
  const stringsOf = (t: 'pluck' | 'mute') =>
    new Set(fake.posted.filter((p) => p.startsWith(`${t} `)).map((p) => p.slice(t.length + 1)));
  /** 音の準備のできたページを開く */
  async function readyPage() {
    const m = await openPage();
    await prepare();
    fake.posted = [];
    return m;
  }

  it('ペダルを踏んで離した音は、ペダルを離すと消音する', async () => {
    const m = await readyPage();
    pedal(m, true);
    m.on(E4, 100, 1);
    m.off(E4, 1);
    expect(fake.posted).toEqual(['pluck 0']);
    pedal(m, false);
    expect(fake.posted).toEqual(['pluck 0', 'mute 0']);
  });

  it('ペダルを踏んだまま MIDI を止めたら、離した音を消音する', async () => {
    const m = await readyPage();
    pedal(m, true);
    m.on(E4, 100, 1);
    m.on(B3, 100, 1);
    m.off(E4, 1);
    /* 止めると、押している鍵を離してから後始末をする */
    m.off(B3, 1);
    fake.stopped();
    expect(fake.posted.slice(2).sort()).toEqual(['mute 0', 'mute 1']);
  });

  it('止めたあとはペダルを踏んでいない状態に戻り、離した音はすぐ消音する', async () => {
    const m = await readyPage();
    pedal(m, true);
    m.on(E4, 100, 1);
    m.off(E4, 1);
    fake.stopped();
    fake.posted = [];
    m.on(E4, 100, 1);
    m.off(E4, 1);
    expect(fake.posted).toEqual(['pluck 0', 'mute 0']);
  });

  it('ペダルを踏んだまま同じ音を弾き直しても、鳴らした弦はペダルを離すとすべて消音する', async () => {
    const m = await readyPage();
    pedal(m, true);
    m.on(E4, 100, 1);
    m.off(E4, 1);
    m.on(E4, 100, 1);
    m.off(E4, 1);
    const plucked = stringsOf('pluck');
    pedal(m, false);
    const muted = stringsOf('mute');
    expect(muted).toEqual(plucked);
  });

  it('押したまま同じ音をもう一度押しても、前の弦を鳴らしたままにしない', async () => {
    const m = await readyPage();
    m.on(E4, 100, 1);
    m.on(E4, 100, 1);
    const plucked = stringsOf('pluck');
    m.off(E4, 1);
    const muted = stringsOf('mute');
    expect(muted).toEqual(plucked);
  });
});
