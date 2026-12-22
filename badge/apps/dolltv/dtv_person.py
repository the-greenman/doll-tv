# Person puppet. Hair styles: "long", "bob", "short", "curly", "bun", "pony".
# Person(x, skin, hair, style, top, bottom, shoes, skirt=True, y=222, s=1.0)

import ugfx
from math import sin, cos
from dtv_core import C, BLACK
from dtv_puppet import Puppet

LIPS = C(0xb0284f)
CHEEK = C(0xff9e9e)


class Person(Puppet):
    def __init__(self, x, skin, hair, style, top, bottom, shoes, skirt=True, **kw):
        self.skin = skin
        self.hair = hair
        self.style = style
        self.top = top
        self.bottom = bottom
        self.shoes = shoes
        self.skirt = skirt
        Puppet.__init__(self, x, **kw)

    def draw(self):
        s = self.s; x = self.x; b = self.y - self.lift
        def X(d): return x + int(d * s)
        def Y(d): return b + int(d * s)
        def S(d): return int(d * s)
        w = max(2, S(5))
        # legs
        a = 0.35 * sin(self.phase * 0.5) if self.phase else 0
        legc = self.skin if self.skirt else self.bottom
        for side, g in ((-1, a), (1, -a)):
            hx = X(side * 5); hy = Y(-40)
            fx = hx + int(sin(g) * 36 * s); fy = hy + int(cos(g) * 36 * s)
            ugfx.thickline(hx, hy, fx, fy, legc, w + 1, True)
            ugfx.fill_ellipse(fx + side * S(2), fy, S(5), S(3), self.shoes)
        self.hair_back(X, Y, S)
        # skirt or trousers, body, neck
        if self.skirt:
            ugfx.fill_polygon(X(0), Y(-56), [[S(-10), 0], [S(10), 0], [S(18), S(22)], [S(-18), S(22)]], self.bottom)
        else:
            ugfx.area(X(-10), Y(-56), S(20) + 1, S(18), self.bottom)
        ugfx.area(X(-11), Y(-75), S(22) + 1, S(21), self.top)
        ugfx.area(X(-3), Y(-80), S(6) + 1, S(6), self.skin)
        # arms
        for side, g in ((-1, self.arms[0]), (1, self.arms[1])):
            sx = X(side * 12); sy = Y(-71)
            ex = sx + side * int(sin(g) * 26 * s); ey = sy + int(cos(g) * 26 * s)
            ugfx.thickline(sx, sy, ex, ey, self.skin, w, True)
            ugfx.fill_circle(sx, sy, S(4), self.top)
            ugfx.fill_circle(ex, ey, S(3), self.skin)
        # head
        ugfx.fill_circle(X(0), Y(-91), S(13), self.skin)
        for side in (-1, 1):
            ugfx.fill_circle(X(side * 8), Y(-86), max(1, S(2)), CHEEK)
        self.hair_front(X, Y, S)
        self.draw_face()

    def hair_back(self, X, Y, S):
        st = self.style; c = self.hair
        if st == "long":
            ugfx.fill_ellipse(X(0), Y(-83), S(16), S(25), c)
        elif st == "bob":
            ugfx.fill_ellipse(X(0), Y(-89), S(17), S(15), c)
        elif st == "curly":
            for dx, dy in ((-14, -96), (14, -96), (-16, -85), (16, -85), (0, -104), (-9, -102), (9, -102)):
                ugfx.fill_circle(X(dx), Y(dy), S(7), c)
        elif st == "pony":
            ugfx.fill_ellipse(X(16), Y(-90), S(6), S(15), c)

    def hair_front(self, X, Y, S):
        st = self.style; c = self.hair
        if st == "curly":
            return
        ugfx.fill_ellipse(X(0), Y(-100), S(13), S(6), c)
        if st == "bun":
            ugfx.fill_circle(X(0), Y(-108), S(7), c)
        elif st == "short":
            ugfx.fill_ellipse(X(0), Y(-101), S(14), S(7), c)

    def draw_face(self):
        s = self.s; x = self.x; b = self.y - self.lift
        def S(d): return int(d * s)
        ey = b + S(-92)
        for side in (-1, 1):
            ex = x + side * S(5)
            ugfx.area(ex - S(3), ey - S(3), S(6) + 1, S(6) + 1, self.skin)
            if self.blink:
                ugfx.area(ex - S(2), ey, S(5), max(1, S(1)), BLACK)
            else:
                ugfx.fill_circle(ex, ey, max(1, S(2)), BLACK)
        my = b + S(-84)
        ugfx.area(x - S(5), my - S(3), S(10) + 1, S(7), self.skin)
        if self.mouth:
            ugfx.fill_ellipse(x, my, S(3), S(self.mouth) + 1, LIPS)
        else:
            ugfx.area(x - S(3), my, S(6), max(1, S(1)), LIPS)
