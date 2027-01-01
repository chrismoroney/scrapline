import '@fontsource/saira-condensed/latin-600.css';
import '@fontsource/saira-condensed/latin-800.css';
import './style.css';
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { makeViewmodel } from './models.js';
import { Game } from './game.js';
import { initInput, input, lockPointer } from './input.js';
import { Controllers, feedPad, nextBox } from './gamepad.js';
import { play, setMuted, unlockAudio } from './audio.js';
import { STORE } from './map.js';
import { DIFFICULTIES, accuracy, atFullPower, enemyPower, newRecords } from './rules.js';
import { runStore, withDefaults } from './save.js';
import { canUpgrade, stock } from './shop.js';

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches;

// ---------- saved settings ----------
const store = {
  load() {
    try {
      return JSON.parse(localStorage.getItem('scrapline')) || {};
    } catch {
      return {};
    }
  },
  save() {
    try {
      localStorage.setItem('scrapline', JSON.stringify(settings));
    } catch {
      /* private mode: play on without saving */
    }
  },
};
const settings = withDefaults(store.load(), isTouch);
setMuted(!settings.sound);
const runs = runStore(() => localStorage);

// ---------- renderer ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false; // only static scenery casts, so one render is enough
renderer.shadowMap.needsUpdate = true;
renderer.autoClear = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
const world = buildWorld(scene);
const view = makeViewmodel();

let ratio = Math.min(devicePixelRatio || 1, 2);
let aspect = 1;
function resize() {
  const w = canvas.clientWidth || innerWidth;
  const h = canvas.clientHeight || innerHeight;
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  aspect = camera.aspect = view.camera.aspect = w / h;
  view.camera.fov = aspect < 1 ? 70 : 52;
  view.camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();

// ---------- HUD ----------
let state = 'menu'; // menu | playing | paused | shop | over
let shownAt = 0;
let hitTimer;
let bannerTimer;
let noteTimer;
let gainTimer;
let gained = 0;
let lastScrap;
let affordable = false;
const restart = (el, cls) => {
  el.classList.remove(cls);
  void el.offsetWidth; // restarts the CSS animation
  el.classList.add(cls);
};
const ui = {
  hitmarker({ head, killed }) {
    const el = $('hit');
    el.className = killed ? 'killed' : head ? 'head' : '';
    restart(el, 'show');
    clearTimeout(hitTimer);
    hitTimer = setTimeout(() => el.classList.remove('show'), 180);
  },
  damage(angle) {
    $('from').style.setProperty('--a', `${angle}rad`);
    restart($('from'), 'show');
    restart($('hurt'), 'show');
  },
  banner(title, sub) {
    $('banner').firstElementChild.textContent = title;
    $('banner').lastElementChild.textContent = sub;
    $('banner').classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => $('banner').classList.remove('show'), 2400);
  },
  note(text) {
    $('note').textContent = text;
    $('note').classList.add('show');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => $('note').classList.remove('show'), 1200);
  },
  /** Adds up scrap from quick kills into one number by the crosshair. */
  gain(n) {
    gained = $('gain').classList.contains('show') ? gained + n : n;
    $('gain').textContent = `+${gained} scrap`;
    $('gain').classList.add('show');
    clearTimeout(gainTimer);
    gainTimer = setTimeout(() => $('gain').classList.remove('show'), 1100);
  },
  waveCleared() {
    runs.save(game);
  },
  gameOver() {
    runs.clear();
    const { name } = DIFFICULTIES[game.difficulty];
    const before = settings.records[game.difficulty];
    const record = game.score > before.best;
    const furthest = game.wave > before.bestWave;
    settings.records = newRecords(settings.records, game);
    const { best, bestWave } = settings.records[game.difficulty];
    if (record || furthest) store.save();
    const aim = accuracy(game.tally);
    $('accuracy').textContent = aim === null ? 'No shots' : `${aim}%`;
    $('headshots').textContent = game.tally.headshots.toLocaleString();
    $('bestWave').textContent = bestWave;
    $('result').textContent = game.score.toLocaleString();
    $('resultText').textContent = `You reached wave ${game.wave} on ${name} and scrapped ${game.kills} ${game.kills === 1 ? 'machine' : 'machines'}. ${record ? `New best score on ${name}.` : `Best score on ${name}: ${best.toLocaleString()}.`}`;
    // let the death register before covering the screen
    setTimeout(() => state === 'playing' && show('over'), 900);
  },
};
const game = new Game(scene, camera, view, settings, ui);

