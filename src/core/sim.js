// Laço de simulação de passo fixo. Comandos entram por enqueue() e são
// aplicados no início do próximo tick, na ordem recebida.

import { applyCommand } from './commands.js';
import { runSystems } from './systems.js';
import { updateCampaign } from './campaign.js';

// Controladores de IA são registrados de fora (src/ai) para manter o núcleo
// independente da estratégia dos adversários.
const controllers = new Map();

export function registerController(kind, fn) {
  controllers.set(kind, fn);
}

// Multijogador (rodada 32, src/net/lockstep.js): com g.net, o comando dado fora do passo, que é o de quem joga nesta
// janela, vai à sessão, que o leva ao anfitrião e o devolve num turno, igual para todas as janelas. Os comandos dados
// dentro do passo, os da IA e os do roteiro, são da própria simulação e entram direto, como sempre.
export function enqueue(g, cmd) {
  if (g.net && !g.stepping) { g.net.submit(cmd); return; }
  (g.pending ||= []).push(cmd);
}

export function step(g) {
  const s = g.s;
  if (s.winner) return;
  g.stepping = true;
  try {
    const cmds = g.pending || [];
    g.pending = [];
    for (const cmd of cmds) {
      const res = applyCommand(g, cmd);
      if (g.log) g.log.push({ tick: s.tick, cmd, ok: res.ok });
    }
    runSystems(g);
    // Todos os controladores decidem no mesmo tick, sobre o mesmo estado. Com turnos
    // defasados, quem decidia antes ganhava uma vantagem pequena e constante (medida em IA × IA).
    if (s.tick % 10 === 0) {
      const prof = g.loadProfile;
      const t0 = prof ? performance.now() : 0;
      for (let pid = 1; pid < s.players.length; pid++) {
        const p = s.players[pid];
        const ctl = controllers.get(p.controller);
        if (ctl && !p.defeated) ctl(g, pid);
      }
      if (prof) prof.phases.ai = (prof.phases.ai || 0) + (performance.now() - t0);
    }
    updateCampaign(g);
    s.tick++;
  } finally {
    g.stepping = false;
  }
}

export function runTicks(g, n) {
  for (let i = 0; i < n && !g.s.winner; i++) step(g);
}
