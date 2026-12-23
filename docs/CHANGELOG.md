# Format and interface changes

Record every change to a shared interface here: the show package, the `.dtv` format, the runtime module names, or the build-dir layout. Newest first. Each entry says **what changed** and **what the other side has to do**.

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
