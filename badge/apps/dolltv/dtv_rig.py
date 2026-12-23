# Doll TV show player: a puppet built from show-file data.
# Generated shows are made by the studio target "tilda-mk3"; see its README.

import ugfx
from math import sin, cos

PT = [[0, 0] for i in range(12)]


class Rig:
    def __init__(self, a):
        self.x = int(a[1]); self.y = int(a[2]); self.face = int(a[3]); self.vis = a[4] == "1"
        self.box = (int(a[5]), int(a[6]), int(a[7]) - int(a[5]), int(a[8]) - int(a[6]))
        self.eyes = a[9] == "1"
        self.parts = []; self.ang = []; self.T = []; self.shapes = []; self.acts = {}
        self.lift = 0; self.mouth = 0; self.blink = 0
        self.bubble = None; self.shown = None; self.brect = None; self.drawn = None; self.dirty = 1

    def bbox(self):
        b = self.box
        return (self.x + b[0], self.y + b[1], b[2], b[3])

    def rest(self):
        for i in range(len(self.ang)):
            self.ang[i] = 0
        self.lift = 0

    def pose(self, a, u):
        # a = (ticks, [(part, keys)]); keys = t0, v0, t1, v1, ... with t from 0 to 1000
        for p, k in a[1]:
            i = 2
            while k[i] < u and i < len(k) - 2:
                i += 2
            d = k[i] - k[i - 2]
            v = k[i - 1] + (k[i + 1] - k[i - 1]) * (u - k[i - 2]) / d if d > 0 else k[i + 1]
            if p < 0:
                self.lift = int(v)
            else:
                self.ang[p] = v

    def draw(self):
        f = self.face; X = self.x; Y = self.y - self.lift; T = self.T
        for i in range(len(self.parts)):
            p = self.parts[i]; a = self.ang[i] * 0.01745
            if p[0] < 0:
                T[i] = (p[1], p[2], cos(a), sin(a), a)
            else:
                q = T[p[0]]; a += q[4]
                T[i] = (q[0] + p[1] * q[2] - p[2] * q[3], q[1] + p[1] * q[3] + p[2] * q[2], cos(a), sin(a), a)
        bl = self.blink; mo = self.mouth
        for part, col, k, w, d in self.shapes:
            # w: 0 always, 1 eye open, 2 eye shut, 3 mouth shut, 4 mouth open
            if (w == 1 and bl) or (w == 2 and not bl) or (w == 3 and mo) or (w == 4 and not mo):
                continue
            ox, oy, c, s, a = T[part]
            if k == 0:
                ugfx.fill_circle(X + f * int(ox + d[0] * c - d[1] * s), Y + int(oy + d[0] * s + d[1] * c), d[2], col)
            elif k == 1:
                n = len(d) // 2
                for j in range(n):
                    x = d[2 * j]; y = d[2 * j + 1]; q = PT[j]
                    q[0] = f * int(ox + x * c - y * s); q[1] = int(oy + x * s + y * c)
                ugfx.fill_polygon(X, Y, PT[:n], col)
            else:
                x0 = None
                for j in range(1, len(d) - 1, 2):
                    x = d[j]; y = d[j + 1]
                    x1 = X + f * int(ox + x * c - y * s); y1 = Y + int(oy + x * s + y * c)
                    if x0 is not None:
                        ugfx.thickline(x0, y0, x1, y1, col, d[0], True)
                    x0 = x1; y0 = y1
