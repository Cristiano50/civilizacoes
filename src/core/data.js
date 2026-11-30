// Carrega e valida o conteúdo editável em /data. Nenhum dado de jogo fica no código.

import { chapterBlocks, REGIONS, dataForChapter } from './chapters.js';
import { CONDUCT_OPS } from './conducts.js';
import { PAYLOADS, ORBIT_KINDS } from './constants.js';

export const DATA_FILES = {
  units: 'data/units.json',
  buildings: 'data/buildings.json',
  techs: 'data/techs.json',
  decrees: 'data/decrees.json',
  rulers: 'data/rulers.json',
  people: 'data/people.json',
  diplomacy: 'data/diplomacy.json',
  trade: 'data/trade.json',
  combat: 'data/combat.json',
  seasons: 'data/seasons.json',
  provinces: 'data/provinces.json',
  network: 'data/network.json',
  nodes: 'data/nodes.json',
  factions: 'data/factions.json',
  scenarios: 'data/scenarios.json',
  campaigns: 'data/campaigns.json',
  history: 'data/history.json',
  intros: 'data/intros.json',
  conducts: 'data/conducts.json',
  eras: 'data/eras.json',
  civilizations: 'data/civilizations.json',
};

export async function loadData(base = '') {
  const entries = await Promise.all(Object.entries(DATA_FILES).map(async ([k, path]) => {
    const r = await fetch(base + path);
    if (!r.ok) throw new Error(`Falha ao carregar ${path}: ${r.status}`);
    return [k, await r.json()];
  }));
  const data = Object.fromEntries(entries);
  resolveScenarios(data);
  const errors = validateData(data);
  if (errors.length) console.warn('Problemas nos dados:', errors);
  return data;
}

// Cenário que estende outro (modo livre dos capítulos 2 a 5, rodada 28): parte de uma cópia do cenário-base
// e troca as chaves dadas; uma chave com null é apagada (a campanha, o roteiro, o clima fixo, a semente).
// `base` guarda de onde veio. Chamado por loadData antes da conferência.
export function resolveScenarios(data) {
  for (const [id, scn] of Object.entries(data.scenarios || {})) {
    if (!scn.extends) continue;
    const from = data.scenarios[scn.extends];
    if (!from || from.extends) continue;   // a conferência acusa
    const out = JSON.parse(JSON.stringify(from));
    for (const [k, v] of Object.entries(scn)) {
      if (k === 'extends') continue;
      if (v === null) delete out[k]; else out[k] = v;
    }
    out.base = scn.extends;
    data.scenarios[id] = out;
  }
  return data;
}

// Verifica referências cruzadas. Retorna lista de mensagens (vazia = ok).
const RESOURCE_IDS = ['food', 'wood', 'clay', 'copper', 'salt', 'gold', 'pepper', 'silver', 'saltpeter', 'coal', 'iron', 'cotton', 'yarn', 'pounds', 'oil', 'uranium', 'water', 'capital'];   // o petróleo, da era 7 (rodada 40); o urânio, da era 10 (rodada 44); a água e o capital, do capítulo 8 (rodada 50)

// As fases do calendário de um cenário: as do bloco da região ou do capítulo, quando ele tem
// fases; senão, as do capítulo 1 (o capítulo 3 só troca o aviso da abertura).
function seasonPhasesOf(data, scn) {
  const sd = data.seasons, b = sd && scn ? sd[scn.region || 'ch' + scn.chapter] : null;
  return (b && b.phases) || (sd && sd.phases) || [];
}

