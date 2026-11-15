// Mini framework de testes sem dependências (roda no navegador).

const suites = [];
let current = null;

export function describe(name, fn) {
  current = { name, tests: [] };
  suites.push(current);
  fn();
  current = null;
}

export function it(name, fn) {
  current.tests.push({ name, fn });
}

class AssertionError extends Error {}

export const assert = {
  ok(v, msg = 'esperava valor verdadeiro') { if (!v) throw new AssertionError(msg); },
  equal(a, b, msg) { if (a !== b) throw new AssertionError(msg || `esperava ${JSON.stringify(b)}, obteve ${JSON.stringify(a)}`); },
  notEqual(a, b, msg) { if (a === b) throw new AssertionError(msg || `não esperava ${JSON.stringify(b)}`); },
  deepEqual(a, b, msg) {
    const ja = JSON.stringify(a), jb = JSON.stringify(b);
    if (ja !== jb) throw new AssertionError(msg || `esperava ${jb}, obteve ${ja}`);
  },
  above(a, b, msg) { if (!(a > b)) throw new AssertionError(msg || `esperava ${a} > ${b}`); },
  atMost(a, b, msg) { if (!(a <= b)) throw new AssertionError(msg || `esperava ${a} <= ${b}`); },
};

export async function runAll(onResult) {
  const results = [];
  for (const s of suites) {
    for (const t of s.tests) {
      const t0 = performance.now();
      let error = null;
      try { await t.fn(); } catch (e) { error = e; }
      const r = { suite: s.name, name: t.name, ok: !error, ms: Math.round(performance.now() - t0), error: error ? String(error.stack || error) : null };
      results.push(r);
      onResult && onResult(r);
      await new Promise((res) => setTimeout(res, 0));
    }
  }
  return results;
}
