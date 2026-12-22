# Puppet base class (actions) and Dog.
# Each action is a generator: it changes the pose a little and yields once per frame.
# dirty: 1 = only the face changed, 2 = redraw the whole puppet.

import ugfx
from math import sin, cos
from dtv_core import C, BLACK, rnd

DOWN = 0.15   # arm angle hanging down (radians from straight down)


class Puppet:
    H = 120
    z = 0

    def __init__(self, x, y=222, s=1.0):
        self.home = x
        self.y = y
        self.s = s
        self.reset()

    def reset(self):
        self.x = self.home
        self.face = 1
        self.lift = 0
        self.phase = 0
        self.arms = [DOWN, DOWN]
        self.mouth = 0
        self.blink = 0
        self.wagv = 0
        self.bubble = None
        self.shown = None
        self.brect = None
        self.drawn = None
        self.dirty = 2

    def bbox(self):
        s = self.s
        top = self.y - self.lift - int(self.H * s)
        return (self.x - int(36 * s), top, int(72 * s), self.y + int(6 * s) - top)

    # ---- actions ----
    def walk(self, tx, speed=2):
        while self.x != tx:
            d = tx - self.x
            self.face = 1 if d > 0 else -1
            self.x += max(-speed, min(speed, d))
            self.phase += 1
            self.wagv = self.phase
            self.dirty = 2
            yield
        self.phase = 0
        self.dirty = 2

    def say(self, text, n=0):
        self.bubble = text
        n = n or 30 + len(text) * 3
        for i in range(n):
            if i % 4 == 0:
                self.mouth = rnd(3) if i < n - 8 else 0
                self.dirty = max(self.dirty, 1)
            yield
        self.mouth = 0
        self.bubble = None
        self.dirty = max(self.dirty, 1)
        yield

    def wave(self, n=40):
        for i in range(n):
            self.arms[1] = 2.6 + 0.4 * sin(i * 0.5)
            self.dirty = 2
            yield
        self.arms[1] = DOWN
        self.dirty = 2

    def jump(self, n=1):
        for k in range(n):
            for i in range(16):
                self.lift = int(28 * self.s * sin(i * 0.2094))
                self.arms = [2.5, 2.5] if 0 < i < 15 else [DOWN, DOWN]
                self.dirty = 2
                yield
        self.lift = 0
        self.dirty = 2

    def dance(self, n=60):
        for i in range(n):
            a = 2.5 if (i // 6) % 2 else 0.7
            self.arms = [a, 3.2 - a]
            self.lift = int(6 * self.s * abs(sin(i * 0.52)))
            self.wagv = i
            self.dirty = 2
            yield
        self.arms = [DOWN, DOWN]
        self.lift = 0
        self.dirty = 2

    def wag(self, n=30):
        for i in range(n):
            self.wagv = i
            self.dirty = 2
            yield

    def turn(self, d):
        self.face = d
        self.dirty = 2
        yield

    def wait(self, n=30):
        for i in range(n):
            yield


class Dog(Puppet):
    H = 42
    z = 1

    def __init__(self, x, fur, ear, **kw):
        self.fur = fur
        self.ear = ear
        Puppet.__init__(self, x, **kw)

    def bbox(self):
        s = self.s
        top = self.y - self.lift - int(self.H * s)
        return (self.x - int(32 * s), top, int(64 * s), self.y + int(4 * s) - top)

    def draw(self):
        s = self.s; f = self.face; x = self.x; b = self.y - self.lift
        def X(d): return x + int(d * s) * f
        def Y(d): return b + int(d * s)
        w = max(2, int(4 * s))
        a = 0.4 * sin(self.phase * 0.6) if self.phase else 0
        for i, dx in enumerate((-11, -6, 7, 12)):
            g = a if i % 2 else -a
            ugfx.thickline(X(dx), Y(-14), X(dx) + int(sin(g) * 13 * s), Y(-14) + int(cos(g) * 13 * s), self.fur, w, True)
        t = 6 * sin(self.wagv * 0.9)
        ugfx.thickline(X(-15), Y(-20), X(-25), Y(-31 + t), self.fur, w, True)
        ugfx.fill_ellipse(X(0), Y(-19), int(17 * s), int(8 * s), self.fur)
        ugfx.fill_circle(X(17), Y(-30), int(9 * s), self.fur)
        ugfx.fill_ellipse(X(25), Y(-27), int(6 * s), int(4 * s), self.fur)
        ugfx.fill_circle(X(30), Y(-28), max(1, int(2 * s)), BLACK)
        ugfx.fill_ellipse(X(12), Y(-29), int(4 * s), int(8 * s), self.ear)
        self.draw_face()

    def draw_face(self):
        s = self.s; f = self.face; x = self.x; b = self.y - self.lift
        ex = x + int(19 * s) * f; ey = b + int(-33 * s)
        ugfx.area(ex - int(3 * s), ey - int(3 * s), int(6 * s) + 1, int(6 * s) + 1, self.fur)
        if self.blink:
            ugfx.area(ex - int(2 * s), ey, int(4 * s), max(1, int(s)), BLACK)
        else:
            ugfx.fill_circle(ex, ey, max(1, int(2 * s)), BLACK)
        tx = x + int(24 * s) * f; ty = b + int(-22 * s)
        ugfx.area(tx - int(3 * s), ty, int(6 * s) + 1, int(6 * s), self.fur if not self.mouth else C(0xff6f91))
