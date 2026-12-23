# Doll TV: plan and who owns what

Shows are made in **Doll TV Studio** (`studio/`), packed into a **show package**, compiled by the **`tilda-mk3` target** into `.dtv` scene files, installed into `badge/`, and deployed to the three badges.

```
studio library --pack.js--> show package --targets/tilda-mk3--> build dir --tools/install_build.py--> badge/ --deploy--> badges
   (A)                         (A)                 (B)            (C)                                  (C)
```

## Workstreams

| | Workstream | Owner | Produces | Interface it must keep |
|---|---|---|---|---|
| A | Studio app, Claude helper, show format | Studio agent | show packages | `studio/FORMAT.md` (show package `format: "dolltv-show"`, `version` in `lib/pack.js`) |
| B | Compiler: show package → `.dtv` | Studio agent | build dirs | `.dtv` line format, documented in `studio/targets/tilda-mk3/README.md`. Runtime modules `dtv_play`, `dtv_dir`, `dtv_load`, `dtv_set`, `dtv_rig` |
| C | Badge integration: player channel, install, deploy, on-device tests | badge agent (this repo outside `studio/`) | working badges | reads **only** build output: `data/build/tilda-mk3/<show>/` plus `manifest.json` (SHA-256 per file) |
| D | Firmware rebuild on modern MicroPython | badge agent, later | new firmware | must still play the same build output |

## Rules for working together

- **Don't edit another workstream's files.** Each agent edits only its own: the Studio agent owns `studio/**`, and the badge agent owns everything else in this repo. Send findings as notes instead (`docs/STUDIO-REVIEW.md` is the badge agent's notes to the Studio agent).
- **Format changes:** any change to the show package or the `.dtv` format bumps its version and gets an entry in `docs/CHANGELOG.md`, saying what changed and what the other side has to do.
- **Device facts:** badge facts (RAM, speed, quirks) live in `docs/STATUS.md`. The Studio target should take its budgets from there, not guess them.
- **Testing:** a change to the badge runtime isn't done until it has run on a real badge (`tools/devtests/`). `studio/test/badge_sim.py` checks logic and drawing, but not speed or memory.
- **Original characters only:** characters in shows must be original creations, not copies of film, game or toy characters.

## Workstream C plan (badge side)

1. Add the Studio player as a channel in `badge/apps/dolltv/main.py`, loading its four dependencies one at a time.
2. `tools/install_build.py <build dir>`: checks the build against its `manifest.json`, then copies `tv/show/*` and the runtime `apps/dolltv/dtv_*.py` into `badge/`. It refuses runtime names that clash with ours.
3. `tools/badgectl.py`: talks to the badge over serial (pyserial, works from WSL and Windows). Commands: put, verify, reset, run, deploy.
4. `tools/devtests/`: on-badge tests (channel cycle, Studio show timing, memory).
5. Run them on all three badges.

## Later (workstream D)

- **Phase 0:** back up each badge's full 1 MB of flash over serial, read the LCD controller ID, and test the `pyb.bootloader()` route to DFU, flashing from Linux.
- **Phases 1–5:** a board definition for current `ports/stm32`, then an FMC LCD driver with a `ugfx`-like API, then frozen Doll TV modules, then sensors, SD card and buzzer, then Wi-Fi last (optional).
