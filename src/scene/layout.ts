// Table dimensions and positions in metres. World: +y up, dealer at −z, player at +z.

export const FLOOR_Y = 0;
/** Felt surface height (a standard casino table is ~76 cm). */
export const FELT_Y = 0.76;
/** Radius of the semicircular felt. */
export const TABLE_RADIUS = 1.25;
/** z of the straight dealer edge; the arc centre sits here. */
export const DEALER_EDGE_Z = -0.55;

export const CARD_WIDTH = 0.0635;
export const CARD_HEIGHT = 0.0889;
export const CARD_THICKNESS = 0.0003;

export const CHIP_RADIUS = 0.0195;
export const CHIP_HEIGHT = 0.0034;

export interface Spot {
  readonly x: number;
  readonly z: number;
}

/** Betting circles in front of the player. */
export const BET_SPOTS = {
  trips: { x: 0, z: 0.09 },
  ante: { x: -0.085, z: 0.225 },
  blind: { x: 0.085, z: 0.225 },
  play: { x: 0, z: 0.36 },
} as const satisfies Record<string, Spot>;
export type BetSpot = keyof typeof BET_SPOTS;

export const BET_CIRCLE_RADIUS = 0.052;

/** Card scale on the table: hole cards +25%; board +32% (two 15% steps) so its indices reach ≥28 px at 1440p. */
export const HOLE_CARD_SCALE = 1.25;
export const BOARD_CARD_SCALE = 1.32;
export const DEALER_CARD_SCALE = 1.15;
/** Hole cards lean toward the player (against the card guard), in degrees. */
export const HOLE_CARD_TILT_DEG = 15;

/** Hole cards: centred straight in front of the seat. */
export const PLAYER_CARDS: readonly Spot[] = [
  { x: -0.044, z: 0.53 },
  { x: 0.044, z: 0.53 },
];
/**
 * Where the dealer slides the player's cards, face down, in front of the card guard (between the
 * PLAY circle and the guard). The player then lifts them over the guard to peek.
 */
export const HOLE_DELIVERY: readonly Spot[] = [
  { x: -0.044, z: 0.37 },
  { x: 0.044, z: 0.37 },
];
/** Where folded cards are pushed forward to, face down, before the dealer collects them. */
export const FOLD_SPOT: Spot = { x: 0, z: 0.3 };

/** Card guard footprint (world z range and height), for collision-safe animation paths. */
export const CARD_GUARD = {
  halfWidth: 0.107,
  zNear: 0.476, // player side, where the hole cards' top edge rests
  zFar: 0.463,
  height: 0.037, // including the brass cap
} as const;

/** Minimum height step between overlapping cards so they never share a plane (≥ 0.3 mm). */
export const CARD_STACK_STEP = 0.0006;

export const DEALER_CARDS: readonly Spot[] = [
  { x: -0.041, z: -0.37 },
  { x: 0.041, z: -0.37 },
];
export const BOARD_CARDS: readonly Spot[] = [-2, -1, 0, 1, 2].map((i) => ({ x: i * 0.095, z: -0.2 }));

/** Pay table blocks printed on the felt, either side of the betting circles. */
export const PAY_TABLES = {
  blind: { x: -0.4, z: 0.2 },
  trips: { x: 0.4, z: 0.2 },
  width: 0.27,
} as const;

/** Player's own bankroll stacks, to the left of the hole cards. */
export const BANKROLL_SPOT: Spot = { x: -0.2, z: 0.56 };

/** Dealer chip tray, set into the straight edge. */
export const CHIP_TRAY = { x: 0, z: DEALER_EDGE_Z + 0.07, width: 0.44, depth: 0.1 } as const;
/**
 * Automatic shuffler on the dealer's right hand. The dealer faces the player (+z), so the dealer's
 * right is −x: the left side of the screen from the seat. Its output tray points toward the table.
 */
