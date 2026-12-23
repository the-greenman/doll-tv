# On-badge test for the Doll TV Studio player (runtime from studio/targets/tilda-mk3).
#   python3 tools/badgectl.py run tools/devtests/studio_show.py --timeout 120
#
# Loads the player the way main.py does (one module at a time with gc.collect()), then
# calls Play.step(f) at the TV's real pace (step + pyb.delay(30) per frame, as in main.py).
# The player paces itself (show.dtv gives ms per tick), so per scene this reports: ticks,
# seconds taken, seconds intended (ticks * ms per tick), worst and average time of a frame
# that drew a tick, and the lowest free memory seen.
import sys, gc, pyb, ugfx

FRAME_DELAY = 30    # must match pyb.delay() in badge/apps/dolltv/main.py
MAX_FRAMES = 3000

sys.path.append('/flash/apps/dolltv')
ugfx.init()
gc.collect()
print('FREE_START', gc.mem_free())
for m in ('dtv_core', 'dtv_rig', 'dtv_set', 'dtv_load', 'dtv_dir', 'dtv_play'):
    __import__(m)
    gc.collect()
print('FREE_LOADED', gc.mem_free())

import dtv_play
p = dtv_play.Play()
p.start()
print('SCENES', p.n, 'MS_PER_TICK', p.ms)
scene = 0
ticks = 0; worst = 0; total = 0; low = 99999; t0 = None
f = 0
while p.n and scene < p.n and f < MAX_FRAMES:
    before = p.t
    t = pyb.millis()
    try:
        p.step(f)
    except Exception as e:
        print('ERROR in scene', scene, 'tick', ticks)
        sys.print_exception(e)
        break
    dt = pyb.millis() - t
    f += 1
    if p.t != before:                       # this frame advanced the show one tick
        if t0 is None:
            t0 = t; gc.collect(); print('FREE_SCENE_LOADED', gc.mem_free())
        ticks += 1
        if ticks > 1:                       # the first tick also loads the scene
            worst = max(worst, dt); total += dt
        if ticks % 25 == 0:
            gc.collect(); low = min(low, gc.mem_free())
        if p.d and p.d.done:
            secs = (pyb.millis() - t0) / 1000
            want = ticks * p.ms / 1000
            print('SCENE %d: %d ticks, took %.2fs, intended %.2fs (x%.2f speed), tick frame avg %d ms worst %d ms, min free %d'
                  % (scene, ticks, secs, want, want / secs, total // max(1, ticks - 1), worst, low))
            scene += 1
            ticks = 0; worst = 0; total = 0; low = 99999; t0 = None
    pyb.delay(FRAME_DELAY)
if f >= MAX_FRAMES:
    print('STOPPED after', MAX_FRAMES, 'frames')
print('DONE')
