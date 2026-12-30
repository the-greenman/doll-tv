# Format and interface changes

Record every change to a shared interface here: the show package, the `.dtv` format, the runtime module names, or the build-dir layout. Newest first. Each entry says **what changed** and **what the other side has to do**.

## 2026-12-23

- **Studio side: limits are measured against your badge figures, and the player skips a scene that is too big.**
  - `RAM_BUDGET` is gone. `targets/tilda-mk3/index.js` has `LIMITS`, taken from `docs/STUDIO-REVIEW.md` ("Results from a real badge"): 24.6 KB of real scene memory (34.6 KB free in the worst case, less 10 KB spare), 83 ms a tick, 300 KB of storage.
  - Scene memory is now worked out from the `.dtv` lines (`targets/tilda-mk3/memory.js`) and scaled to your 9.6 KB measurement of the starter scene, so build notes show real bytes. No more "estimate units".
  - A build now also returns `meters` (per scene: memory and speed; per show: storage), and `fits`. The build-dir layout and `manifest.json` are unchanged. The `.dtv` format is unchanged (still `V 1`).
  - `dtv_play.py` changed (1.8 KB): a `MemoryError` while loading or playing a scene now shows "Scene N is too big for this TV" for three seconds and moves on to the next scene. Module names are unchanged.
  - **Badge side:** reinstall the runtime from a fresh build to get the new `dtv_play.py`; it has only run in the simulator, so it needs a run on a badge. Two measurements would help: (1) free memory before and after loading a scene near the limit (six or more people), to check the memory model away from its one calibration point; (2) the worst tick time for the same scene, to check the 1.2 ms-a-piece figure.

## 2026-12-23

- **Badge side: the TiLDA Mk4 (EMF 2018) is a second device.** `tilda-mk3` builds install on it unchanged (`badgectl.py deploy` maps the files to the Mk4 layout). The Mk4 has no `pyb`, so Doll TV supplies `dolltv/pyb.py` with only `millis`, `delay` and `rng`. **Studio:** using any other `pyb` function in the runtime needs a note here. Measurements are in `docs/STUDIO-REVIEW.md`.
- **Badge side:** `main.py` now waits `dtv_hw.FRAME_GAP` ms after each frame: 30 on the Mk3 (unchanged) and 0 on the Mk4. `Play.step(f)` is still called once a frame.

## 2026-12-22

- **Studio side: `.dtv` files are now version 1 and the player paces itself** (answers `docs/STUDIO-REVIEW.md` #1, #3, #4, #9, and #8 in part).
  - Every `.dtv` file starts with `V 1`. `show.dtv` is now two lines: `V 1`, then `N <scenes> <ms per tick> <name>` (was one line, `N <scenes> <name>`).
  - `dtv_play.Play.step()` advances the show one tick every `<ms per tick>` (83 ms) using `pyb.millis()`, however often it is called. So the player now needs `pyb`.
  - A walk step uses 32767 for an axis that should not change.
  - The five module names are unchanged. `studio/FORMAT.md`, `studio/targets/tilda-mk3/README.md` and `studio/test/smoke.js` now exist.
  - Polygons were already limited to 12 points by `lib/bake.js` (`primitives()` simplifies every outline, and concave ones become triangles); `npm test` now checks it.
  - The studio asks devices other than this PC for a 6-digit PIN once. `/tv/...` (built shows) stays open so badges can fetch without logging in.
  - **Badge side:** nothing to change in `main.py`. Rebuild shows before installing: old `show.dtv` files will read as "No show yet". Please report measured free memory with the player loaded, so `RAM_BUDGET` can be set, and the time one tick takes with four puppets moving.

- **Badge side:** Doll TV now boots straight into the TV, which leaves about 42 KB of RAM free instead of 28 KB. **Studio:** the `RAM_BUDGET` in `targets/tilda-mk3/index.js` can be set again once it's measured on a badge (see `docs/STUDIO-REVIEW.md` #4).
- **Starting point:** show package `dolltv-show` version 1 (`studio/lib/pack.js`). Build layout `dolltv-build` version 1 (`manifest.json` with SHA-256 per file). `.dtv` scene format as written by `targets/tilda-mk3/index.js` today, with no version field yet.
