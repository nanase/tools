import { isLand, landMask, loadLand } from '@lib/geo/land';
import { GL_LOST, watchGL } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { onThemeChange } from '@lib/ui/theme';
import { clockErr, clockPos } from './dial';
import { Painter } from './gl';
import { mountHow } from './how';
import type { Scene } from './path';
import { Show } from './show';
import { Strip } from './strip';
import type { Box } from './tags';
import { flight, World } from './world';

const stage = $('#gps-stage'),
  cv = $<HTMLCanvasElement>('#gps-cv'),
  tags = $('#gps-tags'),
  pips = $('#gps-pips'),
  acc = $('#gps-acc'),
  num = $('#gps-num'),
  rule = $('#gps-rule'),
  rows = $('#gps-rows'),
  own = $('#gps-own'),
  okay = $('#gps-okay'),
  slider = $<HTMLInputElement>('#gps-err'),
  phone = $('#gps-ph'),
  tellB = $<HTMLButtonElement>('#gps-tell'),
  note = $('#gps-note'),
  next = $<HTMLButtonElement>('#gps-next'),
  km = $('#gps-km'),
  spot = $('#gps-spot');
const world = new World(870 * 60);
let paint: Painter,
  show: Show,
  still = RM.matches,
  playing = !still;
const css = (h: readonly number[]): string => `rgb(${h.map((v) => Math.round(v * 255)).join(' ')})`;
/** 12:00:00 から s 秒の時刻 */
const clock = (s: number, d: number): string => {
  const k = 10 ** d,
    t = Math.round((s + 43200) * k),
    v = Math.floor(t / k),
    p = (n: number): string => String(n).padStart(2, '0');
  return `${p(Math.floor(v / 3600) % 24)}:${p(Math.floor(v / 60) % 60)}:${p(v % 60)}.${String(t - v * k).padStart(d, '0')}`;
};
/** 秒を 0.1 ミリ秒の単位へ */
const tenth = (s: number): number => Math.round((s + 43200) * 1e4);
/** 信号を受けた正しい時刻（12:00:00 からの秒） */
const AT = 0.1;

/* ---------- 札 ---------- */
const tagEls = world.sats.map((q) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'gps-tag';
  b.style.setProperty('--c', css(q.hue));
  b.innerHTML = `<b>${q.prn}</b><em></em>`;
  b.hidden = true;
  b.onclick = () => toggle(q.i);
  tags.append(b);
  return b;
});
/** 衛星の丸の状態の呼び名 */
const STATE = { on: '受信中', wait: '受信前', wall: '建物の陰', off: '使わない' } as const;
const pipEls = new Map<number, HTMLButtonElement>();
function toggle(i: number): void {
  if (world.off.has(i)) world.off.delete(i);
  else world.off.add(i);
  sync();
  wake();
}
function sync(): void {
  const up = world.sats.filter((q) => q.up).sort((a, b) => a.prn - b.prn);
  if ([...pipEls.keys()].join() !== up.map((q) => q.i).join()) {
    pipEls.clear();
    pips.replaceChildren(
      ...up.map((q) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.setProperty('--c', css(q.hue));
        b.innerHTML = `<i></i>${q.prn}`;
        b.onclick = () => toggle(q.i);
        pipEls.set(q.i, b);
        return b;
      }),
    );
  }
  buildRows();
}
let rowKey = '';
const strips: { strip: Strip; t: HTMLElement; el: HTMLElement; i: number }[] = [];
function buildRows(): void {
  const k = show.main.map((q) => q.i).join();
  if (k !== rowKey) {
    rowKey = k;
    strips.length = 0;
    rows.replaceChildren(
      ...show.main.map((q) => {
        const b = document.createElement('button'),
          c = document.createElement('canvas'),
          t = document.createElement('em');
        b.type = 'button';
        b.style.setProperty('--c', css(q.hue));
        b.innerHTML = `<i></i><b>${q.prn}</b>`;
        b.append(c, t);
        b.onclick = () => toggle(q.i);
        strips.push({ strip: new Strip(c, q.prn, css(q.hue)), t, el: b, i: q.i });
        return b;
      }),
    );
  }
  for (const s of strips) {
    const off = world.off.has(s.i);
    s.el.setAttribute('aria-pressed', String(!off));
    s.el.setAttribute('aria-label', `PRN ${world.sats[s.i].prn} ${off ? '隠している' : '使う'}`);
  }
}
/* ---------- 毎フレーム ---------- */
let W = 0,
  H = 0,
  dpr = 1;
