import ugfx, pyb
from dtv_core import *


class Fish:
    WATER = C(0x1565c0)

    def start(self):
        ugfx.area(0, 0, W, 205, self.WATER)
        ugfx.area(0, 205, W, 35, C(0xe0c080))
        for x in (25, 45, 280, 300):
            for i in range(5):
                ugfx.fill_ellipse(x + (i % 2) * 6, 200 - i * 12, 5, 9, C(0x2e7d32))
        ugfx.area(150, 185, 40, 25, C(0x8d6e63))
        ugfx.area(150, 183, 40, 4, C(0xffd600))
        self.fish = [[-30, 45, 2, C(0xff9800)], [W + 30, 95, -3, C(0xff4fa3)],
                     [100, 145, 1, C(0xffeb3b)]]
        self.bubbles = [[170, 180], [165, 120], [175, 60]]

    def step(self, f):
        w = self.WATER
        for b in self.bubbles:
            ugfx.area(b[0] - 4, b[1] - 4, 9, 9, w)
            b[1] -= 2
            if b[1] < 5:
                b[1] = 180
                b[0] = 160 + rnd(20)
            ugfx.circle(b[0], b[1], 3, WHITE)
        for fi in self.fish:
            x, y, dx, col = fi
            ugfx.area(x - 32, y - 11, 64, 23, w)
            x += dx
            if x > W + 35:
                x = -35
            elif x < -35:
                x = W + 35
            fi[0] = x
            s = 1 if dx > 0 else -1
            ugfx.fill_ellipse(x, y, 18, 10, col)
            ugfx.fill_polygon(x - 16 * s, y, [[0, 0], [-13 * s, -9], [-13 * s, 9]], col)
            ugfx.fill_circle(x + 9 * s, y - 3, 2, BLACK)
