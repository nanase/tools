"""厚さと木材を変えるための表（public/piano/<種類>-vary.bin）を作る。

標準の低いモード MODES 個で縮めた剛性と質量を、厚さの倍率の多項式にする。ページは標準のモードを組み合わせ直して、
1.8 kHz より下のモードを求め直す（src/lib/acoustics/piano/board-vary.ts）。それより上は、実際に解き直した響板から求めた
大きさの補正だけを持つ。
"""

import json
import zlib

import numpy as np
from air import radiation
from plate import Plate
from tables import DELAY, Writer, read

MODES = 180
# 縮めた行列を求める厚さの倍率と、補正を求めるために解き直す厚さの倍率
SCALES = [0.66667, 0.83333, 1, 1.16667, 1.33333]
SOLVED = [0.66667, 0.83333, 1, 1.33333]
WOODS = ["spruce", "fir"]
# 補正の周波数 [Hz]
CENTRES = [1900, 2400, 3000, 3800, 4800, 6000, 7600, 9500]
# 行列の目盛り
STEP = 0.004
# モードの速さ → 音圧の時間の応答: 標本化周波数・時刻 0 の前の点数・長さ
RATE, BEFORE, LENGTH = 5000, 5, 150
# 長さで切った分と丸めの誤差のうち、低い側（LOW [Hz] まで）を補う波形: 標本化周波数・時刻 0 の前の点数・長さ
LOW, LOW_RATE, LOW_BEFORE, LOW_LENGTH = 200, 500, 10, 40


def reduced(work, kind, plate):
    """標準のモードで縮めた剛性（標準の角周波数で割る）と質量: 木材 → (厚さ × 行 × 列) の組"""
    to = work / f"{kind}-reduced.npz"
    if not to.exists():
        normal = Plate(kind)
        f, V = normal.modes(MODES, 1.8)
        sign = np.sign((normal.bridge @ V * plate["pb"][:, :MODES]).sum(0))
        V, s = V * sign, 1 / (2 * np.pi * f)
        got = {f"{w}-{k}": [] for w in WOODS for k in "KM"}
        for w in WOODS:
            for h in SCALES:
                p = Plate(kind, scale=h, fir=w == "fir")
                got[f"{w}-K"].append(V.T @ (p.K @ V) * np.outer(s, s))
                got[f"{w}-M"].append(V.T @ (p.M @ V))
        np.savez(to, **{k: np.array(v) for k, v in got.items()})
    z = np.load(to)
    return {w: (z[f"{w}-K"], z[f"{w}-M"]) for w in WOODS}


def _levels(data):
    """表のファイルの、周波数ごと・鍵ごとの大きさ [dB]: 打った直後の音圧と、駒の動きやすさ"""
    head, a = read(data)
    e = a["h0.e"].astype(float)[:, :, None, :] + head["exp"]["h0"]
    h = (a["h0"] * 2 ** (e / 4)).reshape(88, -1, 2)
    f = np.fft.rfftfreq(4096, 1 / 24000)
    p = (abs(np.fft.rfft(h, 4096, axis=1)) ** 2).sum(2)
    pb, f0, eta = a["pb"] * a["pb.s"][:, None].astype(float), a["f"].astype(float), a["eta"][0] * float(a["eta.s"][0])
    g = np.geomspace(1600, 10800, 2000)
    w, w0 = 2 * np.pi * g, 2 * np.pi * f0[:, None]
    y = abs(pb.T**2 @ (1j * w / (w0**2 - w**2 + 1j * w * eta[:, None] * w0))) ** 2
    band = lambda x, v: np.array([10 * np.log10(v[:, (x >= c * 2**-0.17) & (x < c * 2**0.17)].mean(1)) for c in CENTRES])
    return band(f, p), band(g, y)


def correction(standard, solved):
    """高い側の補正 [dB]。solved(倍率, 木材) は解き直した響板の表。エゾマツの 0.83333 は、前後から補う"""
    p0, y0 = _levels(standard)
    got = {}
    for w in WOODS:
        for h in SOLVED:
            if w == "fir" and h == 0.83333:
                continue
            p, y = (p0, y0) if (w, h) == ("spruce", 1) else _levels(solved(h, w))
            got[w, h] = (p - p0).mean(1), (y - y0).mean(1)
    thin, one = 0.66667, 0.83333
    got["fir", one] = [got["spruce", one][i] + (got["fir", thin][i] - got["spruce", thin][i] + got["fir", 1][i]) / 2 for i in (0, 1)]
    table = lambda i: [[[0.0, *(round(float(x), 2) for x in got[w, h][i])] for h in SOLVED] for w in WOODS]
    return dict(f=[1500, *CENTRES], h=[round(h - 1, 5) for h in SOLVED], p=table(0), y=table(1))


