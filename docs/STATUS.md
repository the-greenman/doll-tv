# Doll TV: status and what we've learned

Last updated: 2026-12-23.

## What exists

- **Doll TV app** (`badge/apps/dolltv/`): an 8-channel TV for a doll's house. Channels: Studio show player, puppet show, sunny day, aquarium, news, disco, photos, test card. Controls are in `README.md`.
- **Puppet library** (`dtv_stage.py`, `dtv_puppet.py`, `dtv_person.py`): the hand-coded show "Picnic in the Park" (`dtv_show.py`) with an original cast: Poppy, Theo, Suki, Jade and Biscuit the dog.
- **Boots into the TV** (`badge/main.py`): see the Booting section below.
- **Deploy from Windows** (`deploy.ps1`): copies `badge/` to the drive, flushes both write caches, resets, checks SHA-256 checksums, and resets into the TV. It finds the badge automatically when only one is connected.
- **Studio show player** (channel 1): the runtime from `studio/targets/tilda-mk3`, installed with `tools/install_build.py <build dir>`. That script checks the build's `manifest.json` checksums and refuses to overwrite Doll TV's own files. It plays `badge/tv/show/`.
- **Serial tool** (`tools/badgectl.py`, WSL or Windows): `deploy` sends changed files over the raw REPL, then syncs, verifies every file and resets. Also `put`, `verify`, `run`, `reset` and `ports`. It doesn't use the USB drive, so it avoids the drive-cache problem.
- **On-badge tests** (`tools/devtests/`): `studio_show.py` (player speed, frame time, memory) and `channel_cycle.py` (tunes every channel twice). Run them with `badgectl.py run`.
- **WSL access** (`wsl-attach.ps1`): hands the badge's USB connection to WSL (or back to Windows with `-Detach`).
- **Doll TV Studio** (`studio/`): owned by a separate agent. See `docs/PLAN.md`.
- **Original 2016 badge files** (`original-badge-2016/`): a snapshot, without `wifi.json`.

Commits: `cccd28e` (Doll TV and the puppet library), `31ec392` (boot into the TV, auto-detect in deploy).

## Hardware (TiLDA Mk3, EMF Camp 2016; we have 3)

