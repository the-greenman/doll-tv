#!/usr/bin/env python3
"""Talk to a TiLDA badge (Doll TV) over its USB serial REPL: Mk3 (EMF 2016) or Mk4 (EMF 2018).

    badgectl.py [--port P] deploy [--force]   push Doll TV (changed files only), verify, reset into the TV
    badgectl.py [--port P] put LOCAL REMOTE   copy one file onto the badge
    badgectl.py [--port P] verify             compare every Doll TV file with the badge by SHA-256
    badgectl.py [--port P] run SCRIPT.py      reset into a bare REPL, run a local script, print its output
    badgectl.py [--port P] reset              reset the badge (it boots into the TV)
    badgectl.py [--port P] pull DEST          copy every file off the badge into DEST (backup)
    badgectl.py ports                         list badges found, with their model

The model is recognised from the USB id. Files sent to each model (see layout()):
  Mk3: badge/ as it is.
  Mk4: badge/apps/dolltv/* -> dolltv/* (main.py as dtv_main.py), badge/tv/** -> tv/**,
       then badge-mk4/** on top
       (Mk4-only files, such as the pyb shim and default_app.txt). badge/main.py is Mk3-only.
wifi.json is never sent or pulled.

Works on Linux/WSL (/dev/ttyACM0; attach with wsl-attach.ps1) and on Windows (COMn).
Needs pyserial. Files are written by the badge itself, so there is no USB drive
caching problem, but on Windows a Mk3's drive must not be mounted while the badge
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
MK4_DIR = os.path.join(ROOT, "badge-mk4")
CHUNK, PAUSE = 64, 0.015
NEVER = ("wifi.json",)      # holds the Wi-Fi password: never copied either way

# What differs between the two badges, as REPL code to run on them.
MODELS = {
    "mk3": dict(usb=(0xF055, 0x9800),
                sync="import pyb; pyb.sync()\r",
                reset="import pyb; pyb.hard_reset()\r",
                # badge/main.py: RTC backup register 1 = 0x52 makes the next boot REPL-only
                repl_boot="import stm; stm.mem8[0x40002854] = 0x52\r",
                drive_label="PYBFLASH"),
    "mk4": dict(usb=(0x1CBE, 0x0007),
                sync="import os; os.sync()\r",
                reset="import machine; machine.reset()\r",
                # the stock boot.py deletes no_boot and stops at the REPL, once
                repl_boot="f = open('no_boot', 'w'); f.close(); del f\r",
                drive_label=None),
}


class BadgeError(Exception):
    pass


def find_ports():
    """[(port, model)] for every badge plugged in."""
    out = []
    for p in list_ports.comports():
        for name, m in MODELS.items():
            if (p.vid, p.pid) == m["usb"]:
                out.append((p.device, name))
    return out


def windows_drive_mounted(model):
    """True if the badge's drive is mounted on Windows (badge writes would corrupt it)."""
    label = MODELS[model]["drive_label"]
    if os.name != "nt" or not label:
        return False
    import ctypes
    buf = ctypes.create_unicode_buffer(64)
    for letter in "DEFGHIJKLMNOPQRSTUVWXYZ":
        if ctypes.windll.kernel32.GetVolumeInformationW(letter + ":\\", buf, 64, None, None, None, None, 0):
            if buf.value == label:
                return True
    return False


