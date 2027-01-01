"""響板のモードを有限要素法で求める。

双 3 次の C1 級の長方形要素、木目で硬さの違う薄い板、響棒と駒の梁、板のわずかな反り、弦の張りによるばねを入れる。
縁は固定する。板の損失は入れない（tables.py で周波数ごとに付ける）。
"""

import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import eigsh
from shape import shape

# 要素の節点ごとの未知数: 変位 w と、wx・wy・wxy
_DOF = [(0, 0), (1, 0), (0, 1), (1, 1)]


def _hermite(s, d, order):
    """長さ d の区間の 3 次のエルミートの形状関数（s は 0〜1）の、order 階の微分"""
    s = np.asarray(s, float)
    f = [
        [1 - 3 * s**2 + 2 * s**3, d * (s - 2 * s**2 + s**3), 3 * s**2 - 2 * s**3, d * (s**3 - s**2)],
        [(-6 * s + 6 * s**2) / d, 1 - 4 * s + 3 * s**2, (6 * s - 6 * s**2) / d, 3 * s**2 - 2 * s],
        [(-6 + 12 * s) / d**2, (-4 + 6 * s) / d, (6 - 12 * s) / d**2, (6 * s - 2) / d],
    ]
    return np.stack(f[order], -1)


def _element(sx, sy, d, ax, ay):
    x, y = _hermite(sx, d, ax), _hermite(sy, d, ay)
    return np.stack([x[..., 2 * i + a] * y[..., 2 * j + b] for j in (0, 1) for i in (0, 1) for a, b in _DOF], -1)


def _glued(E1, width, high, E2, board, t):
    """厚さ t の板に接着した角材の、合成断面の曲げ剛性（板だけの分を引く）。board は一緒に曲がる板の幅"""
    a1, a2 = E1 * width * high, E2 * board * t
    z = a1 * (high + t) / 2 / (a1 + a2)
    return E1 * width * high**3 / 12 + a1 * ((high + t) / 2 - z) ** 2 + a2 * z * z


