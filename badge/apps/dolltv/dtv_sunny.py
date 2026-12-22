import ugfx, pyb
from dtv_core import *


class Sunny:
    SKY = C(0x87ceeb)
    ROAD = C(0x707070)

    def start(self):
        ugfx.area(0, 0, W, 185, self.SKY)
        ugfx.fill_circle(70, 340, 200, C(0x4caf50))
        ugfx.fill_circle(270, 360, 200, C(0x388e3c))
        ugfx.area(0, 185, W, 55, self.ROAD)
        for x in range(0, W, 40):
            ugfx.area(x, 230, 20, 3, WHITE)
        for x in (30, 120, 250):
            ugfx.fill_circle(x, 160, 6, C(0xff69b4))
            ugfx.fill_circle(x, 160, 2, C(0xffeb3b))
        self.clouds = [[0, 30], [140, 60], [250, 25]]
        self.car = -60

    def sun(self):
        ugfx.fill_circle(45, 45, 22, C(0xffd600))

    def step(self, f):
        if f % 2 == 0:
            for c in self.clouds:
                ugfx.area(c[0] - 22, c[1] - 16, 70, 32, self.SKY)
                c[0] += 1
                if c[0] > W + 25:
                    c[0] = -50
            self.sun()
            for c in self.clouds:
                x, y = c
                ugfx.fill_circle(x, y, 14, WHITE)
                ugfx.fill_circle(x + 18, y - 6, 16, WHITE)
                ugfx.fill_circle(x + 34, y, 12, WHITE)
        # car: erase only the trailing edges, then draw at the new position
        x = self.car
        r = self.ROAD
        ugfx.area(x, 192, 3, 34, r)
        ugfx.area(x + 12, 192, 3, 13, r)
        ugfx.area(x + 5, 219, 3, 8, r)
        ugfx.area(x + 35, 219, 3, 8, r)
        x += 3
        if x > W:
            ugfx.area(W - 60, 192, 60, 34, r)
            x = -60
        self.car = x
        pink = C(0xff4fa3)
        ugfx.area(x + 12, 194, 26, 12, pink)
        ugfx.area(x + 16, 197, 18, 7, C(0xbbeeff))
        ugfx.area(x, 205, 52, 14, pink)
        ugfx.fill_circle(x + 10, 220, 5, BLACK)
        ugfx.fill_circle(x + 40, 220, 5, BLACK)
