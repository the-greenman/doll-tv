# The Doll TV show format

Version 1.

This is the standard that everything in Doll TV agrees on. The studio writes it, Claude writes it, and every device plays it. It describes a puppet show in a way that does not depend on any device: a device target reads a show in this format and turns it into whatever its own player needs.

There are two forms:

- The **library** is how the studio stores things: separate items that refer to each other by id, so a puppet can be shared by many scenes.
- A **show package** is one show with everything it needs copied in. A package is the only input a device target gets.

The reference implementation is `public/engine.js` (drawing and playback) and `lib/schema.js` (what is valid). Where this document and that code disagree, treat it as a bug in one of them and fix it.

## Basics

- **Stage:** 320 wide, 240 tall, in stage units. x goes right and y goes down. A device with a different screen scales the stage to fit.
- **Colours:** `"#rrggbb"`.
- **Time:** seconds. Devices choose their own frame rate.
- **Angles:** degrees. Positive is clockwise on screen.
- **Ids:** lower-case letters, digits and `-`.

## Shapes

Everything visible is made of five shapes. `c` is the colour.

| `t` | Fields | Meaning |
|---|---|---|
| `circle` | `x`, `y`, `r` | filled circle |
| `ellipse` | `x`, `y`, `rx`, `ry` | filled ellipse, axes along x and y |
| `rect` | `x`, `y`, `w`, `h` | filled rectangle; `x`,`y` is the top-left corner |
| `poly` | `pts` | filled outline, 3 to 40 points `[x, y]`; may be concave |
| `line` | `pts`, `w` | stroke through 1 to 60 points, `w` thick, with round ends and joins |

A shape may carry a **role**:

- `"role": "eye"`: while the puppet blinks, the shape is replaced by a horizontal line across the middle of its bounding box, a quarter of the box's height thick (at least 1).
- `"role": "mouth"`: while the puppet talks, the shape alternates with an open mouth: a filled circle at the centre of its bounding box with radius 0.35 × the box's width (at least 2).

A device may draw shapes approximately (an ellipse as a polygon, a long stroke with fewer points) and may ignore roles.

## Puppets

Characters and props are both puppets.

```json
{ "id": "poppy", "name": "Poppy", "kind": "character",
  "parts": [
    { "id": "leg_l", "name": "leg_l", "parent": "body", "x": -5, "y": 0, "shapes": [] },
    { "id": "body",  "name": "body",  "parent": null,   "x": 0,  "y": -40, "shapes": [] }
  ] }
```

- `kind` is `character` or `prop`. It only affects where the studio lists the puppet.
- The puppet's origin (0, 0) is the middle of its feet, on the ground. Up is negative y.
- A puppet has 1 to 16 **parts**. Each part has a pivot. `x`, `y` place the pivot relative to the parent part's pivot, or relative to the origin when `parent` is null. A part's shapes are relative to its own pivot.
- A part turns about its pivot by its current angle and carries its children with it. With all angles 0 the puppet is in its rest pose, exactly as drawn.
- Parts are drawn in list order, later ones in front. A parent may come later in the list than its child. Parents must not form a loop.
- `name` is what actions use to find the part. Several puppets share names so that they can share actions. The usual names are `body`, `head`, `arm_l`, `arm_r`, `leg_l`, `leg_r`, `leg_bl`, `leg_br`, `tail`, `wing_l`, `wing_r`.
- Puppets are drawn facing right, or facing the viewer.

## Actions

An action is a short movement that any puppet can perform.

```json
{ "id": "wave", "name": "Wave", "dur": 1,
  "tracks": { "arm_r": [[0, 0], [0.2, -150], [0.6, -120], [1, 0]] },
  "lift": [[0, 0], [0.5, 20], [1, 0]] }
```