function size(): void {
  W = cv.clientWidth;
  H = cv.clientHeight;
  dpr = Math.min(W < 600 ? 2 : 1.75, devicePixelRatio || 1);
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  show.cam.w = cv.width;
  show.cam.h = cv.height;
  show.tall = W / H < 1.05;
  /* 解説の高さを先に決めてから、電話の位置を読む */
  const low = narrow.matches && show.tell ? note.offsetHeight + 8 : 0;
  stage.style.setProperty('--low', `${low}px`);
  /* 出てくる途中の動きを含まない位置を使う */
  const top = phone.offsetTop,
    right = phone.offsetLeft + phone.offsetWidth;
  show.tags.safe = show.tall
    ? { x0: -0.72, x1: 0.7, y0: 1 - (2 * (top - 14)) / H, y1: 0.72 }
    : { x0: (2 * (right + 50)) / W - 1, x1: 0.92, y0: -0.8, y1: 0.86 };
  show.tags.avoid = COVERS.flatMap((el): Box[] => {
    const { offsetLeft: l, offsetTop: t, offsetWidth: w, offsetHeight: h } = el;
    return w ? [[l * dpr, t * dpr, (l + w) * dpr, (t + h) * dpr]] : [];
  });
  show.lift = low && show.scene !== 'clock' ? ((2 * low) / H) * (show.scene === 'rx' ? 0.85 : 0.5) : 0;
}
/** 札を重ねない操作と表示 */
const COVERS = [$('#gps-sc'), tellB, note, $('.gps-h1'), $('#gps-home')];
const narrow = widthQuery('--max-760');
/** 解説を開く・替える・閉じる。k は時刻のシーンの 2 つの話の番号 */
function explain(k: number): void {
  show.explain(k);
  tellB.setAttribute('aria-pressed', String(k > 0));
  note.hidden = !k;
  const key = `${show.scene}${k}`;
  stage.dataset.tell = k ? key : '';
  for (const p of note.querySelectorAll('p')) p.hidden = p.dataset.k !== key;
  next.hidden = show.scene !== 'clock';
  next.textContent = k === 2 ? '前へ' : '次へ';
  note.dataset.n = String(show.scene === 'clock' ? 2 : 1);
  sync();
  size();
  wake();
}
const set = (el: HTMLElement, v: string): void => {
  if (el.textContent !== v) el.textContent = v;
};
function hud(): void {
  const sc = show.moving && show.scene === 'rx' ? '' : show.scene;
  if (stage.dataset.sc !== sc) {
    /* シーンごとにボタンの位置が違うので、札を避ける所を決め直す */
    stage.dataset.sc = sc;
    size();
  }
  stage.classList.toggle('gps-mv', show.moving);
  /* 札 */
  const on = new Set<number>();
  for (const t of show.tags.list) {
    const el = tagEls[t.i];
    on.add(t.i);
    el.hidden = false;
    const half = el.offsetWidth / 2 + 5,
      x = show.scene === 'rx' ? ((t.x + 1) / 2) * W : Math.max(half, Math.min(W - half, ((t.x + 1) / 2) * W));
    el.style.transform = `translate(${x.toFixed(1)}px,${(((1 - t.y) / 2) * H).toFixed(1)}px) translate(-50%,${show.scene === 'clock' ? '-50%' : '-100%'})`;
    el.style.opacity = String(t.a);
    el.classList.toggle('gps-off', world.off.has(t.i));
    el.tabIndex = show.scene === 'orbit' || show.scene === 'wave' ? 0 : -1;
    const em = el.lastElementChild as HTMLElement;
    em.hidden = t.ms === null;
    if (t.ms !== null) {
      /* 時刻のシーンでは、画面に出ている 2 つの時刻の差とそろえる */
      const v =
          show.scene === 'clock' ? (tenth(AT + world.err) - tenth(AT - flight(world.sats[t.i].r) / 1000)) / 10 : t.ms,
        a = Math.abs(v);
      set(
        em,
        `${a >= 1000 ? Math.round(v).toLocaleString('en-US').replace('-', '−') : v.toFixed(1).replace('-', '−')} ms`,
      );
    }
    el.classList.toggle(
      'gps-in',
      show.scene === 'wave' && t.a > 0.6 && t.ms !== null && t.ms >= flight(world.sats[t.i].r) - 1e-6,
    );
  }
  tagEls.forEach((el, i) => {
    if (!on.has(i)) el.hidden = true;
  });
  spot.hidden = !show.spot;
  if (show.spot)
    spot.style.transform = `translate(${(((show.spot[0] + 1) / 2) * W).toFixed(1)}px,${(((1 - show.spot[1]) / 2) * H).toFixed(1)}px) translate(-50%,-50%)`;
  km.hidden = !show.km;
  km.classList.toggle('gps-in', !!show.km?.done);
  if (show.km) {
    set(km, `${(Math.round(show.km.v / 1e5) * 100).toLocaleString('en-US')} km`);
    const half = km.offsetWidth / 2 + 6;
    km.style.transform = `translate(${Math.max(half, Math.min(W - half, ((show.km.x + 1) / 2) * W)).toFixed(1)}px,${(((1 - show.km.y) / 2) * H).toFixed(1)}px) translate(-50%,-50%)`;
  }
  if (show.scene === 'rx') {
    const got = new Set(show.fixed);
    for (const [i, b] of pipEls) {
      const off = world.off.has(i);
      const st = off ? 'off' : got.has(i) ? 'on' : show.isBlocked(world.sats[i]) ? 'wall' : 'wait';
      if (b.dataset.s === st) continue;
      b.dataset.s = st;
      b.setAttribute('aria-pressed', String(!off));
      b.title = `PRN ${world.sats[i].prn}：${STATE[st]}`;
      b.setAttribute('aria-label', b.title);
    }
    const e = show.error;
    set(acc, e === null ? '± ？ m' : `± ${e < 9.5 ? e.toFixed(0) : Math.round(e)} m`);
    acc.classList.toggle('gps-ok', e !== null);
  }
  if (show.scene === 'orbit') {
    sync();
    set(num, String(world.seen.length));
  }
  if (show.scene === 'wave') {
    for (const q of world.sats) {
      let d = rule.querySelector<HTMLElement>(`[data-i="${q.i}"]`);
      const f = flight(q.r),
        hit = world.seen.includes(q) && show.tau >= f;
      if (!d) {
        d = document.createElement('i');
        d.dataset.i = String(q.i);
        d.style.setProperty('--c', css(q.hue));
        rule.append(d);
      }
      d.textContent = String(q.prn);
      d.style.left = `${((f - 65) / 25) * 100}%`;
      d.classList.toggle('on', hit);
    }
    /* 番号が重なる所は段を分ける */
    const row = [-99, -99, -99, -99],
      w = rule.clientWidth;
    for (const q of [...world.seen].sort((a, b) => a.r - b.r)) {
      const x = ((flight(q.r) - 65) / 25) * w,
        k = Math.max(
          0,
          row.findIndex((v) => x - v > 25),
        );
      row[k] = x;
      rule.querySelector<HTMLElement>(`[data-i="${q.i}"]`)?.style.setProperty('--r', String(k));
    }
    rule.classList.toggle('gps-go', show.tau > 60);
    rule.style.setProperty('--t', String(Math.max(0, Math.min(1, (show.tau - 65) / 25))));
  }
  if (show.scene === 'clock') {
    strips.forEach((s, k) => {
      const l = show.locks[k];
      const lit = show.tell === 1;
      s.strip.draw(l, dpr, lit, world.off.has(s.i), show.tick);
      s.el.classList.toggle('on', l >= 1);
      set(
        s.t,
        world.off.has(s.i)
          ? ''
          : l >= 1 || (lit && l > 0)
            ? clock(AT - flight(world.sats[s.i].r) / 1000 - (1 - l) ** 3 * 9e-4, 4)
            : '··:··:··.····',
      );
    });
    set(own, clock(AT + world.err, 4));
    phone.classList.toggle('gps-ok', show.solved);
    set(
      okay,
      show.solved
        ? '正確'
        : show.locks.filter((v) => v >= 1).length === 3 && show.main.some((q) => world.off.has(q.i))
          ? '？'
          : '',
    );
    if (document.activeElement !== slider || !show.held) slider.value = String(clockPos(world.err));
  }
}
const loop = frameLoop(
  (dt) => {
    if (cv.clientWidth !== W || cv.clientHeight !== H) size();
    show.tick += dt;
    show.step(dt, still, playing);
    paint.draw(show.shot(dpr, still));
    hud();
    return vis;
  },
  { maxDt: 0.05 },
);
let vis = true;
const wake = (): void => {
  if (vis && !gl.lost) loop.resume();
};
/** 図の代わりに知らせを出す */
const say = (text: string): void => {
  stage.classList.remove('gps-on');
  $('#gps-msg').textContent = text;
};
const gl = watchGL(cv, { lost: () => say(GL_LOST), text: say }, { kept: () => false, stop: () => loop.cancel() });

