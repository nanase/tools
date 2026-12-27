/**
 * 観測地の選び方で、地名の一覧を読めないとき・読むのが遅いときと、保存した標高が数でないとき。
 * 小窓（lib/geo/site.ts の SitePicker）と月・日食のページのエントリポイント（client.ts）をそのまま読み込み、画面の部品だけをモックにする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Place, type Row, TOKYO } from '../src/lib/geo/site';

const { page } = await vi.hoisted(async () => {
  const { fakeElement: fake } = await import('./helpers/fake-element');
  type Fake = ReturnType<typeof fake>;
  const els = new Map<string, Fake>();
  return {
    page: {
      fake,
      el: (s: string): Fake => {
        let e = els.get(s);
        if (!e) {
          e = fake();
          els.set(s, e);
        }
        return e;
      },
      /** ページが ParamGroup に渡した、行を変えたときの処理 */
      row: (_v: { lat: number; lon: number; h: number }, _k: string): void => {},
      clear: () => els.clear(),
    },
  };
});

vi.mock('../src/lib/ui/dom', async (original) => ({ ...(await original<object>()), $: page.el, $$: () => [] }));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/fullscreen', () => ({ initFullscreen: () => undefined }));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => undefined }));
vi.mock('../src/lib/ui/zoom', () => ({
  PanZoom: class {
    z = 1;
    x = 0;
    y = 0;
  },
}));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value = '';
  },
}));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    constructor(_defs: unknown, change: typeof page.row) {
      page.row = change;
    }
    set(): void {}
  },
}));
vi.mock('../src/lib/planet/page/clock', () => ({
  nowJd: () => 2461383.5,
  clockPicker: () => page.fake(),
  PageClock: class {
    jd = 2461383.5;
    live = true;
    later(): void {}
  },
}));

const SAPPORO: Place = { name: '札幌市', sub: '北海道', lat: 43.0621, lon: 141.3544, h: 0 };
const ROWS: Row[] = [['札幌市', 'さっぽろし', '北海道', 43.0621, 141.3544, '']];
const PLACES = '../src/lib/geo/places.json';
const FAILED = '地名の一覧を読み込めませんでした。';
const NONE = '該当する地名が見つかりません。';

/** 地名の一覧を読めないことにする */
const breakPlaces = () =>
  vi.doMock(PLACES, () => {
    throw new Error('読み込めない');
  });

/** 地名の一覧の読み込みを、返る関数を呼ぶまで終わらせない */
function slowPlaces(): () => void {
  let release = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  vi.doMock(PLACES, async () => {
    await gate;
    return { default: ROWS };
  });
  return release;
}

/** 始まっている読み込みと、その続きを終わらせる */
async function settle(): Promise<void> {
  await vi.dynamicImportSettled();
  await new Promise((r) => setTimeout(r, 0));
}

/** 呼ぶまで位置を返さない navigator.geolocation */
function stubGeo() {
  let ok: (p: unknown) => void = () => {};
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (f: typeof ok) => {
        ok = f;
      },
    },
  });
  return (latitude = 35.6896, longitude = 139.6918) => ok({ coords: { latitude, longitude, altitude: null } });
}

/** ページを開く前の用意。site は JSON の文字列で渡す（1e999 のような値も書けるように） */
function stubPage(site?: string) {
  page.clear();
  const m = new Map(site ? [['settings:/tools/x/', `{"site":${site}}`]] : []);
  vi.stubGlobal('location', { pathname: '/tools/x/' });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v),
    removeItem: (k: string) => m.delete(k),
  });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('document', Object.assign(page.fake(), { querySelector: page.el }));
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('fetch', () => new Promise(() => undefined));
  vi.resetModules();
}

/** 地図の中の (lat, lon) を押したイベント */
const mapClick = (cv: ReturnType<typeof page.el>, lat: number, lon: number) => {
  cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 180 });
  return { clientX: lon + 180, clientY: 90 - lat, currentTarget: cv };
};

/** 検索欄に打つ */
async function type(q: string, text: string) {
  page.el(q).value = text;
  page.el(q).fire('input', { isComposing: false });
  await settle();
}

afterEach(async () => {
  // 選んだ地点の保存は 300ms 後に書くので（lib/ui/store.ts の later）、次のテストの localStorage を上書きする前に書き切る
  (await import('../src/lib/ui/store')).flush();
  vi.unstubAllGlobals();
  vi.doUnmock(PLACES);
});

