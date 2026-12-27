/**
 * 観測地の選び方。地名の検索・現在地・地図の手順と、それを使う小窓（SitePicker）。手順の関数はページの要素を自分で探さず、
 * 検索は検索欄と案内の欄、現在地と地図は navigator・canvas・イベントを渡して使う
 *
 * 地名は日食のページの一覧（日本の市と世界の主要都市）、地図は Natural Earth の陸地（日食のページと同じデータ）。
 * 小窓は見出しの右の「東京 ▾」から開く。要素は jupiter.astro などの SitePicker の部分（id は loc-…）。
 * 月と日食のページは、要素を自分で持ち、論理だけをここから使う
 */
import type { Obs } from '../astro/observer';
import { $, esc, norm } from '../ui/dom';
import { store, stored } from '../ui/store';
import { askWorker } from '../ui/worker-ask';
import { loadLand } from './land';

export interface Place {
  name: string;
  sub: string;
  lat: number;
  lon: number;
  h: number;
}

export const TOKYO: Place = { name: '東京', sub: '東京都庁', lat: 35.6895, lon: 139.6917, h: 0 };

export const okPlace = (v: unknown): v is Place => {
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

/** 標高まで数であることを確かめる（保存した値を計算へ渡すとき） */
export const okPlaceWithHeight = (v: unknown): v is Place => okPlace(v) && Number.isFinite((v as Place).h);

/** 緯度・経度・標高の入力欄の値から観測地を作る。既定値（東京）に戻したときは東京にする */
export const placeOfParams = (v: { lat: number; lon: number; h: number }): Place =>
  v.lat === TOKYO.lat && v.lon === TOKYO.lon
    ? { ...TOKYO, h: v.h }
    : { name: '指定した地点', sub: '', lat: v.lat, lon: v.lon, h: v.h };

/** 緯度・経度の書き方（35.690°N 139.692°E） */
export const coordText = (lat: number, lon: number, digits = 3): string =>
  `${Math.abs(lat).toFixed(digits)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(digits)}°${lon >= 0 ? 'E' : 'W'}`;

/** places.json の 1 行: [名前, よみ, 補足, 緯度, 経度, 別名のよみ] */
export type Row = [string, string, string, number, number, string];
const D = Math.PI / 180;
const kata2hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

let places: Row[] | null = null;
let loading: Promise<Row[]> | null = null;
/** 地名の一覧を読む。import() が失敗したら Worker で読み直す（lib/ui/worker-ask.ts）。読めたものは覚え、失敗は覚えない */
async function readPlaces(): Promise<Row[]> {
  try {
    return (await import('./places.json')).default as Row[];
  } catch {
    return askWorker<null, Row[]>(
      () => new Worker(new URL('./places-worker.ts', import.meta.url), { type: 'module' }),
      null,
    );
  }
}
/** 地名の一覧を読む（初めて呼んだときに読み、以後は同じものを返す。読み込み中の呼び出しは同じ読み込みを待つ） */
export function loadPlaces(): Promise<Row[]> {
  if (places) return Promise.resolve(places);
  loading ??= readPlaces().then(
    (r) => (places = r),
    (e) => {
      loading = null;
      throw e;
    },
  );
  return loading;
}

/** 一覧の行を観測地にする */
export const placeOfRow = (r: Row): Place => ({ name: r[0], sub: r[2], lat: r[3], lon: r[4], h: 0 });

/** 入力に合う地名を、一覧の順に 10 件まで。名前の一部・よみの先頭・別名のよみの先頭で探す。空なら無し */
export function searchPlaces(list: Row[], text: string): Row[] {
  const s = kata2hira(norm(text.trim()));
  return (
    s ? list.filter((r) => norm(r[0]).includes(s) || r[1].startsWith(s) || (r[5] && norm(r[5]).startsWith(s))) : []
  ).slice(0, 10);
}

/** 候補の中の選択を矢印キーで動かす（端でぐるりと回る）。active は選んでいないとき −1 */
export const stepHit = (active: number, n: number, key: 'ArrowDown' | 'ArrowUp'): number =>
  (active + (key === 'ArrowDown' ? 1 : n - 1) + n) % n;

/** km 以内で最も近い地名（無ければ null） */
export async function nearestPlace(lat: number, lon: number, km: number): Promise<Place | null> {
  const list = await loadPlaces();
  let best: Row | null = null;
  let bd = km;
  for (const r of list) {
    const d = 6371 * Math.hypot((r[3] - lat) * D, (r[4] - lon) * D * Math.cos(lat * D));
    if (d < bd) {
      bd = d;
      best = r;
    }
  }
  return best && placeOfRow(best);
}

/** 地名の一覧を読めなかったときの案内 */
const PLACES_FAILED = '地名の一覧を読み込めませんでした。';
/** 入力に合う地名が一覧にないときの案内 */
const PLACES_NONE = '該当する地名が見つかりません。';

/**
 * 検索欄の入力に合う地名を探す。地名の一覧を読めないときと、合う地名がないときは、案内を出して候補なしにする
 * @param q 検索欄（読み込みを待つ間も打てるので、値は読んだ後に見る）
 * @param msg 案内を出す所。ここで出した案内は、候補が見つかったときと欄を空にしたときに消す
 * @param composing かな漢字変換の途中か。打ちかけのローマ字では必ず見つからないので、見つからない案内は確定するまで出さない
 */
export async function suggestPlaces(
  q: { value: string },
  msg: { textContent: string | null },
  composing = false,
): Promise<Row[]> {
  const list = await loadPlaces().catch(() => null);
  const hits = list ? searchPlaces(list, q.value) : [];
  if (q.value.trim() && !hits.length) {
    if (!list) msg.textContent = PLACES_FAILED;
    else if (!composing) msg.textContent = PLACES_NONE;
  } else if (msg.textContent === PLACES_FAILED || msg.textContent === PLACES_NONE) msg.textContent = '';
  return hits;
}

/** 検索欄に入ったときに地名の一覧を読んでおく。読めなかったことは、検索したときに知らせる */
export const preloadPlaces = (): void => void loadPlaces().catch(() => undefined);

/** 始まった観測地を選ぶ操作の数 */
let begun = 0;
/** 今の観測地を決めた操作の番号 */
let decided = 0;
/** 結果を待っている操作が、後に始まった操作に観測地を決められたときに呼ぶ関数（操作の番号 → 関数） */
const lost = new Map<number, () => void>();
/**
 * 地名の一覧や位置を待つ操作の始まりに呼び、返る関数は観測地を決める直前に呼ぶ。後に始まった操作がもう観測地を
 * 決めていれば false で、結果を捨てる。失敗して何も決めなかった操作は、先に始まった操作を捨てさせない
 * @param onLost 待っている間に、後に始まった操作が観測地を決めたとき（待っている間の案内を消すのに使う）
 * @returns 観測地を決める直前に呼ぶ関数。決めずに終わるときは release() で onLost の登録を外す
 */
export function claimSite(onLost?: () => void): (() => boolean) & { release: () => void } {
  const n = ++begun;
  if (onLost) lost.set(n, onLost);
  /** 観測地を決めずに終わった操作が、呼ぶ関数の登録を外す */
  const release = () => void lost.delete(n);
  const claim = () => {
    lost.delete(n);
    if (n < decided) return false;
    decided = n;
    for (const [m, f] of lost)
      if (m < n) {
        lost.delete(m);
        f();
      }
    return true;
  };
  return Object.assign(claim, { release });
}

/** 待たずに観測地を決める操作（検索の候補・緯度の行など）で呼ぶ。待っている先の操作の結果を捨てさせる */
export const decideSite = (): void => void claimSite()();

/** km 以内に地名があればその地名、なければ（地名の一覧を読めないときも）小数 digits 桁の座標だけの地点 */
export async function placeNear(lat: number, lon: number, km: number, digits: number): Promise<Place> {
  const near = await nearestPlace(lat, lon, km).catch(() => null);
  return near ?? { name: '地図で選んだ地点', sub: '', lat: +lat.toFixed(digits), lon: +lon.toFixed(digits), h: 0 };
}

/** 現在地を使うときの案内の文 */
export interface HereText {
  /** 位置情報が無いブラウザ */
  none: string;
  /** 取得中 */
  busy: string;
  /** 取得できなかった */
  denied: string;
}

/** 月と日食のページの案内 */
export const HERE_TEXT: HereText = {
  none: 'このブラウザでは現在地を使えません。',
  busy: '現在地を取得中…',
  denied: '現在地を取得できませんでした。位置情報の許可を確認してください。',
};

/** 案内を出している現在地の取得の番号（後の取得が始まったら、前の取得は案内を出さない） */
let hereAt = 0;

/**
 * 現在地を調べて観測地にする。調べている間に別の地点が決まったら、取得中の案内を消し、あとの結果も失敗の案内も出さない
 * @param say 案内の文を出す（空の文字列で消す）
 * @param set 観測地が決まったとき
 */
export function locateHere(say: (msg: string) => void, set: (p: Place) => void, text: HereText = HERE_TEXT): void {
  const mine = ++hereAt;
  /** 取得の結果を待っている間 */
  let waiting = true;
  /** 案内を出す。後の取得が始まっていたら出さない */
  const tell = (msg: string) => {
    if (hereAt === mine) say(msg);
  };
  if (!navigator.geolocation) {
    tell(text.none);
    return;
  }
  const claim = claimSite(() => {
    if (!waiting) return;
    waiting = false;
    tell('');
  });
  tell(text.busy);
  /** 取得できなかった（拒否・時間切れ・呼び出し自体の失敗） */
  const fail = () => {
    if (!waiting) return;
    waiting = false;
    claim.release();
    tell(text.denied);
  };
  try {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (!waiting) return;
        waiting = false;
        const lat = pos.coords.latitude,
          lon = pos.coords.longitude;
        tell('');
        // 地名は補足に使うだけなので、一覧を読めなければ付けずに現在地にする
        const near = await nearestPlace(lat, lon, 10).catch(() => null);
        if (!claim()) return;
        set({
          name: '現在地',
          sub: near ? `${near.name}付近` : '',
          lat: +lat.toFixed(4),
          lon: +lon.toFixed(4),
          h: Math.max(0, Math.round(pos.coords.altitude ?? 0)),
        });
      },
      fail,
      { maximumAge: 600000, timeout: 15000 },
    );
  } catch {
    /* 呼び出しが同期で例外を投げる環境（権限ポリシーなど）。取得中の案内を残さない */
    fail();
  }
}

