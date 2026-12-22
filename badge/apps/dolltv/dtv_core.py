import ugfx, pyb

W = 320
H = 240
C = ugfx.html_color
BLACK = C(0x000000)
WHITE = C(0xffffff)
GREYS = [C(0x111111), C(0x555555), C(0x999999), C(0xeeeeee)]
AUTO_MS = 20000


def rnd(n):
    return pyb.rng() % n


def snow(ms, label=None):
    end = pyb.millis() + ms
    ugfx.set_default_font(ugfx.FONT_TITLE)
    while pyb.millis() < end:
        for i in range(80):
            ugfx.area(rnd(40) * 8, rnd(30) * 8, 8, 8, GREYS[rnd(4)])
        if label:
            ugfx.text(236, 10, label, C(0x33ff33))


def crt_off():
    ugfx.clear(BLACK)
    w = W
    while w > 0:
        ugfx.area(0, 116, W, 8, BLACK)
        ugfx.area((W - w) // 2, 118, w, 4, WHITE)
        w -= 32
        pyb.delay(12)
    ugfx.area(0, 116, W, 8, BLACK)
    ugfx.fill_circle(160, 120, 3, WHITE)
    pyb.delay(150)
    ugfx.clear(BLACK)
    ugfx.backlight(0)