describe('小窓', () => {
  async function open(site?: string) {
    stubPage(site);
    const { SitePicker } = await import('../src/lib/geo/site');
    page.el('#loc-msg').textContent = '';
    const picker = new SitePicker('/', () => undefined);
    return picker;
  }

  it('地名の一覧を読めなくても、地図で押した点を座標の観測地にする', async () => {
    breakPlaces();
    const picker = await open();
    const cv = page.el('#loc-map');
    cv.fire('click', mapClick(cv, 43, 141));
    await settle();
    expect(picker.place).toEqual({ name: '地図で選んだ地点', sub: '', lat: 43, lon: 141, h: 0 });
  });

  it('地名の一覧を読めないと、検索で読めなかったことを知らせ、欄を空にすると消す', async () => {
    breakPlaces();
    await open();
    // 開いたときの先読みは黙って失敗する（拒否が残れば vitest が落とす）
    page.el('#loc-q').fire('focus');
    await settle();
    expect(page.el('#loc-msg').textContent).toBe('');
    await type('#loc-q', 'さっぽろ');
    expect(page.el('#loc-msg').textContent).toBe(FAILED);
    expect(page.el('#loc-sugg').hidden).toBe(true);
    await type('#loc-q', '');
    expect(page.el('#loc-msg').textContent).toBe('');
  });

  it('合う地名がないと知らせ、候補が見つかったときと欄を空にしたときに消す', async () => {
    await open();
    await type('#loc-q', 'ほげほげ');
    expect(page.el('#loc-msg').textContent).toBe(NONE);
    await type('#loc-q', 'さっぽろ');
    expect(page.el('#loc-msg').textContent).toBe('');
    await type('#loc-q', 'ほげほげ');
    await type('#loc-q', '');
    expect(page.el('#loc-msg').textContent).toBe('');
  });

  it('かな漢字変換の途中では、確定するまで見つからないと知らせない', async () => {
    await open();
    const q = page.el('#loc-q');
    q.value = 'ほｇ';
    q.fire('input', { isComposing: true });
    await settle();
    expect(page.el('#loc-msg').textContent).toBe('');
    q.fire('compositionend', {});
    await settle();
    expect(page.el('#loc-msg').textContent).toBe(NONE);
  });

  it('現在地の地名を調べている間に選んだ地点が残る', async () => {
    const release = slowPlaces();
    const arrive = stubGeo();
    const picker = await open();
    page.el('#loc-here').fire('click');
    arrive();
    picker.set(SAPPORO);
    release();
    await settle();
    expect(picker.place).toEqual(SAPPORO);
  });

  it('位置を待つ間に選んだ地点が残り、取得中の案内は消える', async () => {
    const arrive = stubGeo();
    const picker = await open();
    page.el('#loc-here').fire('click');
    picker.set(SAPPORO);
    arrive();
    await settle();
    expect(picker.place).toEqual(SAPPORO);
    expect(page.el('#loc-msg').textContent).toBe('');
  });

  it.each([
    ['地図が先', ['map', 'here'], '現在地'],
    ['現在地が先', ['here', 'map'], '地図で選んだ地点'],
  ])('地名の一覧を待つ間に両方を押すと、後に押したほうが残る（%s）', async (_, order, last) => {
    const release = slowPlaces();
    const arrive = stubGeo();
    const picker = await open();
    const cv = page.el('#loc-map');
    for (const op of order) {
      if (op === 'map') cv.fire('click', mapClick(cv, 0, 0));
      else {
        page.el('#loc-here').fire('click');
        arrive();
      }
    }
    release();
    await settle();
    expect(picker.place.name).toBe(last);
  });

  it('現在地を待つ間に先に始めた地図が決まっても、後に押した現在地になる', async () => {
    const arrive = stubGeo();
    const picker = await open();
    const cv = page.el('#loc-map');
    cv.fire('click', mapClick(cv, 0, 0));
    page.el('#loc-here').fire('click');
    await settle();
    expect(picker.place.name).toBe('地図で選んだ地点');
    arrive();
    await settle();
    expect(picker.place.name).toBe('現在地');
  });

  it('地名の一覧を待つ間に押した現在地が失敗しても、先に地図で押した点は入る', async () => {
    const release = slowPlaces();
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (_: unknown, ng: () => void) => ng() } });
    const picker = await open();
    const cv = page.el('#loc-map');
    cv.fire('click', mapClick(cv, 0, 0));
    page.el('#loc-here').fire('click');
    release();
    await settle();
    expect(picker.place.name).toBe('地図で選んだ地点');
  });

  const HEAD = '"name":"札幌市","sub":"北海道","lat":43.0621,"lon":141.3544';

  it('保存した標高が数なら、その地点を開く', async () => {
    const picker = await open(`{${HEAD},"h":1000}`);
    expect(picker.obs).toEqual({ lat: 43.0621, lon: 141.3544, h: 1000 });
  });

  it.each([
    ['無い', `{${HEAD}}`],
    ['null', `{${HEAD},"h":null}`],
    ['数の文字列', `{${HEAD},"h":"1000"}`],
    ['数でない文字列', `{${HEAD},"h":"abc"}`],
    ['無限大', `{${HEAD},"h":1e999}`],
  ])('保存した標高が%sなら、東京を開く', async (_, site) => {
    const picker = await open(site);
    expect(picker.place).toEqual(TOKYO);
    expect(picker.obs).toEqual({ lat: TOKYO.lat, lon: TOKYO.lon, h: 0 });
  });
});

