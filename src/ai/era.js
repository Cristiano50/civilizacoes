// Despacho da IA por era. A ordem é o contrato, a mesma de ai.js antes da partição:
// frota, arcabuz, vapor, combustão e, por último, o comboio que já está na estrada.
// Com eras, a frota só a partir da 4 (relógio próprio, M.navyFrom); o arcabuz na 5,
// com as técnicas e as casas do salitre já devidas. motorWave não entra aqui: sai
// com a onda, em ai.js.

import { navyOn } from '../core/navy.js';
import { navyPolicy } from './fleet.js';
import { isJapan, teppoPolicy } from './powder.js';
import { steamTick } from './steam.js';
import { oilTick, motorDrive } from './combustion.js';
import { warShop, warTick } from './greatwar.js';

export function eraCommands(g, pid, d, M, snap, home, t, season, spare, eraNow) {
  const s = g.s;
  if (d.navy && navyOn(g) && (!s.eras || eraNow >= 4)) navyPolicy(g, pid, M, d, snap, home, s.eras ? t - (M.navyFrom ?? t) : t, season, spare);
  if (d.teppo && (isJapan(g) || (!!s.eras && eraNow === 5))) teppoPolicy(g, pid, d, snap, home, s.eras ? Math.max(t, 1e6) : t, spare);
  // Era 8 (rodada 42; data/eras.json, ai.hungerHoldFrom): com a cidade com fome, a Oficina e o Campo também esperam, como o
  // quartel (ai.js, reserveOk); só a defesa passa. O tanque e o avião não custam alimento, mas comem ração: sem isso, a
  // cidade com fome seguia pondo máquinas e aviões, a ração passava da colheita, o celeiro zerava a cada 30 s e o templo
  // nunca juntava o alimento (medido nas partidas de quatro cidades). As obras (o Campo, a trincheira, o arame) seguem.
  const hold = !!s.eras && eraNow >= ((g.data.eras && g.data.eras.ai && g.data.eras.ai.hungerHoldFrom) || Infinity) && s.players[pid].hungry && !M.defending;
  const spareMachines = hold ? (kind, type) => kind !== 'unit' && spare(kind, type) : spare;
  if (s.eras && eraNow >= 8) warShop(g, pid, d, M, snap, t, spareMachines);   // era 8 (rodada 41): o tanque e o gás na Oficina antes do canhão e do carro
  if (s.eras && eraNow >= 6) steamTick(g, pid, d, M, snap, home, t, spareMachines);
  if (s.eras && eraNow >= 7) oilTick(g, pid, d, M, snap, home, t, spareMachines);
  if (s.eras && eraNow >= 8) warTick(g, pid, d, M, snap, home, t, spareMachines);   // era 8 (rodada 41): aviões, tanques, gás, trincheira e arame
  if (M.convoy) motorDrive(g, pid, M, home, t);
}
