// Default settings, and saving a run between waves so it can be continued later. No browser needed, so it can be unit tested.
import { CRATE_H, HALF_SIZE, groundUnder, turretFits } from './map.js';
import { PLAYER, TURRET, WEAPONS, isDifficulty, readRecords } from './rules.js';
import { GUN_LEVELS, PERKS, gunStats, maxGrenades, maxHp, newLoadout, turretStats } from './shop.js';

/** Separate from the settings and best scores, which are under 'scrapline'. */
export const RUN_KEY = 'scrapline-run';
/** Raise this when older runs can no longer be read. Runs from other versions are ignored. */
export const RUN_VERSION = 1;

/** The settings to start with: anything saved earlier wins, and settings added since then get their default. */
export function withDefaults(saved, isTouch) {
  const { best, bestWave, ...rest } = saved; // where records were kept before there were difficulties
  return {
    sensitivity: 1, aimSensitivity: 1, autoFire: isTouch, leftHanded: false, sound: true, ...rest,
    difficulty: isDifficulty(saved.difficulty) ? saved.difficulty : 'normal',
    records: readRecords(saved),
  };
}

/** Plain data for everything that carries over to the next wave. */
export function packRun(game) {
  const { difficulty, score, kills, wave, tally, loadout: l } = game;
  return {
    version: RUN_VERSION,
    difficulty, score, kills, wave,
    tally: { ...tally },
    scrap: l.scrap,
    hp: l.hp,
    grenades: l.grenades,
    perks: { ...l.perks },
    guns: Object.fromEntries(WEAPONS.flatMap((w, i) => (w.id in l.guns ? [[w.id, { level: l.guns[w.id], ammo: game.guns[i].ammo }]] : []))),
    gun: WEAPONS[game.gun].id,
    turrets: game.turrets.map((t) => ({ x: t.pos.x, z: t.pos.z, yaw: t.yaw, hp: t.hp })),
    carried: l.turrets, // bought or picked up, not placed
    lifted: [...game.lifted], // health of the picked-up ones
    x: game.pos.x,
    z: game.pos.z,
    yaw: game.yaw,
  };
}

const must = (ok) => {
  if (!ok) throw new Error('damaged run');
};
const num = (v, min = -Infinity, max = Infinity) => {
  must(Number.isFinite(v) && v >= min && v <= max);
  return v;
};
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  must(Number.isInteger(v));
  return num(v, min, max);
};
const health = (v, max) => {
  must(v > 0);
  return num(v, 0, max);
};
const list = (v, max) => {
  must(Array.isArray(v) && v.length <= max);
  return v;
};

/** Checks saved data and returns what `Game.restore` needs, or null if any of it can't be right. */
export function unpackRun(d) {
  try {
    must(d.version === RUN_VERSION);
    const { difficulty = 'normal' } = d; // runs saved before there was a choice don't have one
    must(isDifficulty(difficulty));
    const shots = int(d.tally.shots);
    const tally = { shots, hits: int(d.tally.hits, 0, shots), headshots: int(d.tally.headshots) };

    const loadout = newLoadout();
    for (const k in PERKS) loadout.perks[k] = int(d.perks[k], 0, PERKS[k].costs.length);
    const ammo = {};
    for (const w of WEAPONS) {
      if (!Object.hasOwn(d.guns, w.id)) {
        must(w.cost); // the free guns are always owned
        continue;
      }
      loadout.guns[w.id] = int(d.guns[w.id].level, 0, GUN_LEVELS);
      ammo[w.id] = int(d.guns[w.id].ammo, 0, gunStats(w, loadout).mag);
    }
    const gun = WEAPONS.findIndex((w) => w.id === d.gun);
    must(gun >= 0 && d.gun in loadout.guns);

    const turretHp = turretStats(loadout).hp;
    const turrets = [];
    for (const t of list(d.turrets, TURRET.max)) {
      must(turretFits(num(t.x), num(t.z), turrets));
      turrets.push({ x: t.x, z: t.z, yaw: num(t.yaw), hp: health(t.hp, turretHp) });
    }
    Object.assign(loadout, {
      scrap: num(d.scrap, 0),
      hp: health(d.hp, maxHp(loadout)),
      grenades: int(d.grenades, 0, maxGrenades(loadout)),
      turrets: int(d.carried, 0, TURRET.max - turrets.length),
      placed: turrets.length,
    });
    const lifted = list(d.lifted, loadout.turrets).map((hp) => health(hp, turretHp));

    const x = num(d.x, -HALF_SIZE, HALF_SIZE);
    const z = num(d.z, -HALF_SIZE, HALF_SIZE);
    const y = groundUnder(x, z, PLAYER.radius * 0.8);
    must(y <= CRATE_H); // not inside a wall

    return { difficulty, score: int(d.score), kills: int(d.kills), wave: int(d.wave, 1), tally, loadout, ammo, gun, turrets, lifted, x, y, z, yaw: num(d.yaw) };
  } catch {
    return null;
  }
}

/** The saved run in browser storage. `storage` is a function because just reading `localStorage` can throw. */
export const runStore = (storage) => ({
  save(game) {
    try {
      storage().setItem(RUN_KEY, JSON.stringify(packRun(game)));
    } catch {
      /* private mode or full: play on without saving */
    }
  },
  load() {
    try {
      return unpackRun(JSON.parse(storage().getItem(RUN_KEY)));
    } catch {
      return null;
    }
  },
  clear() {
    try {
      storage().removeItem(RUN_KEY);
    } catch {
      /* nothing could have been saved either */
    }
  },
});
