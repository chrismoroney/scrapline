// Small helpers for building low-poly models from coloured primitives.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function paint(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

function place(geo, color, [x, y, z], [rx, ry, rz] = [0, 0, 0]) {
  geo.rotateX(rx);
  geo.rotateY(ry);
  geo.rotateZ(rz);
  geo.translate(x, y, z);
  return paint(geo, color);
}
export const box = (size, color, pos, rot) => place(new THREE.BoxGeometry(...size), color, pos, rot);
export const tube = (r1, r2, h, color, pos, rot, sides = 10) =>
  place(new THREE.CylinderGeometry(r1, r2, h, sides), color, pos, rot);
export const merge = (list) => mergeGeometries(list);
