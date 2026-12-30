# Badge-specific parts of Doll TV: TiLDA Mk4 (EMF 2018) version.
# Sent to the Mk4 as dolltv/dtv_hw.py in place of badge/apps/dolltv/dtv_hw.py.
# Takes Mk3 button names (BTN_A, BTN_MENU, JOY_CENTER ...) so the shared code needs no change.
import ugfx, os, machine
from tilda import Buttons

ORIENTATION = 0     # 320x240 landscape (0 or 180; 90 and 270 are portrait)
FRAME_GAP = 0       # drawing alone takes 25-75 ms a frame here, so no wait after each frame
SPI_HZ = 40000000   # display link: the default (about 30 MHz) makes a full-screen fill 78 ms,
                    # 40 MHz makes it 55 ms; faster gives nothing more
NAMES = {"BTN_A": Buttons.BTN_A, "BTN_B": Buttons.BTN_B, "BTN_MENU": Buttons.BTN_Menu,
         "JOY_LEFT": Buttons.JOY_Left, "JOY_RIGHT": Buttons.JOY_Right, "JOY_UP": Buttons.JOY_Up,
         "JOY_DOWN": Buttons.JOY_Down, "JOY_CENTER": Buttons.JOY_Center}
_down = {}


def init():
    ugfx.init()
    machine.Pin(machine.Pin.PWM_LCD_BLIGHT).on()
    ugfx.orientation(ORIENTATION)
    ugfx.spi_clk(SPI_HZ)
    Buttons.disable_menu_reset()   # MENU would reset the badge straight back into the TV


def triggered(name):
    """True once for each press of the button (on the press, not the release)."""
    now = Buttons.is_pressed(NAMES[name])
    was = _down.get(name, False)
    _down[name] = now
    return now and not was


def poll():
    """MENU: open the badge's app list. The stock boot.py runs the app named in
    once.txt once, then goes back to default_app.txt (Doll TV)."""
    if triggered("BTN_MENU"):
        with open("once.txt", "wt") as f:
            f.write("launcher")
        os.sync()
        machine.reset()
