#!/usr/bin/env python3
"""Talk to a TiLDA Mk3 badge (Doll TV) over its USB serial REPL.

    badgectl.py [--port P] deploy [--force]   push badge/ (changed files only), verify, reset into the TV
    badgectl.py [--port P] put LOCAL REMOTE   copy one file onto the badge
    badgectl.py [--port P] verify             compare every file under badge/ with the badge by SHA-256
    badgectl.py [--port P] run SCRIPT.py      reset into a bare REPL, run a local script, print its output
    badgectl.py [--port P] reset              reset the badge (it boots into the TV)
    badgectl.py ports                         list badges found

Works on Linux/WSL (/dev/ttyACM0; attach with wsl-attach.ps1) and on Windows (COMn).
Needs pyserial. Files are written by the badge itself, so there is no USB drive
caching problem, but on Windows the badge's drive must not be mounted while the badge
writes (that is what corrupts files); `put`/`deploy` refuse unless --force.

The MicroPython 1.8 REPL drops input that arrives too fast, so everything is sent in
small paced chunks.
"""
import argparse
import base64
import hashlib
import os
import sys
import time

try:
    import serial
    from serial.tools import list_ports
except ImportError:
    sys.exit("badgectl: needs pyserial (pip install pyserial, or apt install python3-serial)")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BADGE_DIR = os.path.join(ROOT, "badge")
VID, PID = 0xF055, 0x9800
CHUNK, PAUSE = 64, 0.015


class BadgeError(Exception):
    pass


def find_ports():
    return [p.device for p in list_ports.comports() if p.vid == VID and p.pid == PID]


def windows_drive_mounted():
    """True if a PYBFLASH drive is mounted on Windows (badge writes would corrupt it)."""
    if os.name != "nt":
        return False
    import ctypes
    buf = ctypes.create_unicode_buffer(64)
    for letter in "DEFGHIJKLMNOPQRSTUVWXYZ":
        if ctypes.windll.kernel32.GetVolumeInformationW(letter + ":\\", buf, 64, None, None, None, None, 0):
            if buf.value == "PYBFLASH":
                return True
    return False


class Badge:
    def __init__(self, port, wait=0):
        deadline = time.time() + wait
        while True:
            try:
                self.s = serial.Serial(port, 115200, timeout=0.2)
                break
            except (serial.SerialException, OSError):
                if time.time() > deadline:
                    raise BadgeError("cannot open %s (is the badge attached here?)" % port)
                time.sleep(1)
        self.port = port

    def close(self):
        try:
            self.s.close()
        except Exception:
            pass

    def _send(self, data):
        for i in range(0, len(data), CHUNK):
            self.s.write(data[i:i + CHUNK])
            time.sleep(PAUSE)

    def _read_until(self, end, timeout, echo=False):
        """Read up to and including `end`; return what came before it.

        Reads one byte at a time so nothing after the marker is consumed. The timeout
        restarts whenever data arrives, so long-running output is fine."""
        buf = b""
        deadline = time.time() + timeout
        while not buf.endswith(end):
            c = self.s.read(1)
            if c:
                buf += c
                deadline = time.time() + timeout
                if echo and c != end[-1:]:
                    sys.stdout.write(c.decode(errors="replace"))
                    sys.stdout.flush()
            elif time.time() > deadline:
                raise BadgeError("timed out waiting for %r; got %r" % (end, buf[-200:]))
        return buf[:-len(end)]

    def enter_raw(self):
        # Ctrl-C twice stops Doll TV (or anything else running), Ctrl-A enters raw REPL.
        for _ in range(3):
            self.s.write(b"\r\x03\x03")
            time.sleep(0.6)
            self.s.reset_input_buffer()
            self.s.write(b"\r\x01")
            try:
                self._read_until(b"raw REPL; CTRL-B to exit\r\n>", 3)
                return
            except BadgeError:
                continue
        raise BadgeError("badge did not enter raw REPL")

    def exec(self, code, timeout=30, stream=False):
        """Run code in raw REPL; returns stdout. Raises BadgeError on a Python error."""
        if isinstance(code, str):
            code = code.encode()
        self._send(code)
        self.s.write(b"\x04")
        self._read_until(b"OK", 5)
        # raw REPL reply: stdout, \x04, stderr, \x04, then the ">" prompt
        out = self._read_until(b"\x04", timeout, echo=stream)
        err = self._read_until(b"\x04", 5)
        self._read_until(b">", 5)
        if err.strip():
            raise BadgeError(err.decode(errors="replace").strip())
        return out.decode(errors="replace")

    def exit_raw(self):
        self.s.write(b"\x02")

    # ---- files ----
    def remote_hashes(self, paths):
        code = ("import uhashlib, ubinascii, gc\r"
                "for n in %r:\r"
                "    gc.collect()\r"
                "    try:\r"
                "        f = open(n, 'rb')\r"
                "    except OSError:\r"
                "        print('H', n, '-'); continue\r"
                "    h = uhashlib.sha256()\r"
                "    while True:\r"
                "        d = f.read(512)\r"
                "        if not d: break\r"
                "        h.update(d)\r"
                "    f.close(); print('H', n, ubinascii.hexlify(h.digest()).decode())\r") % (list(paths),)
        got = {}
        for line in self.exec(code, timeout=30).splitlines():
            p = line.split()
            if len(p) == 3 and p[0] == "H":
                got[p[1]] = p[2]
        return got

    def mkdirs(self, remote):
        parts = remote.split("/")[:-1]
        for i in range(1, len(parts) + 1):
            d = "/".join(parts[:i])
            self.exec("import os\rtry:\r    os.mkdir(%r)\rexcept OSError:\r    pass\r" % d)

    def put(self, local, remote):
        with open(local, "rb") as f:
            data = f.read()
        self.mkdirs(remote)
        self.exec("import ubinascii, gc; gc.collect(); _f = open(%r, 'wb'); _w = _f.write; _d = ubinascii.a2b_base64\r" % remote)
        step = 360  # bytes per exec: keeps each raw-REPL message small
        for i in range(0, len(data), step):
            self.exec("_w(_d(%r))\r" % base64.b64encode(data[i:i + step]).decode())
        self.exec("_f.close(); del _f, _w, _d\r")
        return len(data)

    def sync(self):
        self.exec("import pyb; pyb.sync()\r")

    def reset(self):
        self.s.write(b"\x02\r\x03\x03")
        time.sleep(0.3)
        self.s.write(b"import pyb; pyb.hard_reset()\r")
        time.sleep(0.3)
        self.close()


