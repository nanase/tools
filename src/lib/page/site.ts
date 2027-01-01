/**
 * 全ページ共通の動き: 配色、ツールメニュー、上部バーのページ名、設定が変わったことの通知。
 * 各ページのエントリポイントスクリプトから initSite() を 1 度だけ呼ぶ
 */
import { $, $$, foldKey } from '../ui/dom';
import { frameLoop } from '../ui/frame-loop';
import { FADE_IN, FADE_OUT, fx, POP_IN, POP_OUT, RM } from '../ui/motion';
import { autoTransferFromOldSite, setTransferThemeReload } from '../ui/old-site-transfer';
import { onStale } from '../ui/store';
import { wavePath } from './logo';

/* ---------- 配色 ---------- */
/** 固定した配色。null は端末の設定に合わせる */
type Pin = 'light' | 'dark' | null;
/** 選択は localStorage に保存し、描画前に head のインラインスクリプト（SiteLayout.astro）が data-theme を当てる */
const KEY = 'theme';
/** false なら切り替えても保存しない（holdTheme） */
let keep = true;
/**
 * 配色を切り替えても保存しない（部品の見本ページ。src/gallery/client.ts）。保存した配色は描く前に当てるので読む。
 * initSite より先に呼ぶ
 */
export function holdTheme(): void {
  keep = false;
}
const save = (v: Pin) => {
  if (!keep) return;
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    /* 保存できない環境では、このページの中だけ切り替える */
  }
};

/** 保存した配色を読み直して当てる。サイトの設定で配色も消したり読み込んだりしたときに使う */
export let reloadTheme = (): void => {};

/**
 * 左のボタンで端末の設定に合わせ、右のスイッチでライトとダークを切り替える。どの状態からでも 1 回で目的の配色に届く。
 * 見た目は CSS が data-theme で決めるので、ここでは data-theme と読み上げ用の状態だけを更新する
 */
function initTheme(): void {
  const root = document.documentElement;
  const sys = $('#themeSys'),
    sw = $('#themeSw');
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const pin = (): Pin => {
    const v = root.dataset.theme;
    return v === 'light' || v === 'dark' ? v : null;
  };
  const shown = () => pin() ?? (dark.matches ? 'dark' : 'light');
  const sync = () => {
    const follow = pin() === null,
      dk = shown() === 'dark';
    sys.setAttribute('aria-pressed', String(follow));
    sys.title = follow ? '端末の設定に合わせています' : '端末の設定に合わせる';
    sw.setAttribute('aria-checked', String(dk));
    sw.title = dk ? 'ライトにする' : 'ダークにする';
  };
  /* 押したときだけ色を 0.3 秒かけて切り替える（読み込み時には動かさない） */
  let t: ReturnType<typeof setTimeout> | undefined;
  const set = (v: Pin) => {
    root.classList.add('theming');
    clearTimeout(t);
    t = setTimeout(() => root.classList.remove('theming'), 360);
    if (v) root.dataset.theme = v;
    else delete root.dataset.theme;
    save(v);
    sync();
  };
  /* 合わせている間に押すと、今の見た目のまま固定する */
  sys.addEventListener('click', () => set(pin() === null ? shown() : null));
  sw.addEventListener('click', () => set(shown() === 'dark' ? 'light' : 'dark'));
  dark.addEventListener('change', sync);
  reloadTheme = () => {
    let v: string | null;
    try {
      v = localStorage.getItem(KEY);
    } catch {
      return;
    }
    if (v === 'light' || v === 'dark') root.dataset.theme = v;
    else delete root.dataset.theme;
    sync();
  };
  /* 「戻る」で復元されたページは、離れている間に変わった配色を読み直す */
  addEventListener('pageshow', (e) => {
    if (e.persisted) reloadTheme();
  });
  sync();
}

/* ---------- メニュー（ツール一覧はビルド時に HTML で出し、ここではカテゴリの切り替え・絞り込み・図柄の読み込み） ---------- */
/** マウスを乗せたカテゴリへ切り替えるまでの時間 [ms]。ツールへ斜めに動かす途中で別のカテゴリを横切っても切り替えない */
const HOVER_MS = 300;

