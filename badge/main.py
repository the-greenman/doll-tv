# Boot straight into Doll TV (boot.py runs this file when it exists).
#
# To get the normal badge launcher and its apps:
#   - press MENU while the TV is on, or
#   - hold MENU while the badge starts up.
# Apps started from the launcher reset back into the TV when they finish.
# Delete this file to make the badge boot into the launcher as it used to.

import pyb, stm, buttons, onboard

FLAG = 0x40002854   # RTC backup register 1: survives a reset, cleared on power loss
LAUNCHER = 0x4C     # next boot: the original launcher
REPL = 0x52         # next boot: just the REPL, with all RAM free (tools/badgectl.py run)


def to_launcher(line):
    stm.mem8[FLAG] = LAUNCHER
    onboard.semihard_reset()


buttons.init()
if stm.mem8[FLAG] == REPL:
    stm.mem8[FLAG] = 0
    print("Doll TV: REPL-only boot")
elif stm.mem8[FLAG] == LAUNCHER or buttons.is_pressed("BTN_MENU"):
    stm.mem8[FLAG] = 0
    execfile("apps/home/main.py")
else:
    buttons.enable_interrupt("BTN_MENU", to_launcher, on_release=True)
    import run_app
    run_app.run_app("apps/dolltv/main")
