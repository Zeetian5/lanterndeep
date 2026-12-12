// Seeded randomness: every maze, shard and wraith in Lanterndeep is derived
// from a seed, so a level is the same maze on every visit and a screenshot
// staged from a seed renders identically each time.

/** A small fast PRNG (mulberry32) wrapped with the helpers the game uses. */
export function createRandom(seed) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Integer in [0, n). */
    int: (n) => Math.floor(next() * n),
    /** Float in [lo, hi). */
    range: (lo, hi) => lo + next() * (hi - lo),
    /** A random element of a non-empty array. */
    pick: (items) => items[Math.floor(next() * items.length)],
    /** In-place Fisher-Yates shuffle, returned for chaining. */
    shuffle: (items) => {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      return items;
    },
  };
}

/** Stable 0..1 hash of a grid position, for per-stone colour variation. */
export function cellHash(x, y, salt = 0) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 1, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