function initMenu(): void {
  const menu = $('#menu'),
    btn = $('#menuBtn'),
    scrim = $('#scrim'),
    mq = $<HTMLInputElement>('#mq'),
    list = $('#menuList'),
    cats = $('#menuCats');
  /* カテゴリのボタンと、そのツールの節は同じ順に並ぶ */
  const tabs = $$<HTMLButtonElement>('.menu-cat', menu),
    secs = $$('.menu-sec', list),
    none = $('.none', list);
  /** 開いたときに選ぶカテゴリ（今のツールのカテゴリ。ビルド時に選んである） */
  const home = Math.max(
    0,
    tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true'),
  );
  let cur = home;
  const filtering = () => mq.value.trim() !== '';
  const select = (i: number) => {
    cur = i;
    tabs.forEach((b, j) => {
      b.setAttribute('aria-selected', String(j === i));
      b.tabIndex = j === i ? 0 : -1;
    });
    /* 絞り込み中は当てはまるツールをすべてのカテゴリから出し、押したカテゴリの節へ送る */
    if (filtering()) list.scrollTop = secs[i].offsetTop;
    else
      secs.forEach((s, j) => {
        s.hidden = j !== i;
      });
  };
  const filter = () => {
    const ws = foldKey(mq.value.trim()).split(/\s+/).filter(Boolean),
      on = ws.length > 0;
    menu.classList.toggle('filtering', on);
    let any = false;
    secs.forEach((s, j) => {
      let n = 0;
      for (const li of $$('li', s)) {
        /* 副のカテゴリに並べたツール（data-k がない）は、絞り込み中は出さない。同じツールを 2 回出さないため */
        const hit = ws.every((w) => li.dataset.k?.includes(w));
        li.hidden = !hit;
        if (hit) n++;
      }
      s.hidden = on ? !n : j !== cur;
      tabs[j].classList.toggle('dim', !n);
      for (const c of [tabs[j], s]) $('.menu-n', c).textContent = String(n);
      any ||= n > 0;
    });
    none.hidden = any;
  };
  let hov: ReturnType<typeof setTimeout> | undefined;
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => {
      clearTimeout(hov);
      select(i);
    });
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || filtering()) return;
      clearTimeout(hov);
      hov = setTimeout(() => select(i), HOVER_MS);
    });
    b.addEventListener('pointerleave', () => clearTimeout(hov));
  });
  cats.addEventListener('keydown', (e) => {
    const n = tabs.length,
      i =
        e.key === 'ArrowDown'
          ? (cur + 1) % n
          : e.key === 'ArrowUp'
            ? (cur + n - 1) % n
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? n - 1
                : -1;
    if (i < 0) return;
    e.preventDefault();
    select(i);
    tabs[i].focus();
  });
  /* 図柄は全ページの HTML に入れると重いので、メニューに近づいたときに 1 度だけ読む。読めなければ枠線だけを表示し、次に開くときに読み直す */
  let art = false;
  const loadArt = () => {
    if (art) return;
    art = true;
    fetch(menu.dataset.art ?? '')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((A: Record<string, string>) => {
        for (const s of $$('.menu-scr', menu)) {
          const a = A[s.dataset.ic ?? ''];
          if (a) s.innerHTML = `<svg class="ic" viewBox="0 0 120 48" aria-hidden="true">${a}</svg>`;
        }
      })
      .catch(() => {
        art = false;
      });
  };
  btn.addEventListener('pointerenter', loadArt);
  btn.addEventListener('focus', loadArt);
  if (/Mac|iPhone|iPad/.test(navigator.userAgent)) $('#mkbd').textContent = '⌘ K';
  const isOpen = () => btn.getAttribute('aria-expanded') === 'true';
  const open = (focusQ: boolean) => {
    loadArt();
    if (!filtering()) select(home);
    filter();
    list.scrollTop = 0;
    menu.hidden = scrim.hidden = false;
    /* カテゴリの列は 1 画面に入りきらないので、選択中のカテゴリを列の中央に出す。ページごとスクロールしないよう、scrollIntoView は使わない */
    const tab = tabs[cur];
    cats.scrollTop +=
      tab.getBoundingClientRect().top - cats.getBoundingClientRect().top - (cats.clientHeight - tab.offsetHeight) / 2;
    btn.setAttribute('aria-expanded', 'true');
    fx(menu, POP_IN, 180);
    fx(scrim, FADE_IN, 180);
    (focusQ ? mq : menu).focus();
  };
  const close = (ret: boolean) => {
    if (!isOpen()) return;
    btn.setAttribute('aria-expanded', 'false');
    fx(scrim, FADE_OUT, 140);
    fx(menu, POP_OUT, 140, () => {
      if (!isOpen()) menu.hidden = scrim.hidden = true;
    });
    if (ret) btn.focus();
  };
  btn.addEventListener('click', () => (isOpen() ? close(false) : open(false)));
  scrim.addEventListener('click', () => close(false));
  mq.addEventListener('input', filter);
  mq.addEventListener('keydown', (e) => {
    const a = list.querySelector<HTMLElement>('.menu-sec:not([hidden]) li:not([hidden]) a.menu-tile');
    if (e.key === 'Enter') {
      e.preventDefault();
      a?.click();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      a?.focus();
    }
  });
  menu.addEventListener('click', (e) => {
    if ((e.target as Element).closest('a')) close(false);
  });
  menu.addEventListener('focusout', (e) => {
    const t = e.relatedTarget as Node | null;
    if (t && !menu.contains(t) && t !== btn) close(false);
  });
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement,
      ed = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      isOpen() ? close(true) : open(true);
    } else if (e.key === '/' && !ed && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const q = document.getElementById('q');
      if (q) q.focus();
      else open(true);
    } else if (e.key === 'Escape' && isOpen()) {
      e.preventDefault();
      close(true);
    }
  });
}

