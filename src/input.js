import { inStickZone } from './rules.js';

// Touch (floating stick + drag to look + buttons) and keyboard/mouse, merged into one state object.
// Controllers write to it too, see `feedPad` in gamepad.js. `pad` is true while one is being used.
export const input = { x: 0, y: 0, sprint: false, fire: false, aim: false, lookX: 0, lookY: 0, pressed: new Set(), touch: false, pad: false };

const STICK = 54; // px of travel for full speed
const LOOK = 0.0052; // radians per px
const keys = new Set();

export function initInput({ layer, stick, canvas, isPlaying, leftHanded }) {
  const pointers = new Map();
  let mover = null;
  const knob = stick.firstElementChild;

  const stopMoving = () => {
    mover = null;
    input.x = input.y = 0;
    input.sprint = false;
    stick.classList.remove('on');
  };

  layer.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    input.touch = true;
    layer.setPointerCapture(e.pointerId);
    const btn = e.target.closest('[data-act]');
    const p = { x: e.clientX, y: e.clientY, act: btn?.dataset.act, btn };
    if (btn) {
      btn.classList.add('down');
      if (p.act === 'fire') input.fire = true;
      else if (p.act === 'aim') btn.classList.toggle('held', (input.aim = !input.aim));
      else input.pressed.add(p.act);
    } else if (mover === null && inStickZone(e.clientX, innerWidth, leftHanded())) {
      mover = e.pointerId;
      p.ox = p.x;
      p.oy = p.y;
      stick.style.setProperty('--x', `${p.x}px`);
      stick.style.setProperty('--y', `${p.y}px`);
      knob.style.transform = '';
      stick.classList.add('on');
    }
    pointers.set(e.pointerId, p);
  });

  layer.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (e.pointerId === mover) {
      const dx = e.clientX - p.ox;
      const dy = e.clientY - p.oy;
      const len = Math.hypot(dx, dy);
      const k = len > STICK ? STICK / len : 1;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      const live = len > 7 ? 1 : 0;
      input.x = ((dx * k) / STICK) * live;
      input.y = ((dy * k) / STICK) * live;
      input.sprint = len > STICK * 1.45 && input.y < -0.6;
      stick.classList.toggle('sprint', input.sprint);
    } else {
      // Any other finger looks around, including the one holding Fire.
      input.lookX += (e.clientX - p.x) * LOOK;
      input.lookY += (e.clientY - p.y) * LOOK;
    }
    p.x = e.clientX;
    p.y = e.clientY;
  });

  const up = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    p.btn?.classList.remove('down');
    if (p.act === 'fire') input.fire = [...pointers.values()].some((q) => q.act === 'fire');
    if (e.pointerId === mover) stopMoving();
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) layer.addEventListener(type, up);

  // iOS Safari: no pinch zoom, rubber-banding, double-tap zoom or long-press menus mid-game
  for (const type of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => isPlaying() && e.preventDefault(), { passive: false });
  layer.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  // desktop
  const once = { Space: 'jump', KeyR: 'reload', KeyQ: 'swap', KeyG: 'grenade', KeyE: 'use', Enter: 'next', Digit1: 'gun0', Digit2: 'gun1', Digit3: 'gun2', Digit4: 'gun3', Digit5: 'gun4', KeyP: 'pause' };
  const readKeys = () => {
    const on = (...k) => k.some((c) => keys.has(c));
    input.x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    input.y = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp');
    input.sprint = on('ShiftLeft', 'ShiftRight');
  };
  addEventListener('keydown', (e) => {
    if (!isPlaying() || e.metaKey || e.ctrlKey) return;
    if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
    if (once[e.code] && !e.repeat) input.pressed.add(once[e.code]);
    keys.add(e.code);
    readKeys();
  });
  addEventListener('keyup', (e) => {
    if (keys.delete(e.code)) readKeys();
  });
  const mouse = (e, down) => {
    if (e.button === 0) input.fire = down;
    if (e.button === 2) input.aim = down;
  };
  layer.addEventListener('mousedown', (e) => {
    if (!isPlaying() || e.target.closest('[data-act]')) return;
    if (document.pointerLockElement !== canvas) lockPointer(canvas);
    else mouse(e, true);
  });
  // While the pointer is locked, mouse events go to the canvas rather than the layer.
  canvas.addEventListener('mousedown', (e) => isPlaying() && mouse(e, true));
  addEventListener('mouseup', (e) => e.button !== undefined && !pointers.size && mouse(e, false));
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    input.lookX += e.movementX * 0.0022;
    input.lookY += e.movementY * 0.0022;
  });
  layer.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (e.pointerType === 'mouse' && act && act !== 'fire' && act !== 'aim') input.pressed.add(act);
  });

  return function reset() {
    for (const p of pointers.values()) p.btn?.classList.remove('down');
    pointers.clear();
    keys.clear();
    stopMoving();
    input.fire = input.aim = false;
    input.lookX = input.lookY = 0;
    input.pressed.clear();
    layer.querySelector('[data-act=aim]').classList.remove('held');
  };
}

export function lockPointer(canvas) {
  try {
    canvas.requestPointerLock?.()?.catch?.(() => {});
  } catch {
    /* not available (e.g. iPhone) */
  }
}
