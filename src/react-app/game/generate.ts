import { fbm, makeNoise2D } from "./noise";
import { mulberry32 } from "./rng";
import {
  PLAYER_H,
  RIDGES,
  TILE,
  type Checkpoint,
  type Coin,
  type Decor,
  type Icicle,
  type Level,
  type Solid,
  type Spike,
} from "./types";

const HEIGHT = 460;

function ri(rng: () => number, a: number, b: number) {
  return a + Math.floor(rng() * (b - a + 1));
}

export function generateLevel(index: number, seed: number, volcano = false): Level {
  const meta = RIDGES[index] ?? RIDGES[0]!;
  const rng = mulberry32(seed);
  const noise = makeNoise2D(rng);
  const gapMin = 2 + (index >= 3 ? 1 : 0);
  const gapMax = Math.min(6, 3 + index);
  const spikeChance = 0.08 + index * 0.095 + (volcano ? .18 : 0);
  const moverChance = 0.32 + index * 0.1;

  const solids: Solid[] = [];
  const movers: Solid[] = [];
  const coins: Coin[] = [];
  const spikes: Spike[] = [];
  const checkpoints: Checkpoint[] = [];
  const icicles: Icicle[] = [];
  const decors: Decor[] = [];
  let nextId = 1;
  let coinId = 1;
  let cpId = 1;

  const addColumn = (x: number, y: number, w: number) => {
    const last = solids[solids.length - 1];
    if (
      last &&
      last.kind === "block" &&
      last.y === y &&
      Math.abs(last.x + last.w - x) < 1.5
    ) {
      last.w += w;
      return last;
    }
    const solid: Solid = {
      id: nextId++,
      x,
      y,
      w,
      h: HEIGHT - y,
      kind: "block",
      ox: x,
      oy: y,
      prevX: x,
      prevY: y,
      axis: "x",
      amp: 0,
      speed: 0,
      phase: 0,
    };
    solids.push(solid);
    return solid;
  };

  const sprinkleCoins = (x: number, y: number, w: number) => {
    if (rng() > 0.62) return;
    const n = ri(rng, 1, 3 + Math.min(2, index));
    const span = Math.max(TILE, w - 28);
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const cx = x + 14 + t * span;
      const cy = y - 28 - Math.sin(t * Math.PI) * (10 + (n > 2 ? 8 : 0));
      coins.push({ id: coinId++, x: cx, y: cy, taken: false });
    }
  };

  const maybeSpikes = (x: number, y: number, w: number) => {
    if (x < (index === 0 ? 370 : 235) || w < TILE * 4 || rng() > spikeChance) return false;
    let placed = false;
    for (let sx = x + TILE * 1.2; sx < x + w - TILE * 1.4; sx += TILE) {
      if (rng() < 0.72) {
        spikes.push({ x: sx, y: y - 8, w: 12, h: 8 });
        placed = true;
      }
    }
    return placed;
  };

  let cursor = 12;
  let y = 268;
  const firstW = index === 0 ? 148 : 168;
  addColumn(cursor, y, firstW);
  const spawn = { x: 46, y: y - PLAYER_H };
  checkpoints.push({ id: 0, x: 28, y, lit: true });
  if (index === 0) {
    decors.push({ x: 108, y, kind: "sign", variant: 0, h: 0 });
  }
  cursor += firstW;
  let sinceLantern = 0;
  if (index === 0) {
    for (let i = 0; i < 3; i++) {
      coins.push({ id: coinId++, x: cursor - 2 + i * 16, y: y - 39 - 12 * Math.sin(i * Math.PI / 2), taken: false });
    }
    cursor += 32;
    y -= 16;
    addColumn(cursor, y, 100);
    checkpoints.push({ id: cpId++, x: cursor + 37, y, lit: false });
    cursor += 100;
  }
  let guard = 0;
  let justGap = false;

  while (cursor < 1680 + index * 280 && guard < 80) {
    guard++;
    const roll = rng();
    if (roll < 0.22 && !justGap) {
      justGap = true;
      const tiles = ri(rng, gapMin, gapMax);
      const gap = tiles * TILE;
      if ((rng() < moverChance || tiles >= 5) && gap >= TILE * 3) {
        const mw = TILE * ri(rng, 2, 3);
        const vertical = rng() < 0.35 + index * 0.05;
        const ox = cursor + (gap - mw) / 2;
        const oy = y;
        const amp = vertical ? 22 + index * 3 : Math.max(8, (gap - mw) / 2 - 6);
        movers.push({
          id: nextId++,
          x: ox,
          y: oy,
          w: mw,
          h: 10,
          kind: "mover",
          ox,
          oy,
          prevX: ox,
          prevY: oy,
          axis: vertical ? "y" : "x",
          amp,
          speed: 0.85 + rng() * 0.55,
          phase: rng() * Math.PI * 2,
        });
      } else if (index >= 2 && rng() < 0.55 && cursor > spawn.x + 200) {
        const hang = y - (78 + ri(rng, 0, 24));
        icicles.push({ x: cursor + gap / 2, y0: hang, y: hang, vy: 0, state: "hang" });
      }
      cursor += gap;
      y += ri(rng, -2, 2) * TILE;
      y = Math.max(132, Math.min(340, y));
      sinceLantern += gap;
    } else if (roll > 0.80 && cursor > 380) {
      // A three-ledge crest or dip changes the rhythm without requiring a moving platform.
      justGap = false;
      const direction = rng() < .55 ? -1 : 1;
      const base = y;
      const offsets = [0, direction * TILE, direction * TILE * 2, direction * TILE];
      for (let ledge = 0; ledge < offsets.length; ledge++) {
        const surface = Math.max(132, Math.min(340, base + offsets[ledge]!));
        const width = TILE * ri(rng, 2, 4);
        addColumn(cursor, surface, width);
        if (ledge === 2) {
          sprinkleCoins(cursor, surface, width);
          if (index >= 2 && rng() < .35 + index * .09) {
            const hang = surface - 105;
            icicles.push({ x: cursor + width * .55, y0: hang, y: hang, vy: 0, state: "hang" });
          }
        }
        cursor += width;
        sinceLantern += width;
        y = surface;
      }
    } else if (roll < 0.46) {
      justGap = false;
      const steps = ri(rng, 3, 5);
      const dir = rng() < 0.62 ? -1 : 1;
      for (let s = 0; s < steps; s++) {
        const sw = TILE * ri(rng, 2, 3);
        const rise = rng() < 0.72 ? TILE : TILE * 2;
        y += dir * rise;
        y = Math.max(132, Math.min(340, y));
        addColumn(cursor, y, sw);
        if (rng() < 0.45) sprinkleCoins(cursor, y, sw);
        cursor += sw;
        sinceLantern += sw;
      }
    } else {
      justGap = false;
      const sw = TILE * ri(rng, 3, 7);
      const shelf = rng() < 0.16;
      if (shelf) {
        solids.push({
          id: nextId++,
          x: cursor,
          y,
          w: sw,
          h: 8,
          kind: "oneway",
          ox: cursor,
          oy: y,
          prevX: cursor,
          prevY: y,
          axis: "x",
          amp: 0,
          speed: 0,
          phase: 0,
        });
        sprinkleCoins(cursor, y, sw);
      } else {
        addColumn(cursor, y, sw);
        const spiked = maybeSpikes(cursor, y, sw);
        if (!spiked) sprinkleCoins(cursor, y, sw);
        if (!spiked && sinceLantern > 460) {
          checkpoints.push({ id: cpId++, x: cursor + 18, y, lit: false });
          sinceLantern = 0;
        }
      }
      cursor += sw;
      sinceLantern += sw;
    }
  }

  y = Math.max(150, Math.min(320, y));
  const endW = 150;
  addColumn(cursor, y, endW);
  if (sinceLantern > 220) {
    checkpoints.push({ id: cpId++, x: cursor + 24, y, lit: false });
  }
  const flag = { x: cursor + endW - 46, y: y - 42, w: 18, h: 42 };
  const width = cursor + endW + 24;

  const columns = solids.filter((s) => s.kind === "block").sort((a, b) => a.x - b.x);
  for (let i = 1; i < columns.length; i++) {
    const prev = columns[i - 1]!;
    const cur = columns[i]!;
    const gapStart = prev.x + prev.w;
    const gap = cur.x - gapStart;
    if (gap < TILE * 6) continue;
    const bridged = movers.some((m) => m.ox + m.w > gapStart + 6 && m.ox < cur.x - 6);
    if (bridged) continue;
    const mw = TILE * 3;
    const ox = gapStart + (gap - mw) / 2;
    const oy = Math.min(prev.y, cur.y);
    movers.push({
      id: nextId++,
      x: ox,
      y: oy,
      w: mw,
      h: 10,
      kind: "mover",
      ox,
      oy,
      prevX: ox,
      prevY: oy,
      axis: "x",
      amp: Math.max(10, (gap - mw) / 2 - 8),
      speed: 0.9,
      phase: (prev.x % 7) * 0.4,
    });
  }

  for (const s of solids) {
    if (s.kind !== "block" || s.w < 36) continue;
    if (s.x + s.w > flag.x - 20 && s.x < flag.x + 30) continue;
    for (let x = s.x + 10; x < s.x + s.w - 14; x += 26 + ((s.id * 5) % 7)) {
      const n = noise(x * 0.047, 2.4 + index);
      const spiked = spikes.some((sp) => Math.abs(sp.x - x) < 16 && Math.abs(sp.y + 8 - s.y) < 4);
      if (spiked) continue;
      if (n > 0.68) {
        decors.push({
          x,
          y: s.y,
          kind: "pine",
          variant: Math.floor(noise(x, 9) * 3),
          h: 18 + Math.floor(noise(x, 4) * 16),
        });
      } else if (n < 0.22 && s.x > 80) {
        decors.push({
          x,
          y: s.y,
          kind: "ruin",
          variant: Math.floor(noise(x, 5) * 4),
          h: 16 + Math.floor(noise(x, 6) * 22),
        });
      } else if (n > 0.6 && noise(x, 8) > 0.55) {
        decors.push({ x, y: s.y, kind: "banner", variant: 0, h: 14 });
      }
    }
  }

  const sample = (ox: number, oy: number) => {
    const arr: number[] = [];
    for (let i = 0; i < 96; i++) arr.push(fbm(noise, i * 0.08 + ox, oy));
    return arr;
  };

  return {
    seed,
    index,
    volcano,
    name: volcano ? "Volcanic ridge" : meta.name,
    blurb: meta.blurb,
    width,
    height: HEIGHT,
    solids,
    movers,
    coins,
    spikes,
    checkpoints,
    icicles,
    decors,
    flag,
    spawn,
    ridges: [sample(0, 1), sample(4, 2), sample(9, 3)],
    noise,
  };
}
