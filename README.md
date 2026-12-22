# Doll TV

A tiny TV for a doll house, running on an EMF Camp 2016 badge (TiLDA Mk3,
STM32L475, 320x240 LCD, MicroPython v1.8.1 from the badge firmware).

## Layout

- `badge/` is copied as-is onto the badge drive.
  - `apps/dolltv/` holds the app. The launcher lists it as "Doll TV".
  - `tv/` holds photos for the Photos channel: 320x240 BMP files, ideally 256 colours.
- `original-badge-2016/` is a snapshot of the badge as found, without `wifi.json`.
- `deploy.ps1` copies `badge/` to the badge and resets it. `-Run` also starts the TV.

## Controls

| Button              | Action                     |
|---------------------|----------------------------|
| A / joystick right  | next channel               |
| joystick left       | previous channel           |
| B                   | TV on / off                |
| joystick centre     | auto channel-surf on / off |
| MENU                | back to the badge launcher |

## Channels

1. Puppet show: "Picnic in the Park" (`dtv_show.py`)
2. Sunny day (`dtv_sunny.py`)
3. Aquarium (`dtv_fish.py`)
4. News (`dtv_news.py`)
5. Disco, 6. Photos, 7. Test card (`dtv_misc.py`)

## Puppet library

- `dtv_stage.py`: `Stage` (a background made of colour bands plus scenery) and `Director` (runs a script).
- `dtv_puppet.py`: the `Puppet` base class with its actions, and `Dog`.
- `dtv_person.py`: `Person` with hair styles `long`, `bob`, `short`, `curly`, `bun` and `pony`.

A script is a list of beats. A beat is either one step, `("name", "action", args...)`,
or a list of steps that run at the same time:

```python
SCRIPT = [
    ("poppy", "walk", 70),
    ("poppy", "say", "Hello!"),
    [("theo", "wave", 40), ("biscuit", "wag", 40)],
]
```

Actions: `walk x [speed]`, `say text`, `wave n`, `jump n`, `dance n`, `wag n`, `turn dir`, `wait n`.

## Limits

- About 28 KB of RAM is free. Keep each `.py` file under about 5 KB, or it won't compile on the badge.
  Only one channel is loaded at a time.
- About 370 KB of space is free on the drive.
- Drawing pixel by pixel from Python is very slow. Use shapes, or BMP files (about 140 ms for a full screen).
