// Partida completa de verificação, sem interface: IA contra IA no cenário
// histórico. Verifica invariantes durante toda a partida e mede desempenho.

import { describe, it, assert } from './harness.js';
import { newGame } from './helpers.js';
import { step } from '../src/core/sim.js';
import { TERRAIN } from '../src/core/constants.js';
import { startCampaign } from '../src/core/campaign.js';

export const reports = [];

function checkInvariants(g) {
  const m = g.s.map;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit') continue;
    const tx = Math.floor(e.x), ty = Math.floor(e.y);
    if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return `unidade ${e.id} fora do mapa`;
    const i = ty * m.w + tx;
    const boat = g.data.units[e.type].class === 'boat';
    if (boat) {
      // o barco do cais só existe sobre água (rio, vau ou canal); em terra seria um erro
      if (m.terrain[i] !== TERRAIN.WATER && m.terrain[i] !== TERRAIN.FORD) return `barco ${e.id} em terra em ${tx},${ty}`;
      continue;
    }
    if (m.terrain[i] === TERRAIN.WATER) return `unidade ${e.id} (${e.type}) sobre água em ${tx},${ty}`;
    const occ = m.occ[i];
    if (occ && occ !== e.id) {
      const o = g.s.entities.get(occ);
      if (o && o.kind === 'building' && o.owner === e.owner && g.data.buildings[o.type].gate) continue;   // portão próprio: é passagem (rodada 6)
      if (m.scale && m.scale[i] === e.owner) continue;   // tramo com engenho do dono: passagem da infantaria (rodada 9)
      return `unidade ${e.id} (${e.type}) dentro de ${o ? o.type : '?'} em ${tx},${ty}`;
    }
  }
  for (const p of g.s.players.slice(1)) {
    for (const r of ['food', 'wood', 'clay', 'copper']) if (!(p.resources[r] >= -1e-6)) return `recurso negativo ou inválido ${r}: ${p.resources[r]}`;
  }
  return null;
}

async function playMatch(seed, difficulty, scenario = 'lagash_umma') {
  const g = await newGame({ aiBoth: true, seed, difficulty, scenario });
  if (scenario === 'lagash_umma') startCampaign(g, 'first_cities', 'm1');
  const maxTicks = 45 * 60 * 10;
  let worst = 0, total = 0, violation = null, peakUnits = 0;
  const t0 = performance.now();
  while (!g.s.winner && g.s.tick < maxTicks) {
    const a = performance.now();
    step(g);
    const dt = performance.now() - a;
    total += dt;
    if (dt > worst) worst = dt;
    g.events.length = 0;
    if (g.s.tick % 50 === 0) {
      violation = violation || checkInvariants(g);
      let n = 0;
      for (const e of g.s.entities.values()) if (e.kind === 'unit') n++;
      if (n > peakUnits) peakUnits = n;
    }
  }
  const p = g.s.players;
  const r = {
    seed, difficulty, scenario,
    winner: g.s.winner, victoryType: g.s.victoryType,
    minutes: +(g.s.tick / 600).toFixed(1),
    peakUnits,
    msPerTickAvg: +(total / g.s.tick).toFixed(3),
    msPerTickWorst: +worst.toFixed(1),
    wallSeconds: +((performance.now() - t0) / 1000).toFixed(1),
    techs: [Object.keys(p[1].techs).join(','), Object.keys(p[2].techs).join(',')],
    gathered: [p[1].stats.gathered, p[2].stats.gathered],
    trade: [1, 2].map((pid) => ({ trips: p[pid].stats.traded, imported: p[pid].stats.imported, seized: p[pid].stats.seized, plundered: p[pid].stats.plundered })),
    objectives: g.s.campaign ? g.s.campaign.objectives : null,
    violation,
  };
  reports.push(r);
  return r;
}

describe('Partida completa (IA × IA)', () => {
  for (const [seed, diff] of [[2450, 'normal'], [7, 'normal']]) {
    it(`semente ${seed}, ${diff}: termina sem violar invariantes`, async () => {
      const r = await playMatch(seed, diff);
      assert.equal(r.violation, null, r.violation);
      assert.ok(r.winner, `sem vencedor após ${r.minutes} min`);
      assert.ok(r.techs[0].length > 0 && r.techs[1].length > 0, 'as duas IAs deveriam pesquisar');
    });
  }
  it('mapa procedural (modo livre): termina sem violar invariantes', async () => {
    const r = await playMatch(31337, 'normal', 'free_procedural');
    assert.equal(r.violation, null, r.violation);
  });
});
