// Guarda contra regressões do balanceamento (versão curta da matriz de tests/balance.js).

import { describe, it, assert } from './harness.js';
import { newGame, buildings, spawn } from './helpers.js';
import { step, runTicks } from '../src/core/sim.js';
import { updateFog } from '../src/core/systems.js';
import { match } from './balance.js';

describe('Balanceamento das dificuldades', () => {
  it('IA espelhada: os dois lados erguem as primeiras construções nos mesmos locais', async () => {
    const g = await newGame({ seed: 2450, aiBoth: true });
    while (g.s.tick < 3000) { step(g); g.events.length = 0; }
    const m = g.s.map;
    const first = (pid, mirror) => [...g.s.entities.values()]
      .filter((e) => e.kind === 'building' && e.owner === pid).slice(0, 8)
      .map((e) => (mirror ? `${e.type}@${m.w - e.x - e.size},${m.h - e.y - e.size}` : `${e.type}@${e.x},${e.y}`));
    assert.deepEqual(first(1, true), first(2, false));
  });

  it('IA espelhada: os dois lados concluem escrita e irrigação no mesmo segundo', async () => {
    const g = await newGame({ seed: 2450, aiBoth: true });
    const at = [null, {}, {}];
    while (g.s.tick < 4200) {
      step(g); g.events.length = 0;
      for (const pid of [1, 2]) for (const k of Object.keys(g.s.players[pid].techs)) at[pid][k] ??= g.s.tick;
    }
    for (const k of ['writing', 'irrigation']) {
      assert.ok(at[1][k] && at[2][k], `${k} não saiu até 7 min: ${JSON.stringify(at.slice(1))}`);
      assert.atMost(Math.abs(at[1][k] - at[2][k]), 10, `${k}: tick ${at[1][k]} × ${at[2][k]}`);
    }
  });

  it('contra jogador parado: chegada da 1ª onda e queda em ordem e dentro das metas', async () => {
    const arrive = {}, fall = {};
    for (const lv of ['easy', 'normal', 'hard']) {
      const r = await match({ seed: 2450, levels: ['idle', lv] });
      arrive[lv] = r.p2.arrive;
      fall[lv] = r.minutes;
    }
    assert.ok(arrive.easy > arrive.normal && arrive.normal > arrive.hard, JSON.stringify(arrive));
    assert.ok(arrive.easy >= 12 * 60, `fácil chegou cedo demais: ${arrive.easy} s`);
    // Tempo que cada nível dá a quem ainda não se defende (metas em docs/DESIGN.md §11).
    assert.ok(fall.easy >= 18 && fall.normal >= 11 && fall.normal <= 14 && fall.hard <= 9, `queda (min): ${JSON.stringify(fall)}`);
  });

  it('normal recua sem esperar perdas diante de uma defesa bem mais forte', async () => {
    const g = await newGame({ seed: 2450 });
    g.s.players[2].controller = 'ai'; // nível normal (o da partida)
    const c1 = buildings(g, 1, 'center')[0];
    const wave = [0, 1, 2].map((k) => spawn(g, 'spearman', 2, c1.x - 4 + k * 0.6, c1.y - 4));
    for (let k = 0; k < 6; k++) spawn(g, 'spearman', 1, c1.x - 2 + (k % 3) * 0.6, c1.y - 2 + Math.floor(k / 3) * 0.6);
    updateFog(g);
    g.s.ai = { 2: { nextAttack: 1e9, wave: 1, lastBuild: -999, defending: false, attacking: true, attackUntil: 1e9, waveIds: wave.map((u) => u.id) } };
    runTicks(g, 3); // a IA decide no tick 0; a ordem vale a partir do tick 1
    assert.ok(wave.every((u) => g.s.entities.has(u.id)), 'a onda não deveria ter perdas');
    assert.ok(wave.every((u) => u.order && u.order.type === 'move'), `ordens: ${JSON.stringify(wave.map((u) => u.order && u.order.type))}`);
  });

  it('normal × normal dura pelo menos 15 min', async () => {
    const r = await match({ seed: 2450, levels: ['normal', 'normal'] });
    assert.ok(r.winner && r.minutes >= 15, `${r.minutes} min, vencedor ${r.winner}`);
  });

  for (const [strong, weak] of [['hard', 'normal'], ['normal', 'easy']]) {
    it(`IA × IA: ${strong} vence ${weak} na maioria (2 sementes, os dois lados)`, async () => {
      let wins = 0;
      const lines = [];
      for (const seed of [2450, 31337]) {
        const scenario = seed === 2450 ? 'lagash_umma' : 'free_procedural';
        for (const levels of [[strong, weak], [weak, strong]]) {
          const r = await match({ scenario, seed, levels });
          if (r.winnerLevel === strong) wins++;
          lines.push(`${seed} ${levels.join('×')} → ${r.winnerLevel}`);
        }
      }
      assert.ok(wins >= 3, lines.join('; '));
    });
  }
});
