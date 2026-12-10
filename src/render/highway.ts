import * as THREE from 'three';
import { moduleFrontZ } from '../logic/treadmill';
import { WATER_Y } from './environment';
import { boxAt, merge, paint, strut } from './geometry';
import { GlowSprites } from './GlowSprites';
import { toonMaterial } from './toon';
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
/** Meters of road covered by one asphalt texture tile. */
const ASPHALT_TILE = 12;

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
  private readonly asphalt: THREE.CanvasTexture;
  /** Road surface material: darkened when the asphalt is wet. */
  readonly roadMaterial: THREE.MeshLambertMaterial;
  private readonly halos: GlowSprites[] = [];

  constructor(roadWidth: number) {
    this.root.name = 'highway';
    const half = roadWidth / 2;
    const material = toonMaterial({ vertexColors: true });

    const deck = new THREE.Mesh(createDeck(half), material);
    deck.receiveShadow = true;
    this.root.add(deck);

    // The asphalt is one static strip whose texture scrolls with the road.
    this.asphalt = createAsphaltTexture();
    this.asphalt.repeat.set(1, STATIC_LENGTH / ASPHALT_TILE);
    const road = new THREE.Mesh(
      boxAt(half * 2, 0.4, STATIC_LENGTH, 0, -0.2, STATIC_FRONT_Z - STATIC_LENGTH / 2),
      (this.roadMaterial = new THREE.MeshLambertMaterial({ map: this.asphalt })),
    );
    road.name = 'asphalt';
    road.receiveShadow = true;
    this.root.add(road);

    const lamps: THREE.Vector3[] = [];
    const spanGeo = createSpan(half, lamps);
    for (let i = 0; i < SPAN_COUNT; i++) {
      const span = new THREE.Mesh(spanGeo, material);
      // Warm halos around the lamp heads (they ride along with their span).
      const halo = new GlowSprites(lamps.length);
      halo.begin();
      for (const p of lamps) halo.add(p.x, p.y, p.z, 2.6, 0xffb866, 0.55);
      halo.end();
      span.add(halo.mesh);
      this.halos.push(halo);
      span.castShadow = true;
      span.receiveShadow = true;
      this.spans.push(span);
      this.root.add(span);
    }
    this.update(0);
  }

  /** Positions the span modules for the current scroll distance (meters). */
  /** Lamp glow strength (brighter in the rain gloom). */
  setLampGlow(strength: number): void {
    for (const h of this.halos) h.setOpacity(strength);
  }

  update(distance: number): void {
    this.asphalt.offset.y = (distance / ASPHALT_TILE) % 1;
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
    paint(boxAt(half * 2 + 1.4, 0.9, L, 0, -0.85, zc), PALETTE.concreteDark),
  ];
  for (const side of [-1, 1]) {
    parts.push(paint(boxAt(0.18, 0.02, L, side * (half - 0.35), 0.011, zc), PALETTE.roadLine));
    parts.push(paint(boxAt(PARAPET_WIDTH, PARAPET_HEIGHT + 0.4, L, side * wallX, PARAPET_HEIGHT / 2 - 0.2, zc), PALETTE.concrete));
  }
  return merge(parts);
}

function createSpan(half: number, lamps: THREE.Vector3[]): THREE.BufferGeometry {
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
      lamps.push(new THREE.Vector3(top.x - side * 0.3, 5.05, -z));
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

/** Worn asphalt: speckle noise, darker tyre tracks, a few cracks and patches (drawn once on a canvas). */
function createAsphaltTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base = new THREE.Color(PALETTE.asphalt);
    ctx.fillStyle = `#${base.getHexString()}`;
    ctx.fillRect(0, 0, W, H);
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 9000; i++) {
      const l = rnd() < 0.5 ? 0 : 255;
      ctx.fillStyle = `rgba(${l},${l},${l},${0.04 + rnd() * 0.06})`;
      ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    // Tyre tracks in each half of the road.
    ctx.fillStyle = 'rgba(40,36,38,0.06)';
    for (const x of [0.17, 0.33, 0.67, 0.83]) ctx.fillRect(x * W - 9, 0, 18, H);
    // Patches and cracks.
    ctx.fillStyle = 'rgba(60,56,58,0.07)';
    ctx.fillRect(W * 0.55, H * 0.2, 46, 70);
    ctx.fillRect(W * 0.12, H * 0.68, 38, 52);
    ctx.strokeStyle = 'rgba(45,40,40,0.18)';
    ctx.lineWidth = 1.5;
    for (let c = 0; c < 6; c++) {
      let x = rnd() * W;
      let y = rnd() * H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rnd() - 0.5) * 22;
        y += rnd() * 16;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}
