/**
 * Shared colors. Readability rule (PRD section 1, pillar 4): road and zombies stay
 * muted so gate numbers, red/blue gates, squad and yellow bullets pop.
 * Setting: an elevated highway over a flooded village at golden hour.
 */
export const PALETTE = {
  skyTop: 0x7d6f9e,
  horizon: 0xf6cf9f,
  water: 0x5d8fae,
  waterSpecular: 0xffd9a0,
  asphalt: 0x8f8a88,
  roadLine: 0xf3ead6,
  concrete: 0xcbb99f,
  concreteDark: 0x9c8b78,
  lamp: 0x3d4a4c,
  lampGlow: 0xffe3a3,
  roofTile: 0xb5623a,
  roofTileOld: 0x8d5440,
  wall: 0xe3cfae,
  wood: 0x7a5236,
  woodLight: 0xb88a56,
  palmTrunk: 0x80644a,
  palmLeaf: 0x4f7d3c,
  bamboo: 0xc9b264,
  skin: 0xb87d52,
  gunMetal: 0x2a2d33,
  straw: 0xe6cf93,
  // Zombies stay muted grey/brown so the squad and yellow tracers pop (PRD 6).
  zombieSkin: 0x9aa48c,
  zombieShirt: 0x7b6e5f,
  zombiePants: 0x4b4a52,
  tracer: 0xffe04a,
  // Gates: red = harmful, blue = helpful (PRD 4.3).
  gateRed: 0xe8392e,
  gateRedDark: 0xa3221b,
  gateBlue: 0x2f86f0,
  gateBlueDark: 0x1d58b0,
  // Shootable things (PRD 4.4).
  drum: 0x2f7f78,
  drumBand: 0xf0e2bd,
  sack: 0xd8c08e,
  sackDark: 0xb79b69,
  sandbag: 0xa8946c,
  // Squad color per weapon tier.
  tierTeal: 0x0fb8b0,
  tierAmber: 0xf0a020,
  tierViolet: 0x8a4fd0,
  // Boss: Buto Rawa, the swamp ogre.
  ogreSkin: 0x5f7f52,
  ogreBelly: 0x93a878,
  ogreMoss: 0x35502f,
  ogreCloth: 0x6e4229,
  ogreHorn: 0xe9dcb8,
  ogreEye: 0xffb52e,
} as const;
