/**
 * 核図表のエントリポイント: 平面図と立体図・核種の詳細・崩壊系列（タイムライン・路線図・原子の粒）・検索と代表の核種・表示の設定・全画面。
 * 核種のデータ（nuclides.json）は最初の描画を待たせないよう、後から読む
 */

import { perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, esc } from '@lib/ui/dom';
import { initFullscreen } from '@lib/ui/fullscreen';
import { fx, POP_IN, RM } from '@lib/ui/motion';
import { forget, store, stored, storeToggle } from '@lib/ui/store';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { Chart, type Theme } from './chart';
import { css, fg, legendItems, MODES, type Mode, mix, type RGB, rgb } from './colors';
import { type Nuclide, type Row, Table } from './data';
import { type Atom, chainFor, type Graph, graph, populations, type Sink, seedAtoms, summary, TimeAxis } from './decay';
import { detailHtml } from './detail';
import { dur, durTick, hl, hlOf, name, pct, share, shareFine, sym, YEAR } from './format';
import { layoutRoute, RH, routeSvg, sectorPath } from './route';
import { search } from './search';
import { type HeightMode, Terrain } from './terrain';

initToolPage();

const NOTE =
  '値は NUBASE2020（白金 182 とホルミウム 164 の割合は IAEA の値で、アクチニウム 227 の発見年は FRIB の値で補正）。拡大すると、2 番目の崩壊の三角形と、半減期が推定値、上限か下限だけ、または不明の核種を囲む破線が表示されます。「仮定」の分岐は、表の割合が足りない・多すぎる・下限だけのときに計算で決めた割合です。崩壊系列は基底状態どうしをつなぎ、核異性体を通る経路は省いています。例えばウラン系列のプロトアクチニウム 234 は、実際には主に半減期 1.16 分の核異性体を通ります。系列を拡大した図で選択を解除するには × か Esc を使います。';
const HEIGHT_NOTE: Record<HeightMode, string> = {
  e: '高さ　核子あたりの結合エネルギーの谷（約 6.3 MeV 未満は同じ高さ）',
  v: '高さ　同じ質量数での最小質量からの差（核子あたり。約 0.89 MeV 以上は同じ高さ）',
  t: '高さ　半減期の対数（最上段は安定核種。約 5 ナノ秒以下と不明は最下段）',
};
const PLAY_ICON = 'M4 2l9 6-9 6z',
  PAUSE_ICON = 'M3 2h3v12H3zM10 2h3v12h-3z';
/** タイムラインを 1 回流しきる時間 ms（再生速度） */
const PLAY_MS = 16000;

const panel = $('.nc-pn'),
  stage = $('#nc-stage'),
  host = $('#nc-host'),
  detail = $('#nc-detail'),
  chainEl = $('#nc-chain'),
  ls = $('#nc-ls'),
  track = $('#nc-track'),
  front = $<HTMLCanvasElement>('#nc-front'),
  seek = $<HTMLInputElement>('#nc-seek'),
  jump = $<HTMLSelectElement>('#nc-jump'),
  playBtn = $('#nc-play'),
  most = $('#nc-most'),
  totalsEl = $('#nc-totals'),
  q = $<HTMLInputElement>('#nc-q'),
  ps = $<HTMLSelectElement>('#nc-ps'),
  md = $<HTMLSelectElement>('#nc-md'),
  hm = $<HTMLSelectElement>('#nc-hm'),
  viewBtn = $('#nc-vb'),
  viewPop = $('#nc-vp'),
  msg = $('#nc-msg');

/** 図の上に短いメッセージを表示する（検索で見つからないときなど）。入力し直すか 6 秒で消える */
let msgTimer = 0;
function notice(text: string): void {
  clearTimeout(msgTimer);
  msg.textContent = text;
  msg.hidden = !text;
  if (text) msgTimer = window.setTimeout(() => notice(''), 6000);
}

/** 図に使う CSS の値。暗い配色かどうかはページの CSS の --nc-dark で知る */
function readTheme(): Theme {
  const v = cssVars();
  return {
    ink: v('--ink'),
    ink2: v('--ink-2'),
    ink3: v('--ink-3'),
    line: v('--line'),
    line2: v('--line-2'),
    surface: v('--surface'),
    accent: v('--accent'),
    sans: v('--sans', 'sans-serif'),
    dark: v('--nc-dark') === '1',
  };
}

void import('./nuclides.json')
  .then((m) => start(new Table(m.default as unknown as Row[])))
  .catch((e: unknown) => {
    $('#nc-load').textContent = '核種のデータを読み込めませんでした。ページを再読み込みしてください。';
    throw e;
  });

