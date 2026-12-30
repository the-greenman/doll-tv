# Doll TV show player: the director runs one scene, beat by beat.

import gc
from dtv_core import W, H, rnd
from dtv_set import overlap
from dtv_load import load, bubble


class Director:
    def __init__(self, path):
        self.set, self.cast, self.beats = load(path)
        gc.collect()
        self.i = 0
        self.run = []
        self.done = False
        self.set.restore([(0, 0, W, H)])

    # ---- steps: each is a generator that yields once per tick ----
    def walk(self, p, tx, ty, sp, ai):
        a = p.acts.get(ai); n = 0
        if tx == 32767:
            tx = p.x
        if ty == 32767:
            ty = p.y
        while p.x != tx or p.y != ty:
            dx = tx - p.x; dy = ty - p.y
            if dx:
                p.face = 1 if dx > 0 else -1
            m = max(abs(dx), abs(dy))
            if m <= sp:
                p.x = tx; p.y = ty
            else:
                p.x += dx * sp // m; p.y += dy * sp // m
            if a:
                n += 1
                p.pose(a, (n % a[0]) * 1000 // a[0])
            p.dirty = 1
            yield
        p.rest(); p.dirty = 1

    def say(self, p, n, text):
        p.bubble = text
        for i in range(n):
            if i % 2 == 0:
                p.mouth = (i // 2) % 2
                p.dirty = 1
            yield
        p.mouth = 0; p.bubble = None; p.dirty = 1

    def act(self, p, ai, times):
        a = p.acts.get(ai)
        if a:
            for i in range(a[0] * times):
                p.pose(a, (i % a[0]) * 1000 // a[0])
                p.dirty = 1
                yield
            p.rest(); p.dirty = 1

    def wait(self, n):
        for i in range(n):
            yield

    def step(self):
        if not self.run:
            if self.i >= len(self.beats):
                self.done = True
                return
            for s in self.beats[self.i]:
                t = s[0]
                if t == "Z":
                    self.run.append(self.wait(s[1]))
                    continue
                p = self.cast[s[1]]
                if t == "W":
                    self.run.append(self.walk(p, s[2], s[3], s[4], s[5]))
                elif t == "Y":
                    self.run.append(self.say(p, s[2], s[3]))
                elif t == "C":
                    self.run.append(self.act(p, s[2], s[3]))
                elif t == "T":
                    p.face = s[2] or -p.face; p.dirty = 1
                elif t == "H":
                    p.vis = s[2] == 1; p.dirty = 1
            self.i += 1
        for g in self.run[:]:
            try:
                next(g)
            except StopIteration:
                self.run.remove(g)
        for p in self.cast:
            if p.eyes and p.vis:
                if p.blink:
                    p.blink -= 1
                    if not p.blink:
                        p.dirty = 1
                elif rnd(100) == 0:
                    p.blink = 2; p.dirty = 1
        self.render()

    def render(self):
        rects = []
        for p in self.cast:
            if p.bubble != p.shown and p.brect:
                rects.append(p.brect)
                p.brect = None
            if p.dirty:
                if p.drawn:
                    rects.append(p.drawn)
                if p.vis:
                    rects.append(p.bbox())
        if rects:
            # anything overlapping an area being redrawn must be redrawn too
            grew = True
            while grew:
                grew = self.set.grow(rects)
                for p in self.cast:
                    if not p.dirty and p.drawn:
                        for r in rects:
                            if overlap(p.drawn, r):
                                p.dirty = 1; rects.append(p.drawn); grew = True
                                break
            self.set.restore(rects)
            for p in sorted(self.cast, key=lambda p: p.y * 16 + p.i):
                if p.dirty:
                    p.drawn = None
                    if p.vis:
                        p.draw()
                        p.drawn = p.bbox()
                    p.dirty = 0
        for p in self.cast:
            if p.bubble and p.vis:
                new = p.bubble != p.shown
                if new:
                    bw = len(p.bubble) * 7 + 14
                    p.brect = (min(max(2, p.x - bw // 2), W - bw - 2), max(2, p.bbox()[1] - 34), bw, 32)
                if new or any(overlap(p.brect, r) for r in rects):
                    bubble(p)
            p.shown = p.bubble
