/**
 * 観測地の選び方（lib/geo/site.ts）を、集約する前の月・日食のページのコピー（このファイルの legacy…）と引数ごとに比べる。
 * 数は toBe（Object.is）で比べ、最下位ビットのずれも通さない。
 */
import { describe, expect, it, vi } from 'vitest';
import {
  coordText,
  drawLandMap,
  HERE_TEXT,
  loadPlaces,
  locateHere,
  nearestPlace,
  okPlace,
  okPlaceWithHeight,
  type Place,
  placeAtMap,
  placeOfParams,
  placeOfRow,
  type Row,
  searchPlaces,
  stepHit,
  TOKYO,
} from '../../src/lib/geo/site';
import { norm } from '../../src/lib/ui/dom';

/* ---------- 観測地 ---------- */

describe('観測地の検査と作り方', () => {
  const legacyLoose = (v: unknown) => {
    const p = v as Place;
    return (
      !!p &&
      typeof p.name === 'string' &&
      typeof p.lat === 'number' &&
      typeof p.lon === 'number' &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lon) <= 180
    );
  };
  const legacyStrict = (v: unknown) => {
    const p = v as Place;
    return (
      !!p &&
      typeof p.name === 'string' &&
      [p.lat, p.lon, p.h].every((x) => typeof x === 'number' && Number.isFinite(x)) &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lon) <= 180
    );
  };
  const VALUES: unknown[] = [null, undefined, 0, 'x', [], {}, TOKYO, { ...TOKYO, h: undefined }, { ...TOKYO, h: '3' }];
  for (const lat of [0, 90, -90, 90.0001, Number.NaN, Number.POSITIVE_INFINITY, '35'])
    for (const lon of [0, 180, -180, 180.1, Number.NaN, Number.NEGATIVE_INFINITY])
      for (const h of [0, 123, -5, Number.NaN, Number.POSITIVE_INFINITY, undefined, null])
        for (const name of ['東京', 1, undefined]) VALUES.push({ name, sub: '', lat, lon, h });

  it('okPlace と okPlaceWithHeight は、保存した値の検査の写しと同じ', () => {
    for (const v of VALUES) {
      expect(okPlace(v)).toBe(legacyLoose(v));
      expect(okPlaceWithHeight(v)).toBe(legacyStrict(v));
    }
  });

  it('緯度・経度の入力欄から作る観測地は、東京に戻したときだけ東京', () => {
    const legacy = (v: { lat: number; lon: number; h: number }) =>
      v.lat === TOKYO.lat && v.lon === TOKYO.lon
        ? { ...TOKYO, h: v.h }
        : { name: '指定した地点', sub: '', lat: v.lat, lon: v.lon, h: v.h };
    for (const v of [
      { lat: TOKYO.lat, lon: TOKYO.lon, h: 0 },
      { lat: TOKYO.lat, lon: TOKYO.lon, h: 250 },
      { lat: TOKYO.lat, lon: 139.7, h: 0 },
      { lat: 0, lon: 0, h: 0 },
      { lat: -33.8, lon: 151.2, h: 58 },
    ])
      expect(placeOfParams(v)).toEqual(legacy(v));
  });

  it('緯度・経度の書き方', () => {
    const legacy = (lat: number, lon: number, d = 3) =>
      `${Math.abs(lat).toFixed(d)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(d)}°${lon >= 0 ? 'E' : 'W'}`;
    for (const lat of [0, -0.0004, 35.6895, -33.8688, 90, -90])
      for (const lon of [0, -0.0004, 139.6917, -122.4194, 180, -180])
        for (const d of [undefined, 1, 3]) {
          expect(d === undefined ? coordText(lat, lon) : coordText(lat, lon, d)).toBe(
            d === undefined ? legacy(lat, lon) : legacy(lat, lon, d),
          );
        }
    expect(coordText(TOKYO.lat, TOKYO.lon)).toBe('35.690°N 139.692°E');
  });

  it('矢印キーの選択は端でぐるりと回る', () => {
    const legacy = (active: number, n: number, key: string) => (active + (key === 'ArrowDown' ? 1 : n - 1) + n) % n;
    for (const n of [1, 2, 3, 10])
      for (let a = -1; a < n; a++)
        for (const key of ['ArrowDown', 'ArrowUp'] as const) expect(stepHit(a, n, key)).toBe(legacy(a, n, key));
  });
});

