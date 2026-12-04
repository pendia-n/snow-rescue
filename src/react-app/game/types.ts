export const TILE = 16;
export const VIEW_W = 384;
export const VIEW_H = 216;
export const PLAYER_W = 12;
export const PLAYER_H = 22;

export type SolidKind = "block" | "oneway" | "mover";

export type Solid = {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: SolidKind;
  ox: number;
  oy: number;
  prevX: number;
  prevY: number;
  axis: "x" | "y";
  amp: number;
  speed: number;
  phase: number;
};

export type Coin = { id: number; x: number; y: number; taken: boolean };
export type Spike = { x: number; y: number; w: number; h: number };
export type Checkpoint = { id: number; x: number; y: number; lit: boolean };
export type Icicle = {
  x: number;
  y0: number;
  y: number;
  vy: number;
  state: "hang" | "fall" | "gone";
};
export type DecorKind = "pine" | "ruin" | "banner" | "sign";
export type Decor = {
  x: number;
  y: number;
  kind: DecorKind;
  variant: number;
  h: number;
};
export type Flag = { x: number; y: number; w: number; h: number };

export type Level = {
  volcano: boolean;
  seed: number;
  index: number;
  name: string;
  blurb: string;
  width: number;
  height: number;
  solids: Solid[];
  movers: Solid[];
  coins: Coin[];
  spikes: Spike[];
  checkpoints: Checkpoint[];
  icicles: Icicle[];
  decors: Decor[];
  flag: Flag;
  spawn: { x: number; y: number };
  ridges: [number[], number[], number[]];
  noise: (x: number, y: number) => number;
};

export type Player = {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  coyote: number;
  jumpBuffer: number;
  airJumps: number;
  drop: number;
  riderId: number | null;
  frame: number;
  invuln: number;
  squash: number;
  cut: boolean;
};

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: "snow" | "puff" | "coin" | "shard" | "front";
  size: number;
};

export type Mode = "menu" | "select" | "play" | "pause" | "dead" | "clear";

export type Actions = {
  moveX: number;
  moveY: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
};

export type Hud = {
  mode: Mode;
  ridge: number;
  name: string;
  blurb: string;
  seed: number;
  coins: number;
  coinBalance: number;
  runRescues: number;
  revivesLeft: number;
  canContinue: boolean;
  canSkip: boolean;
  wind: number;
  snowballNear: boolean;
  coinMax: number;
  lit: number;
  lanterns: number;
  time: number;
  hasLeftTrailhead: boolean;
  tip: boolean;
  best: number;
  cleared: boolean;
  muted: boolean;
  seeds: number[];
  bests: number[];
  clears: boolean[];
};

export type RidgeMeta = { name: string; blurb: string; seed: number };

export const RIDGES: RidgeMeta[] = [
  { name: "First Switchback", blurb: "Gentle shelves above the pine line.", seed: 184221 },
  { name: "Lantern Gallery", blurb: "Wider gaps between warm lanterns.", seed: 902113 },
  { name: "Broken Col", blurb: "Shifting crossings and exposed shelves.", seed: 441077 },
  { name: "Icicle Choir", blurb: "Watch for breaking ice overhead.", seed: 773301 },
  { name: "Last Light", blurb: "The longest route, above the storm.", seed: 120045 },
];
