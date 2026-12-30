# Target: `tilda-mk3` (EMF Camp 2016 badge)

Compiles a show package into text files for the badge's MicroPython 1.8.1 firmware, plus the player that reads them. Device facts and budgets come from `docs/STATUS.md`.

## What a build contains

```
tv/show/show.dtv        the show: name, scene count, tick length
tv/show/s0.dtv …        one file per scene, in playing order
tv/show/s0.bg …         photo backdrops as mosaics (only for scenes that have one)
apps/dolltv/dtv_*.py    the player (copied from runtime/)
manifest.json           every file with size and SHA-256
```

A new build replaces the show in `tv/show/`.

## The player

Five modules, each under 5 KB so the badge can compile them. Load them one at a time in this order, collecting garbage between: `dtv_rig`, `dtv_set`, `dtv_load`, `dtv_dir`, `dtv_play`. These names are an interface with the badge side: a rename goes in `docs/CHANGELOG.md`.

`dtv_play.Play` is a Doll TV channel: `start()` then `step(f)` every frame. It paces itself with `pyb.millis()`: the show advances one tick every `ms` milliseconds (from `show.dtv`), however often `step` is called. One scene is in memory at a time. The show loops.

It needs `dtv_core` (`C`, `W`, `H`, `WHITE`, `BLACK`, `rnd`) and `ugfx` (`area`, `fill_circle`, `fill_polygon`, `thickline`, `box`, `text`, `clear`, `set_default_font`).

## `.dtv` files, version 1

Text, one record per line, fields separated by single spaces. All numbers are whole numbers. Colours are `rrggbb`. Unknown record letters are ignored. The first line of every file is `V 1`.

`show.dtv`:

| Line | Meaning |
|---|---|
| `V 1` | file version |
| `N <scenes> <ms> <name…>` | number of scenes, milliseconds per tick, show name |

Scene files, in this order:

| Line | Meaning |
|---|---|
| `G <colour> <y>` | backdrop band starting at y (top to bottom) |
| `I <path>` | backdrop mosaic instead of bands: 32 × 24 blocks, 2 bytes each, RGB565 big-endian, row by row |
| `D <x> <y> <w> <h> <colour> <kind> <numbers…>` | fixed scenery in screen coordinates; x, y, w, h is its bounding box |
| `P <x> <y> <face> <visible> <l> <t> <r> <b> <eyes>` | starts a cast member at x, y. l, t, r, b: the furthest it can reach from its origin over every action it uses. eyes: 1 if it blinks |
| `J <parent> <x> <y>` | adds a part to the cast member. parent: index of an earlier part, or -1. x, y: pivot relative to the parent's pivot |
| `S <part> <colour> <kind> <when> <numbers…>` | adds a draw item, in drawing order, in the part's own coordinates |
| `A <index> <ticks>` | starts an action of the cast member, one run lasting ticks |
| `K <part> <t> <v> <t> <v> …` | keys for the action: t from 0 to 1000, v in degrees. part -1 is lift, with v in pixels. The first t is 0 and the last is 1000 |
| `B` | starts a beat |
| `W <cast> <x> <y> <speed> <action>` | walk: speed in pixels per tick, action index or -1. x or y of 32767 means "stay" |
| `Y <cast> <ticks> <text…>` | say |
| `C <cast> <action> <times>` | perform an action |
| `T <cast> <dir>` | turn: -1 left, 1 right, 0 flip |
| `Z <ticks>` | wait |
| `H <cast> <visible>` | hide (0) or show (1) |

Draw kinds: `0` circle (`x y r`), `1` convex polygon (`x y x y …`, at most 12 points), `2` thick line (`width x y x y …`).

`when`: `0` always, `1` eyes open, `2` eyes shut, `3` mouth shut, `4` mouth open.

The compiler does the device's thinking in advance: cast scale is already applied, ellipses and rectangles are polygons, concave outlines are cut into triangles, outlines are reduced to 12 points, action tracks are matched to part indexes, and seconds are ticks.

## How it differs from the format

- Photo backdrops are always mosaics.
- Cast members are sorted by y only among puppets being redrawn, which matches the format except when overlapping puppets cross paths vertically.
- Text outside plain ASCII shows as `?`.
- Blinking is random and briefer.

## Testing

`test/badge_sim.py` runs the player on a PC with a stand-in `ugfx` and saves the screen as PNG files. It checks the logic and the drawing. It cannot check speed or memory; only a badge can. Set `DTV_FAIL_SCENE=<n>` to pretend scene n is too big, to see the player skip it.

```
node -e "require('./targets').build(JSON.parse(require('fs').readFileSync('data/library.json')), 'tilda-mk3', 'my-first-show', 'data/build')"
python test/badge_sim.py data/build/tilda-mk3/my-first-show out 300 30
```

## Limits

The badge has very little memory, so the target measures every scene against its limits and reports them as meters (see "Device targets" in `FORMAT.md`). The numbers are in `LIMITS` in `index.js` and come from a real badge (`docs/STUDIO-REVIEW.md`, "Results from a real badge").

| Meter | Limit | Where it comes from |
|---|---|---|
| `memory`, per scene | 24.6 KB | 34.6 KB is free in the TV before a scene loads in the worst case measured; 10 KB is kept spare. |
| `speed`, per scene | 83 ms | One tick. Drawing everything took 52 ms at worst for the starter scene's 43 pieces, so about 1.2 ms a piece. Going over only makes the show slow. |
| `storage`, per show | 300 KB | The drive has about 370 KB free. |

A meter turns amber at 75% of its limit and red above 100%. Only memory and storage colour the gauge; speed is shown beside it, as it is a rough worst case and slow is not broken.

**Memory is worked out, not guessed.** `memory.js` adds up what `dtv_load.py` builds for each line of a scene file (tuples, number arrays, list slots, and the angle and matrix each joint gets while playing), then scales the total by 0.92 so the starter scene comes out at the 9.6 KB the badge measured. `npm test` checks that it still does. This rests on **one** measurement: a second one, from a scene near the limit, would show how well the model scales.

If you change `dtv_load.py`, `dtv_rig.py` or the line format, change `memory.js` to match and ask for a fresh measurement.

**On the badge itself**, a scene that still runs out of memory does not stop the TV: `dtv_play` shows "Scene N is too big for this TV" for three seconds and moves on to the next scene.

## Open points

- The memory model has one calibration point (see above).
- The speed meter assumes every piece is redrawn in the same tick, which is the worst case. Real scenes are usually faster. The costly parts are `sin`/`cos` per part and the overlap search in `render()`, both once per tick for puppets that moved.
- The skip-on-`MemoryError` path has only run in the simulator.