describe('地名の検索', () => {
  const kata2hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  /* 月と日食のページに写されていた検索 */
  const legacy = (list: Row[], text: string) => {
    const s = kata2hira(norm(text.trim()));
    return (
      s ? list.filter((r) => norm(r[0]).includes(s) || r[1].startsWith(s) || (r[5] && norm(r[5]).startsWith(s))) : []
    ).slice(0, 10);
  };

  it('一覧のすべての名前・よみ・別名の先頭 1〜3 字と、全角・カタカナ・空白で、写しと同じ', async () => {
    const list = await loadPlaces();
    expect(list.length).toBeGreaterThan(100);
    const queries = new Set<string>(['', ' ', '　', 'ABC', 'tokyo', 'ニューヨーク', 'しん', ' 東京 ', 'ｔｏｋｙｏ']);
    for (const r of list)
      for (const t of [r[0], r[1], r[5]])
        for (let n = 1; n <= 3; n++) {
          if (t.length >= n) queries.add(t.slice(0, n));
        }
    for (const q of queries) expect(searchPlaces(list, q)).toEqual(legacy(list, q));
    expect(searchPlaces(list, '東京')[0]?.[0]).toContain('東京');
  });

  it('候補は 10 件まで', async () => {
    const list = await loadPlaces();
    expect(searchPlaces(list, 'し').length).toBe(10);
  });

  it('一覧の行を観測地にする', async () => {
    const [r] = await loadPlaces();
    expect(placeOfRow(r)).toEqual({ name: r[0], sub: r[2], lat: r[3], lon: r[4], h: 0 });
  });
});

describe('いちばん近い地名', () => {
  const D = Math.PI / 180;
  const legacy = (list: Row[], lat: number, lon: number, km: number): Place | null => {
    let best: Row | null = null;
    let bd = km;
    for (const r of list) {
      const d = 6371 * Math.hypot((r[3] - lat) * D, (r[4] - lon) * D * Math.cos(lat * D));
      if (d < bd) {
        bd = d;
        best = r;
      }
    }
    return best && { name: best[0], sub: best[2], lat: best[3], lon: best[4], h: 0 };
  };

  it('緯度・経度の格子と地名の位置のずれで、3 つの距離（現在地 10・日食の地図 15・地図 60）とも写しと同じ', async () => {
    const list = await loadPlaces();
    let hit = 0;
    for (let lat = -88; lat <= 88; lat += 11)
      for (let lon = -179; lon <= 179; lon += 13)
        for (const km of [10, 15, 60, 3000]) {
          const want = legacy(list, lat + 0.123, lon - 0.321, km);
          expect(await nearestPlace(lat + 0.123, lon - 0.321, km)).toEqual(want);
          if (want) hit++;
        }
    for (const r of list.slice(0, 120))
      for (const [dl, dn] of [
        [0, 0],
        [0.05, -0.04],
        [0.4, 0.3],
        [-1.2, 0.9],
      ])
        for (const km of [10, 15, 60])
          expect(await nearestPlace(r[3] + dl, r[4] + dn, km)).toEqual(legacy(list, r[3] + dl, r[4] + dn, km));
    expect(hit).toBeGreaterThan(10);
  });
});

describe('現在地', () => {
  const run = async (geo: unknown, coords?: { latitude: number; longitude: number; altitude: number | null }) => {
    const said: string[] = [];
    const set = vi.fn();
    vi.stubGlobal('navigator', { geolocation: geo });
    try {
      locateHere((t) => said.push(t), set);
      await vi.waitFor(() => expect(said.length + set.mock.calls.length).toBeGreaterThan(coords ? 1 : 0));
    } finally {
      vi.unstubAllGlobals();
    }
    return { said, set };
  };

  it('位置情報が無いブラウザでは案内だけ', async () => {
    const { said, set } = await run(undefined);
    expect(said).toEqual([HERE_TEXT.none]);
    expect(set).not.toHaveBeenCalled();
  });

  it('許可されなかったとき', async () => {
    const getCurrentPosition = vi.fn((_ok: unknown, ng: () => void, _opt: unknown) => ng());
    const { said, set } = await run({ getCurrentPosition });
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.denied]);
    expect(set).not.toHaveBeenCalled();
    expect(getCurrentPosition.mock.calls[0][2]).toEqual({ maximumAge: 600000, timeout: 15000 });
  });

  it.each([
    [35.6896, 139.6918, 12.4],
    [35.123456, 139.987654, null],
    [-0.0004, 10.00004, -30],
  ])('取れたとき: (%s, %s) 標高 %s', async (latitude, longitude, altitude) => {
    const getCurrentPosition = vi.fn((ok: (p: unknown) => void) => ok({ coords: { latitude, longitude, altitude } }));
    const { said, set } = await run({ getCurrentPosition }, { latitude, longitude, altitude });
    const near = await nearestPlace(latitude, longitude, 10);
    expect(said).toEqual([HERE_TEXT.busy, '']);
    expect(set).toHaveBeenCalledWith({
      name: '現在地',
      sub: near ? `${near.name}付近` : '',
      lat: +latitude.toFixed(4),
      lon: +longitude.toFixed(4),
      h: Math.max(0, Math.round(altitude ?? 0)),
    });
  });

  it('地名の一覧を読めなくても、地名を付けずに現在地にする', async () => {
    // 読んだ一覧はモジュールが覚えるので、読み直した別のモジュールで試す
    vi.resetModules();
    vi.doMock('../../src/lib/geo/places.json', () => {
      throw new Error('読み込めない');
    });
    const coords = { latitude: 35.6896, longitude: 139.6918, altitude: 12.4 };
    // vi.fn は返った Promise の拒否を受け取ってしまうので、素の関数にする（拒否が残れば vitest が落とす）
    const getCurrentPosition = (ok: (p: unknown) => void) => ok({ coords });
    const said: string[] = [];
    const set = vi.fn();
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
    try {
      const site = await import('../../src/lib/geo/site');
      await expect(site.loadPlaces()).rejects.toThrow();
      site.locateHere((t) => said.push(t), set);
      await vi.waitFor(() => expect(set).toHaveBeenCalled());
    } finally {
      vi.unstubAllGlobals();
      vi.doUnmock('../../src/lib/geo/places.json');
      vi.resetModules();
    }
    expect(said).toEqual([HERE_TEXT.busy, '']);
    expect(set).toHaveBeenCalledWith({ name: '現在地', sub: '', lat: 35.6896, lon: 139.6918, h: 12 });
  });
});

