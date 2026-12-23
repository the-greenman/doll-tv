# On-badge test: tune every Doll TV channel twice, the way the TV does, and check that each
# one starts and draws without errors and that memory comes back between channels.
#   python3 tools/badgectl.py run tools/devtests/channel_cycle.py --timeout 180
#
# Runs apps/dolltv/main.py without its main() call, then uses its own load() and CHANNELS.
import sys, gc, pyb, ugfx, buttons

FRAMES = 40         # frames per channel
FRAME_DELAY = 30    # must match pyb.delay() in badge/apps/dolltv/main.py

sys.path.append('/flash/apps/dolltv')
ugfx.init(); buttons.init()
src = open('apps/dolltv/main.py').read().replace('\nmain()', '\n')
g = {'__name__': 'dtv_main'}
exec(src, g)
del src
gc.collect()
keep = list(sys.modules.keys())
chans = g['CHANNELS']
bad = 0
for rnd in range(2):
    for i in range(len(chans)):
        name = chans[i][1]
        try:
            c = None
            gc.collect()
            c = g['load'](i, keep)
            c.start()
            worst = 0
            for f in range(FRAMES):
                t = pyb.millis()
                c.step(f)
                worst = max(worst, pyb.millis() - t)
                pyb.delay(FRAME_DELAY)
            gc.collect()
            print('OK  round %d %-7s worst frame %3d ms, free %d' % (rnd, name, worst, gc.mem_free()))
        except Exception as e:
            bad += 1
            print('ERR round %d %s' % (rnd, name))
            sys.print_exception(e)
print('DONE', 'errors', bad)
