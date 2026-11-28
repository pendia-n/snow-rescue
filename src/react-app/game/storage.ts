import { RIDGES } from "./types";

const KEY = "snow-rescue-v1";

export type Save = {
  version: 1;
  seeds: number[];
  best: number[];
  clears: boolean[];
  muted: boolean;
};

function fresh(): Save {
  return {
    version: 1,
    seeds: RIDGES.map((r) => r.seed),
    best: RIDGES.map(() => 0),
    clears: RIDGES.map(() => false),
    muted: false,
  };
}

export function loadSave(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const parsed = JSON.parse(raw) as Partial<Save>;
    const base = fresh();
    if (!parsed || parsed.version !== 1) return base;
    if (Array.isArray(parsed.seeds) && parsed.seeds.length === RIDGES.length) {
      base.seeds = parsed.seeds.map((n, i) =>
        typeof n === "number" && n > 0 ? n : base.seeds[i]!,
      );
    }
    if (Array.isArray(parsed.best) && parsed.best.length === RIDGES.length) {
      base.best = parsed.best.map((n) => (typeof n === "number" ? n : 0));
    }
    if (Array.isArray(parsed.clears) && parsed.clears.length === RIDGES.length) {
      base.clears = parsed.clears.map((n) => Boolean(n));
    }
    base.muted = Boolean(parsed.muted);
    return base;
  } catch {
    return fresh();
  }
}

export function writeSave(save: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Keep playing when private browsing or storage quotas prevent saving.
  }
}