const shown = {};
const text = (id, value) => {
  if (shown[id] !== value) $(id).textContent = shown[id] = value;
};
function drawHud() {
  const g = game.weapon;
  text('hp', Math.ceil(game.hp));
  text('ammo', g.reloading ? 'Reloading' : `${g.ammo}`);
  text('mag', g.reloading ? '' : `/ ${g.def.mag}`);
  text('gunName', g.def.name);
  text('scrap', game.loadout.scrap.toLocaleString());
  text('bombs', game.loadout.grenades);
  text('bombCount', `${game.loadout.grenades} ${game.loadout.grenades === 1 ? 'grenade' : 'grenades'}`);
  text('left', game.breakIn > 0 ? `Wave ${game.wave + 1} in ${Math.ceil(game.breakIn)}` : `Wave ${game.wave}, ${game.remaining} left`);
  $('hpFill').style.transform = `scaleX(${game.hp / game.maxHp})`;
  $('hud').classList.toggle('low', game.hp <= game.maxHp * 0.3);
  if (lastScrap !== game.loadout.scrap) {
    const could = affordable;
    affordable = canUpgrade(game.loadout);
    if (affordable && !could && game.loadout.scrap > lastScrap) ui.note('You can afford an upgrade');
    lastScrap = game.loadout.scrap;
  }
  const { action } = game;
  $('useButton').hidden = !action;
  if (action) text('useButton', { shop: 'Open Workshop', place: 'Place turret', lift: 'Pick up turret' }[action]);
  $('useButton').classList.toggle('no-room', action === 'place' && !game.ghostFits);
  $('nextButton').hidden = game.breakIn <= 0;
  $('grenade').classList.toggle('none', !game.loadout.grenades);
  $('hud').classList.toggle('dry', g.ammo <= g.def.mag * 0.2 && !g.reloading);
  const gap = 5 + (g.def.spread + g.bloom) * (1 - game.zoom * 0.6) * innerHeight * 0.55;
  $('cross').style.setProperty('--g', `${gap.toFixed(1)}px`);
  $('cross').classList.toggle('hot', !!game.onTarget);
  drawRadar();
}

const radar = $('radar');
const rc = radar.getContext('2d');
function drawRadar() {
  const s = radar.width;
  const h = s / 2;
  const range = 34;
  rc.clearRect(0, 0, s, s);
  const dot = (p, color, size) => {
    const dx = p.x - game.pos.x;
    const dz = p.z - game.pos.z;
    const a = game.bearing(dx, dz);
    const d = Math.min(1, Math.hypot(dx, dz) / range) * (h - 14);
    rc.fillStyle = color;
    rc.beginPath();
    rc.arc(h + Math.sin(a) * d, h - Math.cos(a) * d, size, 0, 7);
    rc.fill();
  };
  // the workshop, as a square so it stands out from the robots
  const sa = game.bearing(STORE.x - game.pos.x, STORE.z - game.pos.z);
  const sd = Math.min(1, Math.hypot(STORE.x - game.pos.x, STORE.z - game.pos.z) / range) * (h - 14);
  rc.fillStyle = '#ffd166';
  rc.fillRect(h + Math.sin(sa) * sd - 9, h - Math.cos(sa) * sd - 9, 18, 18);
  for (const t of game.turrets) dot(t.pos, '#4fd6c8', 8);
  for (const m of game.medkits.live) dot(m.mesh.position, '#7dffc4', 6);
  for (const e of game.enemies) if (!e.dead) dot(e.pos, '#ff2e63', e.type === 'brute' ? 12 : 7);
  rc.fillStyle = '#fff';
  rc.beginPath();
  rc.moveTo(h, h - 11);
  rc.lineTo(h + 8, h + 8);
  rc.lineTo(h - 8, h + 8);
  rc.fill();
}

// ---------- screens ----------
function show(next) {
  state = next;
  shownAt = performance.now();
  unpick();
  resetInput();
  document.body.dataset.state = next;
  if (next === 'playing') {
    if (!isTouch && !input.pad) lockPointer(canvas);
  } else if (document.pointerLockElement) document.exitPointerLock();
  if (next === 'shop') openShop();
  if (next === 'paused') $('pausedOn').textContent = `Difficulty: ${DIFFICULTIES[game.difficulty].name}`;
  if (next === 'menu') {
    const run = runs.load();
    $('continue').hidden = !run;
    if (run) $('saved').textContent = `${DIFFICULTIES[run.difficulty].name}, wave ${run.wave + 1}, score ${run.score.toLocaleString()}`;
    $('play').textContent = run ? 'New game' : 'Play';
    $('play').className = run ? 'alt' : 'go';
    drawDifficulty();
  }
}
/** What the chosen difficulty means, and the records for it. */
function drawDifficulty() {
  const { best, bestWave } = settings.records[settings.difficulty];
  const lines = [];
  if (best) lines.push(`Best score: ${best.toLocaleString()}`);
  if (bestWave) lines.push(`${best ? 'best' : 'Best'} wave: ${bestWave}`);
  $('best').textContent = lines.join(', ');
  $('about').textContent = DIFFICULTIES[settings.difficulty].about;
}
const resetInput = initInput({ layer: $('hud'), stick: $('stick'), canvas, isPlaying: () => state === 'playing', leftHanded: () => settings.leftHanded });
const start = (difficulty) => {
  unlockAudio();
  runs.clear();
  game.reset(difficulty);
  show('playing');
};
$('play').onclick = () => start(settings.difficulty);
$('again').onclick = () => start(game.difficulty); // a continued run may not match the menu
$('continue').onclick = () => {
  unlockAudio();
  const run = runs.load();
  if (!run) return show('menu'); // removed since the menu opened, such as in another tab
  game.restore(run);
  show('playing');
};

