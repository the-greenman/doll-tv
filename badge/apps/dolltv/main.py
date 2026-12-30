### Author: greenman
### Description: A tiny TV for the doll house
### Category: Fun
### License: MIT
### Appname: Doll TV

# Controls:
#   A or joystick right : next channel
#   joystick left       : previous channel
#   B                   : TV on / off
#   joystick centre     : auto channel-surf on / off
#   MENU                : back to the badge launcher
# Photo channel: put 320x240 BMP files (256-colour keeps them small) in /tv

import sys
sys.path.append("/flash/dolltv")   # Mk4: apps live in /flash/<app>; the Mk3's loader sets its own path
import gc, ugfx, pyb               # on the Mk4, pyb is the stand-in dolltv/pyb.py
import dtv_hw as hw                # buttons and screen set-up, one version per badge model
from dtv_core import *

# (module, class, modules to load first) for each channel.
# Only one channel is loaded at a time. Loading dependencies one by one,
# with gc.collect() between, avoids running out of RAM while compiling.
PUPPETS = ("dtv_stage", "dtv_puppet", "dtv_person")
# Show player from Doll TV Studio (studio/targets/tilda-mk3/runtime), installed by
# tools/install_build.py. Plays tv/show/; shows "No show yet" when that is empty.
STUDIO = ("dtv_rig", "dtv_set", "dtv_load", "dtv_dir")
CHANNELS = (("dtv_play", "Play", STUDIO), ("dtv_show", "Show", PUPPETS), ("dtv_sunny", "Sunny", ()),
            ("dtv_fish", "Fish", ()), ("dtv_news", "News", ()),
            ("dtv_misc", "Disco", ()), ("dtv_misc", "Photos", ()),
            ("dtv_misc", "TestCard", ()))


def load(i, keep):
    for k in list(sys.modules.keys()):
        if k not in keep:
            del sys.modules[k]
    gc.collect()
    mod, cls, deps = CHANNELS[i]
    for d in deps:
        __import__(d)
        gc.collect()
    c = getattr(__import__(mod), cls)()
    gc.collect()
    return c


class TV:
    def __init__(self):
        self.keep = list(sys.modules.keys())
        self.ch = 0
        self.chan = None
        self.auto = False
        self.last = pyb.millis()

    def tune(self, label=None):
        self.chan = None
        if label is None:
            label = str(self.ch + 1)
        snow(400, label)
        self.chan = load(self.ch, self.keep)
        self.chan.start()
        self.last = pyb.millis()

    def power_off(self):
        crt_off()
        while not hw.triggered("BTN_B"):
            hw.poll()
            pyb.delay(50)
        ugfx.backlight(100)
        self.tune()

    def check_buttons(self):
        change = 0
        hw.poll()
        if hw.triggered("BTN_B"):
            self.power_off()
        elif hw.triggered("BTN_A") or hw.triggered("JOY_RIGHT"):
            change = 1
        elif hw.triggered("JOY_LEFT"):
            change = -1
        elif hw.triggered("JOY_CENTER"):
            self.auto = not self.auto
            self.tune("AUTO" if self.auto else "HOLD")
        elif self.auto and pyb.millis() - self.last > AUTO_MS:
            change = 1
        if change:
            self.ch = (self.ch + change) % len(CHANNELS)
            self.tune()


def main():
    hw.init()
    tv = TV()
    tv.tune()
    f = 0
    while True:
        tv.check_buttons()
        tv.chan.step(f)
        f += 1
        pyb.delay(hw.FRAME_GAP)


main()
