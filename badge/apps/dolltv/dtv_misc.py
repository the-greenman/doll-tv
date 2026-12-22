import ugfx, pyb, os
from dtv_core import *


class Disco:
    def start(self):
        ugfx.clear(BLACK)
        self.cols = [C(c) for c in (0xff1744, 0xff9100, 0xffea00, 0x00e676,
                                    0x00b0ff, 0x651fff, 0xd500f9, 0xff4fa3)]
        self.h = [40] * 8

    def step(self, f):
        bw = W // 8
        for i in range(8):
            h = self.h[i] + rnd(41) - 20
            h = 20 if h < 20 else (220 if h > 220 else h)
            self.h[i] = h
            x = i * bw
            ugfx.area(x + 3, 10, bw - 6, H - 10 - h, BLACK)
            ugfx.area(x + 3, H - h, bw - 6, h, self.cols[i])


class Photos:
    def start(self):
        try:
            self.files = sorted(f for f in os.listdir("tv") if f.lower().endswith(".bmp"))
        except OSError:
            self.files = []
        self.i = 0
        self.next = 0
        if not self.files:
            ugfx.clear(C(0x37474f))
            ugfx.set_default_font(ugfx.FONT_MEDIUM_BOLD)
            ugfx.text(40, 100, "No pictures yet!", WHITE)
            ugfx.set_default_font(ugfx.FONT_SMALL)
            ugfx.text(40, 130, "Put 320x240 BMP files in the tv folder", WHITE)

    def step(self, f):
        if self.files and pyb.millis() >= self.next:
            ugfx.display_image(0, 0, "tv/" + self.files[self.i])
            self.i = (self.i + 1) % len(self.files)
            self.next = pyb.millis() + 6000


class TestCard:
    def start(self):
        cols = (0xffffff, 0xffeb3b, 0x00e5ff, 0x00e676, 0xff4fa3, 0xff1744, 0x2962ff, 0x000000)
        bw = W // 8
        for i in range(8):
            ugfx.area(i * bw, 0, bw, 170, C(cols[i]))
        for i in range(8):
            g = i * 36
            ugfx.area(i * bw, 170, bw, 70, C((g << 16) | (g << 8) | g))
        ugfx.fill_circle(160, 100, 55, BLACK)
        ugfx.circle(160, 100, 55, WHITE)
        ugfx.set_default_font(ugfx.FONT_TITLE)
        ugfx.text(117, 85, "DOLL TV", WHITE)

    def step(self, f):
        pass