// ---------- shop ----------
const sign = (n) => `${Math.round((n - 1) * 100)}%`;
function openShop() {
  const fighting = game.breakIn <= 0;
  const next = fighting ? game.wave : game.wave + 1;
  const p = enemyPower(next, game.difficulty);
  const first = enemyPower(1, game.difficulty);
  if (fighting) $('shopNext').textContent = `The fight is paused. ${game.remaining} ${game.remaining === 1 ? 'robot' : 'robots'} left in wave ${next}.`;
  else if (next === 1) $('shopNext').textContent = 'Pick a gun or some upgrades to start with. Robots drop more scrap to spend here.';
  else $('shopNext').textContent = `Wave ${next}${next % 5 ? '' : ' brings a heavy unit'}. ${atFullPower(next, game.difficulty) ? 'Robots are at full strength and won\u2019t get any tougher.' : `Robots have ${sign(p.hp / first.hp)} more health and hit ${sign(p.damage / first.damage)} harder than in wave 1.`}`;
  drawShop();
  $('shop').scrollTop = 0;
}
function drawShop() {
  const { scrap } = game.loadout;
  $('wallet').textContent = `${scrap.toLocaleString()} scrap`;
  $('shelves').innerHTML = Object.entries(stock(game.loadout))
    .map(([title, items]) => `<h3>${title}</h3><div class="grid">${items
      .map((i) => `<button data-buy="${i.id}" ${i.cost === null ? 'disabled' : ''} class="${i.cost > scrap ? 'poor' : ''}">
        <b>${i.name}</b><span>${i.detail}</span>
        ${i.level === null ? '' : `<i class="pips" role="img" aria-label="Level ${i.level} of ${i.max}">${'<s class="on"></s>'.repeat(i.level)}${'<s></s>'.repeat(i.max - i.level)}</i>`}
        <em>${i.cost === null ? 'Full' : `${i.action} ${i.cost.toLocaleString()}`}</em></button>`)
      .join('')}</div>`)
    .join('');
}
$('shelves').addEventListener('click', (e) => {
  const id = e.target.closest('[data-buy]')?.dataset.buy;
  if (!id) return;
  const bought = game.buy(id);
  if (bought) drawShop();
  const card = document.querySelector(`[data-buy="${id}"]`);
  if (!bought) play('empty');
  restart(card, bought ? 'bought' : 'no');
  card.focus({ preventScroll: true });
});
$('go').onclick = () => {
  unlockAudio();
  show('playing');
};

$('resume').onclick = () => {
  unlockAudio();
  show('playing');
};
$('quit').onclick = $('toMenu').onclick = () => {
  game.reset();
  show('menu');
};

$('levels').innerHTML = Object.entries(DIFFICULTIES)
  .map(([id, { name }]) => `<label><input type="radio" name="difficulty" value="${id}" data-set="difficulty">${name}</label>`)
  .join('');
// The same settings controls appear on the menu and the pause screen.
for (const box of document.querySelectorAll('.settings')) box.append($('settingsTpl').content.cloneNode(true));
const syncSettings = () => {
  for (const el of document.querySelectorAll('[data-set]')) {
    const v = settings[el.dataset.set];
    if (el.type === 'checkbox') el.checked = v;
    else if (el.type === 'radio') el.checked = el.value === v;
    else el.value = v;
  }
  document.body.classList.toggle('lefty', settings.leftHanded);
  const [move, look] = settings.leftHanded ? ['Right', 'Left'] : ['Left', 'Right'];
  $('thumbs').textContent = `${move} thumb moves; push further to sprint. ${look} thumb looks.`;
};
document.addEventListener('input', (e) => {
  const key = e.target.dataset?.set;
  if (!key) return;
  const { type, checked, value } = e.target;
  settings[key] = type === 'checkbox' ? checked : type === 'radio' ? value : +value;
  setMuted(!settings.sound);
  store.save();
  syncSettings();
  drawDifficulty();
});
syncSettings();

const pause = () => state === 'playing' && !game.over && show('paused');
document.addEventListener('visibilitychange', () => document.hidden && pause());
addEventListener('blur', pause);
document.addEventListener('pointerlockchange', () => !document.pointerLockElement && !isTouch && !input.touch && pause());
// iOS suspends audio after calls or app switches; any tap brings it back
addEventListener('pointerup', unlockAudio);

