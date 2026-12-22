# Puppet show channel: "Picnic in the Park".
# Edit CAST and SCRIPT to make new episodes. See dtv_stage.py for the actions.

import ugfx
from dtv_core import C, W
from dtv_stage import Stage, Director
from dtv_person import Person
from dtv_puppet import Dog


def tree():
    ugfx.area(272, 120, 14, 72, C(0x6d4c41))
    ugfx.fill_circle(279, 105, 30, C(0x2e7d32))
    ugfx.fill_circle(262, 120, 18, C(0x388e3c))
    ugfx.fill_circle(297, 118, 18, C(0x388e3c))


def sun():
    ugfx.fill_circle(30, 28, 18, C(0xffd600))


def blanket():
    for i in range(6):
        ugfx.area(120 + i * 14, 226, 14, 10, C(0xe53935) if i % 2 else C(0xffffff))


STAGE = Stage([(0, C(0x8fd3f4)), (175, C(0x66bb6a)), (200, C(0x5aac5e))],
              [(256, 70, 60, 122, tree), (8, 6, 46, 46, sun), (120, 226, 84, 10, blanket)])

SKIN1 = C(0xf5c6a5)
SKIN2 = C(0xc68642)
SKIN3 = C(0xf1d1b5)
SKIN4 = C(0x8d5524)


def make_cast():
    return {
        "poppy": Person(-40, SKIN1, C(0xb5451b), "long", C(0xffd54f), C(0x26a69a), C(0xd32f2f)),
        "theo": Person(W + 40, SKIN2, C(0x3e2723), "short", C(0x43a047), C(0x1e3a8a), C(0xeeeeee), skirt=False),
        "suki": Person(-40, SKIN3, C(0x111111), "bob", C(0x8e24aa), C(0x512da8), C(0x212121), skirt=False),
        "jade": Person(W + 40, SKIN4, C(0x2b1a10), "curly", C(0xff7043), C(0xfafafa), C(0x6a1b9a)),
        "biscuit": Dog(W + 40, C(0xd7a86e), C(0x8d6e63)),
    }


SCRIPT = [
    ("poppy", "walk", 70),
    ("poppy", "say", "What a lovely day!"),
    [("theo", "walk", 240), ("biscuit", "walk", 290, 3)],
    [("theo", "wave", 40), ("poppy", "wave", 40), ("biscuit", "wag", 40)],
    ("theo", "say", "Picnic time?"),
    ("poppy", "jump", 1),
    ("poppy", "say", "Yes please!"),
    [("suki", "walk", 125), ("jade", "walk", 185)],
    ("suki", "say", "Can we come too?"),
    ("biscuit", "say", "Woof!"),
    ("jade", "say", "Let's dance!"),
    [("poppy", "dance", 72), ("theo", "dance", 72), ("suki", "dance", 72),
     ("jade", "dance", 72), ("biscuit", "jump", 4)],
    [("poppy", "wave", 50), ("theo", "wave", 50), ("suki", "wave", 50), ("jade", "wave", 50)],
    ("biscuit", "say", "Woof woof!"),
    [("poppy", "walk", -40, 3), ("suki", "walk", -40, 3), ("theo", "walk", W + 40, 3),
     ("jade", "walk", W + 40, 3), ("biscuit", "walk", W + 40, 4)],
    ("poppy", "wait", 40),
]


class Show:
    def start(self):
        self.d = Director(STAGE, make_cast(), SCRIPT)
        self.d.start()

    def step(self, f):
        self.d.step(f)