describe('世界地図', () => {
  /** 描く命令を並べて記録する canvas */
  const fakeCanvas = (w: number, h: number, rect = { left: 10, top: 20, width: 720, height: 360 }) => {
    const log: unknown[] = [];
    const ctx = new Proxy(
      {},
      {
        get: (_, k) => (typeof k === 'string' ? (...a: unknown[]) => log.push([k, ...a]) : undefined),
        set: (_, k, v) => {
          log.push([`=${String(k)}`, v]);
          return true;
        },
      },
    );
    return { cv: { width: w, height: h, getContext: () => ctx, getBoundingClientRect: () => rect } as never, log };
  };

  /* 月のページに写されていた描き方 */
  const legacyDraw = (
    c: Record<string, (...a: unknown[]) => unknown> | never,
    W: number,
    H: number,
    land: number[][],
    p: Place,
  ) => {
    const g = c as never as {
      fillRect: (...a: number[]) => void;
      beginPath: () => void;
      moveTo: (...a: number[]) => void;
      lineTo: (...a: number[]) => void;
      closePath: () => void;
      fill: (s: string) => void;
      arc: (...a: number[]) => void;
      stroke: () => void;
      fillStyle: string;
      strokeStyle: string;
      lineWidth: number;
    };
    g.fillStyle = '#0d1b2a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#3b4a3f';
    g.beginPath();
    for (const r of land) {
      for (let n = 0; n < r.length; n += 2) {
        const x = ((r[n] / 100 + 180) / 360) * W,
          y = ((90 - r[n + 1] / 100) / 180) * H;
        if (n) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.closePath();
    }
    g.fill('evenodd');
    const x = ((p.lon + 180) / 360) * W,
      y = ((90 - p.lat) / 180) * H;
    g.strokeStyle = '#f2c230';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, 6, 0, 2 * Math.PI);
    g.stroke();
  };

  it('陸地と観測地の輪を、写しと同じ命令で描く', () => {
    const land = [
      [13969, 3569, 14000, 3600, 14100, 3500],
      [-12200, 3700, -12100, 3800, -12000, 3700, -12100, 3600],
    ];
    for (const p of [TOKYO, { ...TOKYO, lat: -33.87, lon: 151.21 }, { ...TOKYO, lat: 90, lon: -180 }])
      for (const [w, h] of [
        [720, 360],
        [300, 150],
      ]) {
        const a = fakeCanvas(w, h);
        const b = fakeCanvas(w, h);
        drawLandMap(a.cv, land, p);
        legacyDraw((b.cv as { getContext: () => never }).getContext(), w, h, land, p);
        expect(a.log).toEqual(b.log);
        expect(a.log.length).toBeGreaterThan(10);
      }
  });

  it('描く面が取れなければ何もしない', () => {
    expect(() => drawLandMap({ width: 1, height: 1, getContext: () => null } as never, [], TOKYO)).not.toThrow();
  });

  it('押した位置の観測地は、60 km 以内の地名か、小数 2 桁の座標', async () => {
    const list = await loadPlaces();
    const rect = { left: 10, top: 20, width: 720, height: 360 };
    const { cv } = fakeCanvas(720, 360, rect);
    const click = (lat: number, lon: number) =>
      ({
        clientX: rect.left + ((lon + 180) / 360) * rect.width,
        clientY: rect.top + ((90 - lat) / 180) * rect.height,
      }) as MouseEvent;
    const [r] = list;
    const on = await placeAtMap(click(r[3], r[4]), cv);
    expect(on.sub).toBe(r[2]);
    const sea = await placeAtMap(click(-50.123456, -140.654321), cv);
    expect(sea.name).toBe('地図で選んだ地点');
    expect(sea.sub).toBe('');
    expect(sea.h).toBe(0);
    expect(sea.lat).toBe(+(90 - ((20 + ((90 + 50.123456) / 180) * 360 - 20) / 360) * 180).toFixed(2));
  });
});