/* ---------- 操作 ---------- */
let drag: { x: number; y: number; moved: boolean; man: boolean; id: number } | null = null;
const at = (e: PointerEvent): [number, number] => {
  const r = cv.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2];
};
let mask: ReturnType<typeof landMask> | null = null;
/** 近い陸へ寄せる */
function land(lat: number, lon: number): [number, number] {
  const m = mask;
  if (!m || isLand(m, lat, lon)) return [lat, lon];
  for (let r = 0.5; r < 40; r += 0.7)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI,
        y = Math.max(-84, Math.min(84, lat + r * Math.sin(a))),
        x = lon + (r * Math.cos(a)) / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
      const w = ((x + 540) % 360) - 180;
      if (isLand(m, y, w)) return [y, w];
    }
  return [lat, lon];
}
function place(e: PointerEvent): void {
  const p = show.pick(...at(e));
  if (!p) return;
  if ('x' in p) show.walk(p.x, p.z);
  else {
    const to = land(p.lat, p.lon);
    show.move(...to);
    sync();
  }
}
/** 図を用意できてから、図の上の操作を受ける */
function listen(): void {
  cv.addEventListener('pointerdown', (e) => {
    if (show.moving && show.scene === 'rx') return;
    const [x, y] = at(e),
      m = show.manAt(),
      man = show.scene === 'rx' && Math.hypot(((x - m.x) * W) / 2, ((y - m.y) * H) / 2) < Math.max(34, m.r / dpr);
    drag = { x: e.clientX, y: e.clientY, moved: false, man, id: e.pointerId };
    cv.setPointerCapture(e.pointerId);
    wake();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) {
      if (show.scene === 'rx') {
        const [x, y] = at(e),
          m = show.manAt();
        cv.style.cursor = Math.hypot(((x - m.x) * W) / 2, ((y - m.y) * H) / 2) < 40 ? 'move' : '';
      }
      return;
    }
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    if (drag.man) place(e);
    else {
      show.rotate(dx, e.pointerType === 'touch' && show.scene !== 'rx' ? 0 : dy);
      drag.x = e.clientX;
      drag.y = e.clientY;
    }
  });
  const end = (e: PointerEvent): void => {
    if (drag && e.type === 'pointerup' && !drag.moved) place(e);
    drag = null;
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[e.key];
    if (!d) return;
    e.preventDefault();
    show.rotate(d[0], d[1]);
    wake();
  });
  slider.addEventListener('input', () => {
    show.held = true;
    const p = Number(slider.value);
    world.err = Math.abs(p) < 0.004 ? 0 : clockErr(p);
    wake();
  });
  for (const n of ['change', 'pointerup', 'blur'])
    slider.addEventListener(n, () => {
      show.held = false;
    });
  $('#gps-home').addEventListener('click', () => show.home());
}

