// Mapa em anel e partidas de 3 a 10 cidades (rodada 33; core/map-ring.js, Parte 2 de docs/MULTIJOGADOR.md): a justiça
// entre os setores conferida por teste, as equipes, a orla como borda do comércio e a sala com dez vagas.
import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { generateMapRing, ringGeometry } from '../src/core/map-ring.js';
import { createGame } from '../src/core/state.js';
import { step } from '../src/core/sim.js';
import { TERRAIN } from '../src/core/constants.js';
import { teamModes, teamPlan, allied, hostile } from '../src/core/teams.js';
import { atEdge, landPath, pathLength } from '../src/core/trade.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import { stateHash, serialize, deserialize } from '../src/core/save.js';
import '../src/ai/ai.js';

const RINGS = [3, 5, 6, 7, 8, 9, 10];
const tpl = (d, N, relief = true) => { const m = d.scenarios['free_' + N].map; return { ...m, relief: relief ? m.relief : null }; };
const radius = (m, x, y) => Math.hypot(x - (m.w - 1) / 2, y - (m.h - 1) / 2);
const angle = (m, x, y) => Math.atan2(y - (m.h - 1) / 2, x - (m.w - 1) / 2);
const angDiff = (a, b) => { const d = Math.abs(a - b) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d); };
const spread = (xs) => Math.max(...xs) - Math.min(...xs);
const mean = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
const sectorOf = (m, x, y) => { const N = m.starts.length, step = 2 * Math.PI / N; const a = (((angle(m, x, y) - Math.PI / 4 + step / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return Math.floor(a / step) % N; };

// Distância por terra de um tile a todos os outros (o vau passa; os recursos fecham o tile): 8 vizinhos, a diagonal
// valendo √2 e sem cortar quina, a mesma medida em todas as direções a menos de 8%. -1 onde não se chega.
function landDist(m, from) {
  const n = m.w, block = new Uint8Array(n * n), d = new Float64Array(n * n).fill(Infinity), heap = [];
  for (const nd of m.nodes) block[nd.y * n + nd.x] = 1;
  const ok = (x, y) => x >= 0 && y >= 0 && x < n && y < n && !block[y * n + x] && m.terrain[y * n + x] !== TERRAIN.WATER && m.terrain[y * n + x] !== TERRAIN.ROCK;
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < heap.length && less(heap[l], heap[s])) s = l; if (r < heap.length && less(heap[r], heap[s])) s = r; if (s === i) break; [heap[i], heap[s]] = [heap[s], heap[i]]; i = s; } } return top; };
  const s0 = from.y * n + from.x; d[s0] = 0; push([0, s0]);
  while (heap.length) {
    const [dd, i] = pop();
    if (dd > d[i]) continue;
    const x = i % n, y = (i - x) / n;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!ok(nx, ny) || (dx && dy && (!ok(x + dx, y) || !ok(x, y + dy)))) continue;
      const j = ny * n + nx, nd = dd + (dx && dy ? Math.SQRT2 : 1);
      if (nd < d[j]) { d[j] = nd; push([nd, j]); }
    }
  }
  return Array.from(d, (v) => (v === Infinity ? -1 : v));
}