// ---------- controller ----------
const controllers = new Controllers();
function connectedPads() {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    return []; // not allowed here, such as inside some embedded pages
  }
}
function usePad(on) {
  if (input.pad === on) return;
  input.pad = on;
  document.body.classList.toggle('controller', on);
  resetInput(); // let go of whatever the other kind of input was holding
  if (!on) {
    controllers.release();
    unpick();
  }
}
// Runs before the game's own handlers, so the touch, key or click that takes over still counts.
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => usePad(false), true);

function pollControllers(now, dt) {
  const { state: pad, started, lost } = controllers.poll(connectedPads(), now, state !== 'playing');
  if (lost) {
    pause();
    return usePad(false);
  }
  if (!pad) return;
  usePad(true);
  if (state === 'playing') feedPad(input, pad, dt);
  else driveMenu(pad, started);
}

/** The highlighted button or setting. */
let picked = null;
let pickedAt = 0;
function unpick() {
  document.querySelector('.picked')?.classList.remove('picked');
  picked = null;
}
const boxOf = (el) => el.closest('label') ?? el;
function pickItem(items, i) {
  unpick();
  picked = items[(pickedAt = i)];
  const box = boxOf(picked);
  box.classList.add('picked');
  picked.focus({ preventScroll: true });
  if (box.closest('header')) $(state).scrollTop = 0;
  else box.scrollIntoView({ block: 'nearest' });
}
function driveMenu({ hits, step }, started) {
  const screen = $(state);
  if (hits.has('menu') || hits.has('east')) {
    if (state === 'paused') return $('resume').click();
    if (state === 'shop') return $('go').click();
  }
  const list = () => [...screen.querySelectorAll('button, input')].filter((el) => el.getClientRects().length);
  const items = list();
  if (!picked) {
    const first = items.findIndex((el) => el.matches(state === 'shop' ? '[data-buy]' : '.go'));
    pickItem(items, Math.max(0, first));
    if (started) return; // the first press only shows what is selected
  }

  if (step) {
    if (picked.type === 'range' && (step === 'left' || step === 'right')) {
      if (step === 'left') picked.stepDown();
      else picked.stepUp();
      picked.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      // Measured as if scrolled to the top, where the Workshop's header sits above all the shelves.
      const boxes = items.map((el) => {
        const { left, right, top, bottom } = boxOf(el).getBoundingClientRect();
        const y = el.closest('header') ? 0 : screen.scrollTop;
        return { left, right, top: top + y, bottom: bottom + y };
      });
      pickItem(items, nextBox(boxes, items.indexOf(picked), step));
    }
  }
  // Someone still pressing jump when the tower falls shouldn't skip the results.
  if (hits.has('south') && !(state === 'over' && performance.now() - shownAt < 800)) {
    picked.click();
    if (picked && !picked.isConnected) pickItem(list(), pickedAt); // buying redraws the shelves
  }
}

// ---------- main loop ----------
let last = performance.now();
let slow = 0;
let menuTime = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = (now - last) / 1000;
  last = now;
  const dt = Math.min(real, 1 / 25);
  world.update(now / 1000);
  pollControllers(now / 1000, dt);

  if (state === 'playing') {
    if (input.pressed.has('pause')) pause();
    else if (input.pressed.has('use') && game.atStore) show('shop');
    else {
      if (input.pressed.has('use')) game.use();
      game.update(dt);
    }
    input.pressed.clear();
    drawHud();
    // Trade sharpness for speed on phones that can't keep up.
    slow = real > 1 / 42 && real < 0.2 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 70 && ratio > 1) {
      ratio = Math.max(1, ratio - 0.25);
      slow = 0;
      resize();
    }
  } else if (state === 'menu') {
    menuTime += dt;
    const a = 0.75 + Math.sin(menuTime * 0.07) * 0.5;
    camera.position.set(Math.sin(a) * 25, 7.5, Math.cos(a) * 25);
    camera.lookAt(0, 6.5, 0);
  }

  // Keep the horizontal view usable in both orientations.
  const base = aspect > 1 ? 66 : 82;
  camera.fov = state === 'menu' ? base : base * (1 - game.zoom * (game.weapon.def.zoom || 0.35));
  camera.updateProjectionMatrix();
  renderer.clear();
  renderer.render(scene, camera);
  if (state === 'playing' || state === 'paused' || state === 'shop') {
    renderer.clearDepth();
    renderer.render(view.scene, view.camera);
  }
}
$('version').textContent = `Version ${__VERSION__}`;
show('menu');
requestAnimationFrame(frame);

if (import.meta.env.DEV) window.__game = { game, input, settings, play };
if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
