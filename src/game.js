// Game state and simulation: player, enemies, shooting and waves.
import * as THREE from 'three';
import { input } from './input.js';
import { play } from './audio.js';
import { Effects, Pool } from './effects.js';
import { makeEnemy } from './models.js';
import { SPAWNS, PLAYER_START, HALF_SIZE, canSee, flowField, groundUnder, heightAtPos, nextWaypoint, raycast, slide } from './map.js';
import { ENEMIES, Gun, MAX_ALIVE, PLAYER, WEAPONS, damageAt, pick, waveHealth, waveList } from './rules.js';

const rand = (a, b) => a + Math.random() * (b - a);
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();

export class Game {
  constructor(scene, camera, view, settings, ui) {
    Object.assign(this, { scene, camera, view, settings, ui });
    camera.rotation.order = 'YXZ';
    this.fx = new Effects(scene);
    this.shots = new Pool(scene, 48, () => new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff2e63' })));
    const cross = new THREE.MeshBasicMaterial({ color: '#7dffc4' });
    this.medkits = new Pool(scene, 8, () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.2), cross), new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), cross));
      return g;
    });
    this.enemies = [];
    this.reset();
  }

  reset() {
    for (const e of this.enemies) this.scene.remove(e.model.root, e.model.blob);
    this.enemies = [];
    this.shots.clear();
    this.medkits.clear();
    this.pos = new THREE.Vector3(PLAYER_START.x, 0, PLAYER_START.z);
    Object.assign(this, {
      vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, recoil: 0, hp: PLAYER.hp, grounded: true,
      score: 0, kills: 0, wave: 0, queue: [], spawnIn: 0, breakIn: 1.5, over: false,
      time: 0, bob: 0, zoom: 0, shake: 0, gun: 0, swap: 0, kickback: 0, fieldIn: 0, autoHold: 0,
    });
    this.guns = WEAPONS.map((d) => new Gun(d));
    this.field = flowField(this.pos.x, this.pos.z);
    this.placeCamera(0);
  }

  get eye() {
    return this.camera.position;
  }
  get weapon() {
    return this.guns[this.gun];
  }
  get remaining() {
    return this.queue.length + this.enemies.filter((e) => !e.dead).length;
  }

  update(dt) {
    this.time += dt;
    this.look();
    this.move(dt);
    this.placeCamera(dt);
    this.shoot(dt);
    this.runWaves(dt);
    if ((this.fieldIn -= dt) <= 0) {
      this.fieldIn = 0.25;
      this.field = flowField(this.pos.x, this.pos.z);
    }
    for (const e of this.enemies) this.updateEnemy(e, dt);
    this.enemies = this.enemies.filter((e) => !e.gone);
    this.updateShots(dt);
    this.updateMedkits(dt);
    this.fx.update(dt);
  }

  // ---------- player ----------

  forward(out) {
    return this.camera.getWorldDirection(out);
  }

  look() {
    // Slow the turn a little while the crosshair is over an enemy, so touch aiming "sticks".
    let k = this.settings.sensitivity * (1 - this.zoom * 0.45);
    if (input.touch && (input.lookX || input.lookY)) {
      const d = this.forward(v1);
      if (pick(this.eye, d, this.enemies, raycast(this.eye, d, 60), 2)) k *= 0.55;
    }
    this.yaw -= input.lookX * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - input.lookY * k, -1.45, 1.45);
    input.lookX = input.lookY = 0;
  }

  move(dt) {
    let { x, y } = input;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    const speed = (input.sprint && y < 0 ? PLAYER.sprint : PLAYER.walk) * (1 - this.zoom * 0.4);
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const ease = 1 - Math.exp(-(this.grounded ? 14 : 4) * dt);
    this.vx += ((x * c + y * s) * speed - this.vx) * ease;
    this.vz += ((y * c - x * s) * speed - this.vz) * ease;
    slide(this.pos, this.vx * dt, this.vz * dt, PLAYER.radius, this.pos.y);

    const floor = groundUnder(this.pos.x, this.pos.z, PLAYER.radius * 0.8, this.pos.y + 0.16);
    if (this.grounded && input.pressed.has('jump')) {
      this.vy = PLAYER.jump;
      this.grounded = false;
      play('jump');
    }
    this.vy -= PLAYER.gravity * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= floor && this.vy <= 0) {
      this.pos.y = floor;
      this.vy = 0;
      this.grounded = true;
    } else if (this.pos.y > floor + 0.05) this.grounded = false;
    this.bob += Math.hypot(this.vx, this.vz) * dt * (this.grounded ? 1.7 : 0.2);
  }

  placeCamera(dt) {
    this.recoil *= Math.exp(-9 * dt);
    this.shake *= Math.exp(-7 * dt);
    this.zoom += ((input.aim ? 1 : 0) - this.zoom) * (1 - Math.exp(-13 * dt));
    const moving = Math.min(1, Math.hypot(this.vx, this.vz) / 6);
    this.camera.position.set(this.pos.x, this.pos.y + PLAYER.eye + Math.sin(this.bob * 2) * 0.035 * moving, this.pos.z);
    this.camera.rotation.set(this.pitch + this.recoil, this.yaw, rand(-1, 1) * this.shake * 0.03);
    this.camera.updateMatrixWorld();

    // weapon sway, recoil, reload dip and swap
    const g = this.weapon;
    const r = g.reloading ? Math.sin(Math.PI * (1 - g.reloading / g.def.reload)) : 0;
    this.swap = Math.max(0, this.swap - dt * 4);
    this.kickback *= Math.exp(-16 * dt);
    const h = this.view.holder;
    const side = 1 - this.zoom;
    h.position.set(
      side * 0.2 + Math.cos(this.bob) * 0.008 * moving * side,
      -0.2 + this.zoom * 0.075 + Math.sin(this.bob * 2) * 0.007 * moving * side - r * 0.13 - this.swap * 0.35,
      -0.62 + this.kickback,
    );
    h.rotation.set(this.kickback * 0.9 - r * 0.7, side * 0.05, r * 0.5);
    this.view.meshes.forEach((m, i) => (m.visible = i === this.gun));
    this.view.flash.visible = this.flashFor > 0;
    this.flashFor -= dt;
  }

  shoot(dt) {
    for (const g of this.guns) if (g.update(dt) && g === this.weapon) play('ready');
    const press = input.pressed;
    if (press.has('swap')) this.selectGun(1 - this.gun);
    if (press.has('gun0')) this.selectGun(0);
    if (press.has('gun1')) this.selectGun(1);
    const g = this.weapon;
    if (press.has('reload') && g.reload()) play('reload');

    const dir = this.forward(v1);
    const pad = input.touch ? 1.3 : 1;
    const onTarget = pick(this.eye, dir, this.enemies, raycast(this.eye, dir, 80), pad);
    this.onTarget = !!onTarget;
    // A short delay keeps auto-fire from shooting at something the crosshair merely sweeps past.
    this.autoHold = onTarget && onTarget.t < g.def.falloff * 1.4 ? this.autoHold + dt : 0;
    const wants = input.fire || (this.settings.autoFire && this.autoHold > 0.09);
    if (!wants || this.swap > 0.3) return;
    if (!g.ammo) {
      if (g.reload()) play('reload');
      return;
    }
    if (!g.fire()) return;

    play('shot' + this.gun);
    this.flashFor = 0.045;
    this.view.flash.rotation.z = rand(0, 3);
    this.kickback = Math.min(0.14, this.kickback + g.def.kick * 3.2);
    this.recoil = Math.min(0.09, this.recoil + g.def.kick);
    const base = v1.clone();
    const right = v2.crossVectors(base, UP).normalize().clone();
    const up = v3.crossVectors(right, base).clone();
    const muzzle = this.eye.clone().addScaledVector(base, 0.9).addScaledVector(right, 0.2 * (1 - this.zoom)).addScaledVector(up, -0.16);
    const spread = (g.def.spread + g.bloom) * (1 - this.zoom * 0.6);
    let struck = null;
    for (let i = 0; i < g.def.pellets; i++) {
      const a = rand(0, Math.PI * 2);
      const m = Math.sqrt(Math.random()) * spread;
      const d = base.clone().addScaledVector(right, Math.cos(a) * m).addScaledVector(up, Math.sin(a) * m).normalize();
      const wall = raycast(this.eye, d, 90);
      const hit = pick(this.eye, d, this.enemies, wall, pad);
      const end = this.eye.clone().addScaledVector(d, hit ? hit.t : wall);
      this.fx.tracer(muzzle, end);
      if (hit) {
        this.fx.burst(end, hit.head ? '#ffe28a' : '#ff9d5c', 3, 4);
        const killed = this.hurtEnemy(hit.enemy, damageAt(g.def, hit.t, hit.head));
        struck = { head: hit.head || struck?.head, killed: killed || struck?.killed };
      } else if (wall < 89) this.fx.burst(end, '#e9c19a', g.def.pellets > 1 ? 2 : 4, 2.6, 0.06);
    }
    if (struck) {
      this.ui.hitmarker(struck);
      play(struck.killed ? 'kill' : struck.head ? 'head' : 'hit');
    }
  }

  selectGun(i) {
    if (i === this.gun) return;
    this.weapon.reloading = 0;
    this.gun = i;
    this.swap = 1;
    play('reload');
  }

  hurtPlayer(amount, from) {
    if (this.over) return;
    this.hp = Math.max(0, this.hp - amount);
    this.shake = 1;
    const dx = from.x - this.pos.x;
    const dz = from.z - this.pos.z;
    this.ui.damage(this.bearing(dx, dz));
    play('hurt');
    if (this.hp <= 0) {
      this.over = true;
      play('over');
      this.ui.gameOver();
    }
  }

  /** Clockwise angle from where the player faces to a world offset. */
  bearing(dx, dz) {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return Math.atan2(dx * c - dz * s, -dx * s - dz * c);
  }

  // ---------- waves ----------

  runWaves(dt) {
    if (this.breakIn > 0) {
      if ((this.breakIn -= dt) > 0) return;
      this.wave++;
      this.queue = waveList(this.wave);
      this.spawnIn = 0.4;
      this.ui.banner(`Wave ${this.wave}`, this.wave % 5 ? '' : 'Heavy unit incoming');
      play('wave');
      return;
    }
    const alive = this.enemies.filter((e) => !e.dead).length;
    if (this.queue.length) {
      if ((this.spawnIn -= dt) <= 0 && alive < MAX_ALIVE) {
        this.spawn(this.queue.shift());
        this.spawnIn = Math.max(0.35, 1.3 - this.wave * 0.07);
      }
    } else if (!alive) {
      this.breakIn = 4;
      this.score += this.wave * 100;
      this.hp = Math.min(PLAYER.hp, this.hp + 25);
      this.ui.banner('Wave cleared', `+${this.wave * 100} points, +25 health`);
      play('heal');
    }
  }

  spawn(type, at) {
    const away = SPAWNS.filter((s) => Math.hypot(s.x - this.pos.x, s.z - this.pos.z) > 16);
    const p = at || away[Math.floor(Math.random() * away.length)];
    const def = ENEMIES[type];
    const model = makeEnemy(type);
    const pos = new THREE.Vector3(p.x + rand(-0.6, 0.6), def.fly || 0, p.z + rand(-0.6, 0.6));
    model.root.position.copy(pos);
    model.blob.scale.setScalar(def.radius * 1.25);
    this.scene.add(model.root, model.blob);
    const e = { type, def, model, pos, hp: def.hp * waveHealth(this.wave), yaw: 0, age: 0, step: rand(0, 6), wait: rand(0.6, 1.6), burst: 0, burstIn: 0, flash: 0, dead: false, sees: false, seeIn: rand(0, 0.2), strafe: Math.random() < 0.5 ? 1 : -1, strafeIn: 1 };
    this.enemies.push(e);
    return e;
  }

  // ---------- enemies ----------

  updateEnemy(e, dt) {
    const { def, pos, model } = e;
    e.age += dt;
    if (e.flash > 0 && (e.flash -= dt) <= 0) model.flash(false);
    if (e.dead) {
      e.dying += dt;
      model.root.rotation.x = -Math.min(1.5, e.dying * 6);
      if (def.fly) pos.y = Math.max(0.2, pos.y - e.dying * 14 * dt);
      model.root.position.y = pos.y - Math.max(0, e.dying - 0.7) * 2;
      model.blob.visible = false;
      if (e.dying > 1.4) {
        this.scene.remove(model.root, model.blob);
        e.gone = true;
      }
      return;
    }

    const dx = this.pos.x - pos.x;
    const dz = this.pos.z - pos.z;
    const dist = Math.hypot(dx, dz) || 0.01;
    if ((e.seeIn -= dt) <= 0) {
      e.seeIn = 0.2;
      e.sees = canSee({ x: pos.x, y: pos.y + (def.muzzle ?? 0.6), z: pos.z }, this.eye);
    }
    if ((e.strafeIn -= dt) <= 0) {
      e.strafeIn = rand(1, 2.6);
      e.strafe = -e.strafe;
    }

    // Pick a direction: hold range and strafe if we have a shot, otherwise path to the player.
    let mx = 0;
    let mz = 0;
    let pace = 1;
    const comfy = def.range ? def.range * 0.45 : 0;
    if (def.range && e.sees && dist < def.range * 0.8) {
      const push = dist > comfy ? 0.5 : -0.7;
      mx = (dx / dist) * push - (dz / dist) * e.strafe;
      mz = (dz / dist) * push + (dx / dist) * e.strafe;
      pace = e.burst ? 0.15 : 0.65;
    } else if (def.reach && dist < def.reach * 0.75) pace = 0;
    else {
      const near = dist < 4.5 && e.sees;
      const w = near ? this.pos : nextWaypoint(this.field, pos.x, pos.z) || this.pos;
      mx = w.x - pos.x;
      mz = w.z - pos.z;
    }
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml;
    mz /= ml;
    for (const o of this.enemies) {
      if (o === e || o.dead || !o.def.fly !== !def.fly) continue;
      const ox = pos.x - o.pos.x;
      const oz = pos.z - o.pos.z;
      const gap = Math.hypot(ox, oz);
      const min = def.radius + o.def.radius + 0.25;
      if (gap < min && gap > 0.001) {
        mx += (ox / gap) * (1 - gap / min) * 2;
        mz += (oz / gap) * (1 - gap / min) * 2;
      }
    }
    const v = def.speed * pace * dt;
    slide(pos, mx * v, mz * v, def.radius, 0);

    const faceX = e.sees ? dx : mx;
    const faceZ = e.sees ? dz : mz;
    const turn = Math.atan2(faceX, faceZ) - e.yaw;
    e.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-9 * dt));
    if (def.fly) pos.y = def.fly + Math.sin(this.time * 2.4 + e.step) * 0.25;

    e.step += pace * def.speed * dt * (e.type === 'runner' ? 3.4 : e.type === 'brute' ? 1.7 : 2.8);
    model.animate(e.step, pace ? 0.65 : 0, dt);
    model.root.position.copy(pos);
    model.root.rotation.set(0, e.yaw, def.fly ? -e.strafe * 0.14 : 0);
    model.root.scale.setScalar(Math.min(1, e.age * 2.5));
    model.blob.position.set(pos.x, heightAtPos(pos.x, pos.z) + 0.03, pos.z);

    if (!this.over) this.attack(e, dist, dt);
  }

  attack(e, dist, dt) {
    const { def } = e;
    if (def.reach) {
      e.wait -= dt;
      if (e.wait <= 0 && dist < def.reach && this.pos.y < 2.2 && e.sees) {
        e.wait = def.cooldown;
        this.hurtPlayer(def.damage, e.pos);
      }
      return;
    }
    if (e.burst) {
      if ((e.burstIn -= dt) > 0) return;
      e.burst--;
      e.burstIn = 0.17;
      const s = this.shots.take();
      s.mesh.position.set(e.pos.x + Math.sin(e.yaw) * def.radius, e.pos.y + def.muzzle, e.pos.z + Math.cos(e.yaw) * def.radius);
      const err = dist * 0.045;
      s.vel.set(this.pos.x + rand(-err, err), this.pos.y + 1.15 + rand(-err, err) * 0.4, this.pos.z + rand(-err, err)).sub(s.mesh.position).setLength(def.shot);
      s.life = 5;
      s.damage = def.damage;
      play('zap');
      return;
    }
    if (e.sees && dist < def.range) {
      if ((e.wait -= dt) <= 0) {
        e.wait = def.cooldown * rand(0.8, 1.3);
        e.burst = def.burst;
        e.burstIn = 0.25;
      }
    }
  }

  hurtEnemy(e, damage) {
    if (e.dead) return false;
    e.hp -= damage;
    e.flash = 0.06;
    e.model.flash(true);
    if (e.hp > 0) return false;
    e.dead = true;
    e.dying = 0;
    this.kills++;
    this.score += e.def.score;
    const c = e.pos.clone().setY(e.pos.y + (e.def.fly ? 0 : e.def.hit[0].y));
    this.fx.burst(c, '#ff2e63', 10, 6, 0.12);
    this.fx.burst(c, '#57505f', 14, 5, 0.16);
    if (e.type === 'brute' || Math.random() < (this.hp < 40 ? 0.35 : 0.12)) {
      const m = this.medkits.take();
      m.mesh.position.set(e.pos.x, 0.8, e.pos.z);
      m.life = 18;
    }
    return true;
  }

  updateShots(dt) {
    this.shots.update((s) => {
      const p = s.mesh.position;
      p.addScaledVector(s.vel, dt);
      s.life -= dt;
      const ny = Math.max(this.pos.y + 0.3, Math.min(this.pos.y + 1.7, p.y));
      if (Math.hypot(p.x - this.pos.x, p.y - ny, p.z - this.pos.z) < 0.55) {
        this.hurtPlayer(s.damage, v1.copy(p).addScaledVector(s.vel, -1));
        return false;
      }
      if (p.y < heightAtPos(p.x, p.z) || p.y < 0) {
        this.fx.burst(p, '#ff2e63', 5, 3);
        return false;
      }
      return s.life > 0 && Math.abs(p.x) < HALF_SIZE && Math.abs(p.z) < HALF_SIZE;
    });
  }

  updateMedkits(dt) {
    this.medkits.update((m) => {
      m.life -= dt;
      m.mesh.rotation.y += dt * 2.5;
      m.mesh.visible = m.life > 4 || m.life % 0.4 > 0.15;
      if (this.hp < PLAYER.hp && this.hp > 0 && m.mesh.position.distanceTo(v1.copy(this.pos).setY(0.8)) < 1.5) {
        this.hp = Math.min(PLAYER.hp, this.hp + 30);
        play('heal');
        this.ui.note('+30 health');
        return false;
      }
      return m.life > 0;
    });
  }
}
