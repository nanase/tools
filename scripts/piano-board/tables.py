"""響板のモードと空気の応答から、ページが読む表（public/piano/<種類>.bin）を作る。

表の中身と読み方は src/lib/acoustics/piano/board-data.ts にある。
"""

import json

import numpy as np
from air import AROUND, C, RADIUS, RHO, at_points, distance, radiation, surface, velocity
from scipy.interpolate import CubicSpline
from scipy.signal import resample_poly
from scipy.signal.windows import kaiser

FS = 48000
N = 96000
# 音が届くまでの時間のうち、取り除く分 [s]
DELAY = 0.006
# 打った直後の応答の長さと、時刻 0 の前に残す長さ [点]
EARLY, LEAD = 2048, 128
# 表に入れるモードの周波数の上限 [Hz]
TOP = 9600
# ページの「低い側」の計算（モードを 1 つずつ鳴らす）の標本化の間引きと、受け持つ上限 [Hz]
DECIMATE, LOW = 16, 1400.0
# 「低い側」が受け持たない分を表す FIR の長さと数
REST_LEN, RESTS = 96, 18

# 板と梁の木材が失う分と音の分を合わせた損失係数（周波数ごと、実測の平均）
LOSS = [[60, 0.045], [120, 0.038], [200, 0.03], [400, 0.024], [1000, 0.023], [1300, 0.03], [1800, 0.022], [3000, 0.02], [10000, 0.02]]  # fmt: skip
# 鍵が底に当たった音: 縁に伝わる大きさ [dB]・低域通過の境目 [kHz] と次数・全体が動く分 [dB]・長さ [ms]・強さの指数・遅れ [s]
KNOCK = dict(edge=-23.18867672686669, cut=1.6538907828758762, order=3.999999328150807, whole=11.312312828442622,
             long=6.305803895824336, power=2.801772862833234, late=0.0025)  # fmt: skip
# 駒の力に掛ける補正 [dB]（鍵 × 周波数）。3 種類に共通
TONE = dict(
    k=[26.0, 34.0, 42.0, 50.0, 62.0, 74.0, 87.0, 100.0],
    f=[62.5, 88.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0],
    t=[
        [0.0, 0.0, 0.0, 0.52, -0.39, 0.65, -0.66, -0.87, -0.07],
        [0.0, 0.0, 0.0, -0.3, 0.28, 0.9, 0.29, -0.58, -0.14],
        [0.0, 0.0, 0.0, -0.46, 0.45, 1.07, 0.59, -1.02, -0.37],
        [0.0, 0.0, 0.0, -1.45, -1.46, 2.51, 1.71, -0.91, -0.47],
        [0.0, 0.0, 0.0, -1.32, -0.67, -0.37, 2.15, 0.34, 0.02],
        [0.0, 0.0, 0.0, -0.02, 0.23, 0.11, -0.38, 0.09, -0.01],
        [0.0, 0.0, 0.0, 0.01, 0.12, 1.72, 1.0, -1.34, -1.51],
        [0.0, 0.0, 0.0, 0.0, 0.01, -0.01, -0.72, 0.18, 0.55],
    ],
)


def db(x):
    return 10 * np.log10(x)


def at_log(f, table):
    t = np.array(table)
    return np.interp(np.log(f), np.log(t[:, 0]), t[:, 1])


