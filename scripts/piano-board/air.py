"""ピアノのまわりの空気: 響板が動く速さ → 聴く位置と、まわりの点での音圧。

相反定理により、聴く位置に置いた音源から響板の上下の面に届く音圧の差を 1 度計算すれば、どのモードの音圧も求まる。
形は、響板・側板・開けた蓋・鍵盤の箱・床だけの簡単なものにする。
"""

import subprocess
from pathlib import Path

import numpy as np
from scipy.ndimage import map_coordinates
from shape import inside, shape

C = 343.0
RHO = 1.2
# まわりの点: ピアノを囲む半球（床の上）の 24 点の半径 [m]
AROUND, RADIUS = 24, 3.4
# アップライトの床の位置（響板の上の縁から下へ測る）と、響板と背面の面との間 [m]
FLOOR_Y, BACK = 1.11, 0.15

_SPACE = dict(
    concert=(((-0.8, 4.0), (-1.2, 3.2), (0, 2.6)), ((-3.3, 4.7), (-3.0, 5.0), (0, 4.2))),
    grand=(((-0.8, 4.0), (-1.2, 2.6), (0, 2.6)), ((-3.3, 4.7), (-3.3, 4.7), (0, 4.2))),
    upright=(((-0.9, 2.3), (-1.5, 1.15), (-0.7, 3.5)), ((-3.3, 4.7), (-3.2, 1.17), (-3.8, 4.2))),
)
# 聴く位置（左・右）と、距離を測る響板の中心
_EARS = dict(
    concert=((3.5, 0.6, 1.35), (3.5, 1.3, 1.35), (0.7, 1.0, 0.72)),
    grand=((3.4, 0.45, 1.35), (3.4, 1.05, 1.35), (0.65, 0.75, 0.72)),
    upright=((0.35, FLOOR_Y - 1.35, 3.0), (1.06, FLOOR_Y - 1.35, 3.0), (0.7, 0.5, 0.15)),
)
_FOOT = dict(concert=(0.7, 1.0, 0), grand=(0.65, 0.75, 0), upright=(0.7, FLOOR_Y, 0.15))
# 空気の計算に使う外形の横幅（アップライト）
_UPRIGHT = (1.41, 1.01)


def distance(kind):
    """響板の中心から聴く位置までの距離 [m]"""
    left, right, c = (np.array(p) for p in _EARS[kind])
    return (np.linalg.norm(left - c) + np.linalg.norm(right - c)) / 2


def around(kind):
    """まわりの点。床の上の半球に、ほぼ等しい間隔で置く"""
    i = np.arange(AROUND)
    z = (i + 0.5) / AROUND
    a, r = i * np.pi * (3 - 5**0.5), np.sqrt(1 - z * z)
    d = np.c_[r * np.cos(a), r * np.sin(a), z] if kind != "upright" else np.c_[r * np.cos(a), -z, r * np.sin(a)]
    return np.array(_FOOT[kind]) + RADIUS * d


def surface(kind):
    """響板から出ていく音の強さを足す点: [(点の名前, 受け持つ面積 m²)]。コンサートグランドは囲む箱の面、ほかは半球"""
    if kind != "concert":
        return [(str(k), 2 * np.pi * RADIUS**2 / AROUND) for k in range(AROUND)]
    centre = np.array(_EARS[kind][2])
    return [(f"b{k}", a * abs(p[n] - centre[n]) / np.linalg.norm(p - centre)) for k, (p, n, a) in enumerate(_box())]


def _box():
    """コンサートグランドを囲む箱の 5 つの面に、約 60 cm ごとに置く点: (位置, 面に垂直な軸, 面積)"""
    lo, hi, out = np.array([-0.62, -1.02, 0.0]), np.array([3.0, 3.02, 2.42]), []
    for n in range(3):
        a, b = (i for i in range(3) if i != n)
        na, nb = (int(round((hi[i] - lo[i]) / 0.6)) for i in (a, b))
        for side in (hi,) if n == 2 else (lo, hi):
            for i in range(na):
                for j in range(nb):
                    p = np.zeros(3)
                    p[n] = side[n]
                    p[a] = lo[a] + (i + 0.5) * (hi[a] - lo[a]) / na
                    p[b] = lo[b] + (j + 0.5) * (hi[b] - lo[b]) / nb
                    out.append((p, n, (hi[a] - lo[a]) * (hi[b] - lo[b]) / na / nb))
    return out