describe('座標から観測地', () => {
  it('地名の一覧を読めなければ、近くに地名があっても座標の観測地にする', async () => {
    breakPlaces();
    vi.resetModules();
    const { placeNear } = await import('../src/lib/geo/site');
    expect(await placeNear(43.062149, 141.354449, 15, 4)).toEqual({
      name: '地図で選んだ地点',
      sub: '',
      lat: 43.0621,
      lon: 141.3544,
      h: 0,
    });
  });
});

describe.each([
  ['月', () => import('../src/tools/moon/client')],
  ['日食', () => import('../src/tools/solar-eclipse/client')],
])('%sのページ', (_, client) => {
  async function open() {
    stubPage();
    await client();
    page.el('#loc-msg').textContent = '';
  }

  it('地名の一覧を読めないと、検索で読めなかったことを知らせる', async () => {
    breakPlaces();
    await open();
    page.el('#q').fire('focus');
    // 差し替えた一覧を同時に 2 回読むと vitest が本物を返すので、先読みの失敗を待ってから打つ
    await settle();
    await type('#q', 'さっぽろ');
    expect(page.el('#loc-msg').textContent).toBe(FAILED);
    expect(page.el('#sugg').hidden).toBe(true);
  });

  it('合う地名がないと知らせ、候補が見つかると消す', async () => {
    await open();
    await type('#q', 'ほげほげ');
    expect(page.el('#loc-msg').textContent).toBe(NONE);
    expect(page.el('#sugg').hidden).toBe(true);
    await type('#q', 'さっぽろ');
    expect(page.el('#loc-msg').textContent).toBe('');
  });

  it('現在地の地名を調べている間に検索の候補を選ぶと、候補の地点が残る', async () => {
    const release = slowPlaces();
    const arrive = stubGeo();
    await open();
    page.el('#here').fire('click');
    arrive();
    page.el('#q').value = 'さっぽろ';
    page.el('#q').fire('input', { isComposing: false });
    release();
    await settle();
    page.el('#sugg').fire('click', { target: { closest: () => ({ dataset: { k: '0' } }) } });
    await settle();
    expect(page.el('#loc-coord').textContent).toBe('43.062°N 141.354°E');
  });

  it('現在地の地名を調べている間に緯度の行を変えると、行の地点が残る', async () => {
    const release = slowPlaces();
    const arrive = stubGeo();
    await open();
    page.el('#here').fire('click');
    arrive();
    page.row({ lat: 10, lon: 20, h: 0 }, 'lat');
    release();
    await settle();
    expect(page.el('#loc-coord').textContent).toBe('10.000°N 20.000°E');
  });
});

describe('月のページの地図', () => {
  async function open() {
    stubPage();
    await import('../src/tools/moon/client');
    return page.el('#map');
  }

  it('地名の一覧を読めなくても、押した点を座標の観測地にする', async () => {
    breakPlaces();
    const cv = await open();
    cv.fire('click', mapClick(cv, 43, 141));
    await settle();
    expect(page.el('#loc-coord').textContent).toBe('43.000°N 141.000°E');
  });

  it('地名の一覧を待つ間に緯度の行を変えると、行の地点が残る', async () => {
    const release = slowPlaces();
    const cv = await open();
    cv.fire('click', mapClick(cv, 43, 141));
    page.row({ lat: 10, lon: 20, h: 0 }, 'lat');
    release();
    await settle();
    expect(page.el('#loc-coord').textContent).toBe('10.000°N 20.000°E');
  });
});
