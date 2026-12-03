import * as THREE from 'three';
import { moduleFrontZ } from '../logic/treadmill';
import { WATER_Y } from './environment';
import { boxAt, merge, paint, strut } from './geometry';
import { PALETTE } from './palette';

/**
 * Low-poly concrete highway on pillars above a flooded village.
 *
 * Parts that look the same along Z (road, parapets) are one long static mesh.
 * Everything that repeats (lane dashes, parapet joints, lamps, pillars, houses,
 * palms) lives in span modules that scroll on a treadmill, which is what makes
 * the road read as moving. All spans share one vertex-colored geometry.
 */
const SPAN_LENGTH = 120;
const SPAN_COUNT = 4;
/** Nearest Z that must always be covered (camera sees the deck from z ≈ +3). */
const NEAR_Z = 15;

const DASH_SPACING = 8;
const DASH_LENGTH = 3.5;
const JOINT_SPACING = 6;
const LAMP_SPACING = 30;
const PILLAR_SPACING = 40;

const STATIC_FRONT_Z = 40;
const STATIC_LENGTH = 520;
const PARAPET_HEIGHT = 0.75;
const PARAPET_WIDTH = 0.45;

/** Half-drowned houses per span: [x, z, size, turn]. Both sides, clear of the deck. */
const HOUSES = [
  [-15, -10, 1, 0.2], [17, -22, 1.2, -0.3], [-25, -34, 1.3, 0.5], [13.5, -47, 0.9, 0.1],
  [-14, -60, 1.1, -0.15], [27, -66, 1.4, 0.4], [16, -84, 1, -0.2], [-19, -90, 1.2, 0.3],
  [-34, -70, 1.5, 0], [36, -30, 1.5, 0.2], [-13.5, -112, 0.9, 0], [22, -108, 1.1, 0.6],
] as const;
/** Palms per span: [x, z, height]. */
const PALMS = [
  [-9.5, -20, 8], [10.5, -33, 9], [-11, -44, 10], [10, -70, 8.5], [-10, -78, 9],
  [11.5, -97, 10], [-18, -103, 11], [19, -8, 10], [-22, -14, 11], [24, -50, 11],
] as const;

export class Highway {
  readonly root = new THREE.Group();
  private readonly spans: THREE.Mesh[] = [];

  constructor(roadWidth: number) {
    this.root.name = 'highway';
    const half = roadWidth / 2;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

    this.root.add(new THREE.Mesh(createDeck(half), material));
    const spanGeo = createSpan(half);
    for (let i = 0; i < SPAN_COUNT; i++) {
      const span = new THREE.Mesh(spanGeo, material);
      this.spans.push(span);
      this.root.add(span);
    }
    this.update(0);
  }

  /** Positions the span modules for the current scroll distance (meters). */
  update(distance: number): void {
    for (let i = 0; i < this.spans.length; i++) {
      const span = this.spans[i];
      if (span) span.position.z = moduleFrontZ(i, SPAN_COUNT, SPAN_LENGTH, distance, NEAR_Z);
    }
  }
}

function createDeck(half: number): THREE.BufferGeometry {
  const L = STATIC_LENGTH;
  const zc = STATIC_FRONT_Z - L / 2;
  const wallX = half + PARAPET_WIDTH / 2;
  const parts = [
    paint(boxAt(half * 2, 0.4, L, 0, -0.2, zc), PALETTE.asphalt), // top face at y = 0
    paint(boxAt(half * 2 + 1.4, 0.9, L, 0, -0.85, zc), PALETTE.concreteDark),
  ];
  for (const side of [-1, 1]) {
    parts.push(paint(boxAt(0.18, 0.02, L, side * (half - 0.35), 0.011, zc), PALETTE.roadLine));
    parts.push(paint(boxAt(PARAPET_WIDTH, PARAPET_HEIGHT + 0.4, L, side * wallX, PARAPET_HEIGHT / 2 - 0.2, zc), PALETTE.concrete));
  }
  return merge(parts);
}

