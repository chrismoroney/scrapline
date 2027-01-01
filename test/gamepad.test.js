import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, BUTTONS, Controllers, feedPad, nextBox, readPad, shapeStick } from '../src/gamepad.js';

/** A controller as the browser reports it. `down` is button names, or a name with how far a trigger is pulled. */
const makePad = (down = [], axes = [0, 0, 0, 0], extra = {}) => {
  const values = Object.fromEntries(down.map((d) => (Array.isArray(d) ? d : [d, 1])));
  return { index: 0, connected: true, mapping: 'standard', axes, buttons: BUTTONS.map((b) => ({ pressed: (values[b] ?? 0) > 0, value: values[b] ?? 0 })), ...extra };
};
const read = (down, axes, last) => readPad(makePad(down, axes), last, 0, false);
const newInput = () => ({ x: 0, y: 0, sprint: false, fire: false, aim: false, lookX: 0, lookY: 0, pressed: new Set() });

test('sticks ignore the centre, respond gently, and keep their direction', () => {
  assert.deepEqual(shapeStick(0.1, -0.1, 1.8), { x: 0, y: 0, push: 0 });
  assert.deepEqual(shapeStick(NaN, 0, 1.8), { x: 0, y: 0, push: 0 });
  assert.ok(shapeStick(0.16, 0, 1.8).x < 0.01, 'no jump at the edge of the dead zone');
  const half = shapeStick(0.55, 0, 1.8).x;
  assert.ok(half > 0.1 && half < 0.5);
  for (const [x, y] of [[1, 0], [0, -0.96], [0.8, 0.8]]) {
    const s = shapeStick(x, y, 1.8);
    assert.ok(Math.abs(Math.hypot(s.x, s.y) - 1) < 1e-9, 'never faster than full speed');
    assert.ok(Math.abs(Math.atan2(s.y, s.x) - Math.atan2(y, x)) < 1e-9);
  }
  let last = 0;
  for (let v = 0; v <= 1; v += 0.05) {
    const { x } = shapeStick(v, 0, 1.8);
    assert.ok(x >= last);
    last = x;
  }
});

test('pushing fully forward sprints, other directions and half pushes do not', () => {
  assert.ok(read([], [0, -1]).sprint);
  assert.ok(read([], [0.3, -0.93]).sprint);
  assert.ok(!read([], [0, -0.8]).sprint);
  assert.ok(!read([], [0, 1]).sprint);
  assert.ok(!read([], [1, 0]).sprint);
  assert.ok(!read([], [0.75, -0.66]).sprint);
});

test('clicking the stick sprints until it stops pointing forward', () => {
  let p = read(['ls'], [0, -0.6]);
  assert.ok(p.sprint);
  p = read([], [0, -0.6], p);
  assert.ok(p.sprint);
  p = read([], [0, 0], p);
  assert.ok(!p.sprint);
  p = read([], [0, -0.6], p);
  assert.ok(!p.sprint);
  // clicked just before pushing
  p = read(['ls'], [0, 0]);
  assert.ok(!p.sprint);
  assert.ok(read(['ls'], [0, -0.6], p).sprint);
});

test('triggers fire and aim while held, and a resting finger does nothing', () => {
  const light = read([['rt', 0.1], ['lt', 0.1]]);
  assert.ok(!light.fire && !light.aim && !light.woke);
  const p = read([['rt', 0.6], ['lt', 1]]);
  assert.ok(p.fire && p.aim);
});

test('every action has a button, and holding it acts once', () => {
  const all = Object.values(ACTIONS);
  for (const act of ['jump', 'reload', 'swap', 'grenade', 'use', 'pause', 'next']) assert.ok(all.includes(act));
  for (const [button, act] of Object.entries(ACTIONS)) {
    const input = newInput();
    const first = read([button]);
    feedPad(input, first, 1 / 60);
    assert.deepEqual([...input.pressed], [act]);
    input.pressed.clear();
    const second = read([button], undefined, first);
    feedPad(input, second, 1 / 60);
    assert.equal(input.pressed.size, 0);
    feedPad(input, read([button], undefined, read([], undefined, second)), 1 / 60);
    assert.deepEqual([...input.pressed], [act]);
  }
});

test('the buttons are where the standard layout puts them', () => {
  const at = { south: 0, east: 1, west: 2, north: 3, lb: 4, rb: 5, lt: 6, rt: 7, menu: 9, ls: 10, up: 12, right: 15 };
  for (const [name, i] of Object.entries(at)) assert.equal(BUTTONS[i], name);
});

