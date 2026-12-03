import * as THREE from 'three';
import { positiveMod } from '../logic/treadmill';
import { PALETTE } from './palette';

/** The water pattern repeats every WATER_PERIOD meters in Z, so it can scroll seamlessly. */
const WATER_PERIOD = 40;
const WATER_CELL = 5; // must divide WATER_PERIOD so vertices land on vertices after wrapping
const WATER_WIDTH = 360;
const WATER_LENGTH = 440;
export const WATER_Y = -7;

export class Environment {
  readonly water: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    scene.background = createSkyTexture();
    scene.fog = new THREE.Fog(PALETTE.horizon, 80, 230);

    const hemi = new THREE.HemisphereLight(0xffead2, 0x6d6a80, 1.6);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffd9a3, 2.4);
    sun.position.set(-30, 34, 16);
    scene.add(sun);

    this.water = createWater();
    scene.add(this.water);
  }

  update(distance: number): void {
    this.water.position.z = positiveMod(distance, WATER_PERIOD);
  }
}

function createWater(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(WATER_WIDTH, WATER_LENGTH, WATER_WIDTH / WATER_CELL, WATER_LENGTH / WATER_CELL);
  geo.rotateX(-Math.PI / 2);
  // Front edge sits behind the camera; the far edge disappears into fog.
  geo.translate(0, 0, 60 - WATER_LENGTH / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const k = (2 * Math.PI) / WATER_PERIOD;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Z frequencies are integer multiples of 2π / WATER_PERIOD, so the surface is periodic.
    const h =
      0.22 * Math.sin(2 * k * z + 0.37 * x) +
      0.16 * Math.sin(4 * k * z - 0.61 * x + 1.3) +
      0.12 * Math.sin(k * z + 0.23 * x + 2.1);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhongMaterial({
    color: PALETTE.water,
    specular: PALETTE.waterSpecular,
    shininess: 30,
    flatShading: true,
  });
  const water = new THREE.Mesh(geo, mat);
  water.name = 'water';
  water.position.y = WATER_Y;
  return water;
}

function createSkyTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, hex(PALETTE.skyTop));
    grad.addColorStop(1, hex(PALETTE.horizon));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