def minimum_phase(gain, n):
    """大きさ（rfft の点）が gain で、最小位相のフィルタの周波数応答"""
    c, w = np.fft.irfft(np.log(gain), n), np.zeros(n)
    w[0] = w[n // 2] = 1
    w[1 : n // 2] = 2
    return np.exp(np.fft.rfft(c * w))


# ---------- 損失 ----------


def loss(work, kind, plate):
    """モードごとの損失係数の表 [[周波数, 値], …]。1.5 kHz より下は、まわりの点の音圧から、音として出ていく分を求める"""
    to = work / f"{kind}-loss.json"
    if to.exists():
        return json.loads(to.read_text())
    low = plate["f"] < 2000
    some = dict(plate, w=plate["w"][:, :, low])
    f, grid, out = plate["f"][low], np.arange(20, 1900, 4.0), 0
    for name, area in surface(kind):
        p = abs(radiation(work, kind, name, some, grid)) ** 2
        out = out + np.array([np.interp(x, grid, p[:, m]) for m, x in enumerate(f)]) * area
    use = f < 1500
    f, sound = f[use], (out / (RHO * C) / (2 * np.pi * f))[use]
    if kind == "upright":  # 低いモードは音の分が大きいので、木の分 1.6 % に足す
        t = np.clip((1500 - f) / 300, 0, 1)
        eta = (0.016 + sound) * t + at_log(f, LOSS) * (1 - t)
    else:  # 実測の平均に、まわりのモードの平均からの差を足す
        x = np.log2(f)
        near = np.exp(-0.5 * ((x[:, None] - x[None]) / 0.35) ** 2)
        eta = at_log(f, LOSS) + (sound - near @ sound / near.sum(1)) * np.clip((1500 - f) / 200, 0, 1)
        eta = np.maximum(eta, 0.009)
    high = plate["f"][plate["f"] >= f[-1] + 1][::20]
    table = [[round(float(a), 4), round(float(b), 5)] for a, b in zip(f, eta, strict=True)]
    table += [[round(float(a), 3), round(float(at_log(a, LOSS)), 5)] for a in high] + [[13000, 0.02]]
    to.write_text(json.dumps(table))
    return table


# ---------- 部屋の響きへ送る音 ----------


def send(work, kind, plate, eta_table):
    """部屋の響きへ送る音に掛ける補正 [dB]: まわりの平均の強さ ÷ 聴く位置の強さ。1/12 オクターブごと"""
    to = work / f"{kind}-send.json"
    if to.exists():
        return json.loads(to.read_text())
    low = plate["f"] < 2000
    some, f0, pb = dict(plate, w=plate["w"][:, :, low]), plate["f"][low], plate["pb"][:, low].T.astype(float)
    f, grid = np.arange(30, 1900, 2.0), np.arange(20, 1900, 4.0)
    move = velocity(f0, f, at_log(f0, eta_table) if kind == "concert" else 0.03)
    mean = 0
    for k in range(AROUND):
        r = radiation(work, kind, str(k), some, grid)
        r = np.stack([np.interp(f, grid, x.real) + 1j * np.interp(f, grid, x.imag) for x in r.T], 1)
        mean = mean + abs((move * r) @ pb) ** 2 / AROUND
    mean = mean * (RADIUS / distance(kind)) ** 2
    ears = abs(sum((move * radiation(work, kind, x, some, f)) @ pb for x in "LR")) ** 2 / 4
    a, b = (np.cumsum(np.r_[0, x[:, :60].mean(1)]) for x in (mean, ears))
    half = np.maximum(4, f * (2 ** (0.083 / 2) - 1))
    i, j = np.searchsorted(f, f - half), np.searchsorted(f, f + half)
    g = db((a[j] - a[i]) / (b[j] - b[i])) + db(0.5)  # 床の上の半分にだけ音が出る
    top, t = g[f > 450].mean(), np.clip((f - 1100) / 500, 0, 1)
    g = g * (1 - t) + top * t
    at = 30 * 2 ** (np.arange(292) / 48)
    table = dict(f=[round(float(x), 2) for x in at], db=[round(float(x), 1) for x in np.interp(at, f, g)])
    to.write_text(json.dumps(table))
    return table


# ---------- 鍵ごとの応答 ----------


def edge_points(plate, back=0.08):
    """鍵ごとの、手前の縁から back [m] の点"""
    x = np.clip(plate["xb"], 0.05, 1.3)
    return x, np.interp(x, [0, 1.40], plate["front"]) + back


def responses(work, kind, plate, eta_table):
    """1 N の力 → 聴く位置の音圧。駒（鍵ごと）・手前の縁（鍵ごと）・響板の全体の 3 つと、減衰する振動の放射"""
    f0 = plate["f"].astype(float)
    eta = at_log(f0, eta_table)
    f = np.fft.rfftfreq(N, 1 / FS)
    use = np.nonzero((f > 20) & (f < TOP))[0]
    w = 2 * np.pi * f[use]
    step = 2.5
    grid = np.arange(0, 9620, step)
    grid[0] = 1
    lam = -eta * np.pi * f0 + 2j * np.pi * f0 * np.sqrt(1 - eta**2 / 4)
    whole = plate["w"].astype(float).sum((0, 1)) * plate["dx"] ** 2
    edge = at_points(plate, *edge_points(plate)).astype("f4")
    shapes = [plate["pb"].T.astype("f4"), edge.T, whole[:, None].astype("f4")]
    out, decaying = [[], [], []], []
    for seed, ear in ((3, "L"), (4, "R")):
        r = radiation(work, kind, ear, plate, grid) * np.exp(2j * np.pi * grid * DELAY)[:, None]
        H = [np.zeros((N // 2 + 1, s.shape[1]), complex) for s in shapes]
        for i in range(0, len(w), 2000):
            u = w[i : i + 2000, None]
            x = u[:, 0] / 2 / np.pi / step
            j = np.minimum(x.astype(int), len(grid) - 2)
            v = (x - j)[:, None]
            move = 1j * u / ((2 * np.pi * f0) ** 2 * (1 + 1j * eta) - u**2) * ((1 - v) * r[j] + v * r[j + 1])
            for h, s in zip(H, shapes, strict=True):
                h[use[i : i + 2000]] = move @ s
        for h, o in zip(H, out, strict=True):
            o.append(_noise_tail(h, f, seed, at_log(9000.0, eta_table)))
        decaying.append(_decaying(r[::4], grid[::4], lam))
    return f0, eta, lam, whole, edge, [np.stack(o, -1).astype("f4") for o in out], decaying


def _noise_tail(H, f, seed, eta):
    """9 kHz より上はモードを求めていないので、6〜8.5 kHz の大きさから、減衰する雑音で続ける"""
    H = H * (1 / np.sqrt(1 + (f / 9000) ** 24))[:, None]
    h = np.fft.irfft(H, N, axis=0)
    mine = slice(None) if H.shape[1] == 88 else slice(69, 70)  # 雑音は 88 鍵の分を作り、全体の応答には 1 本だけ使う
    level = np.sqrt((abs(H[(f > 6000) & (f < 8500)]) ** 2).mean(0))
    t, g = np.arange(N) / FS, np.random.default_rng(seed)
    for c in 9000 * 2 ** (np.arange(4) / 4 + 0.125):
        noise = np.fft.rfft(g.standard_normal((N, 88)) * np.exp(-np.pi * c * eta * t)[:, None], axis=0)[:, mine]
        m, part = (f >= c * 2**-0.125) & (f < c * 2**0.125), np.zeros_like(H)
        part[m] = noise[m] / np.sqrt((abs(noise[m]) ** 2).mean(0)) * level * (c / 7200) ** -0.5
        h += np.roll(np.fft.irfft(part, N, axis=0), int(0.003 * FS), axis=0)
    return h.T


def _decaying(r, grid, lam):
    """減衰しながら揺れるモード（複素の極 lam）の、速さ → 音圧。時間の応答を極の値で積分する"""
    r = r / np.sqrt(1 + (grid / 9000) ** 24)[:, None]
    n = 2 * (len(grid) - 1)
    q = np.fft.irfft(r, n, axis=0)
    t = np.arange(n) / n / 10
    t[t > 0.05] -= 0.1
    end = np.minimum(0.075, 0.010 + 2 / np.maximum(-lam.real, 1))  # 遅れて届く音ほど大きく数えてしまうので切る
    cut = np.clip((end[None] * 1.25 - t[:, None]) / (end[None] * 0.25), 0, 1) * (t > -0.004)[:, None]
    grow = np.exp(np.minimum(-t[:, None] * lam.real[None], 30))
    return (q * cut * grow * np.exp(-1j * t[:, None] * lam.imag[None])).sum(0)


def sources(work, kind, plate, eta_table):
    """表に入れる値（丸める前）"""
    f0, eta, lam, whole, edge, h, R = responses(work, kind, plate, eta_table)
    k = KNOCK
    low_pass = lambda f: 10 ** (k["edge"] / 20) / np.sqrt(1 + (f / k["cut"] / 1000) ** (2 * k["order"]))
    f = np.fft.rfftfreq(N, 1 / FS)
    first = N
    for i, x in enumerate(h):
        x = x.astype(float)
        x[:, 67200:] *= np.clip(1 - np.arange(N - 67200) / 9600, 0, 1)[None, :, None]
        e = (x**2).sum(-1)
        first = min(first, int(np.maximum(0, (e > e.max(1, keepdims=True) * 1e-3).argmax(1) - 24).min()))
        h[i] = x

    # 「低い側」の計算（DECIMATE 点に 1 点）が出す音。全部の応答との差を、短い FIR の組で表す
    hop, m = DECIMATE / FS, f0 < LOW
    low = f < 4000
    iw = 2j * np.pi * np.maximum(f[low], 1e-3)
    coth = lambda z: hop / 2 / np.tanh(z * hop / 2)
    made = []
    for r in R:
        a = (r * lam / (lam - np.conj(lam)))[m] * np.exp(lam[m] * first / FS)
        made.append(coth(iw[:, None] - lam[m]) * a + coth(iw[:, None] - lam[m].conj()) * np.conj(a))
    fl = f[low]
    some = (fl > 25) & (fl < 1500)
    fq = fl[some][::4]
    weight = np.where(fq < 1060, 1, np.where(fq < 1150, 0.3, 0.1))
    basis = np.exp(-2j * np.pi * fq[:, None] * hop * np.arange(REST_LEN)) * hop * weight[:, None]
    basis = np.r_[basis.real, basis.imag]
    solve = np.linalg.pinv(np.r_[basis, np.eye(REST_LEN) * 1e-3 * np.linalg.norm(basis) / REST_LEN**0.5])
    firs = []
    for c, y in enumerate(made):
        full = np.fft.rfft(np.roll(h[0][:, :, c], -first, axis=1), axis=1)[:, low]
        rest = np.clip((1450 - fq) / 300, 0, 1) * (full - (y @ plate["pb"][:, m].T.astype(float)).T)[:, some][:, ::4] * weight
        firs.append(solve @ np.r_[rest.real.T, rest.imag.T, np.zeros((REST_LEN, 88))])
    u, s, v = np.linalg.svd(np.concatenate(firs), full_matrices=False)

    def cut(x, gain=None):
        x = np.roll(x, LEAD - first, axis=1)
        if gain is not None:
            x = np.fft.irfft(np.fft.rfft(x, axis=1) * gain[None, :, None], N, axis=1)
        return x[:, :EARLY]

    whole_gain = 10 ** (k["whole"] / 20)
    n = int((f0 < TOP).sum())
    return dict(f=f0[:n], eta=eta[:n], R=np.stack(R)[:, :n], pb=plate["pb"][:, :n].astype(float),
                pe=(edge.astype(float) * low_pass(f0))[:, :n], pu=whole[:n] * whole_gain,
                h0=cut(h[0]), h1=cut(h[1], low_pass(f)), h2=cut(h[2], np.full(len(f), whole_gain)),
                fir=(u[:, :RESTS] * s[:RESTS]).T * hop, mix=v[:RESTS].T)  # fmt: skip


# ---------- 丸めて書く ----------


class Writer:
    """初めの 4 バイトが見出し（JSON）の長さ、次が見出し、続きが値。見出しの at に、値の名前・形・型・位置を並べる"""

    def __init__(self):
        self.at, self.parts, self.size = [], [], 0

    def put(self, name, x, kind):
        b = np.ascontiguousarray(x).astype("<" + kind).tobytes()
        b += b"\0" * (-len(b) % 4)
        self.at.append([name, list(x.shape), kind, self.size])
        self.parts.append(b)
        self.size += len(b)

    def rows(self, name, x, bits):
        """行ごとの最大の値をそろえ、bits ビットの整数にする"""
        s = abs(x).max(-1, keepdims=True) / (2 ** (bits - 1) - 1)
        s[s == 0] = 1
        self.put(name + ".s", s[..., 0], "f4")
        self.put(name, np.round(x / s), f"i{bits // 8}")

    def wave(self, name, x, every, block=64):
        """波形（鍵 × 時間 × 左右）。every 点に 1 点にし、block 点ごとに 2^(e/4) で割って 8 ビットにする"""
        y = resample_poly(x.astype(float), 1, every, axis=1)
        m = -(-y.shape[1] // block)
        y = np.pad(y, ((0, 0), (0, m * block - y.shape[1]), (0, 0))).reshape(len(x), m, block, 2)
        top = np.maximum(abs(y).max(2), abs(y).max() * 2**-30)
        e = np.ceil(np.log2(top / 127) * 4).astype(int)
        base = int(e.max())
        self.put(name + ".e", np.maximum(e - base, -127), "i1")
        self.put(name, np.round(y / 2 ** (np.maximum(e, base - 127)[:, :, None] / 4)), "i1")
        return base

    def bytes(self, head):
        h = json.dumps(head | dict(at=self.at), separators=(",", ":")).encode()
        h += b" " * (-len(h) % 4)
        return len(h).to_bytes(4, "little") + h + b"".join(self.parts)


def _knots(x, count, split):
    """値を残す鍵。低音と高音の駒の区間ごとに、あいだを補った値の誤差がいちばん大きい鍵を順に足す"""
    ks = [[0, split // 3, 2 * split // 3, split - 1], [split, split + (88 - split) // 3, split + 2 * (88 - split) // 3, 87]]
    while sum(map(len, ks)) < count:
        gap = []
        for k in ks:
            y = x[k[0] : k[-1] + 1]
            d = CubicSpline(k, x[k])(np.arange(k[0], k[-1] + 1)) - y
            gap.append(db((d**2).sum(1) / (y**2).sum(1) + 1e-9))
        i = int(np.concatenate(gap).argmax())
        ks[i >= split] = sorted([*ks[i >= split], i])
    return ks


def pack(s, sent, split):
    """表のファイルの中身（board-data.ts の parseBoard が読む形）"""
    f, w = s["f"], Writer()
    pb, pe = _knots(s["pb"][:, f < 2500], 38, split), _knots(s["pe"][:, f < 1500], 30, split)
    h1 = [sorted({*range(0, split, 2), split - 1}), sorted({*range(split, 88, 2), 87})]
    w.put("f", f, "f4")
    w.rows("eta", s["eta"][None], 16)
    # 音圧はおよそ周波数の 2 乗に比例して大きくなるので、割ってから丸める
    w.rows("rad", np.stack([x for r in s["R"] for x in (r.real, r.imag)]) / f**2, 16)
    w.rows("pu", s["pu"][None], 16)
    w.rows("pb", s["pb"][sum(pb, [])].T, 8)
    w.rows("pe", s["pe"][sum(pe, [])][:, f < 5000].T, 8)
    w.rows("mix", s["mix"], 16)
    w.rows("fir", s["fir"], 16)
    e = dict(h0=w.wave("h0", s["h0"], 2), h1=w.wave("h1", s["h1"][sum(h1, [])], 6), h2=w.wave("h2", s["h2"], 2))
    k = KNOCK
    return w.bytes(dict(send=sent, n=len(f), keys=dict(pb=pb, pe=pe, h1=h1), exp=e, dec=dict(h0=2, h1=6, h2=2), lead=LEAD,
                        tb=k["long"], a=k["power"], t0=k["late"], lp=[k["edge"], k["cut"], k["order"]], bal=TONE))  # fmt: skip


def read(data):
    """表のファイルを読む（見出しと、名前 → 値）"""
    n = int.from_bytes(data[:4], "little")
    head = json.loads(data[4 : 4 + n])
    return head, {k: np.frombuffer(data, "<" + t, int(np.prod(s)), 4 + n + at).reshape(s) for k, s, t, at in head["at"]}
