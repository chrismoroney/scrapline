// Balance numbers and combat rules. Tweak the game's feel here.
export const PLAYER = { hp: 100, radius: 0.45, eye: 1.62, walk: 6, sprint: 8.2, jump: 7.4, gravity: 21 };

// Weapons with a `cost` are bought in the shop. `pierce` is how many enemies one bullet can go through,
// and `launch` weapons lob an explosive instead of firing bullets.
export const WEAPONS = [
  { id: 'rifle', name: 'Rifle', mag: 30, rate: 0.1, reload: 1.5, damage: 17, pellets: 1, spread: 0.012, bloom: 0.006, falloff: 60, kick: 0.009 },
  { id: 'scatter', name: 'Scattergun', mag: 6, rate: 0.75, reload: 1.9, damage: 14, pellets: 9, spread: 0.06, bloom: 0, falloff: 13, kick: 0.045 },
  { id: 'longshot', name: 'Longshot', cost: 900, about: 'Shots go through 3 robots', mag: 8, rate: 0.55, reload: 1.8, damage: 95, pellets: 1, pierce: 3, zoom: 0.6, spread: 0.002, bloom: 0.012, falloff: 90, kick: 0.035 },
  { id: 'shredder', name: 'Shredder', cost: 1800, about: 'Very fast, 100 rounds', mag: 100, rate: 0.06, reload: 3, damage: 16, pellets: 1, spread: 0.02, bloom: 0.003, falloff: 45, kick: 0.007 },
  { id: 'thumper', name: 'Thumper', cost: 2600, about: 'Launches explosives', mag: 6, rate: 0.7, reload: 2.4, damage: 150, pellets: 1, launch: 30, blast: 4.2, spread: 0.004, bloom: 0, falloff: 25, kick: 0.05 },
];

export const GRENADE = { start: 2, carry: 4, perWave: 1, damage: 170, blast: 5.5, speed: 15, fuse: 1.5 };

// Robots go for a turret within `lure` metres if it's closer than the player.
export const TURRET = { max: 4, hp: 110, damage: 14, rate: 0.2, range: 17, radius: 0.5, eye: 1.35, lure: 15 };

// `hit` spheres are measured from the enemy's feet (or, for the drone, its centre).
export const ENEMIES = {
  runner: { hp: 45, speed: 5.3, radius: 0.55, damage: 12, score: 100, scrap: 60, reach: 2.3, cooldown: 0.9,
    hit: [{ y: 0.6, r: 0.6 }] },
  gunner: { hp: 85, speed: 2.9, radius: 0.55, damage: 9, score: 150, scrap: 90, range: 24, cooldown: 1.9, burst: 2, shot: 15,
    muzzle: 1.25, hit: [{ y: 0.5, r: 0.45 }, { y: 1.15, r: 0.5 }, { y: 1.8, r: 0.3, head: true }] },
  drone: { hp: 50, speed: 4, radius: 0.5, damage: 8, score: 175, scrap: 100, range: 18, cooldown: 1.6, burst: 1, shot: 17,
    fly: 2.8, muzzle: -0.15, hit: [{ y: 0, r: 0.6 }] },
  brute: { hp: 620, speed: 2.1, radius: 0.95, damage: 14, score: 1000, scrap: 600, range: 30, cooldown: 2.3, burst: 5, shot: 13,
    muzzle: 1.9, hit: [{ y: 0.9, r: 0.9 }, { y: 2, r: 1.05 }, { y: 3.05, r: 0.42, head: true }] },
};

export const HEADSHOT = 1.8;

/**
 * What each difficulty changes, as multipliers on the numbers in this file. Normal is all ones.
 * `error` is how far robots' shots go wide, `cooldown` the time between their attacks, and `scrap` covers
 * drops and wave bonuses. `endless` robots keep gaining health and damage after FULL_POWER.
 */