class Plate:
    """響板 1 枚の剛性と質量の行列"""

    def __init__(self, kind, d=0.0125, scale=1.0, fir=False):
        self.s, self.d = shape(kind, scale, fir), d
        self.nx, self.ny = (int(np.ceil(max(p[i] for p in self.s.out) / d)) for i in (0, 1))
        self.n = (self.nx + 1) * (self.ny + 1)
        self.K = self.M = None
        self._board()
        self._ribs()
        self._bridges()
        bridge = self.at(self.s.xb, self.s.yb)
        short = np.where(self.s.length < 0.7, 1 / self.s.length, 0)  # 長い弦の鳴る側は、低いモードより共振が低いので入れない
        spring = self.s.wood["spring"] * self.s.tension * (1 / self.s.back + short)
        self.K = self.K + bridge.T @ sp.diags(spring) @ bridge
        self._crown()
        whole = np.zeros(self.n, int)
        np.add.at(whole, self.nodes.ravel(), 1)
        free = whole == 4  # 縁にかかる要素に触れる節点は止める
        self.free = np.nonzero(np.r_[np.repeat(free, 4), np.repeat(free, 2)])[0]
        self.K, self.M = (self._cut(A) for A in (self.K, self.M))
        self.bridge = sp.hstack([bridge, sp.csr_matrix((88, 2 * self.n))]).tocsc()[:, self.free]

    def _cut(self, A):
        A = A[self.free][:, self.free].tocsc()
        return (A + A.T) / 2

    def _node(self, i, j):
        return i * (self.ny + 1) + j

    def _corner(self, i, j):
        return np.stack([self._node(i, j), self._node(i + 1, j), self._node(i, j + 1), self._node(i + 1, j + 1)], 1)

    def at(self, x, y, ax=0, ay=0):
        """点（x, y）での変位（ax・ay 階の微分）を、未知数の 1 次式で表す行列"""
        d = self.d
        i, j = np.clip((x / d).astype(int), 0, self.nx - 1), np.clip((y / d).astype(int), 0, self.ny - 1)
        v = _element(x / d - i, y / d - j, d, ax, ay)
        col = (self._corner(i, j)[:, :, None] * 4 + np.arange(4)).reshape(len(x), 16)
        return sp.csr_matrix((v.ravel(), (np.repeat(np.arange(len(x)), 16), col.ravel())), (len(x), 4 * self.n))

    def _board(self):
        from shape import inside

        s, d, w = self.s, self.d, self.s.wood
        cx, cy = np.meshgrid((np.arange(self.nx) + 0.5) * d, (np.arange(self.ny) + 0.5) * d, indexing="ij")
        self.act = inside(cx.ravel(), cy.ravel(), s.out).reshape(self.nx, self.ny)
        i, j = np.nonzero(self.act)
        self.nodes = self._corner(i, j)
        self.dofs = (self.nodes[:, :, None] * 4 + np.arange(4)).reshape(len(i), 16)
        g, gw = np.polynomial.legendre.leggauss(4)
        gx, gy = (q.ravel() for q in np.meshgrid((g + 1) / 2, (g + 1) / 2, indexing="ij"))
        self.gauss, self.weight = (gx, gy), np.outer(gw / 2, gw / 2).ravel() * d * d
        bend = np.stack([_element(gx, gy, d, 2, 0), _element(gx, gy, d, 0, 2), 2 * _element(gx, gy, d, 1, 1)], 1)
        self.value = _element(gx, gy, d, 0, 0)
        nu, q = w["nu"], 1 - w["nu"] ** 2 * w["ER"] / w["EL"]
        along = np.array([[w["EL"] / q, nu * w["ER"] / q, 0], [nu * w["ER"] / q, w["ER"] / q, 0], [0, 0, w["G"]]])
        c, n = self.c, self.sn = np.cos(s.grain), np.sin(s.grain)
        turn = np.array([[c * c, n * n, c * n], [n * n, c * c, -c * n], [-2 * c * n, 2 * c * n, c * c - n * n]])
        self.law = turn.T @ along @ turn
        k = np.einsum("q,qia,ij,qjb->ab", self.weight, bend, self.law, bend) / 12
        m = np.einsum("q,qa,qb->ab", self.weight, self.value, self.value)
        x0, y0, rx, ry = s.centre
        self.h = np.interp(np.hypot((cx[i, j] - x0) / rx, (cy[i, j] - y0) / ry), [0, 1], s.thick)
        self.K = self._gather(self.h[:, None, None] ** 3 * k, self.dofs, 4 * self.n)
        self.M = self._gather(self.h[:, None, None] * w["rho"] * m, self.dofs, 4 * self.n)

    @staticmethod
    def _gather(blocks, dofs, size):
        k = dofs.shape[1]
        at = np.repeat(dofs, k, 1).ravel(), np.tile(dofs, (1, k)).ravel()
        return sp.coo_matrix((blocks.ravel(), at), (size, size)).tocsr()

    def _beam(self, x, y, tx, ty, ds, EI, GJ, mu):
        """点の列に沿う梁。(tx, ty) は向き、ds は 1 点の長さ、EI・GJ は曲げ・ねじりの剛性、mu は長さあたりの質量"""
        from shape import inside

        ok = inside(x, y, self.s.out)
        x, y, tx, ty, ds, EI, GJ, mu = (np.broadcast_to(v, ok.shape)[ok] for v in (x, y, tx, ty, ds, EI, GJ, mu))
        xx, yy, xy, one = self.at(x, y, 2, 0), self.at(x, y, 0, 2), self.at(x, y, 1, 1), self.at(x, y)
        bend = sp.diags(tx * tx) @ xx + sp.diags(ty * ty) @ yy + sp.diags(2 * tx * ty) @ xy
        twist = sp.diags(-tx * ty) @ xx + sp.diags(tx * ty) @ yy + sp.diags(tx * tx - ty * ty) @ xy
        self.K = self.K + bend.T @ sp.diags(EI * ds) @ bend + twist.T @ sp.diags(GJ * ds) @ twist
        self.M = self.M + one.T @ sp.diags(mu * ds) @ one

    def _modulus(self, tx, ty):
        """板の、向き (tx, ty) のヤング率"""
        w, c = self.s.wood, tx * self.c + ty * self.sn
        r = 1 - c**2
        return 1 / (c**4 / w["EL"] + r**2 / w["ER"] + (1 / w["G"] - 2 * w["nu"] / w["EL"]) * r * c**2)

    def _ribs(self):
        from shape import inside

        s, w, ds = self.s, self.s.wood, self.d / 6
        tx, ty, t, u = -self.sn, self.c, np.mean(s.thick), np.arange(-3, 3, ds)
        side = lambda a, b, x, y: np.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]))
        for (x0, y0), height in s.ribs:
            x, y = x0 + u * tx, y0 + u * ty
            ok = inside(x, y, s.out)
            for a, b in s.bars:  # 角を仕切る棒で終わる
                ok &= side(a, b, x, y) == side(a, b, s.out[2][0] / 2, s.out[2][1] / 2)
            if ok.sum() * ds < 0.15:
                continue
            i = np.nonzero(ok)[0]
            high, wide = height(u, ok, y[i[0]] < y[i[-1]]), w["rib_w"]
            EI = _glued(w["EL"], wide, high, w["ER"], 0.10, t)
            self._beam(np.where(ok, x, -9), y, tx, ty, ds, EI, 0.6e9 * 0.25 * wide**3 * high, w["rho"] * wide * high)
        for a, b in s.bars:
            long = np.hypot(*(b - a))
            v, (tx, ty) = (np.arange(int(long / ds)) + 0.5) * ds, (b - a) / long
            wide, high = 0.055, 0.033
            EI = _glued(8.86e9, wide, high, self._modulus(tx, ty), 0.10, t)
            self._beam(a[0] + v * tx, a[1] + v * ty, tx, ty, ds, EI, 1.6e9 * 0.2 * wide**3 * high, 691 * wide * high)

    def _bridges(self):
        s, w, t, ds = self.s, self.s.wood, np.mean(self.s.thick), self.d / 6
        wide, cut = w["bridge_w"], s.split - 21
        ends = []
        for part, high, deg in ((slice(cut, None), w["bridge_h"], 6), (slice(0, cut), w["bass_h"], s.bass_degree)):
            x, y = s.xb[part], s.yb[part]
            at = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]
            px, py = np.polyfit(at, x, deg), np.polyfit(at, y, deg)
            u = np.arange(-0.03, at[-1] + 0.03, ds)  # 両端を 3 cm 延ばす
            v = np.clip(u, 0, at[-1])
            dx, dy = np.polyval(np.polyder(px), v), np.polyval(np.polyder(py), v)
            long = np.hypot(dx, dy)
            tx, ty = dx / long, dy / long
            EI = _glued(w["bridge_E"], wide, high, self._modulus(tx, ty), 0.10, t)
            self._beam(np.polyval(px, v) + (u - v) * tx, np.polyval(py, v) + (u - v) * ty, tx, ty,
                       ds * np.where(u == v, long, 1), EI, 1.0e9 * 0.2 * wide**3 * high, w["bridge_rho"] * wide * high)  # fmt: skip
            a, b = np.array([x[0], y[0]]), np.array([x[4], y[4]])
            out = (a - b) / np.hypot(*(a - b))
            ends.append((a + 0.03 * out, out))
        if s.ring:
            self._link(*ends, (w["bridge_h"] + w["bass_h"]) / 2)

    def _link(self, a, b, high):
        """2 本の駒を低い側の端でつなぐ部分。まん中の 20 cm は板に付いていない"""
        w, wide = self.s.wood, self.s.wood["bridge_w"]
        (p0, t0), (p3, t3) = a, b
        r = np.hypot(*(p3 - p0)) * 0.45
        u = np.linspace(0, 1, 400)
        curve = lambda u: (np.outer((1 - u) ** 3, p0) + np.outer(3 * u * (1 - u) ** 2, p0 + r * t0)
                           + np.outer(3 * u * u * (1 - u), p3 + r * t3) + np.outer(u**3, p3))  # fmt: skip
        mid, v = curve((u[1:] + u[:-1]) / 2), np.diff(curve(u), axis=0)
        ds = np.hypot(*v.T)
        at = np.cumsum(ds) - ds / 2
        tx, ty = v[:, 0] / ds, v[:, 1] / ds
        on = _glued(w["bridge_E"], wide, high, self._modulus(tx, ty), 0.10, np.mean(self.s.thick))
        EI = np.where(abs(at - ds.sum() / 2) < 0.10, w["bridge_E"] * wide * high**3 / 12, on)
        self._beam(mid[:, 0], mid[:, 1], tx, ty, ds, EI, 1.0e9 * 0.2 * wide**3 * high, w["bridge_rho"] * wide * high)

    def _crown(self):
        """反り: 中央が高さ crown だけ高い放物面。面内の動き u・v を足して w と結ぶ（浅い殻の式）"""
        w, d, (gx, gy), q = self.s.wood, self.d, self.gauss, len(self.weight)
        c, n, rib, grain = self.c, self.sn, 2 * self.s.wood["crown"] / 0.6**2, 2 * self.s.wood["crown"] / 0.95**2
        bx = np.stack([-(1 - gy), (1 - gy), -gy, gy], 1) / d
        by = np.stack([-(1 - gx), -gx, (1 - gx), gx], 1) / d
        B = np.zeros((q, 3, 24))
        B[:, 0, :16] = (rib * n * n + grain * c * c) * self.value
        B[:, 1, :16] = (rib * c * c + grain * n * n) * self.value
        B[:, 2, :16] = 2 * (grain - rib) * n * c * self.value
        for i in range(4):
            B[:, 0, 16 + 2 * i] = B[:, 2, 17 + 2 * i] = bx[:, i]
            B[:, 1, 17 + 2 * i] = B[:, 2, 16 + 2 * i] = by[:, i]
        e = np.array([n * n, c * c, -n * c])  # 響棒の向きの伸び
        ribs = w["EL"] * w["rib_w"] * w["rib_h"] * 0.85 / w["rib_gap"] * np.outer(e, e)
        stretch = lambda D: np.einsum("q,qia,ij,qjb->ab", self.weight, B, D, B)
        flat = (self.nodes[:, :, None] * 2 + np.arange(2)).reshape(len(self.nodes), 8) + 4 * self.n
        shell = self._gather(self.h[:, None, None] * stretch(self.law) + stretch(ribs), np.c_[self.dofs, flat], 6 * self.n)
        self.K = sp.block_diag([self.K, sp.csr_matrix((2 * self.n, 2 * self.n))]).tocsr() + shell
        self.M = sp.block_diag([self.M, sp.eye(2 * self.n) * 1e-9]).tocsr()

    def modes(self, count, wide=1.7):
        """低いほうから count 個のモード: 周波数 [Hz] と、行列の未知数で表した形（1 kg にそろえる）"""
        lam, V = eigsh(self.K, count, self.M, sigma=0, which="LM", ncv=int(count * wide))
        o = np.argsort(lam)
        return np.sqrt(np.maximum(lam[o], 0)) / 2 / np.pi, V[:, o]

    def table(self, count):
        """モードの周波数・鍵ごとの駒の値・節点の値"""
        f, V = self.modes(count)
        full = np.zeros((6 * self.n, count))
        full[self.free] = V
        w = full[: 4 * self.n : 4].reshape(self.nx + 1, self.ny + 1, -1)
        return dict(f=f, pb=(self.bridge @ V).astype("f4"), w=w.astype("f4"), dx=self.d, xb=self.s.xb, yb=self.s.yb,
                    front=np.array(self.s.front), split=self.s.split - 21)  # fmt: skip
