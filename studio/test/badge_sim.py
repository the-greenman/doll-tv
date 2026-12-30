# Runs the tilda-mk3 player on a PC against fake `ugfx` and `pyb` modules, and saves
# what the badge screen would show as PNG files. It checks the player's logic and
# drawing maths; it cannot check speed or memory, which only the real badge can.
#
#   python badge_sim.py <build dir> <out dir> [ticks] [save every N ticks]
#
# <build dir> is a folder made by the studio, e.g. data/build/tilda-mk3/my-first-show
import os, sys, types, zlib, struct, random, math

W, H = 320, 240
fb = [bytearray(W * 3) for _ in range(H)]
calls = {}


def count(name):
    calls[name] = calls.get(name, 0) + 1


def span(y, x0, x1, c):
    if 0 <= y < H:
        x0 = max(0, x0); x1 = min(W, x1)
        if x0 < x1:
            fb[y][x0 * 3:x1 * 3] = bytes(((c >> 16) & 255, (c >> 8) & 255, c & 255)) * (x1 - x0)


def area(x, y, w, h, c):
    count("area")
    for yy in range(int(y), int(y + h)):
        span(yy, int(x), int(x + w), c)


def fill_circle(x, y, r, c):
    count("fill_circle")
    for dy in range(-r, r + 1):
        dx = int(math.sqrt(r * r - dy * dy))
        span(y + dy, x - dx, x + dx + 1, c)


def poly(pts, c):
    ys = [p[1] for p in pts]
    for y in range(int(min(ys)), int(max(ys)) + 1):
        xs = []
        for i in range(len(pts)):
            (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % len(pts)]
            if (y0 <= y < y1) or (y1 <= y < y0):
                xs.append(x0 + (y - y0) * (x1 - x0) / (y1 - y0))
        xs.sort()
        for i in range(0, len(xs) - 1, 2):
            span(y, int(round(xs[i])), int(round(xs[i + 1])) + 1, c)


def fill_polygon(x, y, pts, c):
    count("fill_polygon")
    assert isinstance(pts, list) and all(isinstance(p, list) and len(p) == 2 for p in pts), "fill_polygon wants [[x, y], ...]"
    poly([(x + p[0], y + p[1]) for p in pts], c)


def thickline(x0, y0, x1, y1, c, w, rounded):
    count("thickline")
    d = math.hypot(x1 - x0, y1 - y0) or 1
    nx = -(y1 - y0) / d * w / 2; ny = (x1 - x0) / d * w / 2
    poly([(x0 + nx, y0 + ny), (x1 + nx, y1 + ny), (x1 - nx, y1 - ny), (x0 - nx, y0 - ny)], c)
    if rounded:
        r = max(1, w // 2)
        for (cx, cy) in ((x0, y0), (x1, y1)):
            for dy in range(-r, r + 1):
                dx = int(math.sqrt(r * r - dy * dy))
                span(cy + dy, cx - dx, cx + dx + 1, c)


def box(x, y, w, h, c):
    count("box")
    span(y, x, x + w, c); span(y + h - 1, x, x + w, c)
    for yy in range(y, y + h):
        span(yy, x, x + 1, c); span(yy, x + w - 1, x + w, c)


def text(x, y, s, c):
    count("text")
    for i, ch in enumerate(s):      # stand-in glyphs: one small block per letter
        if ch != " ":
            for yy in range(y + 4, y + 12):
                span(yy, x + i * 7 + 1, x + i * 7 + 6, c)


def save_png(path):
    raw = b"".join(b"\x00" + bytes(row) for row in fb)
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def main():
    build, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
    ticks = int(sys.argv[3]) if len(sys.argv) > 3 else 300
    every = int(sys.argv[4]) if len(sys.argv) > 4 else 30
    os.makedirs(out, exist_ok=True)

    ugfx = types.ModuleType("ugfx")
    ugfx.html_color = lambda v: v
    ugfx.area = area; ugfx.fill_circle = fill_circle; ugfx.fill_polygon = fill_polygon
    ugfx.thickline = thickline; ugfx.box = box; ugfx.text = text
    ugfx.clear = lambda c: area(0, 0, W, H, c)
    ugfx.set_default_font = lambda f: None
    ugfx.FONT_SMALL = 1; ugfx.FONT_TITLE = 2
    pyb = types.ModuleType("pyb")
    pyb.rng = lambda: random.getrandbits(30)
    clock = [0]
    def millis():           # every call is one TV frame, 40 ms after the last
        clock[0] += 40
        return clock[0]
    pyb.millis = millis
    core = types.ModuleType("dtv_core")
    core.W = W; core.H = H; core.C = ugfx.html_color; core.BLACK = 0; core.WHITE = 0xffffff
    core.rnd = lambda n: pyb.rng() % n
    sys.modules.update(ugfx=ugfx, pyb=pyb, dtv_core=core)

    os.chdir(build)
    sys.path.insert(0, os.path.join(build, "apps", "dolltv"))
    import dtv_play
    # DTV_FAIL_SCENE=<n> pretends scene n is too big for the badge, to check the player carries on.
    fail = os.environ.get("DTV_FAIL_SCENE")
    if fail is not None:
        real = dtv_play.Director
        def director(path):
            if path.endswith("s%s.dtv" % fail):
                raise MemoryError()
            return real(path)
        dtv_play.Director = director
    ch = dtv_play.Play()
    ch.start()
    for t in range(ticks):
        ch.step(t)
        if t % every == 0 or t == ticks - 1:
            save_png(os.path.join(out, "tick%04d.png" % t))
    print("ran", ticks, "ticks;", "draw calls:", calls)


main()