test('the input object gets movement, and looking that does not depend on frame rate', () => {
  const p = read(['rt'], [0.5, -0.5, 1, 1]);
  const slow = newInput();
  const fast = newInput();
  feedPad(slow, p, 1 / 30);
  feedPad(fast, p, 1 / 60);
  feedPad(fast, p, 1 / 60);
  assert.ok(slow.x > 0 && slow.y < 0 && slow.fire && !slow.aim);
  assert.ok(slow.lookX > 0 && slow.lookY > 0); // right and down, as with the mouse
  assert.ok(Math.abs(slow.lookX - fast.lookX) < 1e-9);
  feedPad(slow, read([]), 1 / 60);
  assert.ok(slow.x === 0 && slow.y === 0 && !slow.fire);
});

test('a held direction moves once in a menu, then repeats', () => {
  const steps = [];
  let p;
  for (let i = 0; i <= 12; i++) {
    p = readPad(makePad([], [0, 1]), p, i / 20, true);
    if (p.step) steps.push(p.step);
  }
  assert.deepEqual(steps, ['down', 'down', 'down']);
  assert.equal(readPad(makePad(['left']), p, 1, true).step, 'left');
  assert.equal(readPad(makePad([], [0.3, 0.3]), undefined, 0, true).step, null);
});

test('a stick still held when a menu opens does not move the selection', () => {
  let p = readPad(makePad([], [0, -1]), undefined, 0, false);
  for (let t = 0; t < 3; t += 0.1) {
    p = readPad(makePad([], [0, -1]), p, t, true);
    assert.equal(p.step, null);
  }
  p = readPad(makePad(), p, 3, true);
  assert.equal(readPad(makePad([], [0, -1]), p, 3.1, true).step, 'up');
});

test('a controller takes over when used, not when lying there or drifting', () => {
  const c = new Controllers();
  assert.deepEqual(c.poll([null, null], 0, false), { state: null, started: false, lost: false });
  assert.equal(c.poll([makePad([], [0.2, 0, 0.3, 0])], 0, false).state, null);
  let r = c.poll([makePad(['south'])], 0, false);
  assert.ok(r.started && r.state.hits.has('south'));
  r = c.poll([makePad()], 0, false);
  assert.ok(!r.started && r.state);
  // touch takes over, and a stick that is still held doesn't grab it back
  c.poll([makePad([], [0, -1])], 0, false);
  c.release();
  assert.equal(c.poll([makePad([], [0, -1])], 0, false).state, null);
  c.poll([makePad()], 0, false);
  assert.ok(c.poll([makePad([], [0, -1])], 0, false).started);
});

test('losing the controller in use is reported once, losing another is not', () => {
  const c = new Controllers();
  const spare = makePad([], undefined, { index: 1 });
  c.poll([makePad(['south']), spare], 0, false);
  assert.equal(c.poll([makePad(), null], 0, false).lost, false);
  assert.equal(c.poll([null, null], 0, false).lost, true);
  assert.equal(c.poll([null, null], 0, false).lost, false);
  c.poll([makePad(['south'])], 0, false);
  assert.ok(c.poll([makePad([], undefined, { connected: false })], 0, false).lost);
  c.poll([makePad(['south'])], 0, false);
  c.release();
  assert.equal(c.poll([], 0, false).lost, false);
});

test('a second controller can take over, and unknown layouts are left alone', () => {
  const c = new Controllers();
  c.poll([makePad(['south'])], 0, false);
  const r = c.poll([makePad(), makePad(['west'], undefined, { index: 1 })], 0, false);
  assert.ok(r.state.hits.has('west') && !r.started);
  assert.equal(new Controllers().poll([makePad(['south'], undefined, { mapping: '' })], 0, false).state, null);
  assert.equal(new Controllers().poll([makePad(['south'], [], { buttons: [{ pressed: true, value: 1 }] })], 0, false).state.hits.size, 1);
});

test('menus move to the closest item in a direction, and stop at the edges', () => {
  const box = (left, top, width = 100, height = 50) => ({ left, top, right: left + width, bottom: top + height });
  // a wide button at the top right, then a row of three, then a row of one
  const shop = [box(220, 0), box(0, 100), box(110, 100), box(220, 100), box(0, 160)];
  assert.equal(nextBox(shop, 1, 'right'), 2);
  assert.equal(nextBox(shop, 2, 'left'), 1);
  assert.equal(nextBox(shop, 0, 'down'), 3);
  assert.equal(nextBox(shop, 3, 'up'), 0);
  assert.equal(nextBox(shop, 1, 'down'), 4);
  assert.equal(nextBox(shop, 3, 'right'), 3);
  assert.equal(nextBox(shop, 4, 'down'), 4);
  // Play at the bottom left, settings in a column on the right
  const menu = [box(0, 300), box(400, 200, 300), box(400, 250, 300), box(400, 300, 300)];
  assert.equal(nextBox(menu, 0, 'right'), 3);
  assert.equal(nextBox(menu, 3, 'left'), 0);
  assert.equal(nextBox(menu, 3, 'up'), 2);
});