class Badge:
    def __init__(self, port, model, wait=0):
        self.model = model
        self.m = MODELS[model]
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
        self._pending = b""
        self.s.set_buffer_size(rx_size=1 << 16) if hasattr(self.s, "set_buffer_size") else None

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

        Reads everything waiting at once (byte-at-a-time reads are too slow on Windows
        for the Mk4, whose output then overflows the driver's buffer and loses bytes)
        and keeps anything after the marker for the next call. The timeout restarts
        whenever data arrives, so long-running output is fine."""
        buf = self._pending
        deadline = time.time() + timeout
        shown = 0
        while True:
            i = buf.find(end)
            if echo:
                stop = i if i >= 0 else max(shown, len(buf) - len(end) + 1)
                if stop > shown:
                    sys.stdout.write(buf[shown:stop].decode(errors="replace"))
                    sys.stdout.flush()
                    shown = stop
            if i >= 0:
                self._pending = buf[i + len(end):]
                return buf[:i]
            c = self.s.read(self.s.in_waiting or 1)
            if c:
                buf += c
                deadline = time.time() + timeout
            elif time.time() > deadline:
                self._pending = b""
                raise BadgeError("timed out waiting for %r; got %r" % (end, buf[-200:]))

    def enter_raw(self):
        # Ctrl-C twice stops Doll TV (or anything else running), Ctrl-A enters raw REPL.
        for _ in range(3):
            self.s.write(b"\r\x03\x03")
            time.sleep(0.6)
            self.s.reset_input_buffer()
            self._pending = b""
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
                "    h = uhashlib.sha256(); b = bytearray(512); v = memoryview(b)\r"
                "    while True:\r"
                "        k = f.readinto(b)\r"
                "        if not k: break\r"
                "        h.update(v[:k])\r"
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
        self.exec(self.m["sync"])

    def reset(self):
        self.s.write(b"\x02\r\x03\x03")
        time.sleep(0.3)
        self.s.write(self.m["reset"].encode())
        time.sleep(0.3)
        self.close()

    def listing(self):
        """[(path, size)] of every file on the badge, relative to /flash."""
        code = ("import os\r"
                "def _w(d):\r"
                "    for n in os.listdir(d):\r"
                "        p = d + '/' + n if d else n\r"
                "        try:\r"
                "            os.listdir(p)\r"
                "        except OSError:\r"
                "            print('F', os.stat(p)[6], p); continue\r"
                "        _w(p)\r"
                "_w('')\r")
        out = []
        for line in self.exec(code, timeout=60).splitlines():
            p = line.split(" ", 2)
            if len(p) == 3 and p[0] == "F":
                out.append((p[2], int(p[1])))
        return out

    def get(self, remote):
        """The bytes of one file on the badge.

        Uses readinto(): the Mk4 firmware ignores 'b' in the open mode, so read()
        returns a str and loses bytes. Sent as hex, one chunk a line ending in ".";
        the Mk4 console breaks lines longer than about 128 characters, so whitespace
        is ignored."""
        code = ("import ubinascii\r"
                "f = open(%r, 'rb')\r"
                "b = bytearray(48); v = memoryview(b)\r"
                "while True:\r"
                "    k = f.readinto(b)\r"
                "    if not k: break\r"
                "    print(ubinascii.hexlify(v[:k]).decode() + '.')\r"
                "f.close(); del f\r") % remote
        text = "".join(self.exec(code, timeout=60).split())
        return b"".join(bytes.fromhex(c) for c in text.split(".") if c)


def _add_tree(out, local_root, remote_prefix=""):
    for base, _, names in os.walk(local_root):
        for n in names:
            full = os.path.join(base, n)
            out[remote_prefix + os.path.relpath(full, local_root).replace(os.sep, "/")] = full


def layout(model):
    """{remote path: local file} for one model (see the module docstring)."""
    out = {}
    if model == "mk3":
        _add_tree(out, BADGE_DIR)
    else:
        _add_tree(out, os.path.join(BADGE_DIR, "apps", "dolltv"), "dolltv/")
        # the Mk4 launcher needs its own header, so badge-mk4/dolltv/main.py imports this
        out["dolltv/dtv_main.py"] = out.pop("dolltv/main.py")
        _add_tree(out, os.path.join(BADGE_DIR, "tv"), "tv/")
        _add_tree(out, MK4_DIR)
    return {r: l for r, l in out.items() if r.split("/")[-1] not in NEVER}


def local_files(model):
    """{remote path: sha256 of the local file}"""
    out = {}
    for remote, full in layout(model).items():
        with open(full, "rb") as f:
            out[remote] = hashlib.sha256(f.read()).hexdigest()
    return out


def pick_port(args):
    """(port, model). With --port, the model comes from --model or the USB id."""
    ports = find_ports()
    if args.port:
        model = args.model or dict(ports).get(args.port)
        if not model:
            sys.exit("badgectl: cannot tell which badge is on %s; pass --model mk3 or mk4" % args.port)
        return args.port, model
    if args.model:
        ports = [p for p in ports if p[1] == args.model]
    if len(ports) != 1:
        sys.exit("badgectl: found %d badges (%s); plug in exactly one or pass --port"
                 % (len(ports), ", ".join("%s %s" % p for p in ports) or "none"))
    return ports[0]


def open_badge(args, wait=0):
    port, model = pick_port(args)
    return Badge(port, model, wait)


def guard_writes(args):
    port, model = pick_port(args)
    if windows_drive_mounted(model) and not args.force:
        sys.exit("badgectl: the badge's drive is mounted on Windows; badge-side writes can corrupt it.\n"
                 "Use deploy.ps1 on Windows, attach the badge to WSL, or pass --force if you are sure.")


def cmd_deploy(args):
    guard_writes(args)
    b = open_badge(args)
    files = layout(b.model)
    want = local_files(b.model)
    try:
        b.enter_raw()
        have = b.remote_hashes(sorted(want))
        todo = [p for p in sorted(want) if have.get(p) != want[p]]
        print("%s: %d files, %d to send" % (b.model, len(want), len(todo)))
        for p in todo:
            n = b.put(files[p], p)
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
    if args.remote.split("/")[-1] in NEVER:
        sys.exit("badgectl: refusing to send %s" % args.remote)
    b = open_badge(args)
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
    b = open_badge(args)
    want = local_files(b.model)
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


def clean_boot(port, model):
    """Reset into a bare REPL (Doll TV not started), so scripts get all the RAM.

    Interrupting the running TV leaves its modules and scene data in memory; on a
    Mk3 a script sent then can fail with a fatal MemoryError that halts the badge."""
    b = Badge(port, model)
    try:
        b.enter_raw()
        b.exec(MODELS[model]["repl_boot"])
        b.reset()
    finally:
        b.close()
    time.sleep(3)
    return Badge(port, model, wait=40)   # the port goes away during the reset (about 9 s under WSL)


def cmd_run(args):
    with open(args.script, encoding="utf-8") as f:
        code = f.read().replace("\r\n", "\n").replace("\n", "\r")
    port, model = pick_port(args)
    b = Badge(port, model) if args.no_reset else clean_boot(port, model)
    try:
        b.enter_raw()
        b.exec(code, timeout=args.timeout, stream=True)
        b.exit_raw()
    finally:
        b.close()


def cmd_reset(args):
    b = open_badge(args)
    b.reset()
    print("reset")


def cmd_pull(args):
    """Copy every file off the badge (except wifi.json) into args.dest, checking each by SHA-256."""
    b = open_badge(args)
    try:
        b.enter_raw()
        files = b.listing()
        skipped = [p for p, _ in files if p.split("/")[-1] in NEVER]
        files = [(p, n) for p, n in files if p.split("/")[-1] not in NEVER]
        sums = b.remote_hashes([p for p, _ in files])
        total = 0
        for p, n in files:
            data = b.get(p)
            if len(data) != n or hashlib.sha256(data).hexdigest() != sums.get(p):
                raise BadgeError("%s did not copy cleanly" % p)
            dest = os.path.join(args.dest, *p.split("/"))
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f:
                f.write(data)
            total += n
            print("  %7d %s" % (n, p))
        b.exit_raw()
        print("%s: pulled %d files, %d bytes into %s; not copied: %s"
              % (b.model, len(files), total, args.dest, ", ".join(skipped) or "nothing"))
    finally:
        b.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--port")
    ap.add_argument("--model", choices=sorted(MODELS), help="which badge, if the USB id does not say")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("deploy"); p.add_argument("--force", action="store_true"); p.set_defaults(fn=cmd_deploy)
    p = sub.add_parser("put"); p.add_argument("local"); p.add_argument("remote"); p.add_argument("--force", action="store_true"); p.set_defaults(fn=cmd_put)
    sub.add_parser("verify").set_defaults(fn=cmd_verify)
    p = sub.add_parser("run"); p.add_argument("script"); p.add_argument("--timeout", type=int, default=60)
    p.add_argument("--no-reset", action="store_true", help="run in the badge's current state instead of a clean REPL boot")
    p.set_defaults(fn=cmd_run)
    sub.add_parser("reset").set_defaults(fn=cmd_reset)
    p = sub.add_parser("pull"); p.add_argument("dest"); p.set_defaults(fn=cmd_pull)
    sub.add_parser("ports").set_defaults(fn=lambda a: print("\n".join("%s %s" % p for p in find_ports()) or "no badges found"))
    args = ap.parse_args()
    try:
        args.fn(args)
    except BadgeError as e:
        sys.exit("badgectl: " + str(e))


if __name__ == "__main__":
    main()
