# Badge-specific parts of Doll TV: TiLDA Mk3 (EMF 2016) version.
# The Mk4 (EMF 2018) has its own dtv_hw.py in badge-mk4/dolltv/, sent in place of this one.
# Button names are the Mk3 ones: BTN_A, BTN_B, BTN_MENU, JOY_LEFT, JOY_RIGHT, JOY_CENTER ...
import ugfx, buttons

FRAME_GAP = 30      # ms main.py waits after each frame (the channels' speeds are tuned to this)


def init():
    ugfx.init()
    buttons.init()


def triggered(name):
    """True once for each press of the button."""
    return buttons.is_triggered(name)


def poll():
    # MENU is handled by an interrupt set up in the top-level main.py (back to the launcher).
    pass