describe('Mapa em anel', () => {
  it('cada recurso sai em todos os setores: a mesma distância do centro, em ângulos de 360°/N', async () => {
    const d = await data();
    for (const N of RINGS) for (const seed of [1, 2, 3]) for (const relief of [true, false]) {
      const m = generateMapRing(tpl(d, N, relief), seed);
      assert.equal(m.starts.length, N, `N=${N}`);
      assert.equal(m.nodes.length % N, 0, `N=${N} semente ${seed}: ${m.nodes.length} recursos`);
      assert.above(m.nodes.length, 60 * N, `N=${N}: poucos recursos (${m.nodes.length})`);
      for (let i = 0; i < m.nodes.length; i += N) {
        const grp = m.nodes.slice(i, i + N);
        assert.ok(grp.every((nd) => nd.type === grp[0].type), `N=${N}: grupo de tipos diferentes`);
        assert.atMost(spread(grp.map((nd) => radius(m, nd.x, nd.y))), 1.5, `N=${N} semente ${seed}: ${grp[0].type} a distâncias diferentes do centro`);
        for (let k = 1; k < N; k++) assert.atMost(angDiff(angle(m, grp[k].x, grp[k].y) - angle(m, grp[0].x, grp[0].y), 2 * Math.PI * k / N), 1.5 / Math.max(4, radius(m, grp[0].x, grp[0].y)) + 0.02, `N=${N}: ângulo do ${grp[0].type}`);
      }
    }
  });

  it('as cidades ficam num anel: a mesma distância do centro e dos dois vizinhos', async () => {
    const d = await data();
    for (const N of RINGS) {
      const m = generateMapRing(tpl(d, N), 5), { R } = ringGeometry(m.w);
      assert.atMost(spread(m.starts.map((s) => radius(m, s.x, s.y))), 1.2, `N=${N}: raio`);
      const nb = m.starts.map((s, i) => { const t = m.starts[(i + 1) % N]; return Math.hypot(s.x - t.x, s.y - t.y); });
      assert.atMost(spread(nb), 2, `N=${N}: vizinhos a ${nb.map((v) => v.toFixed(1)).join(', ')}`);
      assert.above(Math.min(...nb), 40, `N=${N}: vizinhos perto demais`);
      for (const s of m.starts) { assert.atMost(radius(m, s.x, s.y), R - 20, `N=${N}: cidade colada na orla`); assert.equal(sectorOf(m, s.x, s.y), m.starts.indexOf(s), `N=${N}: cidade fora do próprio setor`); }
    }
  });

  it('por terra e pelos vaus, cada cidade chega às outras e à ilha, e todas à mesma distância da ilha e da orla', async () => {
    const d = await data();
    for (const N of RINGS) for (const relief of [true, false]) {
      const m = generateMapRing(tpl(d, N, relief), 11), c = Math.round((m.w - 1) / 2), { R } = ringGeometry(m.w);
      const toIsland = [], toRim = [];
      for (const s of m.starts) {
        const dist = landDist(m, s);
        for (const t of m.starts) if (t !== s) assert.above(dist[t.y * m.w + t.x], 0, `N=${N}: cidade sem caminho para outra`);
        toIsland.push(dist[c * m.w + c]);
        let rim = Infinity;
        for (let i = 0; i < dist.length; i++) if (dist[i] >= 0 && radius(m, i % m.w, Math.floor(i / m.w)) >= R - 1) rim = Math.min(rim, dist[i]);
        toRim.push(rim);
      }
      const f = (xs) => xs.map((v) => v.toFixed(1)).join(', ');
      assert.ok(toIsland.every((v) => v > 0), `N=${N}: sem vau para a ilha`);
      // A grade de 8 direções mede até 8% a mais perto de 22,5° do que na diagonal ou no eixo; com o arredondamento dos
      // passos, 10% é o limite: o mesmo que uma unidade paga andando no mapa.
      assert.atMost(spread(toIsland), Math.max(4, mean(toIsland) * 0.1), `N=${N} relevo ${relief}: até a ilha ${f(toIsland)}`);
      assert.atMost(spread(toRim), Math.max(4, mean(toRim) * 0.1), `N=${N} relevo ${relief}: até a orla ${f(toRim)}`);
    }
  });

  it('o canal leva a água para perto de cada cidade, e o chão de cada setor é o mesmo, a menos do arredondamento', async () => {
    const d = await data();
    for (const N of RINGS) {
      const m = generateMapRing(tpl(d, N), 3), n = m.w;
      const near = m.starts.map((s) => { let best = Infinity; for (let y = s.y - 9; y <= s.y + 9; y++) for (let x = s.x - 9; x <= s.x + 9; x++) if (m.terrain[y * n + x] === TERRAIN.WATER) best = Math.min(best, Math.hypot(x - s.x, y - s.y)); return best; });
      assert.atMost(Math.max(...near), 7, `N=${N}: água longe da cidade (${near.map((v) => v.toFixed(1)).join(', ')})`);
      assert.atMost(spread(near), 2, `N=${N}: canais diferentes`);
      const kinds = { land: [TERRAIN.PLAIN, TERRAIN.STEPPE, TERRAIN.MARSH], plain: [TERRAIN.PLAIN], water: [TERRAIN.WATER, TERRAIN.FORD], rock: [TERRAIN.ROCK] };
      const per = Array.from({ length: N }, () => ({ land: 0, plain: 0, water: 0, rock: 0 }));
      for (let i = 0; i < n * n; i++) {
        const x = i % n, y = (i - x) / n;
        if (radius(m, x, y) > ringGeometry(n).R) continue;
        const s = sectorOf(m, x, y);
        for (const [k, ts] of Object.entries(kinds)) if (ts.includes(m.terrain[i])) per[s][k]++;
      }
      for (const k of ['land', 'plain', 'water']) {
        const v = per.map((p) => p[k]);
        assert.atMost(spread(v), mean(v) * 0.08 + 6, `N=${N}: ${k} por setor ${v.join(', ')}`);
      }
    }
  });

  it('relevo: cada setor tem os mesmos passos, abertos, sem recurso no vão e com a colina do lado de dentro', async () => {
    const d = await data();
    for (const N of RINGS) for (const seed of [1, 2, 3]) {
      const m = generateMapRing(tpl(d, N), seed), n = m.w;
      assert.ok(m.hill && m.passes && m.passes.length, `N=${N}: sem passos`);
      const bySide = Array.from({ length: N }, (_, k) => m.passes.filter((p) => p.side === k + 1));
      assert.ok(bySide.every((ps) => ps.length === bySide[0].length && ps.length >= 2), `N=${N} semente ${seed}: passos por setor ${bySide.map((ps) => ps.length).join(',')}`);
      for (const p of m.passes) {
        const t = m.terrain[p.y * n + p.x];
        assert.ok(t !== TERRAIN.ROCK && t !== TERRAIN.WATER, `N=${N}: passo fechado em ${p.x},${p.y}`);
        assert.equal(m.hill[p.hy * n + p.hx], 1, `N=${N} semente ${seed}: passo sem colina`);
        assert.above((p.hx - p.x) * p.inX + (p.hy - p.y) * p.inY, 1, `N=${N}: colina do lado de fora`);
        for (const nd of m.nodes) assert.ok(Math.hypot(nd.x - p.x, nd.y - p.y) > 1.6, `N=${N}: recurso no vão do passo`);   // o vão: a até 1,6 do meio
      }
      assert.above(m.nodes.length, 0);
      assert.ok(m.terrain.some((t) => t === TERRAIN.ROCK), 'a orla e as cristas');
    }
  });
});