function start(t: Table): void {
  $('#nc-load').hidden = true;
  let cur: Nuclide | null = null,
    g: Graph | null = null,
    rare = false,
    solid = false,
    /** 系列が収まるように寄っている（全体表示に戻すと外れる） */
    focusGroup = false;

  /* ---------- タイムラインと原子の割合 ---------- */
  let pop: ((t: number) => number[]) | null = null,
    sinks: Sink[] = [],
    axis: TimeAxis | null = null,
    amounts: number[] = [],
    nowSec = 0,
    progress = 0,
    playing = false,
    playFrame = 0,
    baseBand: HTMLCanvasElement | null = null,
    atomList: Atom[] = [];

  const chart = new Chart(
    t,
    host,
    $<HTMLCanvasElement>('#nc-cv'),
    $('#nc-tip'),
    {
      onSel: (r) => select(r),
      onKey: (r) => select(r),
      over: () => atoms((r) => chart.pos(r), chart.v.s, false),
      tipMore: (r) => {
        const i = g?.by.get(r)?.index;
        return pop && i != null ? `<span>原子の割合　${share(amounts[i])}</span>` : '';
      },
      onView: () => zoomed(),
    },
    readTheme(),
  );
  /* 拡大・移動している間は、タッチの縦の動きを図の移動に使う（style.css の nc-zoomed） */
  const zoomed = (): void => {
    chart.cv.classList.toggle('nc-zoomed', chart.free);
  };
  chart.reduced = RM.matches;
  RM.addEventListener('change', () => {
    chart.reduced = RM.matches;
  });
  const terrain = new Terrain(t, $<HTMLCanvasElement>('#nc-terrain'), chart, {
    onSel: (r) => select(r),
    over: () => atoms((r) => terrain.pos(r), terrain.s, true),
  });
  const paint = (): void => {
    if (solid) terrain.paint();
    else chart.paint();
  };

  /* ---------- 凡例と注 ---------- */
  function legend(): void {
    const sw = (c: string, l: string, cls = '', st = '') =>
      `<span class="nc-lg"><i${cls ? ` class="${cls}"` : ''} style="${st || `background:${c}`}"></i>${l}</span>`;
    let html = '';
    for (const it of legendItems(chart.mode, chart.T.dark)) {
      if (it.kind === 'swatch') html += sw(it.color, it.label);
      else if (it.kind === 'tri') {
        /* 立体ではマスの三角形を描かない */
        if (!solid) html += sw('', it.label, 'nc-tri', `--a:${it.a};--b:${it.b}`);
      } else if (it.ticks.every(([x]) => x == null))
        html += `<span class="nc-rmp"><i style="background:${it.bg}"></i><span>${it.ticks.map(([, l]) => `<em>${l}</em>`).join('')}</span></span>`;
      else
        html += `<span class="nc-rmp nc-hb"><i style="background:${it.bg}"></i><span class="nc-abs">${it.ticks.map(([x, l]) => `<em style="left:${((x ?? 0) * 100).toFixed(1)}%">${l}</em>`).join('')}</span></span>`;
    }
    if (solid) html += '<span class="nc-lg">床面　N 中性子数・Z 陽子数</span>';
    if (pop)
      html +=
        '<span class="nc-lg"><i class="nc-pie"></i>扇形　原子の割合</span><span class="nc-lg">外周　崩壊の種類</span>';
    $('#nc-lg').innerHTML = html;
    const nodes = pop && g ? g.nodes : [];
    $('#nc-nt').textContent =
      (solid ? `${HEIGHT_NOTE[terrain.heightMode]}　` : '') +
      (solid && g && chart.lines.beta ? '系列の表示中は β 安定線を省略　' : '') +
      (pop ? '初期原子数に対する割合（放出粒子を除外）　白い粒は動きの目安（割合は駅の扇形と数値）　' : '') +
      (nodes.some((n) => n.r.k !== 'S' && !n.r.s) ? '半減期不明の核種は 10⁻²¹ 秒と仮定　' : '') +
      (nodes.some((n) => n.r.k === 'L') ? '半減期が上限か下限だけの核種は、その値を半減期と仮定　' : '') +
      (nodes.some((n) => n.r.k === 'E') ? '半減期が推定の核種は推定値で計算　' : '') +
      NOTE;
  }

  /* ---------- 詳細 ---------- */
  function details(isoOpen = false): void {
    if (!cur || !g) return;
    const mid =
      cur !== g.root && cur.k !== 'S'
        ? '<button type="button" class="nc-vb nc-here" id="nc-here">この核種を起点にした系列</button>'
        : '';
    detail.innerHTML = detailHtml(t, cur, { dark: chart.T.dark, mid, isoOpen });
    detail.scrollTop = 0;
    detail.querySelector<HTMLElement>('[data-close]')?.addEventListener('click', () => select(null));
    detail.querySelector<HTMLElement>('#nc-here')?.addEventListener('click', () => select(cur, true));
  }

  /* ---------- 表示の範囲 ---------- */
  let lastW = 0,
    lastH = 0;
  function frame(animate: boolean): void {
    chart.stop();
    chart.resize();
    const group = focusGroup ? g : null;
    lastW = host.clientWidth;
    lastH = host.clientHeight;
    if (solid) {
      terrain.frame(group);
      return;
    }
    const move = (v: typeof chart.v) => {
      if (animate) chart.fly(v, 460);
      else {
        chart.v = v;
        chart.paintV();
        zoomed();
      }
    };
    if (!group) {
      move(chart.fitView());
      return;
    }
    const ns = group.nodes.map((n) => n.r.n),
      zs = group.nodes.map((n) => n.r.z),
      m = group.nodes.length > 1 ? 1.45 : 3;
    move(
      chart.fitView([Math.min(...ns) - m, Math.min(...zs) - m, Math.max(...ns) + m, Math.max(...zs) + m], 62, {
        l: 38,
        r: 12,
        t: 12,
        b: 27,
      }),
    );
  }

  const syncPs = (r: Nuclide | null): void => {
    ps.value = r ? `${r.z},${r.n}` : '';
    if (ps.selectedIndex < 0) ps.value = '';
  };

  /**
   * 核種を選ぶ（null で選択解除）。系列の中の核種なら系列はそのままで詳細だけ替える。
   * fresh なら、その核種を起点に系列を作り直す。retain なら経過時間を保つ（「まれな分岐」の切り替え）
   */
  function select(r: Nuclide | null, fresh = false, retain = false): void {
    chart.tip.hidden = true;
    chart.hov = null;
    if (!r && !cur) {
      paint();
      return;
    }
    if (!r) chart.stop();
    cur = chart.sel = r;
    syncPs(cur);
    q.classList.remove('nc-ng');
    q.value = '';
    notice('');
    if (!fresh && r && g?.by.has(r)) {
      details();
      mark(true);
      if (!focusGroup) {
        focusGroup = true;
        frame(true);
      } else paint();
      return;
    }
    const oldTime = retain ? nowSec : 0;
    pause();
    pop = null;
    atomList = [];
    rows = [];
    g = chart.g = null;
    stage.classList.toggle('nc-selected', !!r);
    stage.classList.remove('nc-series');
    detail.hidden = !r;
    chainEl.hidden = true;
    focusGroup = !!r;
    if (r) {
      g = chart.g = chainFor(t, r, rare);
      details();
      if (r.k !== 'S') {
        stage.classList.add('nc-series');
        chainEl.hidden = false;
        const omitted = g.nodes.some((n) => n.omitted > 0),
          limit = $('#nc-limit');
        limit.textContent = omitted
          ? `起点からの到達率 ${g.cut < 1e-6 ? pct(g.cut) : `${Number((100 * g.cut).toPrecision(2))} %`} 未満の核種を省略`
          : '';
        limit.hidden = !omitted;
        rareBtn.hidden = !rare && graph(t, r, 1e-12).nodes.length === g.nodes.length;
        const branched = g.nodes.some((n) => n.out.length > 1 || (n.out.length && (n.fission || n.untracked)));
        $('#nc-sum').textContent = (branched ? '主な経路　' : '') + summary(g);
        lay(g);
        initTime(oldTime);
        mark(false);
      }
    }
    legend();
    if (r) frame(true);
    else {
      /* 詳細と系列が消えても、拡大していれば左上を基準に同じ画面の座標を保つ。全体表示なら新しい大きさで全体を出す */
      const old = { ...chart.v },
        h = chart.h,
        wasFree = chart.free;
      chart.resize();
      if (wasFree) {
        chart.v = { ...old, y: old.y - (chart.h - h) / old.s };
        chart.free = Math.abs(chart.fitView().s - chart.v.s) > chart.v.s * 0.01;
      } else {
        chart.v = chart.fitView();
        chart.free = false;
      }
      zoomed();
      if (solid) terrain.resizeCanvas();
      lastW = host.clientWidth;
      lastH = host.clientHeight;
      paint();
    }
  }

  /* ---------- 平面と立体 ---------- */
  function switchView(value: boolean): void {
    if (value === solid) return;
    solid = value;
    chart.hov = null;
    chart.tip.hidden = true;
    chart.cv.hidden = solid;
    terrain.cv.hidden = $('#nc-height').hidden = !solid;
    legend();
    frame(false);
  }
  new Choice<'2' | '3'>($('#nc-view'), (v) => switchView(v === '3'));
  new Choice<'orbit' | 'pan'>($('#nc-drag'), (v) => {
    terrain.pan = v === 'pan';
  });
  const savedHeight = stored('nc-hm');
  if (typeof savedHeight === 'string' && [...hm.options].some((o) => o.value === savedHeight)) {
    hm.value = savedHeight;
    terrain.heightMode = savedHeight as HeightMode;
  }
  hm.addEventListener('change', () => {
    terrain.heightMode = hm.value as HeightMode;
    if (hm.value === 'e') forget('nc-hm');
    else store('nc-hm', hm.value);
    terrain.frame(focusGroup ? g : null, false);
    legend();
  });

  /* ---------- 色分けと線 ---------- */
  const savedMode = stored('nc-md');
  if (typeof savedMode === 'string' && MODES.some(([k]) => k === savedMode)) {
    md.value = savedMode;
    chart.setMode(savedMode as Mode);
  }
  md.addEventListener('change', () => {
    chart.setMode(md.value as Mode);
    if (md.value === 'decay') forget('nc-md');
    else store('nc-md', md.value);
    terrain.invalidate();
    legend();
  });
  for (const [id, k] of [
    ['#nc-lm', 'magic'],
    ['#nc-lb', 'beta'],
  ] as const) {
    const b = $(id);
    new Toggle(b, {
      onChange: (on) => {
        chart.lines[k] = on;
        chart.paint();
        terrain.invalidate();
      },
    });
    storeToggle(b);
  }
  const rareBtn = $('#nc-rare'),
    rareT = new Toggle(rareBtn, {
      key: 'nc-rare',
      onChange: (on) => {
        rare = on;
        if (g) select(g.root, true, true);
      },
    });
  rare = rareT.on;

  /* ---------- 検索と代表の核種 ---------- */
  const qTitle = q.title;
  q.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const word = q.value.trim(),
      hit = search(t, word);
    q.classList.toggle('nc-ng', !hit);
    q.title = hit ? qTitle : '該当する核種なし';
    if (!hit) {
      notice(word ? `「${word}」に当てはまる核種はありません（例: U-238・ウラン238・炭素14・Tc-99m）。` : '');
      return;
    }
    select(hit.r, true);
    if (!hit.iso) return;
    /* 核異性体は図に置かないので、基底状態の詳細の「核異性体」を開いて知らせる */
    const label = `${hit.r.sy}-${hit.r.a}${hit.iso}`,
      it = hit.r.iso.find((x) => x[0] === hit.iso);
    details(true);
    notice(
      it
        ? `${label} は核異性体（半減期 ${hlOf(it[1], it[2], it[3])}）です。図には基底状態だけを置くので、${name(hit.r)} の詳細の「核異性体」に載せています。`
        : `${label} は表にありません。核異性体は半減期 1 ミリ秒以上のものだけを、${name(hit.r)} の詳細の「核異性体」に載せています。`,
    );
  });
  q.addEventListener('input', () => {
    q.classList.remove('nc-ng');
    q.title = qTitle;
    notice('');
  });
  ps.addEventListener('change', () => {
    if (!ps.value) return;
    const [z, n] = ps.value.split(',').map(Number);
    select(t.at(z, n) ?? null, true);
  });

  /* ---------- 拡大と縮小・全画面 ---------- */
  for (const [id, k] of [
    ['#nc-zo', 1 / 1.5],
    ['#nc-zi', 1.5],
  ] as const)
    $(id).addEventListener('click', () => {
      if (solid) terrain.zoom(chart.w / 2, chart.h / 2, k);
      else chart.zoomAt(chart.w / 2, chart.h / 2, k);
    });
  $('#nc-zr').addEventListener('click', () => {
    focusGroup = false;
    frame(true);
  });
  initFullscreen({
    root: panel,
    btn: $<HTMLButtonElement>('#nc-fs'),
    esc: () => viewPop.hidden === true,
    change: () => {
      scrollState();
      band();
    },
  });

  /* ---------- 「表示」のポップアップ ---------- */
  function setPopup(on: boolean): void {
    if (on === !viewPop.hidden) return;
    viewBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      const ph = viewBtn.closest<HTMLElement>('.ph');
      if (ph) viewPop.style.top = `${ph.offsetTop + ph.offsetHeight + 6}px`;
      viewPop.hidden = false;
      fx(viewPop, POP_IN, 160);
    } else viewPop.hidden = true;
  }
  viewBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setPopup(viewPop.hidden === true);
  });
  document.addEventListener('pointerdown', (e) => {
    const el = e.target as Node;
    if (!viewPop.contains(el) && !viewBtn.contains(el)) setPopup(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || viewPop.hidden) return;
    e.preventDefault();
    setPopup(false);
    viewBtn.focus();
  });

  /* ---------- 路線図 ---------- */
  let rows: { el: SVGGElement; r: Nuclide; sector: SVGPathElement; label: SVGTextElement }[] = [],
    routeHeight = 0,
    routeSpans: { l: number; r: number; row: number }[] = [],
    routePages = 0;
  const measure = document.createElement('canvas').getContext('2d');
  function lay(gr: Graph): void {
    if (measure) measure.font = `700 11px ${chart.T.sans}`;
    const L = layoutRoute(gr, (s) => measure?.measureText(s).width ?? s.length * 7, ls.clientWidth, rare);
    ls.innerHTML = routeSvg(L, chart.T.dark, cur);
    routeSpans = L.spans;
    routeHeight = L.height;
    ls.classList.toggle('nc-tall', routeHeight > 3 * RH);
    stage.style.setProperty('--nc-extra', `${(Math.min(3, L.height / RH) - 1) * RH}px`);
    rows = [...ls.querySelectorAll<SVGGElement>('.nc-st')].map((el) => {
      const r = t.list[Number(el.dataset.k)];
      el.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          select(r);
        }
      });
      el.addEventListener('mouseenter', () => {
        if (drag) return;
        chart.hov = r;
        paint();
      });
      el.addEventListener('mouseleave', () => {
        chart.hov = null;
        paint();
      });
      /* ポインタはドラッグと見分けて pointerup で選ぶ。detail が 0 の click はキーボードなど */
      el.addEventListener('click', (e) => {
        if (e.detail === 0) select(r);
      });
      return {
        el,
        r,
        sector: el.querySelector('.nc-sec') as SVGPathElement,
        label: el.querySelector('.nc-share') as SVGTextElement,
      };
    });
    ls.scrollTop = 0;
    ls.scrollLeft = 0;
    scrollState();
  }
  function mark(reveal: boolean): void {
    for (const { el, r } of rows) {
      el.classList.toggle('nc-cur', cur === r);
      el.setAttribute('aria-pressed', String(cur === r));
      if (reveal && cur === r) {
        const p = el.getBoundingClientRect(),
          b = ls.getBoundingClientRect();
        if (p.left < b.left || p.right > b.right || p.top < b.top || p.bottom > b.bottom)
          ls.scrollBy({
            left: p.left + p.width / 2 - b.left - b.width / 2,
            top: routeHeight <= 3 * RH ? 0 : p.top + p.height / 2 - b.top - b.height / 2,
            behavior: RM.matches ? 'instant' : 'smooth',
          });
      }
    }
  }
  /** 路線図の高さ（3 段まで。全画面では画面に合わせて増やす）と、端の影・送りのボタン */
  function scrollState(): void {
    if (!g || !routeHeight || chainEl.hidden) return;
    const maxRows = routeHeight / RH,
      cap = panel.classList.contains('fs-on') ? Math.max(3, Math.floor((innerHeight - 575) / RH)) : 3,
      visible =
        maxRows <= 3
          ? Math.max(
              1,
              ...routeSpans
                .filter((s) => s.r >= ls.scrollLeft && s.l <= ls.scrollLeft + ls.clientWidth)
                .map((s) => s.row),
            )
          : Math.min(maxRows, cap);
    routePages = visible;
    const h = visible * RH;
    if (maxRows <= 3 && ls.scrollTop) ls.scrollTop = 0;
    ls.style.height = `${h}px`;
    const gutter = ls.offsetHeight - ls.clientHeight;
    if (gutter > 0) ls.style.height = `${h + gutter}px`;
    const up = ls.scrollTop > 1,
      down = ls.scrollTop + h < routeHeight - 1;
    track.classList.toggle('nc-above', up);
    track.classList.toggle('nc-below', down && maxRows > 3);
    $('#nc-vbtn').hidden = maxRows <= cap;
    $<HTMLButtonElement>('#nc-up').disabled = !up;
    $<HTMLButtonElement>('#nc-down').disabled = !down;
    const left = ls.scrollLeft > 1,
      right = ls.scrollLeft + ls.clientWidth < ls.scrollWidth - 1;
    track.classList.toggle('nc-left', left);
    track.classList.toggle('nc-right', right);
    $('#nc-hbtn').hidden = !left && !right;
    $<HTMLButtonElement>('#nc-prev').disabled = !left;
    $<HTMLButtonElement>('#nc-next').disabled = !right;
  }
  /* 縦のホイールはページに渡す。Shift を押した縦のホイールだけ横に送る（ブラウザが横に変えた入力はそのまま） */
  ls.addEventListener(
    'wheel',
    (e) => {
      if (!e.shiftKey || e.deltaX || !e.deltaY || e.ctrlKey || e.metaKey) return;
      if (ls.scrollWidth <= ls.clientWidth) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? ls.clientWidth : 1;
      e.preventDefault();
      ls.scrollLeft += e.deltaY * unit;
    },
    { passive: false },
  );
  let drag: { id: number; x: number; y: number; l: number; t: number; st: Element | null; moved?: boolean } | null =
    null;
  ls.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    ls.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      l: ls.scrollLeft,
      t: ls.scrollTop,
      st: (e.target as Element).closest('.nc-st'),
    };
  });
  ls.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = drag.x - e.clientX,
      dy = drag.y - e.clientY;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    ls.classList.add('nc-drag');
    ls.scrollLeft = drag.l + dx;
    if (routeHeight > 3 * RH) ls.scrollTop = drag.t + dy;
  });
  const dragEnd = (e: PointerEvent): void => {
    if (!drag || drag.id !== e.pointerId) return;
    const st = drag.st,
      click = !drag.moved && e.type === 'pointerup';
    drag = null;
    ls.classList.remove('nc-drag');
    if (st instanceof SVGElement && click) select(t.list[Number(st.dataset.k)]);
    else if (routeHeight > 3 * RH) ls.scrollTop = Math.round(ls.scrollTop / RH) * RH;
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) ls.addEventListener(ev, dragEnd);
  ls.addEventListener('scroll', scrollState);
  ls.addEventListener('scrollend', () => {
    if (!drag && routeHeight > 3 * RH) ls.scrollTop = Math.round(ls.scrollTop / RH) * RH;
  });
  for (const [id, d] of [
    ['#nc-prev', -1],
    ['#nc-next', 1],
  ] as const)
    $(id).addEventListener('click', () =>
      ls.scrollBy({ left: d * ls.clientWidth * 0.75, behavior: RM.matches ? 'instant' : 'smooth' }),
    );
  for (const [id, d] of [
    ['#nc-up', -1],
    ['#nc-down', 1],
  ] as const)
    $(id).addEventListener('click', () =>
      ls.scrollTo({
        top: (Math.round(ls.scrollTop / RH) + d * Math.max(1, routePages - 1)) * RH,
        behavior: RM.matches ? 'instant' : 'smooth',
      }),
    );

  /* ---------- 時間 ---------- */
  function initTime(t0 = 0): void {
    if (!g) return;
    const P = populations(g);
    pop = P.at;
    sinks = P.sinks;
    axis = new TimeAxis(g);
    /* 半減期が上限・下限・推定・不明の核種では、半減期の回数が仮定の値だと添える */
    const guessed = g.root.k !== 'M' && g.root.k !== 'S' ? '（仮定の半減期）' : '';
    jump.innerHTML = `<option value="">時刻の選択</option>${axis
      .jumps(g.root.t)
      .map(([s, l]) => `<option value="${s}">${l}${/^半減期/.test(l) ? guessed : ''}</option>`)
      .join('')}`;
    baseBand = null;
    atomList = seedAtoms(g);
    setTime(axis.unitAt(t0));
  }

  /** 原子の粒を前面の canvas に描く。pos は核種の画面の位置、s は 1 マスの px、three は立体図から呼んだか */
  const dots = front.getContext('2d');
  function atoms(pos: (r: Nuclide) => [number, number], s: number, three: boolean): void {
    if (three !== solid || !dots) return;
    const view = three ? terrain.cv : chart.cv;
    if (front.width !== view.width || front.height !== view.height) {
      front.width = view.width;
      front.height = view.height;
    }
    dots.resetTransform();
    dots.clearRect(0, 0, front.width, front.height);
    if (!atomList.length || !g) return;
    dots.scale(chart.d, chart.d);
    const clock = perfNow(),
      still = new Map<Nuclide, number>(),
      moving: [number, number][] = [];
    let transitioning = false;
    for (const p of atomList) {
      let to = 0;
      while (p.times[to + 1] <= nowSec) to++;
      if (p.to !== to) {
        p.to = to;
        p.last = clock + (Math.abs(to - p.index) > 1 ? p.delay : 0);
      }
      const step = Math.max(0, (clock - p.last) / 175);
      p.last = Math.max(p.last, clock);
      const delta = to - p.index;
      /* 動きを減らす設定では、着く先へ一度に移す */
      p.index = RM.matches || Math.abs(delta) <= step ? to : p.index + Math.sign(delta) * step;
      /* 系列の外まで進んだ後の巻き戻しも、粒が画面に戻るまで描き直す */
      if (p.index !== to) transitioning = true;
      const i = Math.floor(p.index),
        r = p.path[i];
      if (!r) continue;
      if (p.index === to) {
        still.set(r, (still.get(r) ?? 0) + 1);
        continue;
      }
      const b = p.path[i + 1],
        f = p.index - i;
      let [x, y] = pos(r);
      if (b) {
        const [u, v] = pos(b),
          /* 平面では、出る所と着く所をマスの縁に寄せて、半減期の文字を避ける */
          edge = three || s < 18 ? 0 : Math.min(0.38, (0.38 * s) / Math.max(Math.abs(u - x), Math.abs(v - y))),
          k = edge + (1 - 2 * edge) * f;
        x += (u - x) * k;
        y += (v - y) * k - (three ? 2 * Math.min(42, s * 0.92) * f * (1 - f) : 0);
      }
      const spread = Math.min(15, s * 0.28);
      moving.push([x + p.x * spread, y + p.y * spread]);
    }
    const c = dots;
    function dot(x: number, y: number, rad: number): void {
      c.beginPath();
      c.arc(x, y, rad, 0, 2 * Math.PI);
      c.lineWidth = 2.8;
      c.strokeStyle = '#fff';
      c.stroke();
      c.lineWidth = 1.6;
      c.strokeStyle = '#12171a';
      c.stroke();
      c.fillStyle = '#fff';
      c.fill();
    }
    /* 同じ核種で止まった粒は小さな点の列にまとめ、核種の名前と半減期を空ける */
    for (const [r, count] of still) {
      const [x, y] = pos(r),
        radius = Math.max(1.3, Math.min(2.4, s * 0.041)),
        pitch = radius * 2 + 2.6,
        besideMass = !three && s >= 44 && s < 84,
        span = s * (besideMass ? 0.46 : 0.64),
        n = Math.min(Math.ceil(Math.sqrt(count)), Math.max(1, Math.floor(span / pitch)));
      for (let i = 0; i < n; i++) {
        const dx = (i - (n - 1) / 2) * pitch + (besideMass ? s * 0.16 : 0),
          dy = three ? Math.min(7, s * 0.14) : s >= 84 ? -s * 0.21 : -s * 0.32;
        dot(x + dx, y + dy, radius);
      }
    }
    /* 動いている粒を最後に描き、止まった点に隠れないようにする */
    for (const [x, y] of moving) dot(x, y, Math.min(5, Math.max(3.2, s * 0.085)));
    if (transitioning) paint();
  }

  /** タイムライン: 系列の核種と系列の外の割合を積み上げたグラフ。描画の重い下地は大きさか系列が変わったときだけ描き直す */
  function band(): void {
    if (!g || !pop || !axis) return;
    const canvas = $<HTMLCanvasElement>('#nc-band'),
      w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = Math.min(2, devicePixelRatio || 1),
      T = chart.T;
    if (w <= 18 || h <= 21) {
      baseBand = null;
      canvas.width = 0;
      return;
    }
    const pad = 9,
      W = w - pad * 2,
      H = h - 21,
      ax = axis;
    if (!baseBand || canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      baseBand = document.createElement('canvas');
      baseBand.width = canvas.width = Math.round(w * d);
      baseBand.height = canvas.height = Math.round(h * d);
      const c = baseBand.getContext('2d');
      if (!c) return;
      c.scale(d, d);
      c.translate(pad, 2);
      const count = Math.ceil(W / 2),
        P = pop,
        samples = Array.from({ length: count + 1 }, (_, i) => P(ax.timeAt(i / count))),
        floor = new Float64Array(count + 1);
      c.fillStyle = T.line;
      c.fillRect(0, 0, W, H);
      c.font = `700 12px ${T.sans}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const labels: [string, number, number, string][] = [],
        layers: { r?: Nuclide; name?: string; color: RGB }[] = [
          ...g.nodes.map((n, j) => {
            const col = rgb(n.r, 'decay', T.dark);
            return { r: n.r, color: n.r.k !== 'S' && j % 2 ? mix(col, [55, 60, 65], 0.24) : col };
          }),
          ...sinks.map((s) => ({ name: s.name, color: s.color })),
        ];
      layers.forEach((n, j) => {
        let max = 0,
          at = 0;
        c.beginPath();
        for (let i = 0; i <= count; i++) {
          c.lineTo((i * W) / count, H * (1 - floor[i]));
          const v = samples[i][j];
          if (v > max) {
            max = v;
            at = i;
          }
        }
        if (max > (n.name ? 0.28 : 0.54)) {
          let l = at,
            r = at;
          const level = n.name ? 0.27 : 0.52;
          while (l > 0 && samples[l - 1][j] > level) l--;
          while (r < count && samples[r + 1][j] > level) r++;
          const m = Math.floor((l + r) / 2),
            label = n.name ?? (n.r ? sym(n.r) : '');
          if (((r - l) * W) / count > c.measureText(label).width + 10)
            labels.push([label, (m * W) / count, H * (1 - floor[m] - samples[m][j] / 2), fg(n.color)]);
        }
        for (let i = count; i >= 0; i--) {
          floor[i] += samples[i][j];
          c.lineTo((i * W) / count, H * Math.max(0, 1 - floor[i]));
        }
        c.closePath();
        c.fillStyle = css(n.color);
        c.fill();
        /* 同じ色の層（安定な核種どうしなど）を見分けられるよう、厚みのある所だけ上の縁に細い線を引く */
        c.beginPath();
        let on = false;
        for (let i = 0; i <= count; i++) {
          const x = (i * W) / count,
            y = H * Math.max(0, 1 - floor[i]);
          if (samples[i][j] * H > 0.6 && floor[i] < 0.999) {
            if (on) c.lineTo(x, y);
            else c.moveTo(x, y);
            on = true;
          } else on = false;
        }
        c.strokeStyle = T.surface;
        c.globalAlpha = 0.7;
        c.lineWidth = 1;
        c.stroke();
        c.globalAlpha = 1;
      });
      for (const [label, x, y, col] of labels) {
        c.fillStyle = col;
        c.fillText(label, x, y);
      }
      c.strokeStyle = T.line2;
      c.strokeRect(0, 0, W, H);
      c.font = `500 10.5px ${T.sans}`;
      c.fillStyle = T.ink2;
      const ticks = [0, g.root.t, ...[0.25, 0.5, 0.75, 1].map((u) => ax.timeAt(u))].sort((a, b) => a - b);
      let end = -10;
      for (const tk of ticks) {
        const x = ax.unitAt(tk) * W,
          label = durTick(tk),
          tw = c.measureText(label).width,
          cx = Math.max(tw / 2, Math.min(W - tw / 2, x));
        if (cx - tw / 2 < end + 7) continue;
        c.fillText(label, cx, H + 11);
        c.fillRect(x, H, 1, 4);
        end = cx + tw / 2;
      }
    }
    const c = canvas.getContext('2d');
    if (!c) return;
    c.resetTransform();
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.drawImage(baseBand, 0, 0);
    c.scale(d, d);
    const x = pad + progress * W;
    c.fillStyle = T.surface;
    c.fillRect(x - 2, 0, 4, H + 4);
    c.fillStyle = T.accent;
    c.fillRect(x - 1, 0, 2, H + 4);
    c.beginPath();
    c.roundRect(x - 5, H - 15, 10, 19, 4);
    c.fillStyle = T.surface;
    c.fill();
    c.strokeStyle = T.ink;
    c.lineWidth = 1.6;
    c.stroke();
    c.fillStyle = T.accent;
    c.fillRect(x - 1, H - 10, 2, 10);
  }

  /** 経過時間をタイムラインの位置 u（0〜1）にする。割合・駅の扇形・合計・最多の核種を書き替える */
  function setTime(u: number): void {
    if (!g || !pop || !axis) return;
    progress = Math.max(0, Math.min(1, u));
    nowSec = axis.timeAt(progress);
    const all = pop(nowSec),
      gr = g;
    amounts = all.slice(0, gr.nodes.length);
    const shown = sinks.filter(
      (n) =>
        n.key === 'omit' ||
        gr.nodes.some((x) => (n.key === 'sf' ? x.fission : x.untracked) > 0.00001) ||
        all[n.index] > 0.00001,
    );
    totalsEl.hidden = !shown.length;
    if (!shown.length) {
      totalsEl.textContent = '';
      totalsEl.dataset.last = '';
    } else {
      const html =
        `<span>図中の核種 <b>${esc(
          shareFine(
            Math.min(
              1,
              amounts.reduce((a, b) => a + b, 0),
            ),
          ),
        )}</b></span>` +
        shown
          .map(
            (n) =>
              `<span><i style="background:${css(n.color)}"></i>${n.name} <b>${esc(shareFine(all[n.index]))}</b></span>`,
          )
          .join('');
      if (totalsEl.dataset.last !== html) {
        totalsEl.innerHTML = html;
        totalsEl.dataset.last = html;
      }
    }
    const named = Math.abs(nowSec / 86400 - 1) < 1e-9 ? '1 日' : Math.abs(nowSec / YEAR - 1) < 1e-9 ? '1 年' : null,
      elapsed = named ?? dur(nowSec, 3);
    $('#nc-elapsed').textContent = elapsed;
    seek.value = String(Math.round(progress * 10000));
    seek.setAttribute('aria-valuetext', elapsed);
    for (const { el, r, sector, label } of rows) {
      const i = gr.by.get(r)?.index ?? 0,
        p = amounts[i],
        value = share(p);
      sector.setAttribute('d', sectorPath(p));
      if (label.textContent !== value) {
        label.textContent = value;
        el.setAttribute('aria-label', `${name(r)}　${hl(r)}　原子の割合 ${value}`);
      }
      el.classList.toggle('nc-present', p >= 0.0005);
    }
    const max = Math.max(...amounts),
      lead = gr.nodes[amounts.indexOf(max)];
    most.hidden = max < 0.0005;
    most.textContent = `最多　${sym(lead.r)}　${share(max)}`;
    most.dataset.index = String(lead.r.i);
    band();
    chart.refreshTip();
    paint();
  }

  function pause(): void {
    cancelAnimationFrame(playFrame);
    playing = false;
    playBtn.classList.remove('nc-on');
    playBtn.querySelector('span')?.replaceChildren('再生');
    playBtn.querySelector('path')?.setAttribute('d', PLAY_ICON);
  }
  function play(): void {
    if (playing) {
      pause();
      return;
    }
    if (progress >= 1 && g) {
      atomList = seedAtoms(g);
      setTime(0);
    }
    jump.value = '';
    playing = true;
    playBtn.classList.add('nc-on');
    playBtn.querySelector('span')?.replaceChildren('一時停止');
    playBtn.querySelector('path')?.setAttribute('d', PAUSE_ICON);
    let prev = perfNow();
    const step = (): void => {
      if (!playing) return;
      const now = perfNow();
      setTime(progress + Math.max(0, Math.min(120, now - prev)) / PLAY_MS);
      prev = now;
      if (progress >= 1) pause();
      else playFrame = requestAnimationFrame(step);
    };
    playFrame = requestAnimationFrame(step);
  }
  playBtn.addEventListener('click', play);
  $('#nc-reset').addEventListener('click', () => {
    pause();
    jump.value = '';
    if (g) atomList = seedAtoms(g);
    setTime(0);
  });
  seek.addEventListener('input', () => {
    pause();
    jump.value = '';
    setTime(Number(seek.value) / 10000);
  });
  jump.addEventListener('change', () => {
    if (!jump.value || !axis) return;
    pause();
    setTime(axis.unitAt(Number(jump.value)));
  });
  most.addEventListener('click', () => select(t.list[Number(most.dataset.index)]));

  /* ---------- 配色・幅の変化 ---------- */
  onThemeChange(() => {
    chart.recolor(readTheme());
    baseBand = null;
    legend();
    terrain.invalidate();
    if (cur) {
      details();
      if (pop && g) {
        lay(g);
        mark(false);
        setTime(progress);
      }
    }
  });
  /* 狭い画面では、詳細を系列の下へ移す */
  const narrow = widthQuery('--not-pc');
  const dock = (): void => {
    if (narrow.matches) chainEl.after(detail);
    else stage.append(detail);
  };
  dock();
  narrow.addEventListener('change', dock);
  new ResizeObserver(() => {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (w === lastW && h === lastH) return;
    lastW = w;
    lastH = h;
    if (!chart.flying) frame(false);
    else chart.resize();
    scrollState();
    band();
  }).observe(host);
  new ResizeObserver(() => {
    scrollState();
    band();
  }).observe($('#nc-plot'));
  legend();
}
