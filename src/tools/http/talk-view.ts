/** 「ブラウザとサーバのやり取り」の画面 */

import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$, esc, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { backdrop } from './art';
import { aboutHeader, type Exchange, type Header, HOUR, isImage, type Lang, type Mode, REASON } from './core';
import { html, PARTS } from './site';
import { explain, first, last, Talk } from './talk';

const SITE = 'www.example.com';
const kB = (n: number): string => `${(n / 1000).toFixed(1)} kB`;
/** ステータスの色 */
const tone = (s: number): string => (s < 300 ? 'ok' : s < 400 ? 'mv' : 'ng');
const headerRow = ([n, v, key]: Header): string =>
  `<button type="button" class="htp-l${key ? ' htp-key' : ''}" data-h="${n}" data-v="${esc(v)}"><b>${n}:</b> ${esc(v)}</button>`;

export function showTalk(): void {
  const k = new Talk(),
    site = $('#htp-site'),
    env = $('#htp-env'),
    /** 受け取ったページの HTML と URL。次のページの HTML が届くまでは前のページを残す */
    page = { html: '', url: '/', old: '', oldUrl: '/' };
  /** 表示しているページと、papers などを描いたときの状態 */
  let shown = '',
    shownUrl = '/',
    drawn = '',
    /** 前に描いた、ページを受け取った割合 */
    had = 0;
  /** ボタンの並びを作り直す。選んでいたボタンのフォーカスは同じ番号へ移す */
  function refill(el: HTMLElement, body: string): void {
    const on = document.activeElement as HTMLElement | null,
      inside = !!on && el.contains(on);
    el.innerHTML = body;
    if (inside)
      (
        el.querySelector<HTMLElement>(`[data-n="${on.dataset.n}"]`) ?? el.querySelector<HTMLElement>('.htp-on, button')
      )?.focus({
        preventScroll: true,
      });
  }

  /** リクエストとレスポンスの内容 */
  function papers(): void {
    const e = k.now,
      q = $('#htp-q'),
      s = $('#htp-s');
    q.innerHTML = `<div class="htp-1">${e.method} ${e.path} HTTP/1.1</div>${e.req.map(headerRow).join('')}${e.body ? `<div class="htp-body">${e.body}</div>` : ''}`;
    s.className = `htp-paper${k.arrived ? ` htp-${tone(e.status)}` : ''}`;
    s.innerHTML = k.arrived
      ? `<div class="htp-1">HTTP/1.1 ${e.status} ${REASON[e.status][0]}</div>${e.res.map(headerRow).join('')}<div class="htp-body">${e.size ? `本文 <span id="htp-got"></span>${kB(e.size)}` : '本文なし'}</div>`
      : `<div class="htp-1 htp-wait">${k.stage === 1 ? 'サーバで処理中' : k.stage === 2 ? 'レスポンスを受信中' : 'レスポンス待ち'}</div>`;
    setText('#htp-cap', e.cached ? '送信せず、キャッシュを使用' : '');
    $('#htp-pair').classList.toggle('htp-cached', !!e.cached);
  }
  const say = (text: string, label = ''): void => {
    $('#htp-about').innerHTML = `${label && `<b>${label}</b>`}${esc(text)}`;
  };
  /** 1 回の操作で続けて送ったもの。画像は 1 つにまとめる。前の記録を見ているときは、その表示と戻るボタンに替える */
  function steps(): void {
    const now = k.log.slice(k.visit.from, k.seen).map((e, i) => ({ e, n: k.visit.from + i })),
      images = now.filter(({ e }) => isImage(e)),
      pick = images.find(({ n }) => n === k.i) ?? images[0],
      chip = (e: Exchange, n: number, name: string, val: string | number, on: boolean): string =>
        `<button type="button" class="tg htp-${k.waits(n) ? 'rq' : e.cached ? 'ca' : tone(e.status)}${on ? ' htp-on' : ''}" data-n="${n}">${name} <b>${val}</b></button>`;
    $('.htp-win').classList.toggle('htp-past', k.past);
    refill(
      $('#htp-nav'),
      k.past
        ? '<span class="htp-pt">記録を表示中</span><button type="button" class="tg" data-new>最新に戻る</button>'
        : now
            .filter(({ e }) => !isImage(e))
            .map(({ e, n }) => chip(e, n, e.path, k.waits(n) ? '…' : e.status, n === k.i))
            .join('<span>→</span>') +
            (pick
              ? `<span>＋</span>${chip(pick.e, pick.n, '画像', images.filter(({ n }) => !k.waits(n)).length, pick.n === k.i)}`
              : ''),
    );
  }
  function list(): void {
    const all = k.log.slice(0, k.seen),
      net = all.filter((e) => !e.cached),
      /* 新しい 7 件。古いやり取りを見ているときは、それを含む 7 件 */
      top = Math.min(k.i, Math.max(0, all.length - 7));
    refill(
      $('#htp-log'),
      all
        .map((e, n) => {
          const wait = k.waits(n),
            size = wait ? '' : e.cached ? '0 kB' : e.size ? kB(e.size) : '本文なし';
          return `<button type="button" class="htp-r${n === k.i ? ' htp-on' : ''}" data-n="${n}"><span class="htp-m">${e.method}</span><span class="htp-p">${e.path}</span><span class="htp-c htp-${wait || e.cached ? 'ca' : tone(e.status)}">${wait ? '…' : e.cached ? 'キャッシュ' : e.status}</span><span class="htp-z">${size}</span></button>`;
        })
        .slice(top, top + 7)
        .reverse()
        .join(''),
    );
    setText(
      '#htp-sum',
      `リクエスト ${net.length} 回・本文 ${kB(net.reduce((a, e) => a + (e === k.now && k.waits(k.i) ? 0 : e.size), 0))}`,
    );
  }
  /** ブラウザの中のページ。HTML が届いたら文字と配置を、画像は届いた分だけ上から見せる */
  function paint(): void {
    const f = k.drawn,
      body = f > 0 ? page.html : page.old;
    shownUrl = f > 0 ? page.url : page.oldUrl;
    $('#htp-pg').style.setProperty('--k', String(k.progress));
    const fresh = shown !== body;
    if (fresh) {
      shown = body;
      site.innerHTML = body;
    }
    setText('#htp-url', SITE + shownUrl.replace(/^\/$/, ''));
    /* 前のページを残している間は、途中まで届いた姿も変えない */
    if (!f && !had && !fresh) return;
    had = f;
    const parts = $$(PARTS, site),
      n = Math.ceil(f * parts.length);
    parts.forEach((el, i) => {
      el.toggleAttribute('data-no', f > 0 && i >= n);
    });
    for (const el of $$('[data-img]', site)) {
      const g = k.imageDrawn(el.dataset.img ?? '');
      (el.firstElementChild as HTMLElement).style.clipPath =
        g >= 1 ? 'none' : `inset(0 0 ${((1 - g) * 100).toFixed(1)}% 0)`;
    }
  }
  function controls(): void {
    const e = k.now,
      play = !k.step && !k.full;
    for (const b of $$<HTMLButtonElement>('button', $('#htp-st'))) {
      const s = Number(b.dataset.s);
      b.setAttribute('aria-pressed', String(k.stage === s));
      b.disabled = k.past || s > last(e) || (!!e.cached && s < 3);
    }
    $<HTMLButtonElement>('#htp-pv').disabled = !k.hasPrev;
    const nx = $<HTMLButtonElement>('#htp-nx');
    nx.disabled = !k.hasNext;
    nx.classList.toggle('htp-go', k.step && !k.full && k.hasNext);
    const pp = $('#htp-pp');
    pp.classList.toggle('htp-on', !play);
    pp.setAttribute('aria-label', play ? '一時停止' : '再生');
    $<HTMLButtonElement>('#htp-back').disabled = k.history.length < 2;
  }
  function draw(): void {
    const e = k.now,
      { t, stage, full } = k,
      back = t > 1,
      x = back ? Math.max(0, 2 - t) : t,
      key = `${k.i} ${stage} ${k.arrived} ${k.seen} ${k.ended}`;
    if (drawn !== key) {
      drawn = key;
      steps();
      list();
      papers();
      const [label, text] = explain(k);
      say(text, label);
      env.className = `htp-env htp-${back ? tone(e.status) : 'rq'}`;
      setText('#htp-env span', back ? String(e.status) : `${e.method} ${e.path}`);
    }
    const got = document.getElementById('htp-got');
    if (got) got.textContent = !full && t < last(e) ? `${((e.size * Math.max(0, t - 2)) / 1000).toFixed(1)} / ` : '';
    env.hidden = !!e.cached || t > 2 || full;
    env.style.setProperty('--k', String(0.06 + 0.94 * x * x * (3 - 2 * x)));
    const flow = $('#htp-flow');
    flow.hidden = full || !!e.cached || !e.size || t <= 2 || t >= 3;
    flow.classList.toggle('htp-stop', !k.moving);
    paint();
    controls();
  }
  const loop = frameLoop(
    (dt) => {
      const on = k.move(dt);
      draw();
      return on;
    },
    { maxDt: 0.05, noNegative: true },
  );
  /** 状態が変わった後に描き直し、動いていれば続ける */
  function run(): void {
    if (RM.matches && k.moving) {
      /* 動きを減らす設定では、途中を見せずに次の位置へ移る */
      if (k.step) k.jump();
      else k.finish();
    }
    drawn = '';
    draw();
    if (k.moving) loop.resume();
  }
  function opened(): void {
    page.old = shown;
    page.oldUrl = shownUrl;
    page.html = html(k.visit.page, k.world.lang, k.world.seenNews);
    page.url = k.visit.url;
    had = 0;
    run();
  }
  const go = (path: string, o: { reload?: boolean; post?: boolean } = {}): void => {
    k.open(path, o);
    opened();
  };

  site.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-go],[data-post]');
    if (b?.dataset.go) go(b.dataset.go);
    else if (b?.dataset.post) go(b.dataset.post, { post: true });
  });
  const press = (id: string, f: () => void): void => $(id).addEventListener('click', f);
  press('#htp-re', () => go(k.visit.url, { reload: true }));
  press('#htp-back', () => {
    k.back();
    opened();
  });
  press('#htp-pp', () => {
    if (k.step || k.full) k.play();
    else k.pause();
    run();
  });
  press('#htp-nx', () => {
    k.next();
    run();
  });
  press('#htp-pv', () => {
    k.prev();
    run();
  });
  $('#htp-st').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-s]');
    if (!b) return;
    k.to([k.i, Math.max(first(k.now), Number(b.dataset.s))]);
    run();
  });
  $('#htp-pair').addEventListener('click', (e) => {
    const { h, v } = (e.target as Element).closest<HTMLElement>('[data-h]')?.dataset ?? {};
    if (h) say(aboutHeader(h, v), h);
  });
  for (const id of ['#htp-log', '#htp-nav'])
    $(id).addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-n],[data-new]');
      if (!b) return;
      if (b.dataset.n) k.view(Number(b.dataset.n));
      else k.finish();
      run();
    });
  new Choice<Lang>($('#htp-lang'), (v) => {
    k.world.lang = v;
    go(k.visit.url, { reload: true });
  });
  new Choice<Mode>($('#htp-mode'), (v) => {
    k.world.mode = v;
  });
  press('#htp-news', () => {
    k.world.news++;
    say('サーバのお知らせを書き換えました。トップを再読み込みすると届きます。');
  });
  press('#htp-hour', () => {
    k.world.now += HOUR + 1;
    say('1 時間が経過し、画像のキャッシュの有効期間が過ぎました。');
  });

  /* 狭い画面では、サーバの絵をブラウザの下の道の後ろに置く */
  const bg = $('#htp-bg'),
    way = $('#htp-way'),
    top = $('#htp-top'),
    narrow = widthQuery('--max-760'),
    lay = (): void => {
      (narrow.matches ? way : $('#htp-fig')).prepend(bg);
      if (narrow.matches) $('#htp-pair').before(top);
      else way.prepend(top);
      bg.innerHTML = backdrop('#htp-bg', narrow.matches);
    };
  narrow.addEventListener('change', lay);
  lay();
  /* 初めはトップページを開き終えた状態にする */
  k.open('/');
  k.finish();
  opened();
  say('水族館のメニューを押すと、通信が始まります。');
}