- `dur`: seconds for one run, 0.1 to 10.
- `tracks`: for each part name, up to 16 keys `[t, angle]`, with `t` from 0 to 1 across the run. The angle at any moment is the straight-line blend between the keys either side; before the first key it is the first key's angle, and after the last key the last key's.
- `lift`: the same, for how far the whole puppet rises off the ground, in stage units of the puppet (it is multiplied by the cast member's scale).
- A puppet ignores tracks for parts it does not have. Parts without a track stay at angle 0.
- When an action ends, the puppet returns to its rest pose.

## Backdrops

```json
{ "id": "park", "name": "Park",
  "bands": [{ "y": 0, "c": "#8fd3f4" }, { "y": 175, "c": "#66bb6a" }],
  "shapes": [], "photo": null }
```

- `bands`: 1 to 8 stripes. Each fills the full width from its `y` down to the next band's `y` (or the bottom). The first band starts at 0.
- `shapes`: scenery in stage coordinates, drawn over the bands in list order.
- `photo`: in the library, the id of an uploaded photo or null. A photo covers the bands (scaled to cover the stage, centred) and sits under the shapes.

### Photos

Small devices cannot show photographs, so every photo also has a **mosaic**: the photo cropped to 4:3 and reduced to 32 × 24 colour blocks. `mosaic.data` is 768 colours as hex `rrggbb` with no separators, row by row from the top-left. A device shows either the photo or the mosaic, whichever it can.

## Scenes

```json
{ "id": "hello", "name": "Hello!", "backdrop": "park",
  "cast": [{ "key": "poppy", "puppet": "poppy", "x": -40, "y": 222, "scale": 1, "face": 1, "visible": true }],
  "beats": [
    { "steps": [{ "who": "poppy", "do": "walk", "x": 80 }] },
    { "steps": [{ "who": "poppy", "do": "say", "text": "Hello!" }, { "who": "poppy", "do": "act", "action": "wave", "times": 2 }] }
  ] }
```

- `cast`: up to 8 members. `key` names the member within the scene, so one puppet can appear twice. `x`, `y` is where its origin starts. `scale` is 0.2 to 3. `face` is 1 (as drawn) or -1 (mirrored left to right). `visible` defaults to true.
- Cast members are drawn in order of `y`, smallest first, so a puppet lower on the screen is in front. Ties keep cast order. Speech bubbles are drawn over everything.
- `beats`: up to 80. Beats run one after another. All the steps in a beat start together, and the beat ends when every step has finished. A scene ends after its last beat.
- A cast member that has eyes blinks now and then. This is decoration; devices may time it as they like or leave it out.

### Steps

| `do` | Fields | What happens | Ends |
|---|---|---|---|
| `walk` | `who`, `x`?, `y`?, `speed`?, `action`? | Moves in a straight line to (`x`, `y`) at `speed` units a second (default 60). A missing `x` or `y` keeps the current value. Faces the direction of travel: `face` becomes 1 moving right, -1 moving left. Repeats `action` (default: the action with id `walk`) while moving. | on arrival |
| `say` | `who`, `text`, `secs`? | Shows `text` (at most 38 characters) in a speech bubble above the puppet, and moves its mouth. | after `secs`, default 1.2 + 0.07 × length of text |
| `act` | `who`, `action`, `times`? | Performs the action `times` times (default 1). | after `dur` × `times` |
| `turn` | `who`, `dir` | `left` sets `face` to -1, `right` to 1, `flip` reverses it. | at once |
| `wait` | `secs` | Nothing. | after `secs` |
| `hide`, `show` | `who` | Makes the cast member invisible or visible. | at once |

Two steps in one beat that move the same parts of the same puppet are allowed; which one wins is up to the player.

## Shows

```json
{ "id": "my-first-show", "name": "My First Show", "scenes": ["hello", "picnic"] }
```

Up to 40 scenes, played in order. A scene may appear more than once. Devices loop the show.

## The library

Library items also have a `group`: a label of up to 30 characters used to sort items into sets in the studio. Puppets may have `trace`, the id of a photo shown under the puppet while it is being drawn. Neither is part of a show.

## Show package

```json
{ "format": "dolltv-show", "version": 1,
  "stage": { "w": 320, "h": 240 },
  "show": { "id": "my-first-show", "name": "My First Show", "scenes": ["hello"] },
  "scenes": { "hello": {} },
  "puppets": { "poppy": {} },
  "actions": { "walk": {}, "wave": {} },
  "backdrops": { "park": {} } }
```

- Contains every scene of the show, and every puppet, action and backdrop those scenes use, each exactly as described above, without `group` or `trace`.
- The action with id `walk` is included whenever a `walk` step relies on it.
- In a package, a backdrop's `photo` is either null or `{ "file": "<name>", "mosaic": { "w": 32, "h": 24, "data": "…" } }`. `file` is the photo's file name in the studio (`/uploads/<file>`), for devices able to fetch and show it.
- Get one from the running studio at `/api/package/<show id>`, or build the `package` target.

## Device targets

A target is a folder in `targets/` whose `index.js` exports:

```js
{ id, name, screen: { w, h },
  build(pkg) { return { files: [{ path, data }], warnings: [], notes: [], meters: [] }; },
  limits, install }   // these two are optional
```

- `build` gets a show package and nothing else. It returns the files for the device, with paths relative to the device's drive or sync folder.
- `warnings` are for the author, in plain words (for example, a puppet too detailed for this device). `notes` are for grown-ups.
- `meters` say how close the show comes to each of the device's limits. The studio uses them to warn while she works, long before anything is sent (the gauge next to the stage, the dots in the library, and the "Tiny TV check" the helper gets after every save). Each meter is:

  ```js
  { id: 'memory' | 'speed' | 'storage',
    scene, sceneName,          // null for a meter about the whole show
    used, limit, unit,         // in the device's own terms, e.g. bytes or ms
    pct,                       // used as a percentage of limit
    level: 'ok' | 'near' | 'over',
    hard,                      // true: over means it will not work. false: it only works badly
    parts: [{ name, used, count }],   // optional: what takes up the room, biggest first
    advice }                   // optional: what to do about it, in plain words
  ```

  A device with no such limits returns no meters, and the studio shows no gauge for it.
- `limits` records the device's numbers. `install` is a list of lines telling a grown-up how to put a build on the device; `{dir}` stands for the build folder.
- The studio checks against one device while she works: the first target in `targets/`, or the one named in `DOLLTV_TARGET`. `GET /api/fit` returns the meters for every scene and show.
- `lib/bake.js` has helpers for small devices: shapes reduced to circles, convex polygons and thick lines; a puppet flattened to index-linked parts and a draw list; a puppet's reach over the actions it uses.

The studio writes a build to `data/build/<target>/<show>/` with a `manifest.json` listing every file with its size and SHA-256, and serves it at `/tv/<target>/<show>/…`, so a device on Wi-Fi can fetch the manifest and then the files that changed.

## Changing the format

- Adding an optional field that old players can ignore keeps the version.
- Anything else raises `version` (in `lib/pack.js`), and is recorded in `docs/CHANGELOG.md` with what each device target has to do.