/** 正距円筒の世界地図（Natural Earth の陸地）を描き、観測地に輪を付ける */
export function drawLandMap(cv: HTMLCanvasElement, land: number[][], p: Place): void {
  const c = cv.getContext('2d');
  if (!c) return;
  const W = cv.width,
    H = cv.height;
  c.fillStyle = '#0d1b2a';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#3b4a3f';
  c.beginPath();
  for (const r of land) {
    for (let n = 0; n < r.length; n += 2) {
      const x = ((r[n] / 100 + 180) / 360) * W,
        y = ((90 - r[n + 1] / 100) / 180) * H;
      if (n) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.closePath();
  }
  c.fill('evenodd');
  const x = ((p.lon + 180) / 360) * W,
    y = ((90 - p.lat) / 180) * H;
  c.strokeStyle = '#f2c230';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(x, y, 6, 0, 2 * Math.PI);
  c.stroke();
}

/** 世界地図を押した位置の観測地。60 km 以内に地名があればその地名、なければ座標だけの地点 */
export function placeAtMap(e: MouseEvent, cv: HTMLCanvasElement): Promise<Place> {
  const r = cv.getBoundingClientRect();
  const lon = ((e.clientX - r.left) / r.width) * 360 - 180,
    lat = 90 - ((e.clientY - r.top) / r.height) * 180;
  return placeNear(lat, lon, 60, 2);
}

/** 小窓の現在地の案内 */
const PICKER_HERE_TEXT: HereText = {
  none: 'このブラウザでは現在地を使えません。',
  busy: '現在地を取得中…',
  denied: '現在地を取得できませんでした。位置情報の許可を確認してください。',
};

export class SitePicker {
  place: Place;
  private hits: Row[] = [];
  private active = -1;
  private land: number[][] | null = null;

  /**
   * @param base サイトの base（import.meta.env.BASE_URL）
   * @param onChange 観測地が変わったとき
   * @param hint 候補の右に出す補足（その地点の惑星の高度など）
   */
  constructor(
    private readonly base: string,
    private readonly onChange: (p: Place) => void,
    private readonly hint: (o: Obs) => string = () => '',
  ) {
    const sv = stored('site');
    this.place = okPlaceWithHeight(sv) ? sv : TOKYO;
    const btn = $('#loc-btn'),
      pop = $('#loc-pop');
    btn.addEventListener('click', () => this.open(pop.hidden === true));
    document.addEventListener('click', (e) => {
      const t = e.target as Element;
      if (!t.closest('.pn-locw')) this.open(false);
      if (!t.closest('.pn-lsearch')) $('#loc-sugg').hidden = true;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !pop.hidden) {
        this.open(false);
        btn.focus();
      }
    });
    const q = $<HTMLInputElement>('#loc-q');
    q.addEventListener('input', (e) => void this.suggest((e as InputEvent).isComposing));
    q.addEventListener('compositionend', () => void this.suggest());
    q.addEventListener('focus', preloadPlaces);
    q.addEventListener('keydown', (ev) => this.key(ev));
    $('#loc-sugg').addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('.pn-sg');
      if (b) this.pick(Number(b.dataset.k));
    });
    $('#loc-here').addEventListener('click', () => this.here());
    $('#loc-mapbtn').addEventListener('click', () => {
      const box = $('#loc-mapbox');
      box.hidden = !box.hidden;
      $('#loc-mapbtn').setAttribute('aria-expanded', String(!box.hidden));
      if (!box.hidden) void this.drawMap();
    });
    $<HTMLCanvasElement>('#loc-map').addEventListener('click', (e) => void this.mapClick(e));
    this.show();
  }

  get obs(): Obs {
    return { lat: this.place.lat, lon: this.place.lon, h: this.place.h || 0 };
  }

  private open(on: boolean): void {
    $('#loc-pop').hidden = !on;
    $('#loc-btn').setAttribute('aria-expanded', String(on));
    if (on) $<HTMLInputElement>('#loc-q').focus();
  }

  private show(): void {
    const p = this.place;
    $('#loc-name').textContent = p.name;
    $('#loc-now').textContent = p.sub ? `${p.name}（${p.sub}）` : p.name;
    $('#loc-coord').textContent = coordText(p.lat, p.lon);
  }

  /** 待たずに観測地を決める（検索の候補や、ページの地図から） */
  set(p: Place): void {
    decideSite();
    this.apply(p);
  }

  private apply(p: Place): void {
    this.place = p;
    store('site', p);
    this.show();
    this.onChange(p);
  }

  private async suggest(composing = false): Promise<void> {
    const q = $<HTMLInputElement>('#loc-q'),
      sugg = $('#loc-sugg');
    this.hits = await suggestPlaces(q, $('#loc-msg'), composing);
    this.active = -1;
    if (!this.hits.length) {
      sugg.hidden = true;
      q.setAttribute('aria-expanded', 'false');
      return;
    }
    sugg.innerHTML = this.hits
      .map(
        (r, k) =>
          `<li><button type="button" class="pn-sg" data-k="${k}" role="option" aria-selected="false"><b>${esc(r[0])}</b><small>${esc(r[2])}</small><span>${esc(this.hint({ lat: r[3], lon: r[4], h: 0 }))}</span></button></li>`,
      )
      .join('');
    sugg.hidden = false;
    q.setAttribute('aria-expanded', 'true');
  }

  private key(ev: KeyboardEvent): void {
    const sugg = $('#loc-sugg');
    if (sugg.hidden) return;
    const n = this.hits.length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      this.active = stepHit(this.active, n, ev.key);
      sugg.querySelectorAll('.pn-sg').forEach((b, k) => {
        b.setAttribute('aria-selected', String(k === this.active));
      });
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      this.pick(this.active < 0 ? 0 : this.active);
    } else if (ev.key === 'Escape') {
      ev.stopPropagation();
      sugg.hidden = true;
    }
  }

  private pick(k: number): void {
    const r = this.hits[k];
    if (!r) return;
    this.set(placeOfRow(r));
    $<HTMLInputElement>('#loc-q').value = '';
    $('#loc-sugg').hidden = true;
    this.open(false);
  }

  private here(): void {
    const msg = $('#loc-msg');
    locateHere(
      (t) => {
        msg.textContent = t;
      },
      (p) => this.apply(p),
      PICKER_HERE_TEXT,
    );
  }

  private async drawMap(): Promise<void> {
    const cv = $<HTMLCanvasElement>('#loc-map');
    if (!this.land) this.land = await loadLand(this.base);
    drawLandMap(cv, this.land, this.place);
  }

  private async mapClick(e: MouseEvent): Promise<void> {
    const claim = claimSite();
    const p = await placeAtMap(e, e.currentTarget as HTMLCanvasElement);
    if (!claim()) return;
    this.apply(p);
    void this.drawMap();
  }
}
