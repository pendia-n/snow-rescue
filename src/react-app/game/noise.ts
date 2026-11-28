/** Seeded value noise in [0, 1]. Lattice comes from the same RNG as the ridge. */
export function makeNoise2D(rng: () => number) {
  const perm = new Uint8Array(256);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = perm[i]!;
    perm[i] = perm[j]!;
    perm[j] = tmp;
  }

  const fade = (t: number) => t * t * (3 - 2 * t);
  const at = (ix: number, iy: number) => perm[(ix + perm[iy & 255]!) & 255]! / 255;

  return function noise(x: number, y: number) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const xf = x - x0;
    const yf = y - y0;
    const u = fade(xf);
    const v = fade(yf);
    const v00 = at(x0, y0);
    const v10 = at(x0 + 1, y0);
    const v01 = at(x0, y0 + 1);
    const v11 = at(x0 + 1, y0 + 1);
    const xa = v00 + (v10 - v00) * u;
    const xb = v01 + (v11 - v01) * u;
    return xa + (xb - xa) * v;
  };
}

export function fbm(noise: (x: number, y: number) => number, x: number, y: number) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < 4; o++) {
    sum += amp * noise(x * freq, y * freq + o * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}