async function main(): Promise<void> {
  paint = new Painter(cv);
  await paint.load(import.meta.env.BASE_URL);
  if (gl.lost) return;
  show = new Show(world, paint.town);
  sync();
  size();
  listen();
  stage.classList.add('gps-on');
  new Choice<Scene>($('#gps-sc'), (v) => {
    show.go(v);
    if (show.tell) explain(1);
    sync();
    size();
    if (still) stage.animate([{ opacity: 0 }, { opacity: 1 }], 250);
  });
  tellB.addEventListener('click', () => explain(show.tell ? 0 : 1));
  next.addEventListener('click', () => explain(show.tell === 2 ? 1 : 2));
  const shut = (): void => {
    explain(0);
    tellB.focus({ preventScroll: true });
  };
  $('#gps-shut').addEventListener('click', shut);
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && show.tell) shut();
  });
  const pp = $<HTMLButtonElement>('#gps-play');
  pp.setAttribute('aria-pressed', String(playing));
  pp.addEventListener('click', () => {
    playing = !playing;
    pp.setAttribute('aria-pressed', String(playing));
  });
  RM.addEventListener('change', () => {
    still = RM.matches;
  });
  onThemeChange(size);
  new IntersectionObserver((es) => {
    vis = es[es.length - 1].isIntersecting;
    wake();
  }).observe(cv);
  loop.start();
  /* 陸の形を読めなくても、押した所にそのまま置ける */
  mask = await loadLand(import.meta.env.BASE_URL).then(landMask, () => null);
}
mountHow($('#gps-how'));
main().catch((e: unknown) => {
  gl.fail(
    e,
    isUnsupportedGL(e)
      ? 'このブラウザでは WebGL2 を使えないため、図を表示できません。'
      : '図を準備できませんでした。ページを読み込み直してください。',
  );
});
