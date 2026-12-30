# Stand-in for the Mk3's pyb module on the TiLDA Mk4, which has none.
# Covers only what Doll TV and the Studio runtime use: millis, delay, rng.
import time, os


def millis():
    return time.ticks_ms()


def delay(ms):
    time.sleep_ms(ms)


def rng():
    """A random 30-bit number, like pyb.rng() on the Mk3."""
    b = os.urandom(4)
    return (b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24) & 0x3fffffff
