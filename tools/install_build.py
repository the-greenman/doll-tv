#!/usr/bin/env python3
"""Install a Doll TV Studio build into badge/, ready to deploy.

    python tools/install_build.py <build dir>

<build dir> is what the Studio writes for the tilda-mk3 target, for example
studio/data/build/tilda-mk3/<show>/. It must contain manifest.json (format
"dolltv-build", version 1) listing every file with its SHA-256.

Checks every file against the manifest, refuses to overwrite Doll TV's own
modules, replaces the previous show in badge/tv/show/, and copies the player
runtime into badge/apps/dolltv/. Writes nothing if any check fails.
"""
import hashlib
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BADGE = os.path.join(ROOT, "badge")

# Doll TV's own files: a build must never replace these.
OURS = {
    "main.py",
    "apps/dolltv/main.py", "apps/dolltv/dtv_core.py", "apps/dolltv/dtv_fish.py",
    "apps/dolltv/dtv_misc.py", "apps/dolltv/dtv_news.py", "apps/dolltv/dtv_person.py",
    "apps/dolltv/dtv_puppet.py", "apps/dolltv/dtv_show.py", "apps/dolltv/dtv_stage.py",
    "apps/dolltv/dtv_sunny.py",
}
# Where a tilda-mk3 build may put files.
ALLOWED_PREFIXES = ("tv/show/", "apps/dolltv/")
SHOW_DIR = "tv/show/"


def fail(msg):
    sys.exit("install_build: " + msg)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    if len(sys.argv) != 2:
        fail(__doc__.strip().splitlines()[2].strip())
    build = os.path.abspath(sys.argv[1])
    try:
        with open(os.path.join(build, "manifest.json"), encoding="utf-8") as f:
            man = json.load(f)
    except (OSError, ValueError) as e:
        fail("cannot read manifest.json in %s: %s" % (build, e))
    if man.get("format") != "dolltv-build" or man.get("version") != 1:
        fail("unsupported build: format=%r version=%r (expected dolltv-build 1)" % (man.get("format"), man.get("version")))
    if man.get("target") != "tilda-mk3":
        fail("build is for target %r, not tilda-mk3" % man.get("target"))

    files = man.get("files") or []
    problems = []
    for f in files:
        rel = f["path"]
        if rel.startswith("/") or ".." in rel.split("/"):
            problems.append("unsafe path " + rel)
        elif rel in OURS:
            problems.append("would overwrite Doll TV's own " + rel)
        elif not rel.startswith(ALLOWED_PREFIXES):
            problems.append("unexpected location " + rel)
        else:
            src = os.path.join(build, *rel.split("/"))
            if not os.path.isfile(src):
                problems.append("missing " + rel)
            elif sha256(src) != f["sha256"]:
                problems.append("checksum mismatch " + rel)
    if not any(f["path"] == SHOW_DIR + "show.dtv" for f in files):
        problems.append("no " + SHOW_DIR + "show.dtv in the build")
    if problems:
        fail("refusing to install:\n  " + "\n  ".join(problems))

    # Replace the previous show completely, so old scenes cannot linger.
    show = os.path.join(BADGE, *SHOW_DIR.rstrip("/").split("/"))
    if os.path.isdir(show):
        shutil.rmtree(show)
    total = 0
    for f in files:
        dst = os.path.join(BADGE, *f["path"].split("/"))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(os.path.join(build, *f["path"].split("/")), dst)
        total += f["size"]
        print("installed", f["path"], f["size"])
    print("show %r: %d files, %d bytes -> %s" % (man.get("show"), len(files), total, BADGE))


if __name__ == "__main__":
    main()
