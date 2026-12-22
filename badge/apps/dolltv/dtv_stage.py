# Stage + Director for shape puppets.
#
# Stage(bands, props): bands = [(y_top, colour), ...] top to bottom.
#   props = [(x, y, w, h, draw_fn), ...] static scenery redrawn when uncovered.
# Director(stage, cast, script): cast = {"name": puppet}, script = list of beats.
#   A beat is one step ("name", "action", args...) or a list of steps that
#   run at the same time. The next beat starts when every step has finished.
#   Actions: walk x, say "text", wave n, jump n, dance n, wag n, wait n.

import ugfx
from dtv_core import W, H, WHITE, BLACK, rnd


def overlap(a, b):
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


class Stage:
    def __init__(self, bands, props=()):
        self.bands = bands
        self.props = props

    def draw(self):
        self.restore((0, 0, W, H))

    def restore(self, r):
        x0 = max(0, r[0]); x1 = min(W, r[0] + r[2])
        y0 = max(0, r[1]); y1 = min(H, r[1] + r[3])
        if x0 >= x1 or y0 >= y1:
            return
        b = self.bands
        for i in range(len(b)):
            top = max(y0, b[i][0])
            bot = min(y1, b[i + 1][0] if i + 1 < len(b) else H)
            if top < bot:
                ugfx.area(x0, top, x1 - x0, bot - top, b[i][1])
        for p in self.props:
            if overlap(p, r):
                p[4]()


class Director:
    def __init__(self, stage, cast, script):
        self.stage = stage
        self.cast = cast
        self.order = sorted(cast.values(), key=lambda p: p.z)
        self.script = script

    def start(self):
        self.stage.draw()
        for p in self.order:
            p.reset()
        self.i = 0
        self.running = []

    def next_beat(self):
        if self.i >= len(self.script):
            self.start()
        beat = self.script[self.i]
        self.i += 1
        if isinstance(beat, tuple):
            beat = [beat]
        for step in beat:
            p = self.cast[step[0]]
            self.running.append(getattr(p, step[1])(*step[2:]))

    def step(self, f):
        if not self.running:
            self.next_beat()
        for g in self.running[:]:
            try:
                next(g)
            except StopIteration:
                self.running.remove(g)
        for p in self.order:
            if p.blink:
                p.blink -= 1
                if not p.blink:
                    p.dirty = max(p.dirty, 1)
            elif rnd(90) == 0:
                p.blink = 4
                p.dirty = max(p.dirty, 1)
        self.render()

    def bubble_rect(self, p):
        bw = len(p.bubble) * 7 + 14
        bx = min(max(2, p.x - bw // 2), W - bw - 2)
        by = max(2, p.bbox()[1] - 34)
        return (bx, by, bw, 32)

    def render(self):
        st = self.stage
        rects = []
        for p in self.order:
            if p.bubble != p.shown and p.brect:
                st.restore(p.brect)
                rects.append(p.brect)
                p.brect = None
            if p.dirty == 2:
                if p.drawn:
                    rects.append(p.drawn)
                rects.append(p.bbox())
        # anything overlapping an area being redrawn must be redrawn too
        grew = True
        while grew:
            grew = False
            for p in self.order:
                if p.dirty != 2 and p.drawn:
                    for r in rects:
                        if overlap(p.drawn, r):
                            p.dirty = 2
                            rects.append(p.drawn)
                            grew = True
                            break
        for p in self.order:
            if p.dirty == 2 and p.drawn:
                st.restore(p.drawn)
        for p in self.order:
            if p.dirty == 2:
                p.draw()
                p.drawn = p.bbox()
            elif p.dirty == 1:
                p.draw_face()
            p.dirty = 0
        for p in self.order:
            if p.bubble and (p.bubble != p.shown or any(overlap(p.brect, r) for r in rects)):
                if p.bubble != p.shown:
                    p.brect = self.bubble_rect(p)
                self.draw_bubble(p)
            p.shown = p.bubble

    def draw_bubble(self, p):
        x, y, w, h = p.brect
        ugfx.area(x, y, w, h - 7, WHITE)
        ugfx.box(x, y, w, h - 7, BLACK)
        tx = min(max(x + 8, p.x), x + w - 8)
        ugfx.fill_polygon(tx, y + h - 8, [[-5, 0], [5, 0], [0, 7]], WHITE)
        ugfx.set_default_font(ugfx.FONT_SMALL)
        ugfx.text(x + 7, y + 4, p.bubble, BLACK)