- **MCU:** STM32L475, 1 MB flash, 80 MHz. The clock comes from the MSI oscillator via the PLL (no HSE crystal). The 32 kHz LSE is fitted.
- **LCD:** 320×240 on FMC bank 1, 8-bit parallel (`FMC_BCR1=0x1081`). EMF's fork has `board_ILI9341.h`, but the controller ID hasn't been read yet. Backlight is on PE1 and the tear-effect pin on PE5.
- **Wi-Fi:** CC3100 (`network.CC3100`). The app-store API `api.badge.emfcamp.org` no longer resolves.
- **Sensors** (per EMF's hardware repo): LSM6DS3 accelerometer/gyro and LIS3MDL magnetometer. Readings: the light sensor reads 0 and the temperature reads 598, so their calibration looks wrong. The battery-percentage reading is broken (it says 127%).
- **Pins** (from `pyb.Pin.board`):

  | Function | Pins |
  |---|---|
  | Buttons | A=PA15, B=PD11, MENU=PD3 |
  | Joystick | UP=PD8, DOWN=PD9, LEFT=PD6, RIGHT=PD10, CENTER=PE0 |
  | LEDs | GREEN=PE12, RED=PE15, TORCH=PC7, BACKLIGHT=PE1 |
  | Buzzer | PD12 |
  | Analogue | ADC_UNREG=PA3, ADC_LIGHT=PB1 |
  | SD card | D0–D3=PC8–PC11, CMD=PD2, CK=PC12, card detect=PA8 |
  | NeoPixel | PB13 (defunct, per the wiki) |

- **Update mode:** `pyb.bootloader()` exists (the ROM USB DFU bootloader, which can't be overwritten). EMF's wiki warns that **badges were bricked when flashed from Windows**, so flash from Linux. Their manual route: hold the joystick centre and tap reset.

## Measured limits

- **RAM:** the heap is 66 KB in total. About **42 KB** is free when booted into the TV, and about 28 KB when the launcher has loaded its modules.
- **Flash space:** the drive is about 492 KB, with about 370 KB free.
- **Drawing costs:**
  - Full-screen fill: 18 ms
  - 40×40 box: 0.46 ms
  - r20 circle: 0.53 ms
  - Text: about 4 ms
  - Full-screen 8-bit BMP: 143 ms
  - Python per-pixel streaming: about 58 µs per pixel (so it's unusable for video)
- **Doll TV frame loop:** one `step()`, then `pyb.delay(30)`, which gives about 20–30 fps. The Picnic show averages 18 ms of work per frame, with 65 ms at worst (everyone dancing).
- **Studio player** (starter show, 3 puppets, 2026-12-23):
  - It paces itself at 83 ms a tick and measured ×1.01 of the intended speed.
  - A frame that draws a tick averages 21 ms, with 52 ms at worst. The first tick of a scene takes about 176 ms, because it reads the scene file.
  - Memory: 46.5 KB free with the player loaded (bare REPL boot, 56.5 KB before). The scene took 9.6 KB.
  - Inside the real TV, 33.5 KB is free with Play tuned, or 25 KB after a second pass through the channels because the heap breaks into pieces.

## MicroPython v1.8.1 (EMF fork `L475_EMFBADGE`) quirks

- **Compiling on the badge:** this is the main memory limit. A 10 KB source file fails with `MemoryError`. Keep modules under about 5 KB, and import dependencies one at a time with `gc.collect()` between them (`load()` in `main.py` does this). Importing modules in a chain can fail just from fragmentation.
- There's no `compile()`. Use `exec`. A class defined inside `exec` needs `__name__` in its globals dict.
- `ugfx.thickline` needs all 7 arguments: `(x1, y1, x2, y2, colour, width, round)`.
- `sys.modules` can be deleted from, which is how channels are unloaded.
- **REPL paste mode:** send input in 64-byte chunks with short pauses, or long pastes get lost.
- **Sticky failed imports:** a module that fails part-way through loading stays in `sys.modules` half-defined. Re-importing it then silently returns the broken module.
- The REPL keeps globals between pastes, which fragments the heap. Reset between test runs.
- **Out-of-memory in the REPL itself halts the badge.** Interrupting the running TV (Ctrl-C) leaves its modules and scene data in RAM. Sending a large script then can fail with `FATAL: uncaught exception ... MemoryError`, outside Python, and the badge stops answering until someone presses its **reset button**. `tools/badgectl.py run` avoids this by rebooting into a bare REPL first (see Booting).

## The USB drive problem (important)

Windows **and** the badge both cache writes to the badge's drive. If the badge resets before both caches are written out, files end up truncated or with junk at the end. This caused a misleading "SyntaxError at line 54" and a module that was missing its last functions.

The fix is in `deploy.ps1`:
1. Copy the files.
2. Run `Write-VolumeCache`.
3. Wait.
4. Run `pyb.sync()` on the badge.
5. Reset.
6. After the reset, check SHA-256 checksums in 512-byte pieces (hashing whole files can run out of memory).

**Never** have the badge write files while Windows has the drive mounted.

## Booting

- `boot.py` (original, untouched) runs `/flash/main.py` when it exists. Ours starts Doll TV via `run_app`.
- Menu in the TV sets RTC backup register 1 (`0x40002854`) to `0x4C` and resets. The next boot clears the flag and runs the original launcher (`apps/home/main.py`). Holding Menu at power-up does the same. Apps started from the launcher reset back into the TV when they finish.
- The same register set to `0x52` makes the next boot stop at a bare REPL with all its RAM free. `badgectl.py run` uses this for tests.
- Delete `/flash/main.py` to go back to the original behaviour.

## WSL

- usbipd-win 5.3.0 is installed. The badge was on bus `2-7` (sharing is per USB port). Run `wsl-attach.ps1` to attach it with auto-attach, which comes back about 9 s after each reset.
- In WSL: `/dev/ttyACM0` (user `greenman` is in `dialout`), with pyserial 3.5 and Python 3.12.
- The WSL kernel exposes **no USB storage**, so from Linux files have to go over the serial REPL.
- While the badge is attached to WSL, COM4 and drive D: are gone from Windows, so `deploy.ps1` won't work.
- There's no `gcc` in WSL yet (`sudo apt install build-essential`).

## EMF resources (checked 2026-12-22)

- Wiki: https://badge.emfcamp.org/TiLDA_MK3/ (the old `/wiki/...` paths return 404). Firmware update page: https://badge.emfcamp.org/TiLDA_MK3/Firmware_Update/
- MicroPython fork: https://github.com/emfcamp/micropython (branch `tilda-master`), with `stmhal/boards/STM32L475_EMFBADGE`, `board_ILI9341.h`, `modugfx.c` and `modnwcc3100.c`.
- Firmware apps: https://github.com/emfcamp/Mk3-Firmware. Hardware (Eagle files and PDFs): https://github.com/emfcamp/Mk3-Hardware
- Every Mk3 repo was last updated in January 2017. There's no newer firmware and no community port.
- Contacts: badge@emfcamp.org, Matrix `#badge:emfcamp.org`.

## Open items

- Studio shows play on badge 1 (channel 1, measured). Still to do: deploy to badges 2 and 3, and check on screen that Menu still opens the launcher.
- Firmware rebuild on modern MicroPython: not started. Phase 0 is backing up the flash and reading the LCD ID.
- Precompiling `.mpy` files: blocked on having a compiler toolchain (a container is planned).
