/**
 * Shared colors. Readability rule (PRD section 1, pillar 4): road and zombies stay
 * muted so gate numbers, red/blue gates, squad and yellow bullets pop.
 */
export const PALETTE = {
  skyTop: 0x6fb3e6,
  horizon: 0xcfe6f3,
  sea: 0x2a7dc2,
  seaSpecular: 0xa8dcff,
  asphalt: 0xa3a7ac,
  roadLine: 0xf4f4f0,
  concrete: 0xc9c3ba,
  deckUnder: 0x5d6168,
  bridgeRed: 0xc8372b,
  bridgeRedDark: 0x8f2a22,
  squadBlue: 0x2f6fe0,
  skin: 0xf0c7a0,
  gunMetal: 0x2a2d33,
  // Zombies stay muted grey/brown so the squad and yellow tracers pop (PRD 6).
  zombieSkin: 0x9aa48c,
  zombieShirt: 0x7b6e5f,
  zombiePants: 0x4b4a52,
  tracer: 0xffd23a,
  // Gates: red = harmful, blue = helpful (PRD 4.3).
  gateRed: 0xe8392e,
  gateRedDark: 0xa3221b,
  gateBlue: 0x2f86f0,
  gateBlueDark: 0x1d58b0,
} as const;