def local_files():
    out = {}
    for base, _, names in os.walk(BADGE_DIR):
        for n in names:
            full = os.path.join(base, n)
            rel = os.path.relpath(full, BADGE_DIR).replace(os.sep, "/")
            with open(full, "rb") as f:
                out[rel] = hashlib.sha256(f.read()).hexdigest()
    return out


def pick_port(args):
    if args.port:
        return args.port
    ports = find_ports()
    if len(ports) != 1:
        sys.exit("badgectl: found %d badges (%s); plug in exactly one or pass --port"
                 % (len(ports), ", ".join(ports) or "none"))
    return ports[0]


def guard_writes(args):
    if windows_drive_mounted() and not args.force:
        sys.exit("badgectl: the badge's drive is mounted on Windows; badge-side writes can corrupt it.\n"
                 "Use deploy.ps1 on Windows, attach the badge to WSL, or pass --force if you are sure.")


def cmd_deploy(args):
    guard_writes(args)
    want = local_files()
    b = Badge(pick_port(args))
    try:
        b.enter_raw()
        have = b.remote_hashes(sorted(want))
        todo = [p for p in sorted(want) if have.get(p) != want[p]]
        print("%d files, %d to send" % (len(want), len(todo)))
        for p in todo:
            n = b.put(os.path.join(BADGE_DIR, *p.split("/")), p)
            print("  sent", p, n)
        b.sync()
        have = b.remote_hashes(sorted(want))
        bad = [p for p in sorted(want) if have.get(p) != want[p]]
        for p in sorted(want):
            print("  %s %s" % ("ok      " if p not in bad else "MISMATCH", p))
        if bad:
            raise BadgeError("%d file(s) did not verify" % len(bad))
        b.reset()
        print("done: badge is booting into Doll TV")
    finally:
        b.close()


def cmd_put(args):
    guard_writes(args)
    b = Badge(pick_port(args))
    try:
        b.enter_raw()
        n = b.put(args.local, args.remote)
        b.sync()
        h = b.remote_hashes([args.remote])
        with open(args.local, "rb") as f:
            ok = h.get(args.remote) == hashlib.sha256(f.read()).hexdigest()
        b.exit_raw()
        print("%s %s (%d bytes)" % ("ok" if ok else "MISMATCH", args.remote, n))
        if not ok:
            sys.exit(1)
    finally:
        b.close()


def cmd_verify(args):
    want = local_files()
    b = Badge(pick_port(args))
    try:
        b.enter_raw()
        have = b.remote_hashes(sorted(want))
        b.exit_raw()
    finally:
        b.close()
    bad = 0
    for p in sorted(want):
        state = "ok" if have.get(p) == want[p] else ("missing" if have.get(p) == "-" else "DIFFERENT")
        bad += state != "ok"
        print("%-9s %s" % (state, p))
    sys.exit(1 if bad else 0)


REPL_FLAG = "import stm; stm.mem8[0x40002854] = 0x52\r"   # badge/main.py: next boot is REPL only


def clean_boot(port):
    """Reset into a bare REPL (Doll TV not started), so scripts get all the RAM.

    Interrupting the running TV leaves its modules and scene data in memory; a
    script sent then can fail with a fatal MemoryError that halts the badge."""
    b = Badge(port)
    try:
        b.enter_raw()
        b.exec(REPL_FLAG)
        b.reset()
    finally:
        b.close()
    time.sleep(3)
    return Badge(port, wait=40)   # the port goes away during the reset (about 9 s under WSL)


def cmd_run(args):
    with open(args.script, encoding="utf-8") as f:
        code = f.read().replace("\r\n", "\n").replace("\n", "\r")
    port = pick_port(args)
    b = Badge(port) if args.no_reset else clean_boot(port)
    try:
        b.enter_raw()
        b.exec(code, timeout=args.timeout, stream=True)
        b.exit_raw()
    finally:
        b.close()


def cmd_reset(args):
    b = Badge(pick_port(args))
    b.reset()
    print("reset")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--port")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("deploy"); p.add_argument("--force", action="store_true"); p.set_defaults(fn=cmd_deploy)
    p = sub.add_parser("put"); p.add_argument("local"); p.add_argument("remote"); p.add_argument("--force", action="store_true"); p.set_defaults(fn=cmd_put)
    sub.add_parser("verify").set_defaults(fn=cmd_verify)
    p = sub.add_parser("run"); p.add_argument("script"); p.add_argument("--timeout", type=int, default=60)
    p.add_argument("--no-reset", action="store_true", help="run in the badge's current state instead of a clean REPL boot")
    p.set_defaults(fn=cmd_run)
    sub.add_parser("reset").set_defaults(fn=cmd_reset)
    sub.add_parser("ports").set_defaults(fn=lambda a: print("\n".join(find_ports()) or "no badges found"))
    args = ap.parse_args()
    try:
        args.fn(args)
    except BadgeError as e:
        sys.exit("badgectl: " + str(e))


if __name__ == "__main__":
    main()