def names(kind):
    """計算する点の名前を、時間のかかる順に並べたもの"""
    return ["L", "R", *map(str, range(AROUND)), *(n for n, _ in surface(kind) if n[0] == "b")]


def _axes(dom, dx):
    return [a + (np.arange(int(round((b - a) / dx))) + 0.5) * dx for a, b in dom]


def _grand(kind, dom, dx):
    """床・側板・鍵盤の箱・蓋（38 度）。響板は床から 72 cm"""
    x, y, z = ax = _axes(dom, dx)
    X, Y = np.meshgrid(x, y, indexing="ij")
    out = shape(kind).out
    board = inside(X.ravel(), Y.ravel(), out).reshape(X.shape)
    solid = np.zeros([len(a) for a in ax], "u1")
    at = int(np.argmin(abs(z - 0.72)))
    solid[:, :, at][board] = 1
    grown = board.copy()
    for _ in range(max(2, int(round(0.05 / dx)))):  # 側板の厚さ 5 cm
        grown = grown | np.roll(grown, 1, 0) | np.roll(grown, -1, 0) | np.roll(grown, 1, 1) | np.roll(grown, -1, 1)

    def fill(mask, lo, hi):
        solid[:, :, (z >= lo) & (z <= hi)] |= mask[:, :, None].astype("u1")

    fill(grown & ~board, 0.60, 1.0)
    fill((X > -0.05) & (X < 1.44) & (Y > -0.62) & (Y < 0), 0.60, 0.80)
    fill((X > 0) & (X < 1.39) & (Y > -0.25) & (Y < 0), 0.72, 0.80)
    slope = np.radians(38)
    lid = inside((X / np.cos(slope)).ravel(), Y.ravel(), out).reshape(X.shape) & (Y > 0.05)
    for i, j in zip(*np.nonzero(lid), strict=True):
        k = int((1.02 + X[i, j] * np.tan(slope) - dom[2][0]) / dx)
        solid[i, j, k : min(len(z), k + 2)] = 1
    return solid, board, at, ax


def _upright(dom, dx):
    """床・横の板・上と下の板・鍵盤の台。上の蓋を開け、前の板を外す"""
    x, y, z = ax = _axes(dom, dx)
    solid = np.zeros([len(a) for a in ax], "u1")
    w, h = _UPRIGHT
    board = ((x > 0) & (x < w))[:, None] & ((y > 0) & (y < h))[None]
    at = int(np.argmin(abs(z - BACK)))
    solid[:, :, at][board] = 1

    def box(x0, x1, y0, y1, z0, z1):
        some = lambda a, lo, hi: np.nonzero((a >= lo) & (a < hi))[0]
        solid[np.ix_(some(x, x0, x1), some(y, y0, y1), some(z, z0, z1))] = 1

    t, top = max(0.03, dx * 1.01), -0.20
    for a in (-t, w):
        box(a, a + t, top, FLOOR_Y, 0.05, 0.48)
    box(-t, w + t, top, 0, 0.06, BACK + 0.10)
    box(-t, w + t, h, FLOOR_Y, 0.06, 0.45)
    box(-t, w + t, 0.40, 0.47, 0.27, 0.75)
    solid[:, y >= FLOOR_Y, :] = 1
    return solid, board, at, ax


def compile_c(work):
    """C の計算を機械語にする"""
    exe = work / "air"
    source = Path(__file__).with_name("air.c")
    if not exe.exists() or exe.stat().st_mtime < source.stat().st_mtime:
        subprocess.run(["cc", "-O3", "-ffast-math", "-march=native", "-o", exe, source, "-lm", "-lpthread"], check=True)
    return exe


