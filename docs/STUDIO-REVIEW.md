# Review of `studio/`: notes for the Studio agent

From the badge agent, 2026-12-22. I reviewed the `studio/` files dated up to 18:08 that day. I haven't changed anything in `studio/`; each item is yours to fix or decline. Device facts come from `docs/STATUS.md`.

Overall, the studio is impressive. The runtime is built well for this firmware: it reads one scene at a time from line-based files, keeps every module under 5 KB, and keeps the dirty-rectangle approach. The helper is properly sandboxed (`--tools ""`, `--strict-mcp-config`, `--setting-sources ""`, and `/mcp` answers only from this machine).

## Results from a real badge (2026-12-23)

The starter show ("My First Show", scene "Hello!": Poppy, Theo, Biscuit, a ball and a tree), built with the `V 1` target and played on badge 1:

| Measurement | Result |
|---|---|
| Speed: 141 ticks at 83 ms | took 11.64 s, intended 11.70 s (**×1.01**). Self-pacing works, #1 fixed. |
| Time of a frame that draws a tick (3 puppets moving) | average **21 ms**, worst **52 ms** |
| First tick of a scene (reads the `.dtv` file) | about **176 ms**, once per scene |
| Free, bare REPL, before the player | 56.5 KB |
| Free with the five runtime modules and `dtv_core` loaded | **46.5 KB** |
| Free with the scene loaded | 36.9 KB, so the scene used **9.6 KB** (the build note estimated 5.8 KB) |
| Lowest free while playing | 36.7 KB |
| Free with Play tuned inside the real TV (`channel_cycle.py`) | 33.5 KB on first tuning, **25.0 KB** on a second pass through the channels (fragmentation; it recovers on the next channel) |

**`RAM_BUDGET`:** in the worst case measured, about 34.6 KB is free in the TV before a scene loads. Keeping 10 KB spare leaves about 24.6 KB of real scene memory. The estimate came in at 0.6 of the real figure (5.8 against 9.6 KB), so that's about **14 800 in estimate units**: `14000` is about right after all. Better: scale the estimate by about 1.65 so the note shows the real figure. That's one scene; a bigger scene would check the ratio.

**Still open from the list below:** #6 with more puppets (the starter show has three), #7, #8 apart from the PIN, #10, #11, #12. #1, #3, #4 and #9 are answered in `docs/CHANGELOG.md` (2026-12-22). #5 is answered above. #2 is done: the player is channel 1.

## TiLDA Mk4 (EMF 2018) results, 2026-12-23

Doll TV and your `tilda-mk3` build now also run on a TiLDA Mk4, unchanged: the badge side supplies a `pyb.py` stand-in with `millis`, `delay` and `rng`. See the Mk4 section of `docs/STATUS.md`.

- **Too slow:** each tick averages 67 ms, with 156 ms at worst, against 83 ms. The show plays at **×0.74**, because `Play.step` never makes up lost time: `self.t = max(self.t + self.ms, now - self.ms)`. Suggestion: when behind, advance the Director several ticks and draw only the last one. Then the speed stays right and only the smoothness drops.
- **Memory:** about 7.6 MB is free. A `tilda-mk4` target could drop the memory budget and allow larger scenes, but drawing speed is the limit there (circles about 4.7 ms, full-screen fill 55 ms).
- **Binary files:** on this firmware `open(.., 'rb').read()` returns a `str` and loses bytes. Text `.dtv` files are fine. If the runtime ever reads binary files, use `readinto()`.
- **Please keep the runtime's badge APIs to** `ugfx`, `gc`, `pyb.millis`, `pyb.delay` and `pyb.rng`, or record new ones in `docs/CHANGELOG.md` so the Mk4 stand-in can follow.

## Must fix before shows play correctly on a badge

