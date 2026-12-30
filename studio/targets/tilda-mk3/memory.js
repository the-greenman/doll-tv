// How much badge memory a compiled scene takes, worked out from its .dtv lines.
//
// This mirrors what runtime/dtv_load.py builds for each line on MicroPython 1.8.1
// (32-bit, memory handed out in 16-byte blocks): tuples, arrays of 16-bit numbers,
// list slots, and what the player adds while it runs (angles and matrices per part).
// The model is then scaled by CALIBRATION so that it matches a real badge.
//
// Measured on badge 1 (docs/STUDIO-REVIEW.md, 2026-12-23): the starter scene "Hello!"
// (five puppets, 2380 bytes of .dtv) took 9.6 KB. test/smoke.js checks that this
// model still gives that figure for that file. It is one data point: a second
// measurement with a much bigger scene would tell us how well the model scales.
const CALIBRATION = 0.92;  // the unscaled model gives 10.4 KB for that scene; the badge measured 9.6 KB

const r16 = (n) => Math.ceil(n / 16) * 16;
const tup = (n) => r16(8 + 4 * n);            // a tuple of n things
const arr = (n) => 16 + (n ? r16(2 * n) : 0); // array('h') of n numbers
const SLOT = 6;                               // one more entry in a list that grows by doubling
const FIXED = 600;                            // the director, the set, running steps, the redraw list

function lineCost(line) {
  const a = line.split(' ');
  switch (a[0]) {
    case 'G': return tup(2) + SLOT;
    case 'D': return tup(7) + arr(a.length - 7) + SLOT;
    case 'P': return 480;                                   // a Rig: its attributes, five lists, the action table, three rectangles
    case 'J': return tup(3) + 2 * SLOT + 16 + tup(5) + 80;  // the joint, its angle (a float), and its matrix of five floats
    case 'S': return tup(5) + arr(a.length - 5) + SLOT;
    case 'A': return tup(2) + 32 + 16;
    case 'K': return tup(2) + arr(a.length - 2) + SLOT;
    case 'B': return 32 + SLOT;
    case 'Y': return tup(4) + 16 + r16(line.split(' ').slice(3).join(' ').length + 1) + SLOT;
    case 'W': case 'C': case 'T': case 'Z': case 'H': return tup(a.length) + SLOT;
    default: return 0;                                      // V, I (the picture is counted by its size)
  }
}

// lines: array of .dtv lines. extra: bytes of anything else held in memory (the backdrop mosaic).
const bytes = (lines, extra) => Math.round((lines.reduce((n, l) => n + lineCost(l), 0) + (extra ? 16 + r16(extra) : 0)) * CALIBRATION);

module.exports = { bytes, FIXED: Math.round(FIXED * CALIBRATION) };
