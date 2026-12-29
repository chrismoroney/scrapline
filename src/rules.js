// Balance numbers and combat rules. Tweak the game's feel here.
export const PLAYER = { hp: 100, radius: 0.45, eye: 1.62, walk: 6, sprint: 8.2, jump: 7.4, gravity: 21 };

export const WEAPONS = [
  { name: 'Rifle', mag: 30, rate: 0.1, reload: 1.5, damage: 17, pellets: 1, spread: 0.012, bloom: 0.006, falloff: 60, kick: 0.009, auto: true },
  { name: 'Scattergun', mag: 6, rate: 0.75, reload: 1.9, damage: 14, pellets: 9, spread: 0.06, bloom: 0, falloff: 13, kick: 0.045, auto: true },
];

// `hit` spheres are measured from the enemy's feet (or, for the drone, its centre).
export const ENEMIES = {
  runner: { hp: 45, speed: 5.3, radius: 0.55, damage: 12, score: 100, reach: 2.3, cooldown: 0.9,
    hit: [{ y: 0.6, r: 0.6 }] },
  gunner: { hp: 85, speed: 2.9, radius: 0.55, damage: 9, score: 150, range: 24, cooldown: 1.9, burst: 2, shot: 15,
    muzzle: 1.25, hit: [{ y: 0.5, r: 0.45 }, { y: 1.15, r: 0.5 }, { y: 1.8, r: 0.3, head: true }] },
  drone: { hp: 50, speed: 4, radius: 0.5, damage: 8, score: 175, range: 18, cooldown: 1.6, burst: 1, shot: 17,
    fly: 2.8, muzzle: -0.15, hit: [{ y: 0, r: 0.6 }] },
  brute: { hp: 620, speed: 2.1, radius: 0.95, damage: 14, score: 1000, range: 30, cooldown: 2.3, burst: 5, shot: 13,
    muzzle: 1.9, hit: [{ y: 0.9, r: 0.9 }, { y: 2, r: 1.05 }, { y: 3.05, r: 0.42, head: true }] },
};

export const HEADSHOT = 1.8;
export const MAX_ALIVE = 10;

/** Which enemies arrive in wave `n` (1-based), in spawn order. */
export function waveList(n) {
  const count = {
    runner: 3 + Math.floor(n * 1.3),
    gunner: n < 2 ? 0 : 1 + Math.floor(n * 0.7),
    drone: n < 3 ? 0 : Math.floor(n * 0.6),
    brute: n % 5 ? 0 : n / 5,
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

export const waveHealth = (n) => 1 + 0.06 * (n - 1);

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

/** Ammo, fire rate and reloading for one gun. */
export class Gun {
  constructor(def) {
    this.def = def;
    this.ammo = def.mag;
    this.wait = 0;
    this.reloading = 0;
    this.bloom = 0;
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
