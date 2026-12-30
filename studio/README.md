# Doll TV Studio

A web page for making puppet shows with Claude, and sending them to tiny TVs.

## Start it

```
cd studio
node server.js
```

Needs Node 18 or newer and the `claude` command, signed in. There is nothing to install.

The server prints the address for this PC, the address for the tablet, and a 6-digit **secret number**. The tablet asks for the number once and remembers it for a year. This PC is never asked.

| Setting | Meaning |
|---|---|
| `PORT` | port to listen on (default 8377) |
| `DOLLTV_DATA` | where the library lives (default `studio/data`) |
| `DOLLTV_MODEL` | model for the helper, passed to `claude --model` |
| `DOLLTV_CLAUDE` | path to the `claude` program, if it is not found |
| `DOLLTV_PIN=off` | no secret number: anyone on the network can use the studio |

## Https for the tablet (Cloudflare Tunnel and Access)

The microphone only works on an https page. The studio speaks plain http, so put a Cloudflare Tunnel in front of it, with Cloudflare Access deciding who gets in. The studio keeps running on this PC.

1. Install the connector: `winget install Cloudflare.cloudflared`.
2. In the Cloudflare Zero Trust dashboard, under **Access → Applications**, add a self-hosted application for the address you will use (for example `dolltv.yourdomain.com`) with a policy that allows only your own email addresses. Do this **before** step 3, so the address is never open.
3. Under **Networks → Tunnels**, create a tunnel. Run the `cloudflared service install <token>` command it shows, on this PC: that installs the connector as a Windows service, so it starts with the PC.
4. In the tunnel, add a public hostname: your address, service `http://localhost:8377`.
5. Open the address on the tablet. It asks for an email code (Access), then once for the studio's secret number.

Requests that arrive through the tunnel are treated as coming from outside: they need the secret number, and the helper's tool endpoint (`/mcp`) refuses them. Leave the secret number on; it is what protects the studio if the Access policy is ever removed by mistake.

## Videos (mp4)

The 🎞 Video button makes an mp4 of the show being worked on: 960×720, 25 frames a second, no sound. The page draws every frame (faster than real time, not by recording the screen) and the server pipes them into **ffmpeg**, which must be installed on this PC and on PATH (or set `DOLLTV_FFMPEG` to its full path). The finished file is offered for saving on the device that asked for it and is also kept in `data/videos/<show name>.mp4`; a newer video of the same show replaces the older one.

On https or on this PC the browser squeezes the frames itself (WebCodecs H.264) and ffmpeg only wraps them up, which is quick. On plain http from another device that is not allowed, so each frame is sent as a JPEG and ffmpeg does the work; this is several times slower. Code: `public/video.js`, `lib/video.js`.

## What is where

| | |
|---|---|
| `FORMAT.md` | **the show format**: the standard the studio, Claude and every device share |
| `public/engine.js` | reference drawing and playback for the format (browser and Node) |
| `public/*.js` | the page: library, stage, editors, chat |
| `server.js`, `lib/` | storage with undo, the helper's tools, the show packer |
| `agent-prompt.md` | what the helper is told: who it is talking to, and the format |
| `targets/` | one folder per device model; each turns a show package into files for that device |
| `test/` | `npm test` (no browser), `browser.js` (drives the page headless), `badge_sim.py` (runs the badge player on a PC) |
| `data/` | the library, photos, builds, the secret number and the chat session. Not in git |

## How the pieces fit

```
tablet page  <-- live events -->  server  <-- tools -->  claude (one run per chat message)
                                    |
                 library.json --> show package --> target --> data/build/<target>/<show>/
```

- The page and Claude change the same library through the same checks (`lib/schema.js`). Every change can be undone, 40 steps back.
- Claude drives her screen: it can open an item, press play, stop, and look at a picture of the stage to check its own work.
- **Send to TV** packs the chosen show and runs a target. The result is written to `data/build/` with a `manifest.json`, and served at `/tv/<target>/<show>/` for devices that fetch over Wi-Fi. Getting the files onto a device is the device side's job; for the badge, the Send to TV box lists the two commands to run.
- **How full the TV is.** Small devices have hard limits, so each target reports how close every scene comes to them (`targets/tilda-mk3/README.md`, "Limits"). The page shows this as a gauge next to the stage (green, amber, red; tap it for what takes up the room) and as dots in the library. Claude is told after every save, and its instructions say to split a scene that has grown too big.

## Adding a device

Make `targets/<id>/index.js` exporting `{ id, name, screen, build(pkg) }` (and `meters` from `build` if the device has limits). It appears in the Send to TV list. See "Device targets" in `FORMAT.md`, and `targets/tilda-mk3/` for a worked example.

## For grown-ups: what the helper can and cannot do

The helper is the `claude` command run with no built-in tools, no settings from this machine, and only the studio's own tools (`lib/mcp.js`): read and change the library, drive the screen, look at the stage and at uploaded photos. It cannot read files, run commands or use the web. The tools endpoint answers only to this PC.

Chat messages use the Claude account that `claude` is signed in with.

Photos she uploads are stored in `data/uploads/` and stay there after being deleted in the studio (so that undo works). Delete the files to remove them for good. Built shows under `/tv/` can be read by anything on the network without the secret number, so that devices can fetch them.

The microphone button appears only on `https` pages or on this PC, because browsers require that. On a tablet over plain `http`, use the keyboard's own dictation key.

## Not done yet

- Photos become backdrops, or something to trace over or for Claude to copy. A photo cannot yet be cut out and used directly as a puppet.
- Moves (actions) are made and changed by asking Claude; the page only previews them and sets their speed.
- No sound.
- The `tilda-mk3` player has only run in the PC simulator, not on a badge.
