// Arcabuz: o Japão do capítulo e a era 5 do mapa livre. era.js chama teppoPolicy.
// ai.js ainda pergunta isJapan (muralha, cais, mercado, chuva de tiros) e teppoRoute (o Porto).

import { enqueue } from '../core/sim.js';
import { techStatus, isResearching } from '../core/rules.js';
import { tryBuild } from './ai.js';

// Japão: a região do cenário (core/chapters.js).
export function isJapan(g) { return (g.data.scenarios[g.s.scenarioId] || {}).region === 'jp'; }

// Arcabuz (fichas "O arcabuz chega a Tanegashima" e "A cópia de Yaita Kinbei"): uma técnica por vez, na ordem
// do nível; a compra e a rosca esperam o navio de fora sem segurar as outras. Com as armas compradas, a Forja vem
// logo; com a cópia, as casas do salitre.
export function teppoPolicy(g, pid, d, snap, home, t, spare) {
  const T = d.teppo, p = g.s.players[pid];
  for (const tech of T.techs) {
    if (p.techs[tech.id] || t < tech.at) continue;
    if (isResearching(g, pid, tech.id)) break;
    const st = techStatus(g, pid, tech.id);
    if (st.hidden) continue;
    const b = snap.buildings.find((x) => x.complete && x.queue.length < 3 && (g.data.buildings[x.type].researches || []).includes(tech.id));
    if (b && st.ok) { enqueue(g, { type: 'research', player: pid, buildingId: b.id, techId: tech.id }); break; }
    if (tech.id === 'gunPurchase' || tech.id === 'breechScrew') continue;
    break;
  }
  const n = (type) => snap.buildings.filter((b) => b.type === type).length;
  if (p.techs.gunPurchase && n('workshop') === 0 && spare('building', 'workshop')) tryBuild(g, pid, snap, 'workshop', home, { minR: 3, maxR: 12 });
  else if (p.techs.gunCopy && t >= T.housesAt && n('saltpeterHouse') < T.houses && spare('building', 'saltpeterHouse')) tryBuild(g, pid, snap, 'saltpeterHouse', home, { minR: 4, maxR: 14 });
}

// Destino do Porto no Japão: salitre quando falta e há prata, com folga para não trocar a cada decisão; prata quando
// ela falta e sobra arroz; senão fecha.
export function teppoRoute(d, res, q) {
  const T = d.teppo, silver = res.silver || 0, salt = res.saltpeter || 0, price = 24;
  if (silver >= price + T.silverKeep && (salt < T.keep * 3 || (q.route === 'saltpeterImport' && salt < T.keep * 6))) return 'saltpeterImport';
  if (res.food > 250 && (silver < 40 || (q.route === 'silverTrade' && silver < 80))) return 'silverTrade';
  return null;
}
