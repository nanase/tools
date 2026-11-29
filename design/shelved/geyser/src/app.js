/* 間欠泉のデザイン案の操作（2 回目） */
(() => {
  const $ = (s) => document.querySelector(s);
  const PH = { fill: '水が溜まる', heat: '温まる', over: '溢れ出す', erupt: '噴出', steam: '蒸気の噴出' };
  const CAP = {
    fill: ['噴出で空になった導管', '周りの地層から流れ込む地下水'],
    heat: ['地下の熱で底から上がる水温', '上の冷たい水で消える泡'],
    over: ['沸点に届いた水から出る泡', '泡に押されて口から溢れる水'],
    erupt: ['溢れた分だけ軽くなった水柱', '圧力が下がり一気に沸騰する下の水'],
    steam: ['水を出し切った後の蒸気', '再び流れ込み始める地下水'],
  };
  const opt = { heat: 0.3e6, tin: 85, kin: 4, neck: 0.012, patm: 77000, trap: 0 };
  let gm, hist, evs, cur, acc;
  const build = (state) => { gm = makeGeyser({ ...opt }); if (state) gm.setState(state); };
  // 表示用の状態（なめらかにした値と粒）
  const D = { p: null, topD: 0, H: 0, steam: 0, inRate: 0, subNeck: -10, bub: [], drops: [], puffs: [] };
  const reset = () => { build(REC.start); hist = REC.hist.map((r) => r.slice()); evs = REC.ev.map((e) => e.slice()); cur = null; acc = { n: 0, top: 0, out: 0 }; D.p = null; D.H = 0; D.bub.length = D.drops.length = D.puffs.length = 0; };
  reset();
  let play = true, speed = 0, v = 'a', mult = 1;
  // 自動の速さ: 噴出の前後は実際の速さ、待つ間は 60 倍。段で切り替えず 1 秒ほどでなめらかに変える
  const target = () => (speed ? speed : { erupt: 1, over: 2, steam: 3, fill: 60, heat: 60 }[gm.st.phase] ?? 60);
  const DT = 0.05;
  function advance(sec) {
    let n = Math.min(1200, Math.round(sec / DT));
    while (n-- > 0) {
      gm.step(DT);
      const t = gm.st.t;
      acc.n++; acc.top += gm.st.top; acc.out += gm.st.outRate;
      if (acc.n >= 10 / DT) { hist.push([Math.round(t), +(acc.top / acc.n).toFixed(2), Math.round(acc.out / acc.n)]); if (hist.length > 1200) hist.shift(); acc = { n: 0, top: 0, out: 0 }; }
      if (gm.st.phase === 'erupt') { if (!cur) cur = { t, m: 0 }; cur.m += gm.st.outRate * DT; cur.end = t; }
      else if (cur && t - cur.end > 30) { evs.push([Math.round(cur.t), Math.round(cur.end - cur.t), Math.round(cur.m)]); cur = null; }
    }
  }
  /** 均した分布を時間でもならす（τ 0.4 秒） */
  function smooth(rdt) {
    const p = gm.profile(0.25), a = 1 - Math.exp(-rdt / 0.4);
    if (!D.p) D.p = { dz: p.dz, nd: p.nd, fw: Float64Array.from(p.fw), tw: Float64Array.from(p.tw), ts: Float64Array.from(p.ts), al: Float64Array.from(p.al) };
    for (const k of ['fw', 'tw', 'ts', 'al']) for (let i = 0; i < p.nd; i++) {
      if (k !== 'fw' && p.fw[i] < 0.05) continue;
      if (k !== 'fw' && D.p.fw[i] < 0.05) { D.p[k][i] = p[k][i]; continue; }
      D.p[k][i] += (p[k][i] - D.p[k][i]) * a;
    }
    const c = gm.c, topD = Math.max(0, c.depth - gm.st.top);
    D.topD += (topD - D.topD) * a;
    const Ht = VW.jetH(gm.st.outRate, gm);
    D.H += (Ht - D.H) * (1 - Math.exp(-rdt / (Ht > D.H ? 0.6 : 1.5)));
    const sw = gm.st.phase === 'steam' ? 1 : gm.st.phase === 'erupt' ? 0.7 : cl(gm.st.steamRate * 0.3, 0, 0.4);
    D.steam += (sw - D.steam) * (1 - Math.exp(-rdt / 1.2));
    D.inRate += (gm.st.inRate - D.inRate) * a;
    const k7 = Math.round(7 / 0.25); D.subNeck = D.p.fw[k7] > 0.3 ? D.p.tw[k7] - D.p.ts[k7] : -10;
  }
  const cl = (x, a, b) => Math.max(a, Math.min(b, x));
  const rnd = Math.random;
  /** 粒を進める（表示の時間 rdt 秒） */
  function particles(rdt) {
    const p = D.p, c = gm.c;
    // 泡: 泡の割合が多い所に生まれ、毎秒 2.2 m で上がる。沸点に届いた所で膨らみ、冷たい所で縮んで消える
    for (let k = 0; k < p.nd; k++) {
      if (p.fw[k] < 0.5 || p.al[k] < 0.004) continue;
      const d = (k + 0.5) * p.dz, wdt = VW.halfW(gm, d) * 2, rate = Math.min(40, p.al[k] * wdt * 60);
      if (rnd() < rate * rdt) D.bub.push({ d: d + (rnd() - 0.5) * p.dz, u: rnd() * 2 - 1, r: 1.6 + rnd() * 1.4 });
    }
    for (const b of D.bub) {
      b.d -= 2.2 * rdt;
      const k = Math.floor(b.d / p.dz);
      if (k >= 0 && k < p.nd) { const sub = p.tw[k] - p.ts[k]; b.r *= Math.exp(rdt * (sub > -0.6 ? 0.25 : sub < -4 ? -1.6 : -0.3)); }
      b.u += (rnd() - 0.5) * 0.6 * rdt;
      b.u = cl(b.u, -1, 1);
    }
    D.bub = D.bub.filter((b) => b.d > D.topD + 0.05 && b.r > 0.5 && b.r < 5).slice(-500);
    // 水しぶき: 高さ H に届く速さで口から打ち上げる（重力 9.8 m/s²）
    if (D.H > 0.6) {
      const vy0 = Math.sqrt(2 * 9.8 * D.H), nEm = Math.min(30, 4 + D.H * 0.6) * rdt * 30;
      for (let i = 0; i < nEm; i++) D.drops.push({ x: (rnd() - 0.5) * 1.2, y: 0.5, vx: (rnd() - 0.5) * vy0 * 0.34, vy: vy0 * (0.7 + rnd() * 0.32) });
    }
    for (const q of D.drops) { q.vy -= 9.8 * rdt; q.x += q.vx * rdt + 0.8 * rdt; q.y += q.vy * rdt; }
    D.drops = D.drops.filter((q) => q.y > 0).slice(-700);
    // 湯気: 口と水柱から出て、上がりながら広がり薄れる
    const em = D.steam * 6 + (D.H > 1 ? 2 : 0) + (gm.st.phase === 'heat' || gm.st.phase === 'fill' ? 0.4 : 0);
    for (let i = 0; i < em * rdt * 4; i++) { const yy = Math.max(1, D.H * rnd()); D.puffs.push({ x: (rnd() - 0.5) * (2 + yy * 0.2), y: yy, r: 2.5 + rnd() * 3 + yy * 0.08, a: 1, vy: 2 + D.steam * 6 + rnd() * 2 }); }
    for (const q of D.puffs) { q.y += q.vy * rdt; q.x += 1.6 * rdt; q.r += 2.2 * rdt; q.a -= 0.16 * rdt; q.vy *= 1 - 0.3 * rdt; }
    D.puffs = D.puffs.filter((q) => q.a > 0.02).slice(-260);
  }
  const hms = (t) => { const s = Math.floor(t), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  let lastMeter = 0;
  function meters(now) {
    if (now - lastMeter < 250) return;
    lastMeter = now;
    const st = gm.st, p = D.p, kb = p.nd - 1;
    $('#gy-clock').textContent = `経過 ${hms(st.t)}`;
    $('#gy-x').textContent = `× ${mult < 9.5 ? mult.toFixed(1) : Math.round(mult)}`;
    $('#m-h').innerHTML = `${D.H.toFixed(0)}<small>m</small>`;
    $('#m-tb').innerHTML = p.fw[kb] > 0.3 ? `${p.tw[kb].toFixed(1)}<small>°C</small>` : '—';
    $('#m-ts').innerHTML = p.fw[kb] > 0.3 ? `${p.ts[kb].toFixed(1)}<small>°C</small>` : '—';
    const n = evs.length;
    $('#m-iv').innerHTML = n > 1 ? `${Math.round((evs[n - 1][0] - evs[n - 2][0]) / 60)}<small>分</small>` : '—';
    for (const li of document.querySelectorAll('#gy-ph li')) li.classList.toggle('on', li.dataset.p === st.phase);
    for (const bt of document.querySelectorAll('#gy-sb button')) bt.setAttribute('aria-pressed', String(bt.dataset.p === st.phase));
    $('#gy-cap').innerHTML = `<b>${PH[st.phase]}</b>${CAP[st.phase].map((s) => `<span>${s}</span>`).join('')}`;
    const rows = evs.slice(-5).reverse().map((e, i, a) => `<tr><td>${hms(e[0])}</td><td>${Math.floor(e[1] / 60)} 分 ${String(e[1] % 60).padStart(2, '0')} 秒</td><td>${(e[2] / 950).toFixed(1)} m³</td><td>${a[i + 1] ? `${Math.round((e[0] - a[i + 1][0]) / 60)} 分` : '—'}</td></tr>`);
    $('#gy-log').innerHTML = rows.join('');
    $('#gy-led').className = `led${play ? ' on' : ''}`;
  }
  function draw(now) {
    const o = { a: {}, b: { kx: 22, compact: true, cx: 0.55 }, c: {}, d: { mag: true, cx: 0.3 } }[v];
    VW.sec($('#gy-sec'), gm, D, o);
    VW.bc($('#gy-bc'), gm, D, {});
    VW.tl($('#gy-tl'), hist, evs, gm.st.t, gm);
    meters(now);
  }
  let last = performance.now();
  function loop(now) {
    const rdt = Math.min(0.1, (now - last) / 1000); last = now;
    if (play) {
      mult = Math.exp(Math.log(mult) + (Math.log(target()) - Math.log(mult)) * (1 - Math.exp(-rdt / 0.8)));
      advance(rdt * mult);
    }
    smooth(play ? rdt : 1);
    particles(play ? rdt : 0);
    draw(now);
    requestAnimationFrame(loop);
  }
  VW.pal(); smooth(1); requestAnimationFrame(loop);
  // 操作
  const setPlay = (p) => { play = p; $('#gy-play').classList.toggle('on', p); $('#gy-playT').textContent = p ? '一時停止' : '再生'; };
  $('#gy-play').onclick = () => setPlay(!play);
  $('#gy-reset').onclick = () => { reset(); smooth(1); setPlay(true); };
  $('#gy-speed').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; speed = +b.dataset.v; for (const q of $('#gy-speed').children) q.setAttribute('aria-pressed', String(q === b)); };
  $('#gy-sb').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; build(REC.states[b.dataset.p]); D.p = null; smooth(1); setPlay(false); };
  for (const ch of document.querySelectorAll('.chips[data-k]')) ch.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    for (const q of ch.children) q.setAttribute('aria-pressed', String(q === b));
    opt[ch.dataset.k] = +b.dataset.v;
    build(gm.getState());
  };
  const TXT = {
    a: '左に断面、右に同じ深さの目盛りで水温と沸点を並べる案',
    b: '水温と沸点の図を大きくし、断面は細い帯にする案',
    c: '案 A に段階のボタンと説明を足し、押した段階の状態で止める案',
    d: '断面の狭窄部を拡大鏡で見せ、泡が膨らむか消えるかを大きく描く案',
  };
  const setV = (x) => { v = x; $('#gy').dataset.v = x; $('#rv-t').textContent = TXT[x]; for (const q of $('#rv-case').children) q.setAttribute('aria-pressed', String(q.dataset.v === x)); };
  $('#rv-case').onclick = (e) => { const b = e.target.closest('button'); if (b) setV(b.dataset.v); };
  setV('a');
  $('#rv-th').onclick = () => { const c = document.documentElement, dark = c.dataset.theme ? c.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; c.dataset.theme = dark ? 'light' : 'dark'; };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => VW.pal());
  new MutationObserver(() => VW.pal()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  // しくみ
  const STEPS = [
    ['深いほど高い沸点', ['上の水の重さで上がる圧力', '地表 93 °C、深さ 20 m で約 130 °C'], 'curve'],
    ['底から温まる水', ['地下の熱い岩からの熱', '上の冷たい水で消える泡'], 'heat'],
    ['溢れ出す', ['沸点に届いた水から出る泡', '泡に押されて口から溢れる水'], 'over'],
    ['沸騰の連鎖', ['溢れた分だけ軽くなる水柱', '圧力が下がり沸点を超える下の水'], 'chain'],
    ['噴出', ['水と蒸気が狭窄部を一気に通過', '高さ 30〜55 m（オールド・フェイスフル）'], 'erupt'],
    ['再び溜まる', ['水を出し切った後の蒸気', '周りの地層から流れ込む地下水'], 'fill'],
  ];
  const ic = {
    curve: '<path class="ax" d="M8 6V50H56"/><path class="ht" d="M14 10Q28 26 46 46"/><path class="tm" d="M14 10Q20 30 26 46"/>',
    heat: '<path class="bx" d="M24 4V50H36V4"/><rect class="fc" x="25" y="30" width="10" height="19"/><rect class="fb" x="25" y="14" width="10" height="16"/><path class="ht" d="M22 52q2-2 0-4M30 52q2-2 0-4M38 52q2-2 0-4"/><circle class="bb" cx="30" cy="26" r="2"/>',
    over: '<path class="bx" d="M24 10V50H36V10"/><rect class="fh" x="25" y="10" width="10" height="39"/><circle class="bb" cx="28" cy="20" r="2"/><circle class="bb" cx="32" cy="32" r="2.4"/><path class="fl" d="M24 10q-6 0-10 6M36 10q6 0 10 6"/>',
    chain: '<path class="bx" d="M24 10V50H36V10"/><rect class="fh" x="25" y="22" width="10" height="27"/><path class="ar" d="M48 20V44M44 40l4 4 4-4"/><circle class="bb" cx="28" cy="30" r="2.4"/><circle class="bb" cx="32" cy="40" r="2.4"/><circle class="bb" cx="29" cy="46" r="2"/>',
    erupt: '<path class="bx" d="M24 30V52H36V30"/><path class="fj" d="M26 30L22 4H38L34 30Z"/><path class="g0" d="M8 30H52"/>',
    fill: '<path class="bx" d="M24 4V50H36V4"/><rect class="fb" x="25" y="36" width="10" height="13"/><path class="ar" d="M8 44H22M18 40l4 4-4 4"/>',
  };
  $('#gy-st').innerHTML = STEPS.map(([t, ps, k], i) => `<li><svg viewBox="0 0 60 54" aria-hidden="true">${ic[k]}</svg><div><h3>${i + 1} ${t}</h3>${ps.map((p) => `<p>${p}</p>`).join('')}</div></li>`).join('');
  globalThis.__gy = { get gm() { return gm; }, D, setV, setPlay, advance, get mult() { return mult; } };
})();