export const DIFFICULTIES = {
  easy: { name: 'Easy', about: 'Weaker, slower robots and a little more scrap', hp: 0.8, damage: 0.75, speed: 0.9, error: 1, cooldown: 1, scrap: 1.2 },
  normal: { name: 'Normal', about: 'Robots stop getting tougher at wave 16', hp: 1, damage: 1, speed: 1, error: 1, cooldown: 1, scrap: 1 },
  hard: { name: 'Hard', about: 'Tougher robots that keep getting stronger', hp: 1.25, damage: 1.15, speed: 1, error: 0.65, cooldown: 0.8, scrap: 1, endless: true },
};
export const isDifficulty = (id) => typeof id === 'string' && Object.hasOwn(DIFFICULTIES, id);

/** How many enemies can be up at once in wave `n`. */
export const maxAlive = (n) => Math.min(14, 8 + Math.floor(n / 3));

/** Enemies get tougher every wave until FULL_POWER, then stay there unless the difficulty is endless. */
export const FULL_POWER = 16;
export function enemyPower(n, difficulty = 'normal') {
  const d = DIFFICULTIES[difficulty];
  const full = Math.min(1, (n - 1) / (FULL_POWER - 1));
  const k = d.endless ? (n - 1) / (FULL_POWER - 1) : full;
  // Speed always stops at FULL_POWER, so robots can be outrun in any wave.
  return { hp: (1 + 1.6 * k) * d.hp, damage: (1 + 0.4 * k) * d.damage, speed: (1 + 0.2 * full) * d.speed };
}
/** Whether robots in wave `n` are as strong as they will ever be. */
export const atFullPower = (n, difficulty = 'normal') => n >= FULL_POWER && !DIFFICULTIES[difficulty].endless;

/** How far, in metres, a robot's shot can go wide of a target `dist` metres away. */
export const aimError = (dist, difficulty = 'normal') => dist * 0.045 * DIFFICULTIES[difficulty].error;

/** Seconds between a robot's attacks, before any randomness. */
export const attackCooldown = (def, difficulty = 'normal') => def.cooldown * DIFFICULTIES[difficulty].cooldown;

/** Which enemies arrive in wave `n` (1-based), in spawn order. Stops growing at wave 20. */
export function waveList(n) {
  const size = Math.min(n, 20);
  const count = {
    runner: 3 + Math.floor(size * 0.9),
    gunner: size < 2 ? 0 : 1 + Math.floor(size * 0.5),
    drone: size < 3 ? 0 : Math.floor(size * 0.45),
    brute: n % 5 ? 0 : Math.min(2, n / 5),
  };
  const list = [];
  while (Object.values(count).some(Boolean))
    for (const type in count)
      if (count[type]) {
        count[type]--;
        list.push(type);
      }
  return list;
}

/** Seconds to get ready before wave 1, and between waves. */
export const FIRST_BREAK = 20;
export const BREAK = 15;

export const waveBonus = (n, difficulty = 'normal') => Math.round(Math.min(500, 100 + n * 25) * DIFFICULTIES[difficulty].scrap);
export const HEADSHOT_SCRAP = 30;

/** Scrap for destroying a robot. Turrets earn half, so shooting robots yourself stays worthwhile. */
export const killScrap = (def, { head, byTurret }, difficulty = 'normal') =>
  Math.round((byTurret ? def.scrap / 2 : def.scrap + (head ? HEADSHOT_SCRAP : 0)) * DIFFICULTIES[difficulty].scrap);

/** Distance along a ray to a sphere, or Infinity. `d` must be unit length. */
export function raySphere(o, d, cx, cy, cz, r) {
  const x = cx - o.x;
  const y = cy - o.y;
  const z = cz - o.z;
  const along = x * d.x + y * d.y + z * d.z;
  if (along < 0) return Infinity;
  const miss = x * x + y * y + z * z - along * along;
  return miss > r * r ? Infinity : along - Math.sqrt(r * r - miss);
}