def run(work, kind, name, threads):
    """name は L・R（聴く位置、格子 5 mm）・数字（半球の点、格子 2 cm）・b と数字（箱の面の点、格子 2 cm）。結果を work に書く"""
    to = work / f"{kind}-air-{name}.npz"
    if to.exists():
        return
    near, box = name in "LR", name[0] == "b"
    dom = _SPACE[kind][0 if near or box else 1]
    at = _EARS[kind]["LR".index(name)] if near else _box()[int(name[1:])][0] if box else around(kind)[int(name)]
    dx, span, width, gap, keep = (0.005, 0.05, 1e-4, 0.01, 20000) if near else (0.02, 0.06 if box else 0.09, 4e-4, 0.04, 8000)
    solid, board, k, ax = _upright(dom, dx) if kind == "upright" else _grand(kind, dom, dx)
    step = max(1, int(round(gap / dx)))
    i, j = np.nonzero(board)
    pick = (i % step == 0) & (j % step == 0)
    i, j = i[pick], j[pick]
    spots = np.r_[np.c_[i, j, np.full(len(i), k + 1)], np.c_[i, j, np.full(len(i), k - 1)]].astype("i4")
    source = [int((p - a) / dx) for p, (a, _) in zip(at, dom, strict=True)]
    if solid[tuple(source)]:
        raise ValueError("音源が物の中にある")
    dt = dx / C / 3**0.5
    every = max(1, int(1 / dt / keep))
    steps = int(span / dt) // every * every
    tmp = [work / f"{kind}-{name}.{e}" for e in ("solid", "spots", "out")]
    solid.tofile(tmp[0])
    spots.tofile(tmp[1])
    size = solid.shape
    del solid
    args = [compile_c(work), tmp[0], *size, dx, steps, *source, tmp[1], len(spots), tmp[2], width, every, threads]
    subprocess.run([str(a) for a in [*args, int(kind != "upright")]], check=True)
    p = np.fromfile(tmp[2], "<f4").reshape(-1, len(spots))
    for t in tmp:
        t.unlink()
    d = p[:, : len(i)] - p[:, len(i) :]
    scale = np.abs(d).max(0) / 32767 + 1e-30
    np.savez(to, d=np.round(d / scale).astype("i2"), scale=scale.astype("f4"), x=ax[0][i], y=ax[1][j],
             area=(step * dx) ** 2, dt=every * dt, t0=dt, width=2 * int(width / dt + 0.5) * dt)  # fmt: skip


def at_points(plate, x, y):
    """節点の値から、点（x, y）でのモードの値（点 × モード）を 3 次で補う"""
    w = plate["w"]
    at = [x / plate["dx"], y / plate["dx"]]
    return np.stack([map_coordinates(w[:, :, m].astype(float), at, order=3, mode="nearest") for m in range(w.shape[2])], 1)


def radiation(work, kind, name, plate, f):
    """モードの速さ 1 m/s あたりの、点 name での音圧 [Pa]（周波数 f × モード）"""
    a = np.load(work / f"{kind}-air-{name}.npz")
    d = (a["d"] * a["scale"]).astype("f4") @ (at_points(plate, a["x"], a["y"]) * float(a["area"])).astype("f4")
    dt, t0, width = float(a["dt"]), float(a["t0"]), float(a["width"])
    t = np.arange(len(d)) * dt
    d = d * np.where(t > t[-1] * 0.8, np.cos(np.pi / 2 * np.clip((t / t[-1] - 0.8) / 0.2, 0, 1)) ** 2, 1)[:, None]
    x = f * width  # 音源の波形（二乗正弦の山）の周波数成分で割る
    near = abs(1 - x**2) < 1e-3
    s = np.where(near, 0.5, np.sinc(x) / np.where(abs(1 - x**2) < 1e-9, 1, 1 - x**2)) * np.exp(-1j * np.pi * x)
    wave = np.exp(-2j * np.pi * f[:, None] * (t + t0)[None]) @ d * dt
    return wave * (np.conj(s) / (abs(s) ** 2 + 1e-4))[:, None]


def velocity(f0, f, eta):
    """1 N の力で、モードが動く速さ（周波数 f × モード f0）"""
    return 2j * np.pi * f[:, None] / ((2 * np.pi * f0) ** 2 * (1 + 1j * eta) - (2 * np.pi * f[:, None]) ** 2)
