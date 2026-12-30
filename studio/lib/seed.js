// The starter library a new studio begins with, so the first screen is never empty.
const { templates } = require('../public/engine.js');

const wave = (a, b) => [[0, a], [0.5, b], [1, a]];

const actions = [
  { id: 'walk', name: 'Walk', dur: 0.6, tracks: { leg_l: wave(25, -25), leg_r: wave(-25, 25), leg_bl: wave(-25, 25), leg_br: wave(25, -25), arm_l: wave(-15, 15), arm_r: wave(15, -15), tail: wave(-20, 20) } },
  { id: 'wave', name: 'Wave', dur: 1, tracks: { arm_r: [[0, 0], [0.2, -150], [0.4, -120], [0.6, -150], [0.8, -120], [1, 0]] } },
  { id: 'jump', name: 'Jump', dur: 0.7, lift: [[0, 0], [0.5, 28], [1, 0]], tracks: { arm_l: [[0, 0], [0.2, 140], [0.8, 140], [1, 0]], arm_r: [[0, 0], [0.2, -140], [0.8, -140], [1, 0]] } },
  { id: 'dance', name: 'Dance', dur: 1.2, lift: [[0, 0], [0.25, 6], [0.5, 0], [0.75, 6], [1, 0]], tracks: { arm_l: wave(40, 140), arm_r: wave(-140, -40), body: wave(-6, 6), tail: wave(-25, 25) } },
  { id: 'nod', name: 'Nod', dur: 0.5, tracks: { head: wave(0, 12) } },
  { id: 'wag', name: 'Wag tail', dur: 0.4, tracks: { tail: wave(-25, 25) } },
  { id: 'spin', name: 'Spin', dur: 1, tracks: { body: [[0, 0], [1, 360]] } },
  { id: 'bounce', name: 'Bounce', dur: 0.5, lift: [[0, 0], [0.5, 22], [1, 0]], tracks: {} },
  { id: 'wobble', name: 'Wobble', dur: 0.6, tracks: { body: wave(-10, 10) } },
].map((a) => Object.assign({ group: 'Starter' }, a));

const puppets = [
  Object.assign({ id: 'poppy', name: 'Poppy', group: 'Starter' }, templates.person({})),
  Object.assign({ id: 'theo', name: 'Theo', group: 'Starter' }, templates.person({ skin: '#c68642', hair: '#3e2723', top: '#43a047', bottom: '#1e3a8a', shoes: '#eeeeee', skirt: false })),
  Object.assign({ id: 'biscuit', name: 'Biscuit', group: 'Starter' }, templates.animal({})),
  {
    id: 'ball', name: 'Ball', group: 'Starter', kind: 'prop', parts: [{
      id: 'body', name: 'body', parent: null, x: 0, y: -9, shapes: [
        { t: 'circle', x: 0, y: 0, r: 9, c: '#e53935' },
        { t: 'line', pts: [[-8, -3], [0, -1], [8, -3]], w: 2.5, c: '#ffffff' }],
    }],
  },
  {
    id: 'tree', name: 'Tree', group: 'Starter', kind: 'prop', parts: [
      { id: 'trunk', name: 'trunk', parent: null, x: 0, y: 0, shapes: [{ t: 'rect', x: -7, y: -72, w: 14, h: 72, c: '#6d4c41' }] },
      {
        id: 'body', name: 'body', parent: 'trunk', x: 0, y: -70, shapes: [
          { t: 'circle', x: 0, y: -17, r: 30, c: '#2e7d32' },
          { t: 'circle', x: -17, y: -2, r: 18, c: '#388e3c' },
          { t: 'circle', x: 18, y: -4, r: 18, c: '#388e3c' }],
      }],
  },
];

const backdrops = [
  { id: 'park', name: 'Park', group: 'Starter', bands: [{ y: 0, c: '#8fd3f4' }, { y: 175, c: '#66bb6a' }, { y: 200, c: '#5aac5e' }], shapes: [{ t: 'circle', x: 30, y: 28, r: 18, c: '#ffd600' }], photo: null },
  {
    id: 'bedroom', name: 'Bedroom', group: 'Starter', bands: [{ y: 0, c: '#f8bbd0' }, { y: 170, c: '#a1887f' }], photo: null, shapes: [
      { t: 'rect', x: 200, y: 40, w: 80, h: 60, c: '#bbdefb' }, { t: 'line', pts: [[240, 40], [240, 100]], w: 3, c: '#ffffff' },
      { t: 'line', pts: [[200, 70], [280, 70]], w: 3, c: '#ffffff' }, { t: 'rect', x: 20, y: 150, w: 90, h: 40, c: '#7e57c2' },
      { t: 'ellipse', x: 38, y: 148, rx: 16, ry: 8, c: '#ffffff' }],
  },
];

const scenes = [{
  id: 'hello', name: 'Hello!', group: 'Starter', backdrop: 'park',
  cast: [
    { key: 'tree', puppet: 'tree', x: 275, y: 195, scale: 1, face: 1 },
    { key: 'poppy', puppet: 'poppy', x: -40, y: 222, scale: 1, face: 1 },
    { key: 'biscuit', puppet: 'biscuit', x: 360, y: 226, scale: 1, face: -1 },
    { key: 'ball', puppet: 'ball', x: 150, y: 230, scale: 1, face: 1 },
  ],
  beats: [
    { steps: [{ who: 'poppy', do: 'walk', x: 80 }] },
    { steps: [{ who: 'poppy', do: 'say', text: 'Hello! Welcome to my show!' }] },
    { steps: [{ who: 'poppy', do: 'act', action: 'wave', times: 2 }, { who: 'biscuit', do: 'walk', x: 215, speed: 90 }] },
    { steps: [{ who: 'biscuit', do: 'say', text: 'Woof!' }, { who: 'biscuit', do: 'act', action: 'wag', times: 4 }] },
    { steps: [{ who: 'ball', do: 'act', action: 'bounce', times: 3 }, { who: 'poppy', do: 'act', action: 'jump', times: 1 }] },
    { steps: [{ do: 'wait', secs: 1 }] },
  ],
}];

const shows = [{ id: 'my-first-show', name: 'My First Show', group: 'Starter', scenes: ['hello'] }];

module.exports = { actions, puppets, backdrops, scenes, shows };
