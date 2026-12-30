// Everything static: sky, ground, walls, crates, the relay tower, lights.
import * as THREE from 'three';
import { box, tube, merge, paint } from './geo.js';
import { gunShape } from './models.js';
import { CELL, CRATE_H, STORE, STORE_H, WALL_H, HALF_SIZE, N, ROWS, centerOf } from './map.js';

const HORIZON = '#f7b58a';

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const speckle = (g, s, n, dark, light) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? dark : light;
    const r = 1 + Math.random() * 3;
    g.fillRect(Math.random() * s, Math.random() * s, r, r);
  }
};

const groundTex = () =>
  canvasTexture(512, (g, s) => {
    g.fillStyle = '#c98f66';
    g.fillRect(0, 0, s, s);
    speckle(g, s, 2600, 'rgba(90,45,25,.16)', 'rgba(255,225,185,.16)');
    // sunken concrete slabs with sand blown over the joints
    g.strokeStyle = 'rgba(95,50,32,.5)';
    g.lineWidth = 5;
    g.strokeRect(0, 0, s, s);
    g.beginPath();
    g.moveTo(s / 2, 0);
    g.lineTo(s / 2, s);
    g.moveTo(0, s / 2);
    g.lineTo(s / 2, s / 2);
    g.stroke();
    for (let i = 0; i < 14; i++) {
      const x = Math.random() * s;
      const y = Math.random() * s;
      const r = 40 + Math.random() * 70;
      const f = g.createRadialGradient(x, y, 0, x, y, r);
      f.addColorStop(0, 'rgba(226,170,120,.5)');
      f.addColorStop(1, 'rgba(226,170,120,0)');
      g.fillStyle = f;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });

const wallTex = () =>
  canvasTexture(256, (g, s) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    // corrugated ribs, a painted band and rust runs; the wall's own colour multiplies this
    for (let x = 0; x < s; x += 32) {
      g.fillStyle = 'rgba(0,0,0,.13)';
      g.fillRect(x, 0, 7, s);
      g.fillStyle = 'rgba(0,0,0,.07)';
      g.fillRect(x + 7, 0, 8, s);
    }
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.fillRect(0, 0, s, 8);
    g.fillRect(0, s - 26, s, 26);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(70,25,10,${0.08 + Math.random() * 0.16})`;
      g.fillRect(Math.random() * s, Math.random() * s * 0.5, 2 + Math.random() * 5, 30 + Math.random() * 110);
    }
    speckle(g, s, 500, 'rgba(0,0,0,.12)', 'rgba(0,0,0,.05)');
  });

const crateTex = () =>
  canvasTexture(256, (g, s) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, s, s);
    g.fillStyle = 'rgba(0,0,0,.35)';
    for (const [x, y, w, h] of [[0, 0, s, 14], [0, s - 14, s, 14], [0, 0, 14, s], [s - 14, 0, 14, s], [s / 2 - 5, 0, 10, s]]) g.fillRect(x, y, w, h);
    speckle(g, s, 700, 'rgba(0,0,0,.14)', 'rgba(0,0,0,.05)');
  });

function sky() {
  const geo = new THREE.SphereGeometry(300, 24, 16);
  const stops = [[-1, '#c9805c'], [0, HORIZON], [0.12, '#f29a7c'], [0.38, '#7e9a9c'], [1, '#1f5f73']];
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const a = new THREE.Color();
  const b = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) / 300;
    const k = Math.max(1, stops.findIndex(([s]) => s >= h - 1e-6));
    const [h0, c0] = stops[k - 1];
    const [h1, c1] = stops[k];
    a.set(c0).lerp(b.set(c1), Math.min(1, (h - h0) / (h1 - h0))).toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -2;
  return m;
}

/** The stand where upgrades are bought: an open counter with guns on the back wall. */
function workshop(scene) {
  const { x, z } = STORE;
  const teal = '#3f8f8a';
  const cream = '#f4e6cc';
  const parts = [
    box([6, 0.12, 3], '#5a3730', [x, 0.06, z - 1.5]),
    box([5.8, STORE_H, 0.15], '#e0b48c', [x, STORE_H / 2, z - 2.9]),
    box([0.2, STORE_H, 2.9], teal, [x - 2.9, STORE_H / 2, z - 1.5]),
    box([0.2, STORE_H, 2.9], teal, [x + 2.9, STORE_H / 2, z - 1.5]),
    box([6, 0.2, 3], teal, [x, STORE_H, z - 1.5]),
    box([5.6, 1, 0.55], '#8c4a36', [x, 0.5, z - 0.3]),
    box([5.9, 0.1, 0.8], cream, [x, 1.04, z - 0.32]),
    // on the counter
    box([0.7, 0.35, 0.45], '#e8a13a', [x - 2.1, 1.27, z - 0.35]),
    box([0.35, 0.5, 0.35], '#d63a5c', [x + 2.2, 1.34, z - 0.35]),
  ];
  // striped awning
  for (let i = 0; i < 10; i++) parts.push(box([0.6, 0.07, 1.15], i % 2 ? cream : '#e0603a', [0, 0, 0], [0.32, 0, 0]).translate(x - 2.7 + i * 0.6, 2.62, z + 0.35));
  // the guns for sale
  [[2, -1.5, 2.15], [3, 1.5, 2.15], [4, 0, 1.6]].forEach(([i, dx, y]) =>
    parts.push(gunShape(i).scale(1.7, 1.7, 1.7).rotateY(Math.PI / 2).translate(x + dx, y, z - 2.7)));

  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 200;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const paintSign = () => {
    const g = c.getContext('2d');
    g.fillStyle = '#ffd166';
    g.fillRect(0, 0, 1024, 200);
    g.fillStyle = '#2a1512';
    g.font = "800 170px 'Saira Condensed', sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Workshop', 512, 108);
    tex.needsUpdate = true;
  };
  paintSign();
  document.fonts?.load("800 170px 'Saira Condensed'").then(paintSign, () => {});
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.9), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(x, STORE_H + 0.62, z + 0.03);
  scene.add(sign);
  parts.push(box([4.8, 1.1, 0.1], '#5a3730', [x, STORE_H + 0.62, z - 0.03]));
  return parts;
}

export function buildWorld(scene) {
  scene.fog = new THREE.Fog(HORIZON, 35, 150);
  scene.add(sky());

  const sunDir = new THREE.Vector3(-0.62, 0.5, -0.6).normalize();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(13, 40),
    new THREE.MeshBasicMaterial({ color: '#fff0cf', fog: false, depthWrite: false }),
  );
  disc.position.set(-0.68, 0.2, -0.7).normalize().multiplyScalar(270);
  disc.lookAt(0, 0, 0);
  disc.renderOrder = -1;
  scene.add(disc);

  // distant mesas
  const mesas = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.sin(i * 7) * 0.15;
    const r = 105 + ((i * 37) % 40);
    const h = 14 + ((i * 53) % 24);
    const w = 11 + ((i * 29) % 15);
    mesas.push(tube(w * 0.72, w, h, '#a4553f', [Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r], [0, i, 0], 7));
    mesas.push(tube(w * 0.45, w * 0.6, h * 0.35, '#b9654a', [Math.cos(a) * r, h * 1.12 - 2, Math.sin(a) * r], [0, i * 2, 0], 6));
  }
  scene.add(new THREE.Mesh(merge(mesas), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  const far = new THREE.Mesh(new THREE.CircleGeometry(260, 32), new THREE.MeshLambertMaterial({ color: '#cf9468' }));
  far.rotation.x = -Math.PI / 2;
  far.position.y = -0.08;
  scene.add(far);

  const tex = groundTex();
  tex.repeat.set(N / 3, N / 3);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF_SIZE * 2, HALF_SIZE * 2), new THREE.MeshLambertMaterial({ map: tex }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const walls = [];
  const trim = [];
  const crates = [];
  ROWS.forEach((row, cz) =>
    [...row].forEach((ch, cx) => {
      const x = centerOf(cx);
      const z = centerOf(cz);
      const edge = !cx || !cz || cx === N - 1 || cz === N - 1;
      if (ch === '#') {
        const color = edge ? '#e2cdb0' : cz > 8 && cz < 15 ? '#e0603a' : '#4f9a94';
        walls.push(box([CELL, WALL_H, CELL], color, [x, WALL_H / 2, z]));
        trim.push(box([CELL + 0.16, 0.26, CELL + 0.16], '#5a3730', [x, WALL_H + 0.1, z]));
        if (edge && (cx + cz) % 4 === 0) {
          trim.push(tube(0.09, 0.12, 2.6, '#5a3730', [x, WALL_H + 1.4, z]));
          trim.push(box([0.6, 0.3, 0.6], '#fff3d0', [x, WALL_H + 2.7, z]));
        }
      } else if (ch === 'c') {
        crates.push(box([CELL - 0.06, CRATE_H, CELL - 0.06], (cx + cz) % 2 ? '#e8a13a' : '#4f9a94', [x, CRATE_H / 2, z]));
      }
    }),
  );

  // relay tower rising from the central block
  const y0 = WALL_H;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
    trim.push(tube(0.12, 0.16, 13, '#8c3b28', [sx * 0.95, y0 + 6.4, sz * 0.95], [-sz * 0.075, 0, sx * 0.075]));
  for (let i = 0; i < 5; i++) {
    const w = 2.7 - i * 0.36;
    trim.push(box([w, 0.12, w], '#8c3b28', [0, y0 + 1.6 + i * 2.5, 0]));
  }
  const dish = new THREE.SphereGeometry(2.3, 16, 6, 0, Math.PI * 2, 0, 1);
  dish.rotateX(-2);
  dish.translate(0, y0 + 11.6, 2.4);
  const dishMesh = new THREE.Mesh(paint(dish, '#f0e2c8'), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));

  const add = (list, map) => {
    const m = new THREE.Mesh(merge(list), new THREE.MeshLambertMaterial({ vertexColors: true, map }));
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  };
  add(walls, wallTex());
  add(trim, null);
  add(crates, crateTex());
  add(workshop(scene), null);
  scene.add(dishMesh);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff2e63', fog: false }));
  beacon.position.y = y0 + 13.4;
  scene.add(beacon);

  scene.add(new THREE.HemisphereLight('#bfe0e6', '#c0764c', 2.2));
  const sun = new THREE.DirectionalLight('#ffdcae', 2.9);
  sun.position.copy(sunDir).multiplyScalar(80);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = cam.bottom = -54;
  cam.right = cam.top = 54;
  cam.far = 180;
  sun.shadow.normalBias = 0.08;
  scene.add(sun);

  return { update: (t) => beacon.scale.setScalar(Math.sin(t * 3) > 0.4 ? 1.35 : 0.7) };
}