export function validateData(data, locale = null) {
  const errs = [];
  const need = (cond, msg) => { if (!cond) errs.push(msg); };
  const keys = [];
  const costOk = (cost, what) => { for (const r of Object.keys(cost || {})) need(RESOURCE_IDS.includes(r) && cost[r] >= 0, `${what}: recurso desconhecido ou negativo ${r}`); };
  // Efeitos (técnicas, decretos, governantes, cerveja): o que cada tipo referencia existe.
  const WORK_KINDS = ['pasture', 'fishery', 'orchard'];
  const effectsOk = (list, what) => {
    for (const ef of list || []) {
      if (ef.type === 'seasonGather') need(!data.seasons || (data.seasons.phases || []).some((p) => p.id === ef.phase), `${what}: fase do ano desconhecida ${ef.phase}`);
      if (ef.type === 'workYieldMult') need(WORK_KINDS.includes(ef.work), `${what}: tipo de campo desconhecido ${ef.work}`);
      if (['tradePerBuilding', 'buildTimeMult', 'buildingCostMult', 'costGrowthFree', 'costGrowthMult'].includes(ef.type)) need(ef.building === 'all' || data.buildings[ef.building], `${what}: construção desconhecida ${ef.building}`);
      if (['unitStat', 'unitCostMult', 'unlockUnit'].includes(ef.type)) need(data.units[ef.unit], `${what}: unidade desconhecida ${ef.unit}`);
      if (ef.type === 'costResMult') need(RESOURCE_IDS.includes(ef.resource) && ['building', 'unit', 'tech', 'decree'].includes(ef.kind), `${what}: desconto inválido`);
      if (ef.type === 'decreeGroup') need(data.decrees && data.decrees.groups[ef.group], `${what}: grupo de decretos desconhecido ${ef.group}`);
      if (ef.type === 'decreeCostMult' && ef.group) need(data.decrees && data.decrees.groups[ef.group], `${what}: grupo de decretos desconhecido ${ef.group}`);
      if (ef.type === 'formationBonus') need(data.units[ef.unit] && ef.allies >= 1 && ef.radius > 0 && ef.attack > 0, `${what}: formação inválida`);
      if (ef.type === 'unitBonus') need(data.units[ef.unit] && (data.buildings[ef.target] || data.units[ef.target]) && ef.mult > 0, `${what}: bônus inválido`);
      if (ef.type === 'popCapAdd') need(ef.add > 0, `${what}: população adicional inválida`);
      if (ef.type === 'stage') need(ef.value >= 2 && ef.value <= 3, `${what}: fase desconhecida ${ef.value}`);
      if (ef.type === 'era') need(data.eras && (data.eras.eras || []).some((e) => e.n === ef.value), `${what}: era desconhecida ${ef.value}`);
      if (ef.type === 'grantUnits') need(data.units[ef.unit] && ef.count >= 1, `${what}: unidades dadas inválidas`);
      if (ef.type === 'grantResource') need(RESOURCE_IDS.includes(ef.resource) && ef.amount > 0, `${what}: recurso dado inválido`);
      // Capítulo 7 (rodada 49, core/space.js): confiabilidade dos lançamentos, chance do pouso e órbita dos satélites.
      if (ef.type === 'reliability') need(ef.add > 0 && ef.add < 1 && (!ef.payload || PAYLOADS.includes(ef.payload)), `${what}: confiabilidade inválida`);
      if (ef.type === 'landing') need(ef.add > 0 && ef.add < 1, `${what}: chance de pouso inválida`);
      if (ef.type === 'orbitKind') need(ORBIT_KINDS.includes(ef.value) && ef.value !== 'low', `${what}: órbita desconhecida ${ef.value}`);
      // Capítulo 8 (rodada 50, core/chips.js): rendimento inicial, aprendizado, perdas, chips por lâmina, preço, encomendas,
      // prêmio e água do lote.
      if (ef.type === 'yield') need(ef.add > 0 && ef.add < 1 && (!ef.unit || data.units[ef.unit]), `${what}: rendimento inválido`);
      if (['learnMult', 'scrapMult', 'diesMult', 'chipPriceMult', 'contractMult', 'rewardMult', 'lotWaterMult'].includes(ef.type)) need(ef.mult > 0 && (!ef.unit || data.units[ef.unit]), `${what}: multiplicador dos chips inválido`);
    }
  };
  for (const [id, b] of Object.entries(data.buildings)) {
    keys.push(b.nameKey, b.descKey);
    costOk(b.cost, `building ${id}`);
    costOk(b.repairCost, `building ${id} (reparo)`);
    for (const u of b.trains || []) need(data.units[u], `building ${id}: unidade desconhecida ${u}`);
    for (const t of b.researches || []) need(data.techs[t], `building ${id}: tecnologia desconhecida ${t}`);
    for (const t of b.requires || []) need(data.techs[t], `building ${id}: requisito desconhecido ${t}`);
    // Comércio: portador da construção ('boat' ou 'caravan', com uma unidade dessa classe nos
    // dados) e rotas do mesmo portador; Mercado: bloco `market` coerente.
    if (b.trade) {
      const carrier = b.trade.carrier || 'boat';
      need(['boat', 'caravan', 'train'].includes(carrier) && Object.values(data.units).some((u) => u.class === carrier), `building ${id}: portador inválido ${carrier}`);
      for (const r of b.trade.routes || []) if (data.trade && data.trade.routes[r]) need((data.trade.routes[r].carrier || 'boat') === carrier, `building ${id}: rota ${r} de outro portador`);
    }
    if (b.market) {
      const mk = b.market;
      need(mk.lot > 0 && mk.rate > 0 && mk.swing > 0 && mk.min > 0 && mk.min < 1 && mk.max > 1 && mk.recover > 0, `building ${id}: bloco market inválido`);
      need(Array.isArray(mk.resources) && mk.resources.length >= 2 && mk.resources.every((r) => RESOURCE_IDS.includes(r)), `building ${id}: recursos do mercado inválidos`);
    }
    if (b.historyRef) need(data.history.entries[b.historyRef], `building ${id}: referência histórica ausente ${b.historyRef}`);
    if (b.trade) {
      need(Array.isArray(b.trade.routes) && b.trade.routes.length > 0, `building ${id}: cais sem rotas`);
      for (const r of b.trade.routes || []) need(data.trade && data.trade.routes[r], `building ${id}: rota desconhecida ${r}`);
    }
    if (b.work) {
      // Campo de outro tipo: é um campo (trabalhado, pisável), de um tipo conhecido, com
      // rendimento base e fases do ano existentes.
      need(b.farm && b.walkable, `building ${id}: campo de outro tipo deve ser farm e walkable`);
      need(WORK_KINDS.includes(b.work.kind) && b.work.base > 0, `building ${id}: tipo de campo inválido`);
      for (const ph of Object.keys(b.work.phase || {})) need(!data.seasons || (data.seasons.phases || []).some((p) => p.id === ph), `building ${id}: fase do ano desconhecida ${ph}`);
      if (b.work.kind === 'orchard') need(b.work.waterNear > 0 && b.work.waterFar >= b.work.waterNear && b.waterWithin > 0, `building ${id}: palmeiral sem distâncias de água`);
    }
    if (b.beer) {
      need(b.beer.every > 0 && b.beer.food > 0 && b.beer.minFood >= b.beer.food && b.beer.lasts > 0 && Array.isArray(b.beer.effects) && b.beer.effects.length > 0, `building ${id}: cervejaria sem parâmetros`);
      effectsOk(b.beer.effects, `building ${id} (cerveja)`);
      keys.push('msg.beer', 'ui.beerOn', 'ui.beerOff');
    }
    if (b.maxCount !== undefined) need(b.maxCount >= 1, `building ${id}: maxCount inválido`);
    if (b.waterWithin !== undefined) need(b.waterWithin >= 1, `building ${id}: waterWithin inválido`);
    // Muralha e portão (rodada 6): um tile que bloqueia a passagem; o portão é muralha com passagem para o dono.
    if (b.wall) need(b.size === 1 && !b.walkable && b.hp > 0, `building ${id}: muralha deve ter um tile e bloquear`);
    if (b.gate) need(b.wall === true, `building ${id}: portão deve ser muralha`);
  }
  for (const [id, u] of Object.entries(data.units)) {
    keys.push(u.nameKey, u.descKey);
    costOk(u.cost, `unit ${id}`);
    for (const t of u.requires || []) need(data.techs[t], `unit ${id}: requisito desconhecido ${t}`);
    if (u.historyRef) need(data.history.entries[u.historyRef], `unit ${id}: referência histórica ausente ${u.historyRef}`);
    // Capítulo 7 (rodada 49): a carga da corrida espacial tem tipo conhecido e confiabilidade entre 0 e 1, nela e nos blocos.
    // Capítulo 8 (rodada 50): o lote da Fábrica de chips tem nó, degrau, chips por lâmina, rendimento e preço.
    for (const v of [u, ...Object.values(u).filter((x) => x && typeof x === 'object' && x.lot)]) {
      if (v.lot !== undefined) need(Number.isInteger(v.lot.tier) && v.lot.tier >= 1 && typeof v.lot.node === 'string' && v.lot.node && (v.dies ?? u.dies) > 0 && (v.yield ?? u.yield) > 0 && (v.yield ?? u.yield) < 1 && (v.price ?? u.price) > 0, `unit ${id}: lote de chips inválido`);
    }
    for (const v of [u, ...Object.values(u).filter((x) => x && typeof x === 'object' && x.payload)]) {
      if (v.payload !== undefined) need(PAYLOADS.includes(v.payload) && (v.reliability === undefined || (v.reliability > 0 && v.reliability < 1)), `unit ${id}: carga espacial inválida`);
    }
  }
  if (data.trade) {
    const td = data.trade;
    need(td.boat && td.boat.speed > 0 && td.boat.turnaround >= 0, 'trade: barco sem velocidade ou tempo de cais');
    need(!td.caravan || (td.caravan.speed > 0 && td.caravan.turnaround >= 0), 'trade: caravana sem velocidade ou tempo de carga');
    need(td.block && td.block.radius > 0 && td.block.quayRadius > 0 && td.block.seizeAfter > 0, 'trade: faltam raios de bloqueio ou prazo de apreensão');
    need(Object.keys(td.routes || {}).length > 0, 'trade: sem rotas');
    for (const [id, r] of Object.entries(td.routes || {})) {
      keys.push(r.nameKey, r.descKey);
      costOk(r.give, `route ${id} (give)`); costOk(r.get, `route ${id} (get)`);
      need((Object.keys(r.give || {}).length > 0 || r.free) && (r.once || Object.keys(r.get || {}).length > 0), `route ${id}: sem carga de ida ou de volta`);
      need(r.away >= 0, `route ${id}: estada inválida`);
      need(r.carrier === undefined || ['boat', 'caravan', 'train'].includes(r.carrier), `route ${id}: portador inválido ${r.carrier}`);
      need(r.raid === undefined || (r.raid >= 0 && r.raid < 1), `route ${id}: chance de saque inválida`);
      need(r.historyRef && data.history.entries[r.historyRef], `route ${id}: referência histórica ausente ${r.historyRef}`);
    }
    need(Object.values(data.units).some((u) => u.class === 'boat'), 'trade: nenhuma unidade da classe boat');
  }
  if (data.seasons) {
    // Estações: fases que somam o ano, uma só cheia, textos e parâmetros da cheia e da seca.
    const sd = data.seasons;
    need(sd.yearSeconds > 0, 'seasons: ano sem duração');
    need(Array.isArray(sd.phases) && sd.phases.length >= 2, 'seasons: faltam fases');
    const sum = (sd.phases || []).reduce((a, p) => a + (p.share || 0), 0);
    need(Math.abs(sum - 1) < 1e-6, 'seasons: as frações das fases não somam 1');
    need((sd.phases || []).filter((p) => p.flood).length === 1, 'seasons: deve haver exatamente uma fase de cheia');
    for (const p of sd.phases || []) {
      keys.push(p.nameKey, p.descKey, 'msg.season.' + p.id, 'ui.farmSeason.' + p.id);
      need(p.id && p.share > 0 && p.farmMult >= 0, `seasons: fase ${p.id} inválida`);
    }
    keys.push('ui.farmSeason.flooded');
    if (sd.noteKey) keys.push(sd.noteKey);
    // Calendários de outras regiões (bloco chN: as monções do capítulo 4; bloco de região: o Japão,
    // conferido desde a rodada 23). Um bloco sem fases só troca o aviso da abertura (capítulo 3).
    for (const [k, block] of Object.entries(sd)) {
      if (!/^ch[0-9]+$/.test(k) && !REGIONS.includes(k)) continue;
      if (block.noteKey) keys.push(block.noteKey);
      if (block.historyRef) need(data.history.entries[block.historyRef], `seasons ${k}: referência histórica ausente ${block.historyRef}`);
      if (block.flood) {
        // Cheia própria (o Níger): parâmetros, tecnologia que protege e aviso de chegada.
        const fl = block.flood;
        need(fl.riverDist >= 0 && fl.floodedMult >= 0 && fl.leach >= 0, `seasons ${k}: parâmetros da cheia inválidos`);
        need(!fl.protectedBy || data.techs[fl.protectedBy], `seasons ${k}: tecnologia protetora desconhecida`);
        if (fl.soonKey) keys.push(fl.soonKey);
      }
      if (block.climate) {
        // Clima próprio: chances que somam 1, tipos com textos, frações que fecham o ano nas fases do bloco, aviso e ficha.
        const cd = block.climate, phases = block.phases || sd.phases;
        const odds = Object.values(cd.odds || {}).reduce((a, b) => a + b, 0);
        need(Math.abs(odds - 1) < 1e-6, `seasons ${k}: as chances do clima não somam 1`);
        need(cd.kinds && cd.kinds[cd.firstYear || 'normal'], `seasons ${k}: clima do primeiro ano desconhecido`);
        for (const id of Object.keys(cd.odds || {})) need(cd.kinds && cd.kinds[id], `seasons ${k}: clima ${id} sem definição`);
        need(phases.some((p) => p.id === cd.announce), `seasons ${k}: fase do aviso do clima desconhecida`);
        need(cd.historyRef && data.history.entries[cd.historyRef], `seasons ${k}: referência histórica do clima ausente ${cd.historyRef}`);
        for (const [id, kd] of Object.entries(cd.kinds || {})) {
          keys.push(kd.nameKey, kd.descKey, kd.msgKey || 'msg.climate.' + id);
          const sum = phases.reduce((a, p) => a + ((kd.shares || {})[p.id] ?? p.share), 0);
          need(Math.abs(sum - 1) < 1e-6, `seasons ${k}: as frações do clima ${id} não somam 1`);
        }
      }
      if (!block.phases) continue;
      need(block.phases.filter((p) => p.flood).length <= 1, `seasons ${k}: mais de uma fase de cheia`);
      for (const p of block.phases) need(p.recession === undefined || p.recession > 0, `seasons ${k}: vazante inválida em ${p.id}`);
      const sum = block.phases.reduce((a, p) => a + (p.share || 0), 0);
      need(Math.abs(sum - 1) < 1e-6, `seasons ${k}: as frações das fases não somam 1`);
      for (const p of block.phases) {
        keys.push(p.nameKey, p.descKey, 'msg.season.' + p.id, 'ui.farmSeason.' + p.id);
        need(p.id && p.share > 0 && p.farmMult >= 0, `seasons ${k}: fase ${p.id} inválida`);
      }
    }
    need(sd.flood && sd.flood.riverDist >= 0 && sd.flood.floodedMult >= 0 && sd.flood.leach >= 0, 'seasons: faltam parâmetros da cheia');
    need(!sd.flood || !sd.flood.protectedBy || data.techs[sd.flood.protectedBy], 'seasons: tecnologia protetora desconhecida');
    need(sd.dry && sd.dry.watered >= 0 && sd.dry.near >= sd.dry.watered && sd.dry.nearMult >= 0 && sd.dry.farMult >= 0 && sd.dry.saltMult > 0, 'seasons: faltam parâmetros da seca');
    need(sd.historyRef && data.history.entries[sd.historyRef], `seasons: referência histórica ausente ${sd.historyRef}`);
    if (sd.climate) {
      // Clima por ano: chances que somam 1, tipos definidos com textos, frações por tipo que
      // fecham o ano, fase do aviso conhecida e ficha.
      const cd = sd.climate;
      const odds = Object.values(cd.odds || {}).reduce((a, b) => a + b, 0);
      need(Math.abs(odds - 1) < 1e-6, 'seasons: as chances do clima não somam 1');
      need(cd.kinds && cd.kinds[cd.firstYear || 'normal'], 'seasons: clima do primeiro ano desconhecido');
      for (const k of Object.keys(cd.odds || {})) need(cd.kinds && cd.kinds[k], `seasons: clima ${k} sem definição`);
      need((sd.phases || []).some((p) => p.id === cd.announce), 'seasons: fase do aviso do clima desconhecida');
      for (const [id, k] of Object.entries(cd.kinds || {})) {
        keys.push(k.nameKey, k.descKey, 'msg.climate.' + id);
        const sum = (sd.phases || []).reduce((a, p) => a + ((k.shares || {})[p.id] ?? p.share), 0);
        need(Math.abs(sum - 1) < 1e-6, `seasons: as frações do clima ${id} não somam 1`);
        need(k.riverDist === undefined || k.riverDist >= -1, `seasons: clima ${id} com distância do rio inválida`);
        need(k.harvestMult === undefined || k.harvestMult >= 0, `seasons: clima ${id} com colheita inválida`);
        need(k.leach === undefined || k.leach >= 0, `seasons: clima ${id} com lavagem inválida`);
      }
      need(cd.historyRef && data.history.entries[cd.historyRef], `seasons: referência histórica do clima ausente ${cd.historyRef}`);
      if (cd.drought) {
        // Secas seguidas: chances depois do ano seco, um passo por ano além do primeiro, textos e ficha.
        const dr = cd.drought, after = Object.values(dr.afterDry || {}).reduce((a, b) => a + b, 0);
        need(Math.abs(after - 1) < 1e-6, 'seasons: as chances depois do ano seco não somam 1');
        for (const k of Object.keys(dr.afterDry || {})) need(cd.kinds && cd.kinds[k], `seasons: clima ${k} sem definição`);
        need(cd.kinds && cd.kinds.dry && Array.isArray(dr.steps) && dr.steps.length > 0, 'seasons: secas seguidas sem ano seco ou sem passos');
        for (const st of dr.steps || []) {
          keys.push(st.nameKey, st.descKey, st.msgKey);
          need(st.harvestMult >= 0 && st.work > 0 && st.boat > 0 && st.foodPrice >= 1, 'seasons: passo de seca com multiplicador inválido');
          need(st.dry && st.dry.wateredMult >= st.dry.nearMult && st.dry.nearMult >= st.dry.farMult && st.dry.farMult >= 0 && st.dry.saltMult > 0, 'seasons: passo de seca com verão inválido');
        }
        keys.push('msg.climate.droughtOver', 'msg.boatsAground', 'why.riverLow', 'ui.boatsAground');
        need(dr.historyRef && data.history.entries[dr.historyRef], `seasons: referência histórica da seca ausente ${dr.historyRef}`);
      }
    }
  }
  for (const [id, t] of Object.entries(data.techs)) {
    keys.push(t.nameKey, t.descKey);
    costOk(t.cost, `tech ${id}`);
    for (const r of t.requires.techs || []) need(data.techs[r], `tech ${id}: requisito desconhecido ${r}`);
    for (const b of t.requires.buildings || []) need(data.buildings[b], `tech ${id}: construção desconhecida ${b}`);
    const where = Object.values(data.buildings).some((b) => (b.researches || []).includes(id) || Object.values(b).some((v) => v && Array.isArray(v.researches) && v.researches.includes(id)));   // bloco chN incluso
    need(where || t.scriptOnly || Object.values((data.trade && data.trade.routes) || {}).some((r) => r.once === id), `tech ${id}: nenhuma construção pesquisa esta tecnologia`);
    // Ramos excludentes são sempre mútuos: se A exclui B, B exclui A.
    for (const x of t.excludes || []) need(data.techs[x] && (data.techs[x].excludes || []).includes(id), `tech ${id}: exclusão com ${x} não é mútua`);
    if (t.historyRef) need(data.history.entries[t.historyRef], `tech ${id}: referência histórica ausente ${t.historyRef}`);
    effectsOk(t.effects, `tech ${id}`);
  }
  if (data.decrees) {
    for (const [id, grp] of Object.entries(data.decrees.groups)) {
      keys.push(grp.nameKey, grp.descKey);
      need(grp.stage >= 1, `decree group ${id}: fase inválida`);
      if (grp.building) { need(data.buildings[grp.building], `decree group ${id}: construção desconhecida ${grp.building}`); keys.push('why.decreeBuilding'); }
      for (const o of grp.options) need(data.decrees.decrees[o] && data.decrees.decrees[o].group === id, `decree group ${id}: opção inválida ${o}`);
    }
    for (const [id, d] of Object.entries(data.decrees.decrees)) {
      keys.push(d.nameKey, d.descKey);
      need(data.decrees.groups[d.group] && data.decrees.groups[d.group].options.includes(id), `decree ${id}: fora do grupo ${d.group}`);
      need(Array.isArray(d.effects) && d.effects.length > 0, `decree ${id}: sem efeitos`);
      if (d.historyRef) need(data.history.entries[d.historyRef], `decree ${id}: referência histórica ausente ${d.historyRef}`);
      effectsOk(d.effects, `decree ${id}`);
    }
  }
  if (data.diplomacy) {
    const dp = data.diplomacy;
    need(dp.messenger && dp.messenger.base >= 0 && dp.messenger.perTile >= 0 && dp.expiry > 0 && dp.answerCooldown >= 0, 'diplomacy: faltam emissário, prazo de resposta ou intervalo de recusa');
    need(dp.truce && dp.truce.term > 0 && dp.tribute && dp.tribute.amount > 0 && dp.tribute.every > 0 && dp.tribute.term > 0 && dp.treaty && dp.treaty.term > 0, 'diplomacy: prazos ou valores inválidos');
    need(dp.breach && dp.breach.compensation >= 0 && dp.breach.distrust >= 0, 'diplomacy: falta o custo de romper');
    for (const k of ['truce', 'demand', 'offer', 'treaty']) {
      const kd = dp.kinds && dp.kinds[k];
      need(kd && kd.nameKey && kd.descKey, `diplomacy: tipo ${k} sem textos`);
      if (kd) {
        keys.push(kd.nameKey, kd.descKey);
        need(kd.historyRef && data.history.entries[kd.historyRef], `diplomacy: tipo ${k} sem ficha ${kd.historyRef}`);
      }
    }
    // Diplomacia entre várias cidades (rodada 36, core/relations.js): prazos, os quatro tipos com textos e ficha, a
    // embaixada e a traição com ficha, a construção e a rota da embaixada, e o nome da rota para cada cidade da partida
    // livre do capítulo 1, onde ela vale.
    if (dp.many) {
      const M = dp.many;
      need(M.expiry > 0 && M.answerCooldown >= 0 && M.betrayal && M.betrayal.distrust >= 0, 'diplomacy.many: prazos inválidos');
      for (const k of ['peace', 'alliance', 'war', 'leave']) {
        const kd = M.kinds && M.kinds[k];
        need(kd && kd.nameKey && kd.descKey && kd.historyRef && data.history.entries[kd.historyRef], `diplomacy.many: tipo ${k} sem textos ou ficha`);
        if (kd) keys.push(kd.nameKey, kd.descKey, 'dip.m.do.' + k);
      }
      for (const part of ['embassy', 'betrayal']) need(M[part] && M[part].historyRef && data.history.entries[M[part].historyRef], `diplomacy.many: ${part} sem ficha`);
      const eb = data.buildings.embassy;
      need(eb && eb.embassy === true && eb.buildable === false && eb.size >= 1, 'diplomacy.many: falta a construção embassy');
      const er = data.trade && data.trade.routes.embassy;
      need(er && er.ally === true && er.carrier === 'caravan' && er.get && er.get.copper > 0 && er.perTile >= 0, 'diplomacy.many: falta a rota embassy');
      for (const scn of Object.values(data.scenarios)) {
        if (scn.chapter === 1 && scn.map && scn.map.kind === 'procedural') for (const p of scn.players) keys.push('route.embassy.' + p.faction);
      }
      keys.push('dip.m.intro', 'dip.m.in.peace', 'dip.m.in.alliance', 'dip.m.out.travelling', 'dip.m.out.pending', 'dip.m.state.war', 'dip.m.state.peace', 'dip.m.state.alliance',
        'dip.m.power.weaker', 'dip.m.power.stronger', 'dip.m.power.equal', 'dip.m.embassy.mine', 'dip.m.embassy.mineNone', 'dip.m.embassy.theirs', 'dip.m.embassy.theirsNone',
        'dip.m.traitor', 'dip.m.person', 'dip.m.cities', 'dip.m.betrayHint', 'dip.m.learnPacts', 'dip.m.learnEmbassy', 'dip.m.learnEnvoys',
        'dip.m.a.otherFront', 'dip.m.a.commonEnemy', 'dip.m.a.threat', 'dip.m.r.traitor', 'dip.m.r.tooWeak', 'dip.m.r.noNeed', 'dip.m.r.allyAtWar', 'dip.m.r.bigBloc', 'dip.m.r.freshWar',
        'why.relNotWar', 'why.relNeedPeace', 'why.relAllied', 'why.relAtWar', 'why.relLeaveFirst', 'why.relNotAllied', 'why.relNoEmbassy', 'why.relNotYourCity', 'why.relPeace',
        'msg.rel.peace', 'msg.rel.alliance', 'msg.rel.war', 'msg.rel.left', 'msg.rel.betrayal', 'msg.rel.in', 'msg.rel.sent',
        'cmd.betray', 'cmd.betrayConfirm', 'cmd.betray.desc', 'ui.atPeace', 'ui.embassyIn', 'help.relations',
        'menu.freeDiplomacy', 'menu.diplomacy.free', 'menu.diplomacy.teams', 'menu.diplomacyNote', 'menu.dipIntroFfa', 'menu.dipIntroTeams', 'mp.dipFree', 'ui.relLine', 'ui.relNone');
    }
  }
  // Civilizações (rodada 37, core/civs.js): cada uma com nome, facções conhecidas e só dela, bloco regional válido, eras
  // de 1 a 5 em ordem, lugar no globo e raio da região; cada cidade da partida livre do capítulo 1 numa civilização.
  if (data.civilizations) {
    const CV = data.civilizations, seen = new Map();
    need(CV.historyRef && data.history.entries[CV.historyRef], 'civilizations: ficha ausente');
    need(Array.isArray(CV.order) && CV.order.every((id) => CV.civs[id]) && Object.keys(CV.civs).every((id) => CV.order.includes(id)), 'civilizations: a ordem não lista todas');
    for (const [id, c] of Object.entries(CV.civs || {})) {
      keys.push(c.nameKey);
      need(Array.isArray(c.factions) && c.factions.length > 0, `civ ${id}: sem facções`);
      for (const f of c.factions || []) {
        need(data.factions[f], `civ ${id}: facção desconhecida ${f}`);
        need(!seen.has(f), `civ ${id}: facção ${f} já está em ${seen.get(f)}`);
        seen.set(f, id);
        if (data.trade && data.trade.routes && data.trade.routes.embassy) keys.push('route.embassy.' + f);   // a rota até a embaixada numa cidade desta civilização
      }
      need(c.block === null || ['ch3', 'ch4', 'jp'].includes(c.block), `civ ${id}: bloco regional inválido ${c.block}`);
      const max = (data.eras && data.eras.max) || 5;
      need(Array.isArray(c.eras) && c.eras[0] >= 1 && c.eras[1] >= c.eras[0] && c.eras[1] <= max, `civ ${id}: eras inválidas`);
      need(Array.isArray(c.at) && Math.abs(c.at[0]) <= 180 && Math.abs(c.at[1]) <= 90 && c.zoom > 0, `civ ${id}: lugar no globo inválido`);
    }
    for (const scn of Object.values(data.scenarios)) {
      if (scn.mode === 'alternative' && scn.chapter === 1 && scn.map && scn.map.kind === 'procedural') for (const p of scn.players) need(seen.has(p.faction), `civilizations: a cidade ${p.faction} da partida livre não está em nenhuma civilização`);
    }
    keys.push('civ.title', 'civ.intro', 'civ.taken', 'civ.world', 'civ.region', 'civ.existed', 'civ.alternative', 'civ.factionsOf', 'civ.package', 'civ.packageNote',
      'civ.history', 'civ.rulesNote', 'civ.choose', 'civ.close', 'civ.yours', 'civ.othersLabel', 'civ.othersDefault', 'civ.othersRandom', 'civ.button', 'civ.introLine', 'civ.introAlt', 'civ.introAltOne',
      'civ.noRulers', 'civ.dragHint', 'civ.globeAlt', 'mp.civ', 'mp.civAi', 'mp.civRandom', 'help.civs');
  }
  for (const [id, h] of Object.entries(data.history.entries)) {
    need(h.sources && h.sources.length, `history ${id}: sem fontes`);
    need(h.period && h.region && h.certainty && h.status, `history ${id}: faltam período/região/certeza/status`);
  }
  for (const [id, c] of Object.entries(data.campaigns)) {
    // Progressão: herança (bônus por objetivo cumprido, em recursos conhecidos) e epílogo com fontes.
    if (c.legacy) for (const [obj, b] of Object.entries(c.legacy.bonuses || {})) {
      need(c.missions.some((m) => m.objectives.some((o) => o.id === obj)), `campaign ${id}: herança de objetivo desconhecido ${obj}`);
      costOk(b, `campaign ${id} legacy ${obj}`);
    }
    if (c.legacy && c.legacy.noteKey) keys.push(c.legacy.noteKey);
    // Capítulo 7 (rodada 49): a herança pela mesma potência, com os textos do capítulo no lugar dos de cidade e lado.
    if (c.legacy) keys.push(c.legacy.techsKey, c.legacy.switchedKey, c.legacy.knownKey);
    keys.push(c.hintKey);
    if (c.followFaction) need(c.legacy && !c.legacy.acrossFactions, `campaign ${id}: a herança pela mesma potência não segue o lado`);
    if (c.legacy && c.legacy.historyRef) need(data.history.entries[c.legacy.historyRef], `campaign ${id}: ficha da herança ausente ${c.legacy.historyRef}`);
    if (c.epilogue) {
      keys.push(c.epilogue.titleKey, c.epilogue.textKey);
      for (const r of c.epilogue.refs || []) need(data.history.entries[r], `campaign ${id}/epilogue: referência ausente ${r}`);
    }
    for (const m of c.missions) {
      for (const ev of m.events) if (ev.trigger && ev.trigger.type === 'prev' && ev.trigger.victoryType) need(['conquest', 'monument', 'treaty', 'empire', 'survive', 'chain', 'cargo', 'space', 'chips'].includes(ev.trigger.victoryType), `campaign ${id}/${ev.id}: vitória anterior desconhecida ${ev.trigger.victoryType}`);
      need(data.scenarios[m.scenario], `campaign ${id}/${m.id}: cenário desconhecido ${m.scenario}`);
      for (const ev of m.events) for (const r of ev.refs || []) need(data.history.entries[r], `campaign ${id}/${ev.id}: referência ausente ${r}`);
      keys.push(m.titleKey, ...m.objectives.map((o) => o.textKey), ...m.events.flatMap((e) => [e.titleKey, e.textKey]));
      // Passos do tutorial: textos do guia, fontes e tropas que entram em cena.
      for (const o of m.objectives) {
        keys.push(o.infoKey, o.progressKey, ...(o.guide || []).map((s) => s.key));
        for (const r of o.refs || []) need(data.history.entries[r], `campaign ${id}/${o.id}: referência ausente ${r}`);
        if (o.spawn) need(data.units[o.spawn.unit] && o.spawn.at && o.spawn.count > 0, `campaign ${id}/${o.id}: tropas inválidas`);
        if (o.tech) need(data.techs[o.tech], `campaign ${id}/${o.id}: tecnologia desconhecida ${o.tech}`);
        if (o.building) need(data.buildings[o.building], `campaign ${id}/${o.id}: construção desconhecida ${o.building}`);
        if (o.decree) need(data.decrees && data.decrees.decrees[o.decree], `campaign ${id}/${o.id}: decreto desconhecido ${o.decree}`);
        if (o.type === 'tributeReceived') need(o.amount > 0, `campaign ${id}/${o.id}: tributo sem valor`);
        if (o.type === 'imported') need(RESOURCE_IDS.includes(o.res) && o.amount > 0, `campaign ${id}/${o.id}: importação sem recurso ou valor`);
        if (o.type === 'spaceLaunch') need(PAYLOADS.includes(o.payload), `campaign ${id}/${o.id}: carga espacial desconhecida ${o.payload}`);
        if (o.type === 'spaceLink') need(o.seconds > 0, `campaign ${id}/${o.id}: transmissão sem prazo`);
        if (o.type === 'chipsYield') need(data.units[o.unit] && (data.units[o.unit].lot || Object.values(data.units[o.unit]).some((x) => x && x.lot)) && o.min > 0 && o.min < 1, `campaign ${id}/${o.id}: rendimento pedido inválido`);
      }
      for (const ev of m.events) if (ev.trigger && ev.trigger.type === 'trade' && ev.trigger.route) need(data.trade && data.trade.routes[ev.trigger.route], `campaign ${id}/${ev.id}: rota desconhecida ${ev.trigger.route}`);
      for (const ev of m.events) if (ev.trigger && ev.trigger.type === 'season') need(data.seasons && seasonPhasesOf(data, data.scenarios[m.scenario]).some((p) => p.id === ev.trigger.phase) && data.scenarios[m.scenario] && data.scenarios[m.scenario].seasons !== false, `campaign ${id}/${ev.id}: estação desconhecida ou cenário sem estações ${ev.trigger.phase}`);
      for (const ev of m.events) if (ev.trigger && ev.trigger.type === 'climate' && ev.trigger.streak) {
        // Seca seguida num evento: a lista de clima da missão tem de chegar a tantos anos.
        let run = 0, best = 0;
        for (const c of (data.scenarios[m.scenario] && data.scenarios[m.scenario].climate) || []) { run = c === ev.trigger.kind ? run + 1 : 0; best = Math.max(best, run); }
        need(best >= ev.trigger.streak, `campaign ${id}/${ev.id}: a missão nunca chega a ${ev.trigger.streak} anos seguidos de ${ev.trigger.kind}`);
      }
      for (const ev of m.events) if (ev.trigger && ev.trigger.type === 'climate') need(data.seasons && data.seasons.climate && data.seasons.climate.kinds[ev.trigger.kind] && data.scenarios[m.scenario] && data.scenarios[m.scenario].seasons !== false, `campaign ${id}/${ev.id}: clima desconhecido ou cenário sem estações ${ev.trigger.kind}`);
    }
  }
  for (const [id, scn] of Object.entries(data.scenarios)) {
    if (scn.extends) need(false, `scenario ${id}: estende ${scn.extends}, que não existe ou também estende outro`);
    if (scn.base) need(!scn.campaign && !scn.script, `scenario ${id}: a partida livre não leva campanha nem roteiro`);
    if (scn.campaign) {
      const camp = data.campaigns[scn.campaign[0]];
      need(camp, `scenario ${id}: campanha desconhecida ${scn.campaign[0]}`);
      if (camp) need(camp.missions.some((m) => m.id === scn.campaign[1] && m.scenario === id), `scenario ${id}: missão ${scn.campaign[1]} não aponta para este cenário`);
    }
    keys.push(scn.titleKey, scn.introKey, scn.factKey, scn.simKey, scn.outcomeKey, scn.map && scn.map.noticeKey);
    if (scn.eraKey) keys.push(scn.eraKey, scn.eraKey + '.desc');   // capítulo 8 (rodada 51): o nome do tempo na barra de cima, no lugar da era 10
    // Capítulo 6 (rodada 48): a era fixa da missão (core/eras.js, scenarioEras), as linhas prontas de trincheira e arame
    // (provinces.placeWorks), os passos do roteiro que se repetem, a sede de cada lado e os textos próprios das vitórias.
    if (scn.eras) need(Number.isInteger(scn.eras.start) && scn.eras.start >= 1 && (!data.eras || scn.eras.start <= data.eras.max) && (scn.eras.max === undefined || (scn.eras.max >= scn.eras.start && (!data.eras || scn.eras.max <= data.eras.max))), `scenario ${id}: era fixa inválida`);
    for (const wk of (scn.map && scn.map.works) || []) need(data.buildings[wk.type] && data.buildings[wk.type].walkable && [1, 2].includes(wk.owner) && Array.isArray(wk.line) && wk.line.length >= 2 && wk.line.every((pt) => pt.length === 2), `scenario ${id}: linha pronta inválida ${wk.type}`);
    for (const a of scn.script || []) {
      if (a.every) need(a.every > 0 && (!a.until || a.until >= a.at), `scenario ${id}: passo repetido inválido ${a.id}`);
      if (a.whileCity) need(scn.map && (scn.map.cities || []).some((c) => c.id === a.whileCity.city) && [1, 2].includes(a.whileCity.owner), `scenario ${id}: condição de cidade inválida ${a.id}`);
      keys.push(a.notifyKey, a.againKey);
    }
    for (const p of scn.players || []) keys.push(p.siteKey);
    if (scn.front) keys.push('ui.cityHeld.fr', 'ui.empireNeed.fr');   // a barra e o painel chamam as cidades de vilas e fortes
    for (const k of Object.values(scn.victoryKeys || {})) keys.push(k + '.goal', k + '.done');
    if (scn.empire && scn.empire.key) keys.push(scn.empire.key + '.goal', scn.empire.key + '.done');
    if (scn.empire && scn.empire.only) need(scn.empire.only.every((pid) => pid >= 1 && pid <= scn.players.length), `scenario ${id}: domínio para jogador inexistente`);
    // Capítulo 7 (rodada 49, core/space.js): a meta da corrida espacial, os prazos das órbitas e as obras prontas no mapa.
    if (scn.space) {
      const S = scn.space;
      need(['orbit', 'link', 'moon'].includes(S.goal) && (scn.victory || []).includes('space') && scn.peace, `scenario ${id}: corrida espacial sem meta, sem a vitória 'space' ou sem paz`);
      if (S.goal === 'link') need(S.link && S.link.seconds > 0 && S.link.minGap > 0, `scenario ${id}: transmissão sem prazo ou distância`);
      if (S.goal === 'moon') need(S.voyage > 0 && S.landing > 0 && S.landing < 1, `scenario ${id}: viagem à Lua sem duração ou chance de pouso`);
      for (const [k, t] of Object.entries(S.tracks || {})) need(ORBIT_KINDS.includes(k) && (t.r === undefined || t.r > 0), `scenario ${id}: órbita desconhecida ${k}`);
      need(!S.station || data.buildings[S.station], `scenario ${id}: estação terrena desconhecida ${S.station}`);
      keys.push('why.voyage', 'msg.space.fail', 'msg.space.rival.fail', 'msg.space.landed', 'msg.space.rival.landed', 'msg.space.abort', 'msg.space.rival.abort', 'msg.space.linkOn',
        ...PAYLOADS.flatMap((k) => ['msg.space.ok.' + k, 'msg.space.rival.ok.' + k]), 'vic.space.short',
        ...['launches', 'link', 'moon', 'voyage', 'noContact', 'rivalVoyage', 'rel', 'landing', 'lastOk', 'lastFail', 'contact', 'noMoon', 'netOn', 'netOff', 'sat', 'noSat'].map((k) => 'ui.space.' + k));   // ui/space-status.js
    }
    // Capítulo 8 (rodada 50, core/chips.js): a meta, as encomendas (lote mínimo, chips pedidos, cliente) e os choques.
    if (scn.chips) {
      const S = scn.chips, U = dataForChapter(data, scn.chapter, scn.region).units;
      need(S.goal >= 1 && (scn.victory || []).includes('chips') && scn.peace && Array.isArray(S.contracts) && S.contracts.length >= S.goal, `scenario ${id}: corrida dos chips sem meta, sem a vitória 'chips', sem paz ou com encomendas de menos`);
      for (const c of S.contracts) {
        need(c.id && U[c.unit] && U[c.unit].lot && c.chips > 0 && c.at >= 0 && (!c.limit || c.limit > 0), `scenario ${id}: encomenda inválida ${c.id}`);
        keys.push(c.clientKey);
      }
      for (const sh of S.shocks || []) {
        need(sh.id && sh.at >= 0 && (!sh.faction || data.factions[sh.faction]) && ['stop', 'water', 'cost', 'price'].some((k) => sh[k]), `scenario ${id}: choque inválido ${sh.id}`);
        need((!sh.water || sh.water.mult > 0) && (!sh.price || sh.price.mult > 0) && (!sh.cost || (sh.cost.mult > 0 && (!sh.cost.unless || data.techs[sh.cost.unless]))), `scenario ${id}: choque com valor inválido ${sh.id}`);
        keys.push(sh.notifyKey, sh.endKey);
      }
      keys.push('msg.chips.open', 'msg.chips.won', 'msg.chips.rival.won', 'msg.chips.lapsed', 'msg.chips.scrap', 'vic.chips.short',
        ...['open', 'next', 'wins', 'yield', 'lastOk', 'lastLost', 'clean', 'stop', 'price', 'water', 'share', 'left', 'lostTag'].map((k) => 'ui.chips.' + k));   // ui/chips-status.js
    }
    for (const st of (scn.map && scn.map.sites) || []) need(data.buildings[st.type] && [1, 2].includes(st.owner) && st.x >= 0 && st.y >= 0, `scenario ${id}: obra pronta inválida ${st.type}`);
    for (const v of scn.victory || []) {
      need(['conquest', 'monument', 'treaty', 'empire', 'survive', 'chain', 'cargo', 'space', 'chips'].includes(v), `scenario ${id}: vitória desconhecida ${v}`);
      keys.push('vic.' + v + '.goal', 'vic.' + v + '.done');
      if (v === 'treaty') need(scn.map && scn.map.guedena, `scenario ${id}: vitória por tratado exige Gu'edena no mapa`);
    }
    for (const l of (scn.map && scn.map.labels) || []) keys.push(l.key);
    // Clima fixado por ano (missões): cada entrada é um clima conhecido; o primeiro ano é o normal.
    if (scn.climate) {
      need(Array.isArray(scn.climate) && scn.seasons !== false && data.seasons && data.seasons.climate, `scenario ${id}: lista de clima sem estações`);
      for (const c of scn.climate || []) need(data.seasons && data.seasons.climate && data.seasons.climate.kinds[c], `scenario ${id}: clima desconhecido ${c}`);
      {
        const dr = data.seasons && data.seasons.climate && data.seasons.climate.drought;
        let run = 0;
        for (const c of scn.climate || []) { run = c === 'dry' ? run + 1 : 0; need(!dr || run <= dr.steps.length + 1, `scenario ${id}: seca seguida mais longa que os passos definidos`); }
      }
      need(!Array.isArray(scn.climate) || scn.climate[0] === (data.seasons && data.seasons.climate && data.seasons.climate.firstYear || 'normal'), `scenario ${id}: o primeiro ano deve ser o clima comum`);
    }
    for (const [vid, v] of Object.entries(scn.mapVariants || {})) { keys.push(v.nameKey); need(v.nameKey, `scenario ${id}: variante ${vid} sem nome`); }
    scn.players.forEach((p, i) => {
      need(data.factions[p.faction], `scenario ${id}: facção desconhecida ${p.faction}`);
      if (p.ruler) {
        const r = data.rulers && data.rulers.rulers[p.ruler];
        need(r, `scenario ${id}: governante desconhecido ${p.ruler}`);
        if (r) need(r.faction === p.faction, `scenario ${id}: governante ${p.ruler} não é de ${p.faction}`);
      }
      if (p.aiLevel) need(['easy', 'normal', 'hard'].includes(p.aiLevel), `scenario ${id}: nível de IA inválido no jogador ${i + 1}`);
    });
  }
  if (data.rulers) {
    for (const [id, r] of Object.entries(data.rulers.rulers)) {
      keys.push(r.nameKey, r.titleKey, r.bioKey, r.traitKey);
      need(data.factions[r.faction], `ruler ${id}: facção desconhecida ${r.faction}`);
      need(r.period && Array.isArray(r.effects) && r.effects.length > 0, `ruler ${id}: faltam período ou efeitos`);
      need(r.historyRef && data.history.entries[r.historyRef], `ruler ${id}: referência histórica ausente ${r.historyRef}`);
    }
  }
  // Cargos e pessoas (data/people.json): cada cargo tem construção, custo, efeitos, ficha e um
  // titular por facção; cada pessoa tem facção, período, ficha e, se for governante também, o id dele.
  if (data.people) {
    const pd = data.people;
    need(pd.slotsByStage && pd.switchCooldown > 0, 'people: faltam vagas por fase ou intervalo');
    for (const [id, post] of Object.entries(pd.posts || {})) {
      keys.push(post.nameKey, post.descKey);
      need(data.buildings[post.building], `post ${id}: construção desconhecida ${post.building}`);
      costOk(post.cost, `post ${id}`);
      need(Array.isArray(post.effects) && post.effects.length > 0, `post ${id}: sem efeitos`);
      effectsOk(post.effects, `post ${id}`);
      need(post.historyRef && data.history.entries[post.historyRef], `post ${id}: referência histórica ausente ${post.historyRef}`);
      for (const [fac, pe] of Object.entries(post.holders || {})) {
        need(data.factions[fac], `post ${id}: facção desconhecida ${fac}`);
        need(pd.people[pe] && pd.people[pe].faction === fac, `post ${id}: titular inválido ${pe} para ${fac}`);
      }
      for (const [fac, f] of Object.entries(data.factions)) if (!f.chapter && !post.chapter) need(post.holders && post.holders[fac], `post ${id}: sem titular para ${fac}`);   // no capítulo 2 só há cargo com pessoa documentada
      // Civilizações (rodada 37): o titular sem nome, de qualquer facção, para a facção sem pessoa documentada no cargo.
      if (post.anon !== undefined) need(pd.people[post.anon] && pd.people[post.anon].anyFaction && pd.people[post.anon].anonymous, `post ${id}: titular sem nome inválido ${post.anon}`);
      if (!post.chapter) need(post.anon, `post ${id}: sem titular sem nome para as civilizações`);
    }
    for (const [id, pe] of Object.entries(pd.people || {})) {
      keys.push(pe.nameKey, pe.titleKey, pe.bioKey);
      need(pe.anyFaction || data.factions[pe.faction], `person ${id}: facção desconhecida ${pe.faction}`);
      need(pe.period, `person ${id}: sem período`);
      need(pe.historyRef && data.history.entries[pe.historyRef], `person ${id}: referência histórica ausente ${pe.historyRef}`);
      if (pe.ruler) need(data.rulers && data.rulers.rulers[pe.ruler], `person ${id}: governante desconhecido ${pe.ruler}`);
    }
  }
  // Formação em linha e ataques repelidos (data/combat.json): passo, posto, largura, classes que
  // formam, muro de escudos e os parâmetros do ataque repelido, cada bloco com a sua ficha.
  if (data.combat) {
    const f = data.combat.formation, r = data.combat.raid;
    need(f && f.pace > 0 && f.hold > 0 && f.width >= 1 && (f.spacing === undefined || f.spacing > 0), 'combat: formação sem passo, posto ou largura');
    need(f && Array.isArray(f.classes) && f.classes.length > 0 && f.classes.every((c) => Object.values(data.units).some((u) => u.class === c)), 'combat: classes da formação desconhecidas');
    need(f && f.shieldWall && f.shieldWall.armor > 0 && f.shieldWall.allies >= 1 && f.shieldWall.radius > 0 && Array.isArray(f.shieldWall.classes), 'combat: muro de escudos inválido');
    need(f && f.historyRef && data.history.entries[f.historyRef], 'combat: ficha da formação ausente');
    need(r && r.radius > 0 && r.clearAfter > 0 && r.counterWindow > 0 && r.counterMin >= 1, 'combat: parâmetros do ataque repelido inválidos');
    need(r && r.historyRef && data.history.entries[r.historyRef], 'combat: ficha do contra-ataque ausente');
    keys.push('cmd.formation', 'cmd.formation.desc', 'ui.formation', 'ui.formationOn', 'why.noSoldiers', 'msg.repelled', 'msg.counterAttack', 'end.repelled', 'end.counter', 'help.formation');
    // Contra-unidades (rodada 27): grupos de unidades que existem, ficha, e bônus só contra unidades ou construções.
    const ct = data.combat.counters;
    if (ct) {
      need(ct.historyRef && data.history.entries[ct.historyRef], 'combat: ficha das contra-unidades ausente');
      need(ct.groups && Object.values(ct.groups).every((ts) => Array.isArray(ts) && ts.every((t) => data.units[t])), 'combat: grupo de contra-unidade com unidade desconhecida');
      for (const [id, u] of Object.entries(data.units)) for (const k of ['bonus', 'bonusLoose']) for (const [t, m] of Object.entries(u[k] || {})) need((data.units[t] || data.buildings[t]) && m > 0, `${id}: ${k} contra ${t} inválido`);
      keys.push('ui.strongVs', 'ui.weakVs', 'ui.vsItem', 'ui.vsLoose', 'ui.countersShort', 'ui.vsLooseShort', 'help.counters');
    }
    const rp = data.combat.repair, sg = data.combat.siege;
    need(rp && rp.costFrac > 0 && rp.timeMult > 0 && rp.quiet >= 0, 'combat: parâmetros do reparo inválidos');
    need(rp && rp.historyRef && data.history.entries[rp.historyRef], 'combat: ficha do reparo ausente');
    need(sg && sg.radius > 0 && sg.min >= 1 && sg.after > 0 && sg.clearAfter > 0 && sg.foodMult > 0 && sg.foodMult < 1 && sg.starveAfter > 0 && sg.starveEvery > 0, 'combat: parâmetros do cerco inválidos');
    need(sg && sg.historyRef && data.history.entries[sg.historyRef], 'combat: ficha do cerco ausente');
    keys.push('cmd.repair', 'cmd.repair.desc', 'status.repairing', 'why.noRepair', 'msg.repairNoRes', 'msg.siegeStart', 'msg.siegeEnd', 'msg.siegeRival', 'msg.starved', 'ui.siegeOn', 'ui.siegeHunger', 'end.sieges', 'end.starved', 'end.repaired', 'help.repair', 'help.siege');
  }
  // Escada e torre (data/units.json, classe siege; data/combat.json, bloco scale).
  if (data.combat && data.combat.scale) {
    const sc = data.combat.scale;
    need(Array.isArray(sc.classes) && sc.classes.length > 0 && sc.classes.every((c) => Object.values(data.units).some((u) => u.class === c)) && sc.freeRadius > 0, 'combat: parâmetros da escalada inválidos');
    need(sc.historyRef && data.history.entries[sc.historyRef], 'combat: ficha da escalada ausente');
    for (const [id, u] of Object.entries(data.units)) if (u.class === 'siege') need(u.scale && u.scale.setup > 0 && u.scale.climb > 0 && u.scale.climb <= 100 && !u.attack, `unit ${id}: engenho sem bloco scale válido`);
    keys.push('cmd.scale', 'cmd.scale.desc', 'mode.scale', 'status.scaling', 'status.scaleUp', 'why.noWall', 'msg.ladderUp', 'msg.scaleUp', 'msg.scaleNoPath', 'end.scaled', 'help.scale');
  }
  // Relevo (rodada 31; data/combat.json, bloco relief): números da colina, a ficha e os textos.
  if (data.combat && data.combat.relief) {
    const rl = data.combat.relief;
    need(rl.sight >= 0 && rl.range >= 0 && rl.minRange > 0 && rl.downhill >= 1 && rl.uphill > 0 && rl.uphill <= 1, 'combat: parâmetros do relevo inválidos');
    need(rl.historyRef && data.history.entries[rl.historyRef], 'combat: ficha do relevo ausente');
    keys.push('menu.freeRelief', 'menu.relief.hills', 'menu.relief.flat', 'menu.reliefIntro', 'ui.reliefLine', 'ui.reliefTitle', 'ui.onHill', 'help.relief');
  }
  // Cidades submetidas e capítulo 2 (data/provinces.json; cenários com map.cities).
  if (data.provinces) {
    const P = data.provinces;
    need(data.buildings[P.building] && data.buildings[P.building].buildable === false, 'provinces: construção da cidade inválida');
    need(data.factions[P.neutralFaction], 'provinces: facção neutra desconhecida');
    need(P.historyRef && data.history.entries[P.historyRef], 'provinces: ficha ausente');
    need(P.loyalty && P.loyalty.decay > 0 && P.loyalty.radius > 0 && P.tribute && P.tribute.every > 0 && P.capture && P.empire && P.empire.hold > 0 && P.raze && P.revolt && P.revolt.rebels >= 1, 'provinces: parâmetros inválidos');
    for (const [id, gv] of Object.entries(P.governors || {})) {
      keys.push(gv.nameKey, gv.descKey);
      costOk(gv.cost, `governor ${id}`);
      need(gv.tributeMult > 0 && gv.decayMult > 0, `governor ${id}: multiplicadores inválidos`);
      need(gv.historyRef && data.history.entries[gv.historyRef], `governor ${id}: ficha ausente`);
    }
    for (const [fid, f] of Object.entries(data.factions)) if (f.governorKey) keys.push(f.governorKey);
    for (const [id, scn] of Object.entries(data.scenarios)) {
      if (!scn.map || !scn.map.cities) continue;
      const known = scn.map.cities.map((c) => c.id);
      need(new Set(known).size === known.length, `scenario ${id}: cidade repetida`);
      for (const isl of scn.map.islands || []) need((isl.city ? known.includes(isl.city) : isl.x >= 0 && isl.y >= 0) && isl.r >= 4.5 && isl.channel >= 0, `scenario ${id}: ilha inválida ${isl.city || isl.x + ',' + isl.y}`);
      for (const c of scn.map.cities) { keys.push('city.' + c.id); need([undefined, 1, 2].includes(c.owner), `scenario ${id}: dono inválido de ${c.id}`); }
      for (const a of scn.script || []) for (const c of a.cities || []) need(known.includes(c), `scenario ${id}: roteiro cita cidade desconhecida ${c}`);
      for (const a of scn.script || []) if (a.army) need([1, 2].includes(a.army.owner) && Object.keys(a.army.units).every((u) => data.units[u]) && a.army.at.length === 2, `scenario ${id}: reforço inválido ${a.id}`);
      for (const a of scn.script || []) if (a.visit) need(data.units[a.visit.unit] && known.includes(a.visit.city) && a.visit.stay > 0 && a.visit.at.length === 2, `scenario ${id}: visita inválida ${a.id}`);
      for (const a of scn.script || []) if (a.raid) { need(data.units[a.raid.unit], `scenario ${id}: incursão com unidade desconhecida ${a.raid.unit}`); need(known.includes(a.raid.target), `scenario ${id}: incursão contra cidade desconhecida ${a.raid.target}`); }
      // Rede de caravanas (capítulo 3): trechos entre cidades que existem, tipos conhecidos, cargas com pedágio.
      if (scn.network) {
        need(data.network, `scenario ${id}: rede sem data/network.json`);
        for (const [a, b, kind] of scn.network.links) { need(known.includes(a) && known.includes(b), `scenario ${id}: trecho entre cidades desconhecidas ${a}-${b}`); need(['land', 'desert', 'river', 'sea'].includes(kind), `scenario ${id}: tipo de trecho desconhecido ${kind}`); }
        for (const f of scn.network.flows) { need(known.includes(f.from) && known.includes(f.to) && f.every > 0, `scenario ${id}: fluxo inválido ${f.from}-${f.to}`); for (const r of [f.go, f.back]) need(data.network && data.network.toll[r] > 0 && data.network.cargo[r] > 0, `scenario ${id}: carga sem pedágio ${r}`); }
        for (const e of scn.network.ends || []) need(known.includes(e), `scenario ${id}: ponta desconhecida ${e}`);
      }
      if ((scn.victory || []).includes('chain')) need(scn.network && scn.network.ends && scn.network.ends.length === 2, `scenario ${id}: vitória pela cadeia sem as duas pontas`);
      if ((scn.victory || []).includes('survive')) need(scn.survive && (scn.survive.years > 0 || scn.survive.seconds > 0) && scn.survive.player, `scenario ${id}: resistência sem prazo`);
      if ((scn.victory || []).includes('empire')) need(!scn.empire || scn.empire.need <= known.length, `scenario ${id}: domínio pede mais cidades do que há`);
      for (const f of (scn.start.techs || [])) need(data.techs[f], `scenario ${id}: técnica inicial desconhecida ${f}`);
      for (const f of (scn.start.buildings || [])) need(data.buildings[f], `scenario ${id}: obra inicial desconhecida ${f}`);
      for (const f of Object.keys(scn.start.units || {})) need(data.units[f], `scenario ${id}: unidade inicial desconhecida ${f}`);
    }
    for (const c of Object.values(data.campaigns)) {
      if (c.chapterFrom) need(data.campaigns[c.chapterFrom], `campaign ${c.titleKey}: capítulo anterior desconhecido`);
      if (c.transition) {
        keys.push(c.transition.titleKey, c.transition.introKey, c.transition.playKey, ...c.transition.rows.flatMap((r) => [r.labelKey, r.fromKey, r.toKey]));
        for (const r of c.transition.refs || []) need(data.history.entries[r], `campaign ${c.titleKey}/transition: referência ausente ${r}`);
      }
      for (const m of c.missions) for (const o of m.objectives) if (o.type === 'routes') for (const r of o.routes) need(data.trade.routes[r], `campaign ${c.titleKey}/${o.id}: rota desconhecida ${r}`);
    }
    keys.push('msg.cityTaken', 'msg.cityLost', 'msg.cityRevolt', 'msg.cityJoined', 'msg.cityUnrest', 'msg.cityRazed', 'msg.empireStarted', 'msg.empireBroken', 'msg.greatRevolt', 'why.notYourCity', 'why.govActive', 'why.govCooldown', 'why.alreadyRazed', 'why.otherChapter', 'cmd.razeWalls', 'cmd.razeWalls.desc', 'cmd.cities', 'cmd.cities.desc', 'ui.cities', 'cities.intro', 'help.cities', 'end.citiesTaken', 'end.revolts', 'end.cityTribute');
  }
  if (data.buildings.wall) keys.push('cmd.buildMore2.desc', 'msg.breach', 'end.breaches', 'help.walls');
  // Condutas da IA (rodada 29; data/conducts.json; core/conducts.js): a lista do sorteio, os textos, a ficha e os passos.
  if (data.conducts) {
    const C = data.conducts.conducts || {};
    need(Array.isArray(data.conducts.random) && data.conducts.random.length > 0 && data.conducts.random.every((id) => C[id]), 'conducts: lista do sorteio vazia ou com conduta desconhecida');
    need(!data.conducts.strength || Object.entries(data.conducts.strength).every(([lv, k]) => ['easy', 'normal', 'hard'].includes(lv) && k > 0 && k <= 1), 'conducts: força por nível inválida');
    need(!data.conducts.fixed || Object.entries(data.conducts.fixed).every(([lv, list]) => ['easy', 'normal', 'hard'].includes(lv) && Array.isArray(list) && list.every((p) => typeof p === 'string')), 'conducts: lista do que o nível fixa inválida');
    for (const [id, c] of Object.entries(C)) {
      keys.push(c.nameKey, c.descKey, c.peaceDescKey);
      need(c.historyRef && data.history.entries[c.historyRef], `conduct ${id}: ficha ausente`);
      for (const field of ['ai', 'industry']) for (const step of c[field] || []) {
        const [path, op, val] = Array.isArray(step) ? step : [];
        need(typeof path === 'string' && path !== '' && CONDUCT_OPS.includes(op), `conduct ${id}/${field}: passo inválido ${JSON.stringify(step)}`);
        if (['mul', 'add', 'min', 'max'].includes(op)) need(typeof val === 'number' && Number.isFinite(val), `conduct ${id}/${field}: ${path} pede número`);
        if (op === 'mul') need(val > 0, `conduct ${id}/${field}: ${path} multiplica por ${val}`);
        if (op === 'front') need(Array.isArray(val), `conduct ${id}/${field}: ${path} pede lista`);
        if (typeof path === 'string' && path.startsWith('decrees.') && op === 'set') need(!data.decrees || (data.decrees.decrees[val] && data.decrees.decrees[val].group === path.slice(8)), `conduct ${id}: o decreto ${val} não é do grupo ${path.slice(8)}`);
        if (path === 'posts' && op === 'front') need(!data.people || val.every((x) => data.people.posts[x]), `conduct ${id}: cargo desconhecido`);
      }
    }
    keys.push('menu.freeConduct', 'menu.conduct.random', 'menu.freeConductNote', 'menu.conductIntro', 'menu.conductIntroRandom', 'ui.conduct', 'msg.conduct');
  }
  // Eras (rodada 35, data/eras.json): cada era com nome, período, descrição e ficha; a pesquisa de avanço leva à era
  // dela e só se pesquisa na anterior; as faixas apontam para coisas que existem, dentro de 1 a max; o começo de cada
  // era só usa recursos, obras e unidades que existem nela; o overlay só mexe no que está listado.
  if (data.eras) {
    const E = data.eras, max = E.max;
    need(Number.isInteger(max) && max >= 1 && (E.eras || []).length === max, 'eras: max e a lista de eras não batem');
    if (E.historyRef) need(data.history.entries[E.historyRef], `eras: ficha ausente ${E.historyRef}`);
    (E.eras || []).forEach((e, i) => {
      need(e.n === i + 1, `eras: a era ${i + 1} fora de ordem`);
      keys.push(e.nameKey, e.periodKey, e.descKey);
      need(data.history.entries[e.historyRef], `eras: ficha da era ${e.n} ausente ${e.historyRef}`);
      if (e.n > 1) {
        const t = data.techs[e.advance];
        need(t && t.advancement && (t.effects || []).some((ef) => ef.type === 'era' && ef.value === e.n), `eras: a pesquisa de avanço da era ${e.n} não leva a ela`);
        need(E.items.techs[e.advance] && E.items.techs[e.advance][0] === e.n - 1 && E.items.techs[e.advance][1] === e.n - 1, `eras: a pesquisa ${e.advance} deve existir só na era ${e.n - 1}`);
        const st = e.start || {};
        costOk(st.resources, `eras: começo da era ${e.n}`);
        for (const b of st.buildings || []) need(data.buildings[b] && E.items.buildings[b] && E.items.buildings[b][0] <= e.n && E.items.buildings[b][1] >= e.n, `eras: obra ${b} do começo da era ${e.n} não existe nela`);
        for (const u of Object.keys(st.units || {})) need(data.units[u] && E.items.units[u] && E.items.units[u][0] <= e.n && E.items.units[u][1] >= e.n, `eras: unidade ${u} do começo da era ${e.n} não existe nela`);
      }
    });
    for (const t of ['units', 'buildings', 'techs', 'routes']) {
      const table = t === 'routes' ? (data.trade || {}).routes || {} : data[t];
      for (const [id, r] of Object.entries((E.items || {})[t] || {})) need(table[id] && Array.isArray(r) && r[0] >= 1 && r[0] <= r[1] && r[1] <= max, `eras: ${t} ${id} com faixa inválida`);
    }
    for (const t of ['units', 'buildings', 'techs']) for (const [id, o] of Object.entries((E.overlay || {})[t] || {})) {
      need(E.items[t][id], `eras: overlay de ${t} ${id}, que não está nas eras`);
      keys.push(o.nameKey, o.descKey);
      if (o.historyRef) need(data.history.entries[o.historyRef], `eras: ficha ausente ${o.historyRef}`);
      if (o.cost) costOk(o.cost, `eras: overlay ${id}`);
      for (const u of o.trains || []) need(E.items.units[u], `eras: ${id} treina ${u}, que não está nas eras`);
      for (const x of o.researches || []) need(data.techs[x], `eras: ${id} pesquisa ${x}, que não existe`);
      const req = Array.isArray(o.requires) ? o.requires : ((o.requires || {}).techs || []);
      for (const x of req) need(E.items.techs[x], `eras: ${id} pede ${x}, que não está nas eras`);
    }
    // Nada listado pede o que não está nas eras.
    const merged = (t, id) => ({ ...data[t][id], ...(((E.overlay || {})[t] || {})[id] || {}) });
    for (const id of Object.keys(E.items.units)) for (const x of merged('units', id).requires || []) need(E.items.techs[x], `eras: a unidade ${id} pede ${x}, fora das eras`);
    for (const id of Object.keys(E.items.buildings)) for (const x of merged('buildings', id).requires || []) need(E.items.techs[x], `eras: a obra ${id} pede ${x}, fora das eras`);
    for (const id of Object.keys(E.items.techs)) {
      const req = merged('techs', id).requires || {};
      for (const x of req.techs || []) need(E.items.techs[x], `eras: a técnica ${id} pede ${x}, fora das eras`);
      for (const x of req.buildings || []) need(E.items.buildings[x], `eras: a técnica ${id} pede a obra ${x}, fora das eras`);
      need(!req.visit && !req.event, `eras: a técnica ${id} pede um navio de fora ou um evento de campanha`);
    }
    if (E.oil) need(data.nodes && data.nodes[E.oil.node] && E.oil.count > 0 && E.oil.to > E.oil.from, 'eras: bloco do petróleo inválido');   // era 7 (rodada 40)
    keys.push('ui.oilHint', 'why.noTransport', 'cmd.board.truck.desc', 'cmd.land.truck.desc', 'cmd.callTroops.truck.desc', 'msg.truckLostCargo');   // era 7 (rodada 40): o petróleo e o caminhão
    keys.push('msg.gasAttack', 'why.cantReachAir');   // era 8 (rodada 41): o gás e a camada do ar
    for (const [id, u] of Object.entries(data.units)) {   // era 8 (rodada 41): quem voa tem alvo no chão ou no ar; o gás tem raio, dano e prazo
      if (u.air) need((u.hitsAir || u.hitsGround !== false) && u.speed > 0, `unit ${id}: quem voa precisa de alvo e de velocidade`);
      if (u.gas) need(u.gas.radius > 0 && u.gas.dps > 0 && u.gas.seconds > 0 && !!u.shot, `unit ${id}: gás inválido`);
    }
    keys.push('ui.coalHint.era', 'menu.era', 'menu.eraMax', 'menu.eraNote', 'menu.eraOpt', 'menu.eraIntro', 'menu.eraIntroOnly', 'menu.eraIntroAlt', 'mp.era', 'help.eras', 'ui.era', 'ui.eraStage', 'why.needEra', 'why.otherEra', 'msg.eraUp', 'msg.eraRival');
  }
  // Blocos `chN` (core/chapters.js): o nome e a ficha de cada capítulo existem.
  for (const { table, id, block } of chapterBlocks(data)) {
    keys.push(block.nameKey, block.descKey);
    if (block.historyRef) need(data.history.entries[block.historyRef], `${table} ${id}: ficha do capítulo ausente ${block.historyRef}`);
    if (block.cost) costOk(block.cost, `${table} ${id}`);
  }
  if (locale) for (const k of keys) if (k) need(locale[k] !== undefined, `texto ausente no idioma: ${k}`);
  return errs;
}
