// Game controllers: turns what the browser reports into moves, looks and button presses.
// No browser needed, so it can be unit tested. `main.js` does the polling and the menus.

/** Button order of the browser's "standard" layout, named by position because the labels differ between brands. */
export const BUTTONS = ['south', 'east', 'west', 'north', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs', 'up', 'down', 'left', 'right'];

/** What each button does during play. The triggers and stick clicks are handled in `readPad`. */
export const ACTIONS = { south: 'jump', east: 'use', west: 'reload', north: 'swap', lb: 'grenade', rb: 'swap', up: 'next', menu: 'pause' };

const DEAD = 0.15; // ignored around the centre, as worn sticks don't rest exactly at 0
const FULL = 0.95; // counts as all the way, as many sticks don't quite reach 1
const TRIGGER = 0.3;
const WAKE = 0.5; // how far a stick must go before the controller takes over from touch or keyboard
const MOVE_CURVE = 1.3;
const LOOK_CURVE = 1.8;
const TURN = { x: 3.4, y: 2.4 }; // radians per second with the stick all the way over, at look speed 1
const REPEAT = { first: 0.4, next: 0.13 }; // seconds, while a direction is held in a menu

/** Applies a round dead zone, then a curve that leaves small movements small. The direction never changes. */
export function shapeStick(x, y, curve) {
  const len = Math.hypot(x, y);
  if (!(len > DEAD)) return { x: 0, y: 0, push: 0 };
  const push = Math.min(1, (len - DEAD) / (FULL - DEAD));
  const k = push ** curve / len;
  return { x: x * k, y: y * k, push };
}

/** The menu direction a stick or the D-pad points in. A stick already pointing somewhere is let go of a bit later. */
function direction(held, x, y, before) {
  for (const d of ['up', 'down', 'left', 'right']) if (held.has(d)) return d;
  if (Math.hypot(x, y) < (before ? 0.4 : 0.6)) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

/**
 * Reads one controller. `last` is what this returned for it the frame before, and `now` is in seconds.
 * `hits` holds the buttons that went down this frame, `step` is a direction to move in a menu, and
 * `woke` tells a deliberate press or push from a controller that is just lying there.
 */
export function readPad(pad, last, now, inMenu) {
  const held = new Set(BUTTONS.filter((name, i) => {
    const b = pad.buttons[i];
    return b && (name === 'lt' || name === 'rt' ? b.value > TRIGGER : b.pressed);
  }));
  const hits = new Set([...held].filter((b) => !last?.held.has(b)));
  const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
  const move = shapeStick(lx, ly, MOVE_CURVE);
  const look = shapeStick(rx, ry, LOOK_CURVE);

  // A click keeps sprinting until the stick stops pointing forward.
  const clicked = held.has('ls') || (!!last?.clicked && move.y < 0);
  const sprint = move.y < 0 && (clicked || (move.push === 1 && -ly > 0.8 * Math.hypot(lx, ly)));

  const dir = direction(held, lx, ly, last?.dir);
  let step = null;
  let repeatAt = last?.repeatAt ?? Infinity;
  if (!inMenu) repeatAt = Infinity; // a stick still held from playing doesn't run through the menu
  else if (dir !== (last?.dir ?? null)) {
    step = dir;
    repeatAt = now + REPEAT.first;
  } else if (dir && now >= repeatAt) {
    step = dir;
    repeatAt = now + REPEAT.next;
  }

  const pushed = Math.max(Math.hypot(lx, ly), Math.hypot(rx, ry)) > WAKE;
  return { held, hits, move, look, sprint, clicked, fire: held.has('rt'), aim: held.has('lt'), dir, step, repeatAt, pushed, woke: hits.size > 0 || (pushed && !last?.pushed) };
}

/** Follows every connected controller and which one, if any, is being played with. */
export class Controllers {
  active = null; // its index, or null while playing with something else
  seen = new Map();

  /** `pads` is what `navigator.getGamepads()` returned. Only controllers the browser knows the layout of are used. */
  poll(pads, now, inMenu) {
    const next = new Map();
    for (const pad of pads) if (pad?.connected && pad.mapping === 'standard') next.set(pad.index, readPad(pad, this.seen.get(pad.index), now, inMenu));
    this.seen = next;
    const lost = this.active !== null && !next.has(this.active);
    if (lost) this.active = null;
    const idle = this.active === null;
    if (!next.get(this.active)?.woke) for (const [index, state] of next) if (state.woke) this.active = index;
    return { state: next.get(this.active) ?? null, started: idle && this.active !== null, lost };
  }

  /** Touch, keyboard or mouse took over. The controller is ignored until it's used again. */
  release() {
    this.active = null;
  }
}

/** Writes a controller's state to the input object that touch and keyboard also write to. Look speed is applied by the game. */
export function feedPad(input, { move, look, sprint, fire, aim, hits }, dt) {
  Object.assign(input, { x: move.x, y: move.y, sprint, fire, aim });
  input.lookX += look.x * TURN.x * dt;
  input.lookY += look.y * TURN.y * dt;
  for (const b of hits) if (ACTIONS[b]) input.pressed.add(ACTIONS[b]);
}

/**
 * Index of the closest box from `boxes[from]` in a direction, or `from` if there is none.
 * Boxes straight ahead win over ones that are nearer but off to the side.
 */
export function nextBox(boxes, from, dir) {
  const vertical = dir === 'up' || dir === 'down';
  const sign = dir === 'down' || dir === 'right' ? 1 : -1;
  // [near edge, far edge] along the direction of travel, and [start, end] across it
  const flat = (b) => {
    const [a0, a1, c0, c1] = vertical ? [b.top, b.bottom, b.left, b.right] : [b.left, b.right, b.top, b.bottom];
    return sign > 0 ? { near: a0, far: a1, c0, c1 } : { near: -a1, far: -a0, c0, c1 };
  };
  const a = flat(boxes[from]);
  let best = from;
  let least = Infinity;
  boxes.forEach((box, i) => {
    const b = flat(box);
    if (i === from || b.near < (a.near + a.far) / 2) return;
    const aside = Math.max(0, b.c0 - a.c1, a.c0 - b.c1);
    const cost = Math.max(0, b.near - a.far) + aside * 2 + Math.abs(b.c0 + b.c1 - a.c0 - a.c1) * 0.05;
    if (cost < least) {
      least = cost;
      best = i;
    }
  });
  return best;
}
