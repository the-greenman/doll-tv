import ugfx, pyb
from dtv_core import *


class News:
    RED = C(0xc62828)
    SKIN = C(0xf5c6a5)
    TEXT = ("Tea party at four o'clock  ***  Pool party this weekend  ***  "
            "Puppy wins talent show  ***  Weather: sunny and pink  ***  "
            "New shoe shop opens on Main Street  ***  ")

    def start(self):
        ugfx.area(0, 0, W, 205, C(0x283593))
        ugfx.area(15, 20, 100, 70, C(0x90caf9))
        ugfx.set_default_font(ugfx.FONT_TITLE)
        ugfx.text(28, 38, "DHN", C(0x0d47a1))
        ugfx.fill_circle(200, 80, 30, C(0xffd54f))   # hair
        ugfx.area(170, 108, 60, 60, C(0xff4fa3))      # dress
        ugfx.fill_circle(200, 86, 22, self.SKIN)      # face
        ugfx.fill_circle(192, 82, 3, BLACK)
        ugfx.fill_circle(208, 82, 3, BLACK)
        ugfx.area(0, 150, W, 55, C(0x6d4c41))         # desk
        ugfx.area(0, 150, W, 5, C(0x8d6e63))
        ugfx.area(0, 205, W, 35, self.RED)
        self.x = W

    def step(self, f):
        if f % 4 == 0:
            ugfx.area(190, 93, 20, 9, self.SKIN)
            if rnd(3):
                ugfx.fill_ellipse(200, 97, 6, 3 + rnd(2), C(0x8b0000))
            else:
                ugfx.area(194, 96, 12, 2, C(0x8b0000))
        ugfx.area(0, 210, W, 26, self.RED)
        ugfx.set_default_font(ugfx.FONT_MEDIUM_BOLD)
        ugfx.text(self.x, 212, self.TEXT, WHITE)
        self.x -= 4
        if self.x < -len(self.TEXT) * 9:
            self.x = W