/* ---------- 上部バー: ページ見出しが隠れたらページ名を出す ---------- */
function initBrand(): void {
  const brand = $('.brand'),
    h = $('main h1');
  const page = brand.dataset.page;
  if (!page || !h) return;
  const site = $('#brandT').textContent ?? '',
    sub = $('#brandS').textContent ?? '';
  const show = (on: boolean) => {
    if (brand.classList.contains('page') === on) return;
    brand.classList.toggle('page', on);
    $('#brandT').textContent = on ? page : site;
    $('#brandS').textContent = on ? site : sub;
    brand.classList.remove('swap');
    void brand.offsetWidth;
    brand.classList.add('swap');
  };
  let raf = 0;
  addEventListener(
    'scroll',
    () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          show(h.getBoundingClientRect().bottom < $('.rail').offsetHeight);
        });
    },
    { passive: true },
  );
  brand.addEventListener('click', (e) => {
    if (brand.classList.contains('page')) {
      e.preventDefault();
      scrollTo({ top: 0, behavior: RM.matches ? 'auto' : 'smooth' });
    }
  });
}

/* ---------- 上部バーのアイコン: マウスを乗せている間、矩形波の周期を伸び縮みさせる ---------- */
/** 周期の倍率は exp(-A sin θ)（1/2 〜 2 倍）。θ は W [rad/s] で進む。離すと時定数 TAU [s] で 1 倍へ戻る */
const A = Math.LN2,
  W = (2 * Math.PI) / 2.4,
  TAU = 0.12;

function initLogo(): void {
  const brand = $('.brand'),
    wave = $<SVGPathElement>('.brand path');
  /* u は倍率の対数 */
  let on = false,
    th = 0,
    u = 0;
  const step = (dt: number): boolean => {
    if (on) {
      th += W * dt;
      u = -A * Math.sin(th);
    } else {
      u *= Math.exp(-dt / TAU);
      if (Math.abs(u) < 1e-3) u = 0;
    }
    wave.setAttribute('d', wavePath(Math.exp(u)));
    return on || u !== 0;
  };
  const frames = frameLoop(step, { maxDt: 0.1 });
  const hover = (v: boolean) => (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || RM.matches) return;
    on = v;
    /* 戻る途中で乗せ直したら、その倍率から続ける */
    if (on) th = Math.asin(-u / A);
    frames.resume();
  };
  brand.addEventListener('pointerenter', hover(true));
  brand.addEventListener('pointerleave', hover(false));
}

/* ---------- 別のタブで設定を読み込んだか消したときの通知 ---------- */
/** このページの内容は古く、もう保存しない（lib/ui/store.ts）。読み直すまで消さずに出しておく */
function initStale(): void {
  /* 読み上げソフトが文の追加を読めるよう、空の要素を先に置く */
  const box = document.createElement('div');
  box.className = 'stale';
  box.setAttribute('role', 'status');
  document.body.append(box);
  onStale(() => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '再読み込み';
    b.addEventListener('click', () => location.reload());
    box.classList.add('toast');
    box.replaceChildren('設定が変更されました。', b);
    fx(box, FADE_IN, 180);
  });
}

export function initSite(): void {
  initTheme();
  setTransferThemeReload(() => reloadTheme());
  autoTransferFromOldSite();
  initMenu();
  initBrand();
  initLogo();
  initStale();
}