/** Nearest enemy a ray touches. `pad` > 1 grows the targets (that's the aim assist). */
export function pick(o, d, enemies, max, pad = 1) {
  let best = null;
  for (const e of enemies) {
    if (e.dead) continue;
    for (const s of e.def.hit) {
      const t = raySphere(o, d, e.pos.x, e.pos.y + s.y, e.pos.z, s.head ? s.r : s.r * pad);
      if (t < max && (!best || t < best.t)) best = { t, enemy: e, head: !!s.head };
    }
  }
  return best;
}

export const damageAt = (w, dist, head) =>
  w.damage * (head ? HEADSHOT : 1) * (dist < w.falloff ? 1 : Math.max(0.25, 1 - (dist - w.falloff) / w.falloff));

/** How far the view turns for the same drag or mouse movement. `zoom` goes from 0 (not aiming) to 1 (fully aimed). */
export function lookScale({ sensitivity = 1, aimSensitivity = 1 }, zoom, scoped) {
  const slowed = 1 - zoom * (scoped ? 0.65 : 0.45);
  return sensitivity * slowed * (1 + zoom * (aimSensitivity - 1));
}

/** Whether a finger landing at `x` takes the movement stick. Fingers anywhere else look around. */
export const inStickZone = (x, width, leftHanded) => (leftHanded ? width - x : x) < width * 0.45;

/** Shooting stats for one game. */
export const newTally = () => ({ shots: 0, hits: 0, headshots: 0 });

/** Counts one pull of the trigger, however many pellets it fires or robots it hits. Launchers don't count. */
export function countShot(tally, weapon, hit) {
  if (weapon.launch) return;
  tally.shots++;
  if (hit) tally.hits++;
}

/** Whole-number percentage of shots that hit, or null if none were fired. */
export const accuracy = ({ shots, hits }) => (shots ? Math.round((hits / shots) * 100) : null);

/**
 * The best score and best wave for each difficulty, from saved settings. Saves from before there were
 * difficulties have a single `best` and maybe `bestWave`, which count as Normal.
 */
export function readRecords(saved) {
  const most = (...values) => Math.max(0, ...values.filter(Number.isFinite));
  return Object.fromEntries(Object.keys(DIFFICULTIES).map((id) => {
    const r = saved.records?.[id];
    const old = id === 'normal' ? saved : {};
    return [id, { best: most(r?.best, old.best), bestWave: most(r?.bestWave, old.bestWave) }];
  }));
}

/** The records after a game. Only those for the difficulty it was played on can change. */
export const newRecords = (records, { difficulty, score, wave }) => ({
  ...records,
  [difficulty]: {
    best: Math.max(records[difficulty].best, score),
    bestWave: Math.max(records[difficulty].bestWave, wave),
  },
});

/** Ammo, fire rate and reloading for one gun. */
export class Gun {
  constructor(def) {
    this.def = def;
    this.ammo = def.mag;
    this.wait = 0;
    this.reloading = 0;
    this.bloom = 0;
  }
  /** Swap in upgraded numbers. A bigger magazine comes with the extra rounds. */
  tune(def) {
    this.ammo += Math.max(0, def.mag - this.def.mag);
    this.def = def;
  }
  update(dt) {
    this.wait = Math.max(0, this.wait - dt);
    this.bloom = Math.max(0, this.bloom - dt * 0.09);
    if (this.reloading > 0 && (this.reloading -= dt) <= 0) {
      this.reloading = 0;
      this.ammo = this.def.mag;
      return true; // just finished
    }
    return false;
  }
  fire() {
    if (this.wait > 0 || this.reloading || !this.ammo) return false;
    this.ammo--;
    this.wait = this.def.rate;
    this.bloom = Math.min(0.035, this.bloom + this.def.bloom);
    return true;
  }
  reload() {
    if (this.reloading || this.ammo === this.def.mag) return false;
    this.reloading = this.def.reload;
    return true;
  }
}
