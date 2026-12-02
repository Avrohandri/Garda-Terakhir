import * as THREE from 'three';
import { positiveMod } from '../logic/treadmill';
import { PALETTE } from './palette';

/** The sea pattern repeats every SEA_PERIOD meters in Z, so it can scroll seamlessly. */
const SEA_PERIOD = 40;
const SEA_CELL = 5; // must divide SEA_PERIOD so vertices land on vertices after wrapping
const SEA_WIDTH = 360;
const SEA_LENGTH = 440;
const SEA_Y = -14;

export class Environment {
  readonly sea: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    scene.background = createSkyTexture();
    scene.fog = new THREE.Fog(PALETTE.horizon, 95, 245);

    const hemi = new THREE.HemisphereLight(0xe4f3ff, 0x5b6a78, 1.5);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
    sun.position.set(-25, 40, 18);
    scene.add(sun);

    this.sea = createSea();
    scene.add(this.sea);
  }

  update(distance: number): void {
    this.sea.position.z = positiveMod(distance, SEA_PERIOD);
  }
}

function createSea(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(SEA_WIDTH, SEA_LENGTH, SEA_WIDTH / SEA_CELL, SEA_LENGTH / SEA_CELL);
  geo.rotateX(-Math.PI / 2);
  // Front edge sits behind the camera; the far edge disappears into fog.
  geo.translate(0, 0, 60 - SEA_LENGTH / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const k = (2 * Math.PI) / SEA_PERIOD;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Z frequencies are integer multiples of 2π / SEA_PERIOD, so the surface is periodic.
    const h =
      0.45 * Math.sin(2 * k * z + 0.37 * x) +
      0.3 * Math.sin(4 * k * z - 0.61 * x + 1.3) +
      0.25 * Math.sin(k * z + 0.23 * x + 2.1);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhongMaterial({
    color: PALETTE.sea,
    specular: PALETTE.seaSpecular,
    shininess: 45,
    flatShading: true,
  });
  const sea = new THREE.Mesh(geo, mat);
  sea.name = 'sea';
  sea.position.y = SEA_Y;
  return sea;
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
