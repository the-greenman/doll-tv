# Doll TV show player: reads a scene file, and draws speech bubbles.

import ugfx
from array import array
from dtv_core import C, WHITE, BLACK
from dtv_set import Set
from dtv_rig import Rig


def nums(a):
    return array("h", [int(v) for v in a])


def load(path):
    st = Set(); cast = []; beats = []; p = None; k = None; b = None
    f = open(path)
    while True:
        ln = f.readline()
        if not ln:
            break
        a = ln.split()
        if not a:
            continue
        t = a[0]
        if t == "G":
            st.bands.append((int(a[2]), C(int(a[1], 16))))
        elif t == "I":
            g = open(a[1], "rb"); st.mo = g.read(); g.close()
        elif t == "D":
            st.props.append((int(a[1]), int(a[2]), int(a[3]), int(a[4]), C(int(a[5], 16)), int(a[6]), nums(a[7:])))
        elif t == "P":
            p = Rig(a); p.i = len(cast); cast.append(p)
        elif t == "J":
            p.parts.append((int(a[1]), int(a[2]), int(a[3]))); p.ang.append(0); p.T.append(None)
        elif t == "S":
            p.shapes.append((int(a[1]), C(int(a[2], 16)), int(a[3]), int(a[4]), nums(a[5:])))
        elif t == "A":
            k = []; p.acts[int(a[1])] = (int(a[2]), k)
        elif t == "K":
            k.append((int(a[1]), nums(a[2:])))
        elif t == "B":
            b = []; beats.append(b)
        elif t == "Y":
            b.append(("Y", int(a[1]), int(a[2]), ln.split(" ", 3)[3].strip()))
        elif t in "WCTZH":
            b.append((t,) + tuple([int(v) for v in a[1:]]))
    f.close()
    return st, cast, beats


def bubble(p):
    x, y, w, h = p.brect
    ugfx.area(x, y, w, h - 7, WHITE)
    ugfx.box(x, y, w, h - 7, BLACK)
    tx = min(max(x + 8, p.x), x + w - 8)
    ugfx.fill_polygon(tx, y + h - 8, [[-5, 0], [5, 0], [0, 7]], WHITE)
    ugfx.set_default_font(ugfx.FONT_SMALL)
    ugfx.text(x + 7, y + 4, p.bubble, BLACK)