function createSpan(half: number): THREE.BufferGeometry {
  const L = SPAN_LENGTH;
  const wallX = half + PARAPET_WIDTH / 2;
  const parts: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, hex: number): void => {
    parts.push(paint(geo, hex));
  };

  // Center dashed line (the gate-pair split sits on it).
  for (let z = 0; z < L; z += DASH_SPACING) {
    add(boxAt(0.2, 0.02, DASH_LENGTH, 0, 0.012, -z - DASH_LENGTH / 2), PALETTE.roadLine);
  }
  for (const side of [-1, 1]) {
    for (let z = JOINT_SPACING / 2; z < L; z += JOINT_SPACING) {
      add(boxAt(PARAPET_WIDTH + 0.12, PARAPET_HEIGHT + 0.14, 0.35, side * wallX, PARAPET_HEIGHT / 2 + 0.07, -z), PALETTE.concreteDark);
    }
    // Lamps lean outward, so they never hang over the road.
    for (let z = side < 0 ? 12 : 12 + LAMP_SPACING / 2; z < L; z += LAMP_SPACING) {
      const base = new THREE.Vector3(side * (wallX + 0.3), 0, -z);
      const top = new THREE.Vector3(side * (wallX + 0.9), 5.2, -z);
      add(strut(base, top, 0.08), PALETTE.lamp);
      add(boxAt(0.7, 0.14, 0.3, top.x - side * 0.25, 5.25, -z), PALETTE.lamp);
      add(boxAt(0.5, 0.08, 0.24, top.x - side * 0.3, 5.15, -z), PALETTE.lampGlow);
    }
  }
  for (let z = PILLAR_SPACING / 2; z < L; z += PILLAR_SPACING) {
    add(boxAt(half * 1.6, -WATER_Y + 1, 1.8, 0, WATER_Y / 2 - 1.5, -z), PALETTE.concreteDark);
  }
  HOUSES.forEach(([x, z, size, turn], i) => {
    for (const g of createHouse(size, i % 3 === 0 ? PALETTE.roofTileOld : PALETTE.roofTile)) {
      g.rotateY(turn);
      g.translate(x, WATER_Y, z);
      parts.push(g);
    }
  });
  for (const [x, z, height] of PALMS) {
    for (const g of createPalm(height)) {
      g.translate(x, WATER_Y, z);
      parts.push(g);
    }
  }
  return merge(parts);
}

/** Joglo-style house: low wide eaves with a steep roof in the middle, standing in water. */
function createHouse(size: number, roof: number): THREE.BufferGeometry[] {
  const pyramid = (top: number, bottom: number, h: number, y: number, hex: number): THREE.BufferGeometry => {
    const g = new THREE.CylinderGeometry(top, bottom, h, 4, 1);
    g.rotateY(Math.PI / 4);
    g.scale(1.25, 1, 1);
    g.translate(0, y, 0);
    return paint(g, hex);
  };
  const parts = [
    paint(boxAt(4.6, 3, 3.8, 0, 0, 0), PALETTE.wall),
    pyramid(1.9, 4.2, 1, 2, roof),
    pyramid(0.7, 1.9, 1.6, 3.3, roof),
    paint(boxAt(1.9, 0.25, 0.3, 0, 4.15, 0), PALETTE.wood),
  ];
  for (const g of parts) g.scale(size, size, size);
  return parts;
}

function createPalm(height: number): THREE.BufferGeometry[] {
  const lean = height * 0.08;
  const parts = [
    paint(strut(new THREE.Vector3(0, -1, 0), new THREE.Vector3(lean, height, 0), 0.2, 5), PALETTE.palmTrunk),
  ];
  for (let k = 0; k < 7; k++) {
    const leaf = new THREE.ConeGeometry(0.42, 3, 4, 1);
    leaf.scale(1, 1, 0.3);
    leaf.translate(0, 1.4, 0);
    leaf.rotateX(1.85);
    leaf.rotateY((k / 7) * Math.PI * 2);
    leaf.translate(lean, height + 0.1, 0);
    parts.push(paint(leaf, PALETTE.palmLeaf));
  }
  return parts;
}
