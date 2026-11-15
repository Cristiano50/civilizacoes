// Gerador pseudoaleatório determinístico (mulberry32). O estado é um inteiro
// serializável, para que mapas, partidas e testes sejam reproduzíveis por semente.

export function createRng(seed) {
  return { s: seed >>> 0 };
}

export function nextFloat(rng) {
  rng.s = (rng.s + 0x6d2b79f5) >>> 0;
  let t = rng.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function nextInt(rng, n) {
  return Math.floor(nextFloat(rng) * n);
}

export function range(rng, a, b) {
  return a + nextFloat(rng) * (b - a);
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