describe('Partidas de 3 a 10 cidades', () => {
  it('equipes: os modos de cada número de cidades e os aliados lado a lado', async () => {
    assert.deepEqual(teamModes(3), ['ffa']);
    assert.deepEqual(teamModes(4), ['ffa', 'duo']);
    assert.deepEqual(teamModes(5), ['ffa']);
    assert.deepEqual(teamModes(6), ['ffa', 'halves', 'pairs', 'trios']);
    assert.deepEqual(teamModes(8), ['ffa', 'halves', 'pairs']);
    assert.deepEqual(teamModes(9), ['ffa', 'trios']);
    assert.deepEqual(teamModes(10), ['ffa', 'halves', 'pairs']);
    assert.deepEqual(teamPlan(4, 'duo'), ['A', 'A', 'B', 'B']);
    assert.deepEqual(teamPlan(10, 'halves'), ['A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B']);
    assert.deepEqual(teamPlan(6, 'pairs'), ['A', 'A', 'B', 'B', 'C', 'C']);
    assert.deepEqual(teamPlan(9, 'trios'), ['A', 'A', 'A', 'B', 'B', 'B', 'C', 'C', 'C']);
    assert.equal(teamPlan(5, 'halves'), null);
    assert.equal(teamPlan(3, 'ffa'), null);
    const d = await data();
    const g = createGame(d, 'free_8', { seed: 4, size: 192, teams: 'pairs' });
    assert.ok(allied(g, 1, 2) && allied(g, 7, 8) && hostile(g, 2, 3) && hostile(g, 1, 8), 'duplas de vizinhos');
    const f = createGame(d, 'free_6', { seed: 4, size: 160, teams: 'ffa' });
    assert.ok(hostile(f, 1, 2) && hostile(f, 3, 6), 'todos contra todos');
  });

  it('cada número de cidades cria a partida: uma sede e os trabalhadores de cada uma, para fora e no próprio setor', async () => {
    const d = await data();
    for (const N of RINGS) {
      const g = createGame(d, 'free_' + N, { seed: 9, size: d.scenarios['free_' + N].map.minSize });
      const m = g.s.map;
      assert.equal(g.s.players.length - 1, N);
      assert.ok(m.rim && m.symmetry === N, `N=${N}: sem orla`);
      const factions = new Set(g.s.players.slice(1).map((p) => p.faction));
      assert.equal(factions.size, N, `N=${N}: cidades repetidas`);
      for (let pid = 1; pid <= N; pid++) {
        const own = [...g.s.entities.values()].filter((e) => e.owner === pid);
        const tc = own.find((e) => e.kind === 'building' && e.type === 'center');
        assert.ok(tc, `N=${N}: ${pid} sem sede`);
        const ws = own.filter((e) => e.kind === 'unit');
        assert.equal(ws.length, d.scenarios['free_' + N].start.workers);
        const st = m.starts[pid - 1];
        for (const u of ws) {
          const ux = Math.floor(u.x), uy = Math.floor(u.y);
          assert.equal(sectorOf(m, ux, uy), pid - 1, `N=${N}: trabalhador fora do setor`);
          assert.above(radius(m, ux, uy), radius(m, st.x, st.y), `N=${N}: trabalhador para dentro`);
        }
      }
      // a borda do comércio é a orla: a caravana da sede chega a ela, à mesma distância para todas
      const lens = [];
      for (let pid = 1; pid <= N; pid++) {
        const tc = [...g.s.entities.values()].find((e) => e.owner === pid && e.type === 'center');
        const path = landPath(g, tc);
        assert.ok(path && path.length > 5, `N=${N}: caravana sem saída`);
        const last = path[path.length - 1];
        assert.ok(atEdge(m, Math.floor(last.x), Math.floor(last.y)), `N=${N}: o caminho não termina na orla`);
        lens.push(pathLength(path));
      }
      assert.atMost(spread(lens), mean(lens) * 0.08 + 1, `N=${N}: caminhos à orla ${lens.map((v) => v.toFixed(1)).join(', ')}`);
    }
  });

  it('salvar e carregar uma partida de dez dá o mesmo estado, com a orla e a simetria', async () => {
    const d = await data();
    const g = createGame(d, 'free_10', { seed: 21, size: 224, teams: 'halves' });
    for (const p of g.s.players) if (p) p.controller = 'ai';
    for (let i = 0; i < 300; i++) step(g);
    const g2 = deserialize(d, serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    assert.deepEqual(g2.s.map.rim, g.s.map.rim);
    assert.equal(g2.s.map.symmetry, 10);
  });

  it('passo travado com dez vagas: nove janelas e o anfitrião chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(7), FRAME = 16, now = () => hub.now();
    const setup = { scenarioId: 'free_10', level: 'normal', opts: { seed: 33, size: 224, relief: 'hills', teams: 'pairs' } };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'DEZ', name: 'Ana', host: true, setup, now });
    const gs = Array.from({ length: 9 }, (_, i) => new Session({ transport: hub.connect({ latency: 10 + 7 * i, jitter: 4 }), data: d, room: 'DEZ', name: 'J' + (i + 2), now }));
    const all = [host, ...gs];
    const tick = (k) => { for (let i = 0; i < k; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); } };
    tick(20);
    gs.forEach((s, i) => s.pick(i + 2));
    tick(20);
    assert.equal(host.slots.filter((s) => s.kind === 'human').length, 10, 'dez pessoas');
    host.start();
    tick(10);
    assert.ok(all.every((s) => s.started), 'começou em todas');
    tick(1300);   // um turno a cada 200 ms de jogo: uns 100 turnos, com a conferência do estado aos 25, 50 e 75
    const turn = Math.min(...all.map((s) => s.nextTurn));
    assert.above(turn, 90);
    host.setPaused(true);
    tick(200);
    const hs = all.map((s) => stateHash(s.g));
    assert.ok(hs.every((h) => h === hs[0]), 'impressões ' + hs.join(' '));
    assert.equal(host.stats.desyncs, 0);
  });
});
