/** 「バージョンの比較」の画面。同じページを 3 つのバージョンで同時に開く */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { PickMenu } from '@lib/ui/pick-menu';
import { onThemeChange } from '@lib/ui/theme';
import { ANIMALS, DOC } from './animals';
import { LINES, lineOf, PARAMS, type PKey } from './params';
import { Photos } from './photos';
import { type Cache, type Cond, Load, pageOf, type Res, type Ver } from './sim';

export const VERS = ['1.1', '2', '3'] as const satisfies readonly Ver[];
/** 要素の id に使う名前 */
export const verId = (v: Ver): string => v.replace('.', '');
export const PHOTOS = 24;
/** 損失があるときに開く回数 */
const RUNS = 100;
const MONO = 'ui-monospace, Menlo, monospace';
const colorOf = (r: Res): string => (r.kind === 'img' ? ANIMALS[(r.i - 3) % ANIMALS.length].c : DOC[r.kind]);

export function showVersions(): void {
  const res = pageOf(PHOTOS, 14),
    canvas = VERS.map((v) => $<HTMLCanvasElement>(`#htp-w${verId(v)}`)),
    pages = VERS.map((v) => new Photos($(`#htp-ph${verId(v)}`), res, `HTTP 水族館の写真 ${PHOTOS} 枚`)),
    go = $('#htp-open');
  let cache: Cache = 'none',
    val: Record<PKey, number> = { rtt: 60, mbps: 20, loss: 0 },
    seed = 1,
    /** 最後まで進めた結果と、画面の時刻まで進めたもの */
    runs: Load[] = [],
    live: Load[] = [],
    /** RUNS 回の完了時間 [ms] */
    many: number[][] = [],
    timer = 0,
    /** 開いてからの時間 [s] */
    t = 0,
    going = false,
    max = 1,
    /** 図を指している時刻。指していなければ負 */
    peek = -1,
    dark = false,
    ready = false;

  const cond = (ver: Ver, sd: number): Cond => ({
      ver,
      rtt: val.rtt / 1000,
      mbps: val.mbps,
      loss: val.loss / 100,
      seed: sd,
      cache,
    }),
    fresh = (): Load[] => VERS.map((v) => new Load(res, cond(v, seed)));
  function make(): void {
    runs = fresh().map((l) => l.run());
    live = fresh();
    max = Math.max(...runs.map((r) => r.end));
    peek = -1;
  }
  function count(): void {
    many = [];
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      many = VERS.map((v) =>
        Array.from({ length: val.loss ? RUNS : 1 }, (_, i) => new Load(res, cond(v, i + 1)).run().end * 1000),
      );
      loop.resume();
    }, 120);
  }
  function finish(): void {
    t = max;
    going = false;
    go.textContent = 'もう一度開く';
  }
  const loop = frameLoop(
    (dt) => {
      if (going) {
        /* どの条件でも 6 秒ほどで終わる速さにする */
        t += dt * Math.max(0.02, max / 6);
        if (t >= max * 1.02) finish();
      }
      const now = peek >= 0 ? peek : t;
      for (const l of live) l.to(Math.min(now, max));
      paint(now);
      return going;
    },
    { maxDt: 0.05, noNegative: true },
  );
  function start(): void {
    seed++;
    make();
    t = 0;
    going = true;
    go.textContent = '開き直す';
    if (RM.matches) finish();
    loop.resume();
  }
  go.addEventListener('click', start);
  /** 条件を替えたら開き直す。保存した条件に戻しただけなら、開き終えた結果を見せる */
  function redo(): void {
    menu.set(lineOf(val));
    count();
    if (ready) start();
    else {
      make();
      finish();
      loop.resume();
    }
  }

  /* 時間のグラフを指すと、その時刻の画面に戻す */
  const seek = (e: PointerEvent): void => {
    if (going) return;
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect(),
      s = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * max * 1.02;
    if (s < (peek >= 0 ? peek : t)) live = fresh();
    peek = s;
    loop.resume();
  };
  for (const c of canvas) {
    c.addEventListener('pointermove', seek);
    c.addEventListener('pointerdown', seek);
    c.addEventListener('pointerleave', () => {
      if (peek < 0) return;
      peek = -1;
      loop.resume();
    });
  }

  /** ファイルごとの時間のグラフ */
  function chart(i: number, now: number): void {
    const ver = VERS[i],
      cv = canvas[i],
      W = cv.clientWidth,
      H = cv.clientHeight,
      g = W ? fitContext(cv, W, H, pixelRatio(2)) : null;
    if (!g) return;
    const r = runs[i],
      X = (s: number): number => (s / (max * 1.02)) * W,
      rh = (H - 20) / res.length,
      wait = dark ? '#3c454c' : '#d3d8d6',
      think = dark ? '#5b7f9c' : '#a9c6de',
      setup = dark ? '#76818a' : '#8d979d';
    g.clearRect(0, 0, W, H);
    g.font = `500 11px ${MONO}`;
    const step = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find((s) => X(s / 1000) >= 58) ?? 20000;
    for (let k = 0; k * step <= max * 1020; k++) {
      const x = X((k * step) / 1000);
      g.fillStyle = dark ? 'rgb(255 255 255/.1)' : 'rgb(0 0 0/.09)';
      g.fillRect(x, 0, 1, H - 16);
      g.fillStyle = dark ? '#a7afb5' : '#48505a';
      g.textAlign = k ? 'center' : 'left';
      if (x + 16 < W) g.fillText(k ? String(k * step) : '0 ms', x, H - 4);
    }
    const bar = (a: number, b: number, y: number, c: string): void => {
      const e = Math.min(b < 0 ? now : b, now);
      if (a < 0 || e <= a) return;
      g.fillStyle = c;
      g.fillRect(X(a), y, Math.max(1, X(e) - X(a)), Math.max(1.4, rh - 1));
    };
    /* 接続を増やして最初に送ったファイルは、待ち時間が接続の準備にあたる（HTTP/1.1） */
    const opener = new Map<number, number>();
    if (ver === '1.1')
      r.tr.forEach((q, k) => {
        const o = opener.get(q.conn);
        if (k && q.conn > 0 && (o === undefined || q.asked < r.tr[o].asked)) opener.set(q.conn, k);
      });
    const openers = new Set(opener.values()),
      /** これより長く届かなければ、受信が止まっているとみなす */
      gap = Math.max(0.006, ((1260 * 8) / (val.mbps * 1e6)) * (ver === '1.1' ? 6 : PHOTOS) * 1.3);
    for (const [k, f] of res.entries()) {
      const q = r.tr[k],
        y = 2 + k * rh,
        c = colorOf(f);
      if (q.via === 'cache') {
        bar(q.found, q.found + max * 0.008, y, c);
        continue;
      }
      bar(k ? q.found : 0, q.asked, y, k && !openers.has(k) ? wait : setup);
      bar(q.asked, q.first, y, think);
      g.globalAlpha = 0.38;
      bar(q.first, q.done, y, c);
      g.globalAlpha = 1;
      let from = q.log[0]?.[0] ?? -1,
        prev = from;
      for (const [s] of q.log) {
        if (s - prev > gap) {
          bar(from, prev + gap * 0.3, y, c);
          from = s;
        }
        prev = s;
      }
      if (from >= 0) bar(from, Math.max(prev, q.done), y, c);
    }
    if (r.end <= now) {
      g.fillStyle = dark ? '#e6e8e4' : '#15191c';
      g.fillRect(X(r.end) - 1, 0, 2, H - 16);
    }
    if (now < max) {
      g.fillStyle = '#e06a1c';
      g.fillRect(X(now), 0, 1.5, H - 16);
    }
  }
  /** 完了時間の分布 */
  function dots(): void {
    const cv = $<HTMLCanvasElement>('#htp-dots'),
      W = cv.clientWidth,
      H = cv.clientHeight,
      g = W ? fitContext(cv, W, H, pixelRatio(2)) : null;
    if (!g) return;
    g.clearRect(0, 0, W, H);
    if (!many.length) return;
    const several = many[0].length > 1;
    setText('#htp-dh', several ? `${RUNS} 回開いたときの完了時間と中央値` : 'バージョンごとの完了時間');
    const top = Math.max(...many.flat()) * 1.04,
      L = 66,
      R = 74,
      X = (s: number): number => L + (s / top) * (W - L - R),
      rh = H / VERS.length,
      ink = dark ? '#e6e8e4' : '#15191c';
    many.forEach((a, i) => {
      const y = rh * (i + 0.5),
        mid = [...a].sort((x, z) => x - z)[Math.floor(a.length / 2)];
      g.fillStyle = dark ? 'rgb(255 255 255/.12)' : 'rgb(0 0 0/.1)';
      g.fillRect(L, y, W - L - R, 1);
      g.globalAlpha = several ? 0.4 : 1;
      g.fillStyle = dark ? '#7fb4ff' : '#1f63c4';
      a.forEach((v, k) => {
        g.beginPath();
        g.arc(X(v), y + (several ? (((k * 7) % 11) / 10 - 0.5) * rh * 0.62 : 0), several ? 2.4 : 5, 0, 7);
        g.fill();
      });
      g.globalAlpha = 1;
      g.fillStyle = ink;
      if (several) g.fillRect(X(mid) - 1.2, y - rh * 0.38, 2.4, rh * 0.76);
      g.font = '600 12.5px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(`HTTP/${VERS[i]}`, 0, y + 4.5);
      g.font = `600 12.5px ${MONO}`;
      g.textAlign = 'right';
      g.fillText(`${Math.round(mid)} ms`, W, y + 4.5);
    });
  }
  function paint(now: number): void {
    VERS.forEach((v, i) => {
      pages[i].show(live[i]);
      chart(i, now);
      setText(`#htp-t${verId(v)}`, String(Math.round(Math.min(now, runs[i].end) * 1000)));
      $(`#htp-b${verId(v)}`).classList.toggle('htp-done', now >= runs[i].end);
    });
    dots();
  }

  const menu = new PickMenu<string>($('#htp-line'), (v) => {
    const p = LINES.find((l) => l.v === v)?.p;
    if (p) for (const [i, d] of PARAMS.entries()) group.set(d.k, p[i]);
  });
  const group = new ParamGroup<PKey>(PARAMS, (v) => {
    val = { ...v };
    redo();
  });
  new Choice<Cache>($('#p-cache'), (v) => {
    cache = v;
    redo();
  });
  const theme = (): void => {
    dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
    loop.resume();
  };
  onThemeChange(theme);
  theme();
  new ResizeObserver(() => loop.resume()).observe($('#htp-vers'));
  /* 保存した条件への復元（マイクロタスク）が済むまでは、開き直す動きを見せない */
  setTimeout(() => {
    ready = true;
  });
}