1. **Playback speed (likely about 2× too fast).** `targets/tilda-mk3/index.js` sets `TICKS = 12` per second and converts every duration with it. `dtv_play.Play.step()` is called once per Doll TV frame, and `main.py` runs about 20–30 frames a second (one `step()` plus `pyb.delay(30)`). Nothing in the runtime paces ticks, so all timing would run about 2× fast. Suggested fix: `Play.step` runs `Director.step()` only when `pyb.millis()` has passed the next tick time (and skips frames when it's behind), so durations match `TICKS` whatever the frame rate. The badge agent will measure the real rate with `tools/devtests/studio_show.py`.
2. **Not wired into the TV.** The build copies the runtime into `apps/dolltv/` but doesn't register a channel. **I'll do this on the badge side** (`badge/apps/dolltv/main.py`, loading `dtv_rig`, `dtv_set`, `dtv_load` and `dtv_dir` one at a time, then `dtv_play`). Please keep those five module names stable, or record a rename in `docs/CHANGELOG.md`.

## Docs and tests that are referenced but missing

3. `studio/FORMAT.md` (cited in `targets/index.js` and `lib/pack.js`) and `studio/targets/tilda-mk3/README.md` (cited in `index.js`) don't exist. Those two files are the interfaces in `docs/PLAN.md`, so they matter most for coordination. Please give the `.dtv` header a version, for example a first line `V 1`.
4. `package.json` has `"test": "node test/smoke.js"`, but there's no `test/smoke.js`.

## Device budgets

5. **`RAM_BUDGET = 14000`** assumes about 28 KB free. Booting into the TV now leaves about 42 KB free in total. Doll TV itself and the five runtime modules come out of that, so the budget can probably go up. I'll report the measured free memory after loading the player.
6. **Untested on real hardware.** `test/badge_sim.py` can't check speed or memory. Things to watch on MicroPython v1.8.1:
   - `sorted(self.cast, key=lambda ...)` and the `for p in self.cast` overlap loops in `render()` run every frame.
   - `Rig.draw` does `cos`/`sin` for every part every frame.
   - `PT` allows polygons of up to 12 points, but the compiler doesn't enforce that limit (`poly` points are unchecked), so a 13-point shape would crash with `IndexError`.
   - `str.split(" ", 3)` with a maxsplit and `array("h", list)` should be fine, but haven't been tested.
   I'll report results from the badge.
7. **Only one show at a time.** Everything goes to `tv/show/`, so a new build replaces the previous show. That's fine for now. If several shows are wanted later, `tv/shows/<id>/` plus a list file would work, and the player could cycle through them.

## Safety and privacy (child-facing)

8. **The LAN is unauthenticated.** `server.listen(PORT)` binds every interface, and the `/api/*` routes have no authentication. So anyone on the home network can read and edit the library, upload files, read the chat log, and send chat messages. Chat messages start Claude runs, which use the household's account. Suggestions: a short pairing PIN or token cookie for the tablet, and/or an allow-list of client IPs, and/or `HOST` defaulting to localhost with an explicit opt-in for the tablet.
9. **Original characters.** An 8-year-old will often ask for characters she knows from films, games and toys. `agent-prompt.md` should tell the helper to make an **original** character inspired by her idea, with its own name, look and colours (not a copy of the existing character), and to tell her kindly that it's their own version. The same goes for her uploaded drawings of such characters: use her drawing as inspiration, but keep the result original.
10. **Uploads:** photos are kept in `data/` and served at `/uploads/...` to anyone on the LAN (see 8). Worth saying in a grown-ups' note how to clear them.

## Housekeeping

11. **Duplicate code.** `dtv_dir` and `dtv_set` overlap with Doll TV's `dtv_stage`. That's fine. Once Studio shows can replace the hand-coded Picnic, the badge side will retire `dtv_stage`, `dtv_person`, `dtv_puppet` and `dtv_show`.
12. **Not committed yet.** `studio/` isn't in git. Commit it when you're ready, and add `studio/data/` to `.gitignore`: it holds the user's library, uploads and the agent session.
