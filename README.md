# Doll TV

A tiny TV for a doll house, running on EMF Camp badges: the 2016 TiLDA Mk3 (STM32L475,
320x240 LCD, MicroPython v1.8.1 from the badge firmware) and the 2018 TiLDA Mk4
(TI MSP432E4, EMF's 2018 MicroPython; the screen is turned to 320x240 landscape).
Badge-specific code is in `dtv_hw.py`: one version per model.

## Layout

- `badge/` is copied as-is onto the badge drive.
  - `apps/dolltv/` holds the app. The launcher lists it as "Doll TV".
  - `tv/` holds photos for the Photos channel: 320x240 BMP files, ideally 256 colours.
    `tv/show/` holds the show for the Studio player, installed by `tools/install_build.py`.
  - `main.py` boots the badge straight into the TV. Hold MENU at power-up for the launcher.
- `studio/` is Doll TV Studio, the show-making app. It's worked on separately: see `docs/PLAN.md`.
- `docs/` holds the coordination docs:
  - [STATUS.md](docs/STATUS.md): progress, hardware facts and measured limits.
  - [PLAN.md](docs/PLAN.md): who owns what.
  - [CHANGELOG.md](docs/CHANGELOG.md): format and interface changes.
  - [STUDIO-REVIEW.md](docs/STUDIO-REVIEW.md): badge-side notes and measurements for the Studio.
- `tools/`:
  - `install_build.py <build dir>` copies a Studio `tilda-mk3` build into `badge/` and checks it.
  - `badgectl.py` deploys and runs tests over the serial port, from WSL or Windows.
  - `devtests/` holds the on-badge tests (`badgectl.py run tools/devtests/<test>.py`).
- `deploy.ps1` copies `badge/` to the badge over the USB drive on Windows and resets it. `-Run` also starts the TV.
- `wsl-attach.ps1` hands the badge to WSL with usbipd (`-Detach` gives it back to Windows).
- `badge-mk4/` holds the files only the TiLDA Mk4 (EMF 2018) gets: `default_app.txt`, its own `dolltv/main.py`,
  `dolltv/dtv_hw.py`, and a `pyb.py` stand-in. `badgectl.py` maps everything into the Mk4's layout.
- `original-badge-2016/` and `original-badge-2018/` are snapshots of the badges as found, without `wifi.json`.

## Controls

| Button              | Action                     |
|---------------------|----------------------------|
| A / joystick right  | next channel               |
| joystick left       | previous channel           |
| B                   | TV on / off                |
| joystick centre     | auto channel-surf on / off |
| MENU                | back to the badge launcher |

## Channels

1. Studio show: plays the show in `tv/show/` (`dtv_play.py`, from the Studio)
2. Puppet show: "Picnic in the Park" (`dtv_show.py`)
3. Sunny day (`dtv_sunny.py`)
4. Aquarium (`dtv_fish.py`)
5. News (`dtv_news.py`)
6. Disco, 7. Photos, 8. Test card (`dtv_misc.py`)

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

- About 42 KB of RAM is free when booted into the TV. Keep each `.py` file under about 5 KB, or it won't compile on the badge.
  Only one channel is loaded at a time.
- About 370 KB of space is free on the drive.
- Drawing pixel by pixel from Python is very slow. Use shapes, or BMP files (about 140 ms for a full screen).
