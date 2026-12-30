# Doll TV show player: the channel that plays a show made in the studio.
# Show files live in tv/show: show.dtv names the show, s0.dtv, s1.dtv ... are its scenes.
# One scene is in memory at a time.
# Load order for the TV's channel table: dtv_rig, dtv_set, dtv_load, dtv_dir, then this.

import ugfx, gc, pyb
from dtv_core import WHITE, BLACK
from dtv_dir import Director

DIR = "tv/show/"


class Play:
    def start(self):
        # show.dtv: "V 1" then "N <scenes> <ms per tick> <name>"
        self.n = 0; self.i = 0; self.d = None; self.ms = 83; self.t = pyb.millis()
        try:
            f = open(DIR + "show.dtv"); f.readline(); a = f.readline().split(); f.close()
            self.n = int(a[1]); self.ms = int(a[2])
        except (OSError, IndexError, ValueError):
            pass
        if not self.n:
            ugfx.clear(BLACK)
            ugfx.text(90, 110, "No show yet", WHITE)

    def step(self, f):
        # The TV calls step() every frame; the show moves on one tick every self.ms,
        # so it plays at the same speed whatever the frame rate.
        now = pyb.millis()
        if not self.n or now < self.t:
            return
        self.t = max(self.t + self.ms, now - self.ms)
        try:
            if not self.d or self.d.done:
                self.d = None
                gc.collect()
                self.i = (self.i + 1) % self.n
                self.d = Director(DIR + "s%d.dtv" % ((self.i - 1) % self.n))
            self.d.step()
        except MemoryError:
            # A scene too big for this badge: say so, wait three seconds, go on to the next.
            self.d = None
            gc.collect()
            ugfx.clear(BLACK)
            ugfx.text(40, 110, "Scene %d is too big for this TV" % ((self.i - 1) % self.n + 1), WHITE)
            self.t = now + 3000
