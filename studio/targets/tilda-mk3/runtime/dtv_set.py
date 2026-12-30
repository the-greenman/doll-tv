# Doll TV show player: the backdrop.
# A backdrop is colour bands or a 32x24 mosaic of 10 pixel blocks, plus fixed scenery.

import ugfx
from dtv_core import C, W, H


def overlap(a, b):
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


class Set:
    def __init__(self):
        self.bands = []
        self.props = []   # (x, y, w, h, colour, kind, numbers)
        self.mo = None

    def grow(self, rects):
        # scenery that will be redrawn is redrawn whole, so its area becomes dirty too
        g = False
        for p in self.props:
            if p not in rects:
                for r in rects:
                    if overlap(p, r):
                        rects.append(p); g = True
                        break
        return g

    def restore(self, rects):
        for r in rects:
            x0 = max(0, r[0]); x1 = min(W, r[0] + r[2])
            y0 = max(0, r[1]); y1 = min(H, r[1] + r[3])
            if x0 >= x1 or y0 >= y1:
                continue
            m = self.mo
            if m:
                for cy in range(y0 // 10, (y1 + 9) // 10):
                    cx = x0 // 10; e = (x1 + 9) // 10
                    ya = max(cy * 10, y0); yb = min(cy * 10 + 10, y1)
                    while cx < e:
                        i = (cy * 32 + cx) * 2; n = 1
                        while cx + n < e and m[i + 2 * n] == m[i] and m[i + 2 * n + 1] == m[i + 1]:
                            n += 1
                        v = m[i] << 8 | m[i + 1]
                        xa = max(cx * 10, x0)
                        ugfx.area(xa, ya, min((cx + n) * 10, x1) - xa, yb - ya,
                                  C((v >> 11) << 19 | ((v >> 5) & 63) << 10 | (v & 31) << 3))
                        cx += n
            else:
                b = self.bands
                for i in range(len(b)):
                    top = max(y0, b[i][0])
                    bot = min(y1, b[i + 1][0] if i + 1 < len(b) else H)
                    if top < bot:
                        ugfx.area(x0, top, x1 - x0, bot - top, b[i][1])
        for p in self.props:
            for r in rects:
                if overlap(p, r):
                    d = p[6]
                    if p[5] == 0:
                        ugfx.fill_circle(d[0], d[1], d[2], p[4])
                    elif p[5] == 1:
                        ugfx.fill_polygon(0, 0, [[d[i], d[i + 1]] for i in range(0, len(d), 2)], p[4])
                    else:
                        for i in range(1, len(d) - 3, 2):
                            ugfx.thickline(d[i], d[i + 1], d[i + 2], d[i + 3], p[4], d[0], True)
                    break