def _response(work, kind, plate):
    """モードの速さ → 聴く位置の音圧の、時間の応答（モード × 左右 × 時間）。2.25 kHz より上を弱める"""
    n = 1000
    grid = np.arange(n // 2 + 1) * RATE / n
    grid[0] = 1
    some, out = dict(plate, w=plate["w"][:, :, :MODES]), []
    for ear in "LR":
        r = radiation(work, kind, ear, some, grid) * np.exp(2j * np.pi * grid * DELAY)[:, None]
        r *= np.clip((RATE / 2 - grid) / (RATE / 2 - 2250), 0, 1)[:, None]
        r[0] = r[0].real
        out.append(np.fft.irfft(r, n, axis=0))
    return np.stack(out).transpose(2, 0, 1)


def _rounded(r):
    """応答を 8 ビットにする。戻り値は、行ごとの大きさと整数の値"""
    r = np.roll(r, BEFORE, axis=2)[:, :, :LENGTH]
    size = abs(r).max((1, 2)) / 60
    q, error = np.zeros_like(r), np.zeros(r.shape[:2])
    for i in range(LENGTH):  # 丸めの誤差を次の点へ渡して、低い周波数に残さない
        v = r[:, :, i] / size[:, None] + error
        q[:, :, i] = np.clip(np.round(v), -127, 127)
        error = v - q[:, :, i]
    return size, q


def _low_rest(r, size, q):
    """丸めた応答に足りない分のうち、低い側だけを粗い刻みで表す"""
    n = r.shape[2]
    made = np.zeros_like(r)
    made[:, :, :LENGTH] = q * size[:, None, None]
    left = np.fft.rfft(r - np.roll(made, -BEFORE, axis=2), axis=2)[:, :, : n * LOW_RATE // RATE // 2 + 1]
    f = np.arange(left.shape[2]) * RATE / n
    left = left * np.cos(np.pi / 2 * np.clip((f - LOW) / (LOW_RATE / 2 - LOW), 0, 1)) ** 2
    x = np.fft.irfft(left, n * LOW_RATE // RATE, axis=2)
    return np.roll(x, LOW_BEFORE, axis=2)[:, :, :LOW_LENGTH]


def table(work, kind, plate, high):
    """表のファイルの中身（deflate で縮める）"""
    x = np.array(SCALES) - 1
    fit = lambda y, n: np.linalg.lstsq(np.vander(x, n + 1, increasing=True), y.reshape(len(x), -1), rcond=None)[0].reshape(-1, MODES, MODES)
    red = reduced(work, kind, plate)
    (Ks, Ms), (Kf, Mf) = red["spruce"], red["fir"]
    K, M, D = fit(Ks, 3), fit(Ms, 1), fit(Kf - Ks, 2)
    # エゾマツの質量の増し分: 板の分は厚さに比例し、響棒の分（割合 share）は厚さによらない
    more = 400 / 392 - 1
    left = Mf - Ms - more * (1 + x)[:, None, None] * M[1]
    fixed = more * (np.eye(MODES) - M[1])
    share = float((left * fixed).sum() / (len(x) * (fixed * fixed).sum()))
    step = dict(k1=STEP * 2, k2=STEP * 6, k3=STEP * 18, d0=STEP, d1=STEP * 2, d2=STEP * 6, m1=STEP * 2)
    w, tri = Writer(), np.tril_indices(MODES)
    for (name, s), a in zip(step.items(), (K[1], K[2], K[3], D[0], D[1], D[2], M[1]), strict=True):
        w.put(name, np.round(a[tri] / s), "i2" if abs(a / s).max() > 127 else "i1")
    r = _response(work, kind, plate)
    size, q = _rounded(r)
    w.put("r.s", size, "f4")
    w.put("r", q.reshape(MODES, -1), "i1")
    w.rows("low", _low_rest(r, size, q).reshape(MODES, -1), 8)
    w.put("f", plate["f"][:MODES], "f4")
    data = w.bytes(dict(n=MODES, step=step, rho=[more, share], rfs=RATE, rlead=BEFORE, rlen=LENGTH,
                        low=[LOW, LOW_RATE, LOW_BEFORE, LOW_LENGTH], hi=high))
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return c.compress(data) + c.flush()


def corrections(path, standard, solved):
    """補正の JSON。なければ求めて書く"""
    if not path.exists():
        path.write_text(json.dumps(correction(standard, solved)))
    return json.loads(path.read_text())
