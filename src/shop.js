// What scrap buys. Plain data and functions, so prices and limits can be tested.
import { GRENADE, PLAYER, TURRET, WEAPONS } from './rules.js';

export const GUN_LEVELS = 5;
const gunLevelCost = [300, 700, 1100, 1600, 2200];

export const PERKS = {
  armor: { name: 'Armor plating', detail: '+25 maximum health', costs: [500, 900, 1400, 2000] },
  hands: { name: 'Quick hands', detail: 'Reload 15% faster', costs: [500, 900, 1400] },
  legs: { name: 'Servo legs', detail: 'Move 6% faster', costs: [500, 900, 1400] },
  pouch: { name: 'Bigger grenades', detail: 'Carry 1 more, +35% damage', costs: [600, 1000, 1500] },
  tuning: { name: 'Turret tuning', detail: '+35% damage, +25% health', costs: [500, 800, 1200, 1700], shelf: 'Defenses' },
};
/** Enough to choose between one new gun and a few upgrades before wave 1. */
export const START_SCRAP = 900;
const turretCost = [600, 900, 1300, 1800];
const REPAIR = 250;
const GRENADE_COST = 150;

/** Everything the player owns. `guns` holds an upgrade level for each owned weapon. */
export const newLoadout = () => ({
  scrap: START_SCRAP,
  guns: Object.fromEntries(WEAPONS.filter((w) => !w.cost).map((w) => [w.id, 0])),
  perks: Object.fromEntries(Object.keys(PERKS).map((k) => [k, 0])),
  hp: PLAYER.hp,
  grenades: GRENADE.start,
  turrets: 0, // bought or picked up, waiting to be placed
  placed: 0,
});

export const maxHp = (l) => PLAYER.hp + 25 * l.perks.armor;
export const maxGrenades = (l) => GRENADE.carry + l.perks.pouch;
export const grenadeDamage = (l) => GRENADE.damage * (1 + 0.35 * l.perks.pouch);
export const moveSpeed = (l) => 1 + 0.06 * l.perks.legs;

export const turretStats = (l) => ({ hp: TURRET.hp * (1 + 0.25 * l.perks.tuning), damage: TURRET.damage * (1 + 0.35 * l.perks.tuning) });

/** A weapon's numbers with its upgrades applied. */
export function gunStats(w, l) {
  const level = l.guns[w.id] || 0;
  return {
    ...w,
    damage: w.damage * (1 + 0.3 * level),
    mag: Math.round(w.mag * (1 + 0.1 * level)),
    reload: w.reload * (1 - 0.15 * l.perks.hands),
  };
}

/** The shop's shelves for this loadout. `cost` is null once there is nothing left to buy. */
export function stock(l) {
  const perks = (shelf) => Object.entries(PERKS).filter(([, p]) => p.shelf === shelf).map(([k, p]) => ({
    id: `perk:${k}`, name: p.name, detail: p.detail, action: 'Upgrade', level: l.perks[k], max: p.costs.length, cost: p.costs[l.perks[k]] ?? null,
  }));
  const turrets = l.turrets + l.placed;
  return {
    Weapons: WEAPONS.map((w) => {
      const level = l.guns[w.id];
      const owned = level !== undefined;
      return {
        id: `gun:${w.id}`,
        name: w.name,
        detail: owned ? (level < GUN_LEVELS ? '+30% damage, bigger magazine' : 'Fully upgraded') : w.about,
        action: owned ? 'Upgrade' : 'Buy',
        level: owned ? level : null,
        max: GUN_LEVELS,
        cost: owned ? (gunLevelCost[level] ?? null) : w.cost,
      };
    }),
    Defenses: [
      { id: 'turret', name: 'Turret', detail: `Shoots robots by itself. You have ${turrets} of ${TURRET.max}`, action: 'Buy', level: null, cost: turrets < TURRET.max ? turretCost[turrets] : null },
      ...perks('Defenses'),
    ],
    Upgrades: perks(undefined),
    Supplies: [
      { id: 'repair', name: 'Repair', detail: `Health ${Math.ceil(l.hp)} of ${maxHp(l)}`, action: 'Refill', level: null, cost: l.hp < maxHp(l) ? REPAIR : null },
      { id: 'grenade', name: 'Grenade', detail: `Carrying ${l.grenades} of ${maxGrenades(l)}`, action: 'Buy', level: null, cost: l.grenades < maxGrenades(l) ? GRENADE_COST : null },
    ],
  };
}

/** Whether anything other than supplies is within reach. */
export const canUpgrade = (l) => {
  const { Weapons, Defenses, Upgrades } = stock(l);
  return [...Weapons, ...Defenses, ...Upgrades].some((i) => i.cost !== null && i.cost <= l.scrap);
};

/** Buys one item. Returns false, changing nothing, if it's sold out or too expensive. */
export function buy(l, id) {
  const item = Object.values(stock(l)).flat().find((i) => i.id === id);
  if (!item || item.cost === null || item.cost > l.scrap) return false;
  l.scrap -= item.cost;
  const [kind, key] = id.split(':');
  if (kind === 'gun') l.guns[key] = key in l.guns ? l.guns[key] + 1 : 0;
  else if (kind === 'perk') {
    l.perks[key]++;
    if (key === 'armor') l.hp += 25;
    if (key === 'pouch') l.grenades++;
  } else if (kind === 'repair') l.hp = maxHp(l);
  else if (kind === 'turret') l.turrets++;
  else l.grenades++;
  return true;
}