export const SHUFFLER = { x: -0.47, z: DEALER_EDGE_Z + 0.1, yaw: 0.35 } as const;
/** Discard holder on the dealer's left (+x). */
export const DISCARD = { x: 0.47, z: DEALER_EDGE_Z + 0.12 } as const;

/**
 * Seated player eye position and default view. Legibility first: a raised eye
 * line, ~46° down and a tighter FOV keep the hole cards, circles, board and pay tables large,
 * with the rail under 20% of frame height.
 */
export const SEAT = {
  eye: { x: 0, y: 1.4, z: 1.02 },
  pitchDeg: -45,
  fovDeg: 46,
} as const;

/** Where the depth of field should sit for each beat (hole cards → board → dealer). */
export const FOCUS_POINTS = {
  hole: { x: 0, y: FELT_Y + 0.02, z: 0.53 },
  board: { x: 0, y: FELT_Y, z: -0.2 },
  dealer: { x: 0, y: FELT_Y, z: -0.37 },
} as const;
export type FocusPoint = keyof typeof FOCUS_POINTS;

/** Pendant lamp over the table. */
export const PENDANT = { x: 0, y: 2.05, z: -0.05 } as const;

/**
 * World points that must always be inside the frame, clear of the HUD:
 * both pay tables with every odds figure, all betting circles, the board, the dealer's cards,
 * the hole cards on their guard and the player's chip stacks.
 */
export function frameTargets(): [number, number, number][] {
  const pts: [number, number, number][] = [];
  const box = (x0: number, x1: number, z0: number, z1: number, y0 = 0, y1 = 0) => {
    for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [y0, y1]) pts.push([x, FELT_Y + y, z]);
  };
  // Pay tables: title above the first row down to the last odds figure (7 rows × 30 mm).
  for (const t of [PAY_TABLES.blind, PAY_TABLES.trips]) {
    box(t.x - PAY_TABLES.width / 2 - 0.01, t.x + PAY_TABLES.width / 2 + 0.01, t.z - 0.145, t.z + 0.115);
  }
  for (const s of Object.values(BET_SPOTS)) box(s.x - BET_CIRCLE_RADIUS, s.x + BET_CIRCLE_RADIUS, s.z - BET_CIRCLE_RADIUS, s.z + BET_CIRCLE_RADIUS);
  const bw = (CARD_WIDTH * BOARD_CARD_SCALE) / 2;
  const bh = (CARD_HEIGHT * BOARD_CARD_SCALE) / 2;
  box(BOARD_CARDS[0]!.x - bw, BOARD_CARDS[4]!.x + bw, BOARD_CARDS[0]!.z - bh, BOARD_CARDS[0]!.z + bh);
  const dw = (CARD_WIDTH * DEALER_CARD_SCALE) / 2;
  const dh = (CARD_HEIGHT * DEALER_CARD_SCALE) / 2;
  box(DEALER_CARDS[0]!.x - dw, DEALER_CARDS[1]!.x + dw, DEALER_CARDS[0]!.z - dh, DEALER_CARDS[0]!.z + dh);
  // Hole cards leaning on the guard: bottom edge on the felt, top edge up on the guard.
  const hw = (CARD_WIDTH * HOLE_CARD_SCALE) / 2;
  box(PLAYER_CARDS[0]!.x - hw, PLAYER_CARDS[1]!.x + hw, CARD_GUARD.zNear, PLAYER_CARDS[0]!.z + (CARD_HEIGHT * HOLE_CARD_SCALE) / 2, 0, CARD_GUARD.height);
  // Player's chip stacks: up to six columns leftward from the bankroll spot, ~20 chips tall.
  box(BANKROLL_SPOT.x - 6 * (CHIP_RADIUS * 2 + 0.003) - CHIP_RADIUS, BANKROLL_SPOT.x + CHIP_RADIUS, BANKROLL_SPOT.z - CHIP_RADIUS, BANKROLL_SPOT.z + CHIP_RADIUS + 0.004, 0, 20 * CHIP_HEIGHT);
  return pts;
}
