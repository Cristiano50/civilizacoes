// IA do adversário: máquina de estados simples + prioridades (utilidade).
// Age apenas emitindo comandos, exatamente como o jogador humano.
// Estado persistente da IA fica em g.s.ai[pid] (vai para o salvamento).
//
// Simplificação documentada: a IA conhece a posição do centro rival desde o
// início (as duas cidades eram vizinhas conhecidas) e reage ao anúncio público
// de um Templo em terraço; não enxerga unidades escondidas pela neblina — estima
// o exército rival pelo que viu nos últimos 150 s.
//
// Nenhum nível recebe recursos, visão ou produção extras: a diferença está só
// nas decisões (ver docs/DESIGN.md, "Dificuldade").

import { enqueue, registerController } from '../core/sim.js';
import {
  countBuildings, popUsed, popCap, buildingStatus, unitStatus, techStatus,
  placementStatus, fertilityContext, tileFertility, farmFertility, inGuedena, unitStat, getCost, canScale,
  inChapter, decreeStatus, activeDecree, isResearching, appointStatus, activePost, exchangeStatus, exchangeAmount, marketDef, marketType, canForm, needsRepair, repairFullCost,
} from '../core/rules.js';
import { nearestNode, nearerMiddle, breachPoint } from '../core/systems.js';
import { center, distTo } from '../core/state.js';
import { industryTick } from './industry.js';
import { steamTick } from './steam.js';
import { TERRAIN, TERRAIN_BUILDABLE } from '../core/constants.js';
import { inTruce, incoming, predictAnswer, proposalStatus, militaryPower, unitPower } from '../core/diplomacy.js';
import { routeStatus, routesOf, isAllyRoute } from '../core/trade.js';
import { incomingMany, predictMany, manyProposalStatus, warsOf, alliesNow, relation, embassyOf, betrayStatus, blocAllowed, relationSince, FRESH } from '../core/relations.js';
import { nearestFreeTile, findPath } from '../core/pathfinding.js';
import { farmFlooded, floodBlockUntil, rainBlockUntil, currentSeason, seasonTileBonus, announceIndex, boatsAground, droughtFoodPrice, farmWaterDist } from '../core/seasons.js';
import { hasChainVictory } from '../core/network.js';
import { navyOn, navyDef, seaClosed, nearOwnPort, sameLand, seatsOf, seatsFree, isBoardable } from '../core/navy.js';
import { cityEntities, citiesHeld, empireNeed, governorStatus, razeStatus, soldiersNear, provincesDef, pactStatus, pactCost } from '../core/provinces.js';
import { conductParams } from '../core/conducts.js';
import { eraOf, nextEraTech } from '../core/eras.js';
import { hostile, allied, alliesOf, realPlayers } from '../core/teams.js';
import { diplomacyOn } from '../core/diplomacy.js';
import { ringGeometry } from '../core/map-ring.js';

// think: segundos entre decisões (reação);
// workersPerMin / maxWorkers: ritmo e teto da economia;
// barracksAt / barracks2At: quando erguer o primeiro e o segundo quartel;
// armyBase + armyPerMin: exército mínimo, que passa à frente de novos trabalhadores;
// armyMax: teto do exército;
// firstAttack / waveEvery / baseWave / waveGrowth: calendário e tamanho das ondas;
// waveAll: a onda leva todo o exército (false = só o tamanho da onda; o resto fica em casa);
// attackRatio: só ataca com força ≥ attackRatio × exército rival estimado (0 = às cegas);
// retreatAt: recua ao perder essa fração da onda em desvantagem (0 = luta até o fim);
// outmatch: recua sem esperar perdas quando a defesa visível passa dessa proporção da onda;
// reinforce: manda reforços durante o ataque ('battle' = só enquanto a onda luta com soldados);
// siege: a onda que chegou ao templo rival sem defensores fica até o fim (false = volta aos 150 s);
// militaryTechAt: tempo mínimo para pesquisas militares (bronze, carros);
// techFirst: irrigação e bronze passam à frente até do exército mínimo;
// branches: ramo escolhido em cada bifurcação da rede (escrita, irrigação, metal);
// branchWritingAt / branchIrrigationAt: tempo mínimo para pesquisar esses ramos;
// decrees: decreto preferido por grupo (valor fixo ou função do tempo em segundos);
// decreesAt: tempo mínimo para promulgar (o difícil espera a primeira onda sair: comida
// gasta em decretos e ramos antes dos 6 min atrasava a chegada de 5,5 para 8 min, medido);
// guedenaAt / guedenaFarms: quando expandir para a planície disputada e com quantas fazendas;
// canalAt / maxCanals: quando começar a escavar canais até campos pouco férteis, e quantos;
// diplomacy.propose: se a IA toma a iniciativa (fronteira jurada quando domina Gu'edena com
// exército superior, tributo depois da segunda onda quando está bem mais forte, trégua quando
// está mais fraca); diplomacy.tolerance multiplica os limiares de aceitação de
// core/diplomacy.js (predictAnswer): >1 aceita mais, <1 aceita menos. A IA cumpre o que jura.
// trade.copper: rota do cais quando falta cobre (Dilmun é segura e lenta; Elam é rápida, com
// chance de saque); trade.copperAt: segundos a partir dos quais o cobre do ramo de metal entra
// na lista (antes, a comida das viagens atrasava a primeira onda do difícil — medido);
// trade.marketAt: segundos a partir dos quais a IA ergue o Mercado (com a Escrita), onde troca o que sobra
// pelo que falta e de onde saem as caravanas por terra;
// trade.blockade: manda dois soldados ociosos segurar um barco rival à vista;
// crafts.*At: segundos a partir dos quais a IA ergue pesqueiro, palmeiral, curral (um; outro
// no ano seco anunciado), oficina, cervejaria e santuário — sempre fora da poupança do
// avanço e da reserva da pesquisa, e um por decisão, como as outras obras; decrees.cult:
// o decreto do grupo Culto e festas (abre com o Santuário).
// formation: a onda cerra a formação em linha (data/combat.json) a 12 tiles do alvo e os defensores
// a cerram com o inimigo a 8 tiles do centro (depois voltam à marcha solta, mais rápida);
// reads (rodada 27, contra-unidades): com `min` rivais ou mais vistos nos últimos 150 s, se carros e cavalos são a parte
// `share` do que se viu, os atiradores saem da fila (o lanceiro vence a montaria); se atiradores são essa parte, carros
// e cavalos vêm mais cedo; se lanceiros são o dobro dela, os atiradores vêm mais cedo. Sem `reads` (fácil), a mistura é fixa.
// counter: contra-ataque depois de repelir um ataque (systems.updateRaids marca p.raid.endedAt) —
// ratio: força própria mínima em relação à estimada do rival; min: soldados mínimos (e nunca menos que a onda; o normal manda uma onda, o difícil tudo); cooldown:
// segundos entre contra-ataques; after: segundos a partir dos quais contra-ataca (null = nunca).
// walls.at: segundos a partir dos quais a IA mura as saídas dos vaus do rio no seu lado (travessias mais perto de casa primeiro, até walls.max tramos), com um portão
// por travessia (wallSites); pesquisa o Trabalho de sapa quando já viu muralhas rivais (ou tarde);
// sally: acode à própria muralha atingida com metade dos soldados ociosos (seção 8a).
// repair: conserta construções abaixo de `below` da vida, até `crew` trabalhadores ao mesmo tempo (seção 3c).
// engines: com muralha rival fechando o caminho (ou forçando volta grande, ou com soldado abrindo brecha, por 3 min) treina até `ladders` escadas; com três ou mais tramos rivais à vista, ergue a Oficina, pesquisa e treina até `towers` torres, guardando os custos e, durante a onda, encosta cada uma no tramo que mais encurta o caminho (seção 7b).
// Condutas (rodada 29; data/conducts.json; core/conducts.js): na partida livre, a conduta do jogador muda estes valores
// dentro do nível. Alguns só existem pela conduta e, sem ela, valem o que valia antes: diplomacy.treatyRatio (1,5) e
// diplomacy.demandRatio (1,8), a força própria sobre a do rival para propor a fronteira jurada e o tributo;
// trade.exchangeLow (60) e trade.exchangeHigh (400), o estoque que falta e o que sobra para trocar no Mercado;
// trade.caravanWood (150) e trade.caravanFood (200), a madeira abaixo da qual e a comida acima da qual a caravana vai ao planalto;
// tabletWorkers (12), os trabalhadores a partir dos quais a IA ergue a casa das tabuletas (a escrita abre o Cais e o Mercado).
export const DIFFICULTY = {
  easy: {
    think: 3, workersPerMin: 1.5, maxWorkers: 14, barracksAt: 420, barracks2At: null,
    armyBase: 2, armyPerMin: 0.5, armyMax: 12,
    firstAttack: 780, waveEvery: 300, baseWave: 3, waveGrowth: 1, waveAll: false,
    attackRatio: 0, retreatAt: 0, reinforce: false, siege: false, militaryTechAt: 900,
    monumentAfter: 1500, reserve: 1.0,
    branches: { writing: 'accounting', irrigation: 'dikes', metal: 'tools' },
    decrees: { labour: 'amagi', rule: 'temple', cult: 'festivals', realm: 'kingsWorks', toll: 'lowToll', faith: 'mandeCustom' },
    guedenaAt: Infinity, canalAt: 900, maxCanals: 4,
    diplomacy: { propose: false, tolerance: 1.3 },
    trade: { copper: 'dilmun', copperAt: 900, blockade: false, marketAt: 780 },
    crafts: { fisheryAt: 540, orchardAt: 600, pastureAt: 720, workshopAt: 840, breweryAt: 900, shrineAt: 1080 },
    hegemonyAt: 1200,
    posts: ['headFarmer', 'steward', 'merchant', 'captain', 'scribe', 'sanga', 'enPriestess', 'griot', 'farba', 'general', 'architect', 'admiral'], postsAt: 300,
    slingers: { at: 1020, max: 2 }, formation: false, counter: null, walls: { at: 900, max: 10 }, sally: false, repair: { crew: 1, below: 0.5 }, engines: { ladders: 1, towers: 0 },
    cities: { firstWave: 360, garrison: 1, gov: 'local', raze: 'never', pactAt: 300, pactEvery: 90, horseShare: 5, hajjAt: 1080 },
    teppo: { keep: 10, share: 0.25, wallReach: 26, houses: 1, housesAt: 600, silverKeep: 20, rainShare: 0.35, techs: [{ id: 'gunPurchase', at: 0 }, { id: 'gunCopy', at: 0 }, { id: 'breechScrew', at: 0 }, { id: 'hayago', at: 900 }, { id: 'lacquerBox', at: 1100 }] },
    navy: { from: 240, base: 2, perMin: 0.4, max: 6, wave: 4, waveGrowth: 1, nauEvery: 6, think: 4, homeBefore: 30, guard: 10, retreatAt: 0, landing: { at: 780, size: 3, min: 2, every: 240, wait: 50 }, techs: [{ id: 'monsoonPilots', at: 600 }] },
    eras: { after: 360, copper: 40 },
  },
  normal: {
    think: 1, workersPerMin: 2, maxWorkers: 22, barracksAt: 240, barracks2At: null,
    armyBase: 3, armyPerMin: 1, armyMax: 30,
    firstAttack: 540, waveEvery: 210, baseWave: 4, waveGrowth: 3, waveAll: false,
    attackRatio: 1.0, retreatAt: 0.4, outmatch: 1.5, reinforce: 'battle', siege: true, militaryTechAt: 540,
    monumentAfter: 1020, reserve: 0.8,
    branches: { writing: 'accounting', irrigation: 'canals', metal: 'bronze' },
    decrees: { labour: 'rations', rule: 'temple', cult: 'festivals', realm: 'kingsWorks', toll: 'lowToll', faith: 'courtLetters' },
    guedenaAt: 720, guedenaFarms: 3, canalAt: 600, maxCanals: 6,
    diplomacy: { propose: true, tolerance: 1.0 },
    trade: { copper: 'dilmun', copperAt: 600, blockade: false, marketAt: 540 },
    crafts: { fisheryAt: 360, orchardAt: 420, pastureAt: 480, workshopAt: 540, breweryAt: 600, shrineAt: 720 },
    hegemonyAt: 900,
    posts: ['steward', 'headFarmer', 'captain', 'scribe', 'merchant', 'sanga', 'enPriestess', 'farba', 'griot', 'general', 'architect'], postsAt: 240,
    slingers: { at: 840, max: 3 }, formation: true, reads: { share: 0.35, min: 3 }, counter: { ratio: 1.5, min: 4, cooldown: 180, after: 600 }, walls: { at: 600, max: 14 }, sally: true, repair: { crew: 2, below: 0.7 }, engines: { ladders: 2, towers: 1 },
    cities: { firstWave: 240, garrison: 2, gov: 'royal', raze: 'revolted', pactAt: 180, pactEvery: 60, horseShare: 4, hajjAt: 780 },
    teppo: { keep: 15, share: 0.35, wallReach: 26, houses: 2, housesAt: 420, silverKeep: 15, rainShare: 0.35, techs: [{ id: 'gunPurchase', at: 0 }, { id: 'gunCopy', at: 0 }, { id: 'breechScrew', at: 0 }, { id: 'hayago', at: 480 }, { id: 'lacquerBox', at: 600 }] },
    navy: { from: 90, base: 3, perMin: 0.8, max: 12, wave: 5, waveGrowth: 1, nauEvery: 4, think: 2, homeBefore: 25, guard: 12, retreatAt: 0.35, landing: { at: 420, size: 6, min: 2, every: 150, wait: 45 }, techs: [{ id: 'bombards', at: 300 }, { id: 'monsoonPilots', at: 420 }, { id: 'shahbandar', at: 480 }, { id: 'teak', at: 540 }, { id: 'cartaz', at: 600 }] },
    eras: { after: 180, copper: 60 },
  },
  hard: {
    think: 1, workersPerMin: 2.5, maxWorkers: 28, barracksAt: 150, barracks2At: 540,
    armyBase: 3, armyPerMin: 1.3, armyMax: 40,
    firstAttack: 300, waveEvery: 180, baseWave: 3, waveGrowth: 3, waveAll: true,
    attackRatio: 1.25, retreatAt: 0.5, outmatch: 1.5, reinforce: true, siege: true, militaryTechAt: 0, techFirst: true,
    monumentAfter: 840, reserve: 0.5,
    branches: { writing: 'law', irrigation: 'canals', metal: 'bronze' },
    branchWritingAt: 360, branchIrrigationAt: 660,
    decrees: { labour: 'rations', rule: 'palace', cult: 'offerings', realm: 'standingArmy', toll: 'highToll', faith: 'courtLetters' }, decreesAt: 360,
    guedenaAt: 540, guedenaFarms: 4, canalAt: 480, maxCanals: 8,
    diplomacy: { propose: true, tolerance: 0.8 },
    trade: { copper: 'elam', copperAt: 500, blockade: true, marketAt: 420 },
    crafts: { fisheryAt: 300, orchardAt: 360, pastureAt: 420, workshopAt: 420, breweryAt: 480, shrineAt: 600 },
    hegemonyAt: 720,
    posts: ['captain', 'scribe', 'steward', 'headFarmer', 'merchant', 'sanga', 'enPriestess', 'general', 'farba', 'griot', 'architect'], postsAt: 360,
    slingers: { at: 600, max: 3 }, formation: true, reads: { share: 0.35, min: 3 }, counter: { ratio: 1.2, min: 3, cooldown: 120, after: 360 }, walls: { at: 480, max: 20 }, sally: true, repair: { crew: 2, below: 0.8 }, engines: { ladders: 3, towers: 1 },
    cities: { firstWave: 150, garrison: 2, gov: 'royal', raze: 'always', pactAt: 120, pactEvery: 45, horseShare: 3, hajjAt: 600 },
    teppo: { keep: 20, share: 0.45, wallReach: 26, houses: 3, housesAt: 300, silverKeep: 10, rainShare: 0.35, techs: [{ id: 'gunPurchase', at: 0 }, { id: 'gunCopy', at: 0 }, { id: 'breechScrew', at: 0 }, { id: 'hayago', at: 300 }, { id: 'lacquerBox', at: 420 }] },
    navy: { from: 30, base: 4, perMin: 1.2, max: 18, wave: 6, waveGrowth: 2, nauEvery: 3, think: 1, homeBefore: 20, guard: 14, retreatAt: 0.4, guardedCity: 20, landing: { at: 240, size: 8, min: 3, every: 100, wait: 40, keep: 0.8 }, techs: [{ id: 'bombards', at: 180 }, { id: 'monsoonPilots', at: 240 }, { id: 'shahbandar', at: 300 }, { id: 'teak', at: 360 }, { id: 'cartaz', at: 420 }] },
    eras: { after: 90, copper: 80 },
  },
};
// eras (partida com eras, rodada 35, core/eras.js): after, segundos numa era antes de juntar recursos para a seguinte (a
// poupança segura ofícios e trabalhadores novos, não o exército, como a da Realeza de Kish); copper, o cobre que a IA
// mantém da era 3 em diante, quando cavaleiros, navios e arcabuzes pagam em cobre (as rotas do Cais, ai.wantRoute).
// cities (capítulo 2, core/provinces.js): firstWave, segundos até a primeira onda sair atrás de uma cidade; garrison, soldados
// deixados em cada cidade tomada; gov, o governador preferido; raze, quando derruba a muralha ('never', 'revolted' ou 'always').
// posts e postsAt: a ordem dos cargos (data/people.json) e os segundos a partir dos quais a IA nomeia, um por decisão.
// hegemonyAt: segundos a partir dos quais a IA pesquisa a Realeza de Kish (terceira fase), com
// o Templo em terraço já erguido ou já tarde (os dois disputam os mesmos recursos); o decreto
// do grupo Reino vem de decrees.realm.
// navy (capítulo 4): guardedCity, raio em volta da sede rival em que a cidade conta como defendida pelo exército dele;
// landing.keep, fração dos soldados rivais na mesma terra que fica em casa quando a IA embarca tropas. Os dois só no difícil.
// teppo (Japão, campanha "O arcabuz de Tanegashima"): keep, salitre mínimo para treinar arcabuzeiros; share, parte do
// exército que eles podem ser; houses e housesAt, casas do salitre e a partir de quando; silverKeep, prata guardada
// além do preço da rota do salitre; rainShare, parte de arcabuzeiros a partir da qual a onda espera a chuva passar;
// techs, as técnicas das armas na ordem, com o segundo a partir do qual cada uma entra; wallReach, até onde vão as cercas de
// estacas (só os vaus a essa distância de casa).

// Nível de um jogador de IA: o da partida, a menos que o jogador tenha um próprio
// (p.aiLevel — usado nos testes de balanceamento IA × IA e, no futuro, em partidas
// com vários adversários).
export function levelOf(g, pid) {
  const lv = DIFFICULTY[g.s.players[pid].aiLevel || g.s.difficulty] ? g.s.players[pid].aiLevel || g.s.difficulty : 'normal';
  return conductParams(g, pid, DIFFICULTY[lv], 'ai', lv);   // a conduta da partida livre (rodada 29), quando houver, com a força do nível
}

function mem(g, pid) {
  const s = g.s;
  s.ai ||= {};
  if (!s.ai[pid]) {
    const d = levelOf(g, pid);
    s.ai[pid] = { nextAttack: s.provinces && d.cities ? d.cities.firstWave : d.firstAttack, wave: 0, lastBuild: -999, defending: false };
  }
  return s.ai[pid];
}

function snapshot(g, pid) {
  const units = [], workers = [], military = [], engines = [], buildings = [], walls = [], garrisoned = [], ships = [], boarding = [], overseas = [];
  const gar = g.s.ai && g.s.ai[pid] && g.s.ai[pid].garrison;   // capítulo 2: soldados deixados nas cidades não saem nas ondas
  for (const e of g.s.entities.values()) {
    if (e.owner !== pid) continue;
    if (e.kind === 'unit') {
      if (['boat', 'caravan', 'train'].includes(g.data.units[e.type].class)) continue;   // barco e caravana não recebem ordens
      if (e.ship) { ships.push(e); continue; }   // a frota tem política própria (navyPolicy)
      if (e.aboard) continue;                    // a bordo: sai das listas até descer
      if (e.order && e.order.type === 'board') { boarding.push(e); continue; }
      units.push(e);
      const cls = g.data.units[e.type].class;
      if (cls === 'civilian') workers.push(e); else if (cls === 'siege') engines.push(e); else if (gar && gar[e.id]) garrisoned.push(e); else military.push(e);
    } else if (e.kind === 'building') { if (g.data.buildings[e.type].wall) walls.push(e); else buildings.push(e); }   // muralhas à parte: não entram na ordem de obras
  }
  const home = buildings.find((b) => b.type === 'center');
  // Capítulo 4: quem desembarcou do outro lado do mar não entra nas ondas que saem de casa.
  if (home && navyOn(g)) {
    const hc = center(home);
    for (let i = military.length - 1; i >= 0; i--) if (!sameLand(g, military[i], hc)) overseas.push(military.splice(i, 1)[0]);
  }
  return { units, workers, military, engines, buildings, walls, home, garrisoned, ships, boarding, overseas, reserved: new Set() };
}

// O centro rival a atacar. Com dois jogadores é o único. Com quatro (rodada 30), o mais perto do meio da equipe (no
// todos contra todos, da própria cidade): os dois aliados escolhem o mesmo, e as ondas se somam.
function rivalCenter(g, pid) {
  const own = [], foes = [];
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || e.type !== 'center' || !e.owner) continue;
    if (hostile(g, pid, e.owner)) foes.push(e); else if (allied(g, pid, e.owner)) own.push(e);
  }
  if (foes.length <= 1 || !own.length) return foes[0] || null;
  // Diplomacia entre várias cidades (rodada 36): entre as cidades em guerra, primeiro as que também estão em guerra com os
  // aliados dela, para as ondas dos aliados irem ao mesmo inimigo.
  if (g.s.relations) {
    const friends = alliesNow(g, pid), shared = (e) => friends.filter((q) => relation(g, q, e.owner) === 'war').length;
    const top = Math.max(0, ...foes.map(shared));
    if (top > 0) { const keep = foes.filter((e) => shared(e) === top); foes.length = 0; foes.push(...keep); if (foes.length === 1) return foes[0]; }
  }
  return pickFoe(g, pid, foes, own);
}

// Entre os centros `foes`, o mais perto do meio dos centros `own` (a própria cidade e as aliadas), com o desempate da
// rotação ou do anel. Também escolhe a cidade a quem a IA declara guerra (rodada 36): a vizinha, como as ondas.
function pickFoe(g, pid, foes, own) {
  const mx = own.reduce((a, e) => a + center(e).x, 0) / own.length, my = own.reduce((a, e) => a + center(e).y, 0) / own.length;
  // Empate de distância (o mapa é simétrico): a próxima cidade na ordem da rotação. Pela ordem das entidades, as duas
  // vizinhas de Lagash a escolhiam, e ela caía primeiro nas três partidas medidas.
  // No anel (rodada 33), com N cidades: a vizinha seguinte no sentido do anel; com quatro, o mesmo de antes.
  const N = g.s.map.starts.length || 4;
  // No anel as cidades ficam a distâncias iguais a menos do arredondamento para o tile (até 0,6 tile entre vizinhas), e o
  // meio tile de antes decidia por isso: com 5 cidades Lagash e Ur iam ambas contra Uruk, que caía primeiro em 4 de 5
  // partidas (medido); com 10, duas cidades ninguém atacava e duas eram atacadas por dois. Aqui, quem está a até 2,5
  // tiles da mais perto empata, e vale a ordem do anel: cada uma vai contra a seguinte.
  if (g.s.map.rim) {
    const dist = (e) => Math.hypot(center(e).x - mx, center(e).y - my), dmin = Math.min(...foes.map(dist));
    const near = foes.filter((e) => dist(e) <= dmin + 2.5), ord = (e) => (e.owner - pid + 2 * N) % N;
    return near.reduce((best, e) => (ord(e) < ord(best) ? e : best), near[0]);
  }
  const key = (e) => Math.round(Math.hypot(center(e).x - mx, center(e).y - my) * 2) * 16 + ((e.owner - pid + 2 * N) % N);
  return foes.reduce((best, e) => (key(e) < key(best) ? e : best), foes[0]);
}

// Procura um local válido em espiral, com 1 tile de folga entre construções.
// A busca é feita num referencial espelhado para a cidade da metade de baixo:
// no mapa (rotação de 180°) os dois lados testam exatamente os mesmos locais,
// e a regra não favorece nenhum jogador.
export function findSpot(g, pid, type, near, minR = 3, maxR = 16, score = null) {
  const def = g.data.buildings[type];
  const m = g.s.map;
  if (m.rim) return findSpotRing(g, pid, type, def, near, minR, maxR, score);
  if (m.starts.length === 4) return findSpotTurned(g, pid, type, def, near, minR, maxR, score);
  let best = null, bestScore = -Infinity, found = 0;
  const flip = facing(g, pid) === -1;
  const cx = Math.floor(flip ? m.w - near.x : near.x), cy = Math.floor(flip ? m.h - near.y : near.y);
  for (let r = minR; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        let x = cx + dx - Math.floor(def.size / 2), y = cy + dy - Math.floor(def.size / 2);
        if (flip) { x = m.w - x - def.size; y = m.h - y - def.size; }
        if (!placementStatus(g, pid, type, x, y).ok) continue;
        if (!hasMargin(g, x, y, def.size) || blocksPass(g, x, y, def.size)) continue;
        const sc = score ? score(x, y) : -r;
        if (sc > bestScore) { bestScore = sc; best = { x, y }; }
        if (++found > (score ? 30 : 0)) return best;
      }
    }
  }
  return best;
}

// Quatro jogadores (rodada 30): o mapa gira de quarto em quarto de volta (core/map.js generateMap4), e a cidade do
// jogador pid está pid - 1 quartos de volta adiante da primeira. A busca corre no referencial da primeira cidade e
// cada local é girado para o quadrante de quem procura: as quatro testam os mesmos locais, na mesma ordem.
function findSpotTurned(g, pid, type, def, near, minR, maxR, score) {
  const n = g.s.map.w, sz = def.size, q = (pid - 1) % 4;
  let fx = near.x, fy = near.y;
  for (let k = 0; k < q; k++) [fx, fy] = [fy, n - fx];   // de volta ao referencial da primeira: (x, y) -> (y, n - x)
  const cx = Math.floor(fx), cy = Math.floor(fy);
  let best = null, bestScore = -Infinity, found = 0;
  for (let r = minR; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        let x = cx + dx - Math.floor(sz / 2), y = cy + dy - Math.floor(sz / 2);
        for (let k = 0; k < q; k++) [x, y] = [n - y - sz, x];   // o bloco girado um quarto de volta
        if (!placementStatus(g, pid, type, x, y).ok) continue;
        if (!hasMargin(g, x, y, sz) || blocksPass(g, x, y, sz)) continue;
        const sc = score ? score(x, y) : -r;
        if (sc > bestScore) { bestScore = sc; best = { x, y }; }
        if (++found > (score ? 30 : 0)) return best;
      }
    }
  }
  return best;
}

// Mapa em anel (rodada 33; core/map-ring.js): o setor do jogador pid é o primeiro girado de (pid − 1)·360°/N em volta do
// centro. A busca corre no referencial do primeiro setor, e cada bloco candidato é girado para o setor de quem procura:
// todas as cidades testam os mesmos locais, na mesma ordem, a menos do arredondamento para o tile.
function findSpotRing(g, pid, type, def, near, minR, maxR, score) {
  const m = g.s.map, N = m.symmetry, sz = def.size, c = (m.w - 1) / 2, off = (sz - 1) / 2;
  const a = -2 * Math.PI * ((pid - 1) % N) / N, ca = Math.cos(a), sa = Math.sin(a);
  const px = near.x - 0.5 - c, py = near.y - 0.5 - c;
  const cx = Math.round(c + px * ca - py * sa), cy = Math.round(c + px * sa + py * ca);   // o ponto no primeiro setor
  let best = null, bestScore = -Infinity, found = 0;
  for (let r = minR; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const qx = cx + dx - c, qy = cy + dy - c;   // o meio do bloco no primeiro setor, girado de volta para o de pid
        const x = Math.round(c + qx * ca + qy * sa - off), y = Math.round(c - qx * sa + qy * ca - off);
        if (x < 0 || y < 0 || x + sz > m.w || y + sz > m.h) continue;
        if (!placementStatus(g, pid, type, x, y).ok) continue;
        if (!hasMargin(g, x, y, sz) || blocksPass(g, x, y, sz)) continue;
        const sc = score ? score(x, y) : -r;
        if (sc > bestScore) { bestScore = sc; best = { x, y }; }
        if (++found > (score ? 30 : 0)) return best;
      }
    }
  }
  return best;
}

// Para onde fica o meio do mapa a partir de casa, em cada eixo (+1 ou -1); com dois jogadores, o mesmo nos dois eixos.
// No anel, a direção de verdade, no tamanho da diagonal (a soma dos dois eixos de antes).
function toCenter(g, pid, home) {
  const m = g.s.map;
  if (m.rim) { const dx = m.w / 2 - home.x, dy = m.h / 2 - home.y, l = Math.hypot(dx, dy) || 1; return { ox: dx / l * Math.SQRT2, oy: dy / l * Math.SQRT2 }; }
  if (m.starts.length !== 4) { const o = facing(g, pid); return { ox: o, oy: o }; }
  return { ox: home.x < m.w / 2 ? 1 : -1, oy: home.y < m.h / 2 ? 1 : -1 };
}

// +1 para a cidade na metade de cima do mapa, -1 na de baixo (o mapa é rotação de 180°).
function facing(g, pid) {
  const st = g.s.map.starts[pid - 1];
  return st && st.y > g.s.map.h / 2 ? -1 : 1;
}

// Ponto de reunião à frente da cidade, voltado para o centro do mapa. Com relevo (rodada 31; ficha "O alto e o passo"),
// a colina do passo próprio mais perto desse ponto, se não passa de 80% do caminho de casa ao centro do mapa: o exército
// espera no alto, vigiando a passagem, como manda ocupar primeiro o passo e o alto (Sun Tzu, cap. X). Com um limite fixo
// de 26 tiles, no Enorme de quatro cidades a colina ficava longe demais e a IA passava 1% a 3% do tempo nela (medido).
function rallyPoint(g, pid, home) {
  const { ox, oy } = toCenter(g, pid, home);
  const p = { x: home.x + 3 * ox, y: home.y + 3 * oy };
  return hillRally(g, pid, home, p) || p;
}

export function hillRally(g, pid, home, p) {
  const m = g.s.map;
  if (!m.hill || !m.passes) return null;
  const lim = 0.8 * Math.hypot(home.x - m.w / 2, home.y - m.h / 2);
  let best = null, bestD = Infinity;
  for (const ps of m.passes) {
    if (ps.side !== pid || !m.hill[ps.hy * m.w + ps.hx]) continue;
    const x = ps.hx + 0.5, y = ps.hy + 0.5;
    if (Math.hypot(x - home.x, y - home.y) > lim) continue;
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < bestD) { bestD = d; best = { x, y }; }
  }
  return best;
}

// A obra cobriria um passo do relevo (a 2,5 tiles do meio dele)? A IA não fecha a própria passagem com casa ou campo.
function blocksPass(g, x, y, size) {
  const ps = g.s.map.passes;
  if (!ps) return false;
  for (const p of ps) {
    const nx = Math.max(x, Math.min(p.x, x + size - 1)), ny = Math.max(y, Math.min(p.y, y + size - 1));
    if (Math.hypot(nx - p.x, ny - p.y) <= 2.5) return true;
  }
  return false;
}

function hasMargin(g, x, y, size) {
  const m = g.s.map;
  for (let ty = y - 1; ty <= y + size; ty++) {
    for (let tx = x - 1; tx <= x + size; tx++) {
      if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return false;
      const occ = m.occ[ty * m.w + tx];
      if (occ) {
        const e = g.s.entities.get(occ);
        if (e && e.kind === 'building') return false;
      }
      if (m.walk && m.walk[ty * m.w + tx]) return false;   // campo na folga (a grade dos campos, rodada 33)
    }
  }
  if (!m.walk) for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && g.data.buildings[e.type].walkable) {
      if (x - 1 < e.x + e.size && x + size + 1 > e.x && y - 1 < e.y + e.size && y + size + 1 > e.y) return false;
    }
  }
  return true;
}

export function pickBuilder(g, snap, near, exclude) {
  let best = null, bestD = Infinity;
  for (const w of snap.workers) {
    if ((w.order && (w.order.type === 'build' || w.order.type === 'repair')) || snap.reserved.has(w.id) || exclude.includes(w)) continue;
    if (w.noPath && g.s.tick < w.noPath.until) continue;   // acabou de não achar caminho (preso): outro construtor
    const d = Math.hypot(w.x - near.x, w.y - near.y);
    if (d < bestD || (d === bestD && nearerMiddle(g, w.x, w.y, best.x, best.y))) { bestD = d; best = w; }
  }
  return best;
}

export function tryBuild(g, pid, snap, type, near, opts = {}) {
  if (!buildingStatus(g, pid, type).ok) return false;
  const spot = findSpot(g, pid, type, near, opts.minR ?? 3, opts.maxR ?? 16, opts.score);
  if (!spot) return false;
  const size = g.data.buildings[type].size;
  const mid = { x: spot.x + size / 2, y: spot.y + size / 2 }; // o centro (o canto não é espelhado)
  const builders = [];
  for (let i = 0; i < (opts.builders || 1); i++) {
    const b = pickBuilder(g, snap, mid, builders);
    if (b) builders.push(b);
  }
  if (!builders.length) return false;
  enqueue(g, { type: 'build', player: pid, buildingType: type, x: spot.x, y: spot.y, unitIds: builders.map((b) => b.id) });
  for (const b of builders) snap.reserved.add(b.id); // não reatribuir no mesmo tick
  return true;
}

export function underConstruction(snap, type) {
  return snap.buildings.some((b) => !b.complete && (!type || b.type === type));
}

export function queueLen(snap, type) {
  return snap.buildings.filter((b) => b.type === type).reduce((n, b) => n + b.queue.length, 0);
}

export function aiTick(g, pid) {
  const s = g.s;
  const d = levelOf(g, pid);
  const M = mem(g, pid);
  const p = s.players[pid];
  const t = s.tick / 10;
  if (d.think > 1) {
    if (t < (M.nextThink || 0)) return;
    M.nextThink = t + d.think;
  }
  const snap = snapshot(g, pid);
  if (!snap.home) return;
  const home = center(snap.home);
  if (g.data.scenarios[s.scenarioId].peace) return industryTick(g, pid, d, M, snap, home, t);   // capítulo 5: corrida entre companhias, sem exército (ai/industry.js)
  const res = p.resources;
  const cr = d.crafts || {};   // ofícios: quando erguer cada construção nova (ver DIFFICULTY)
  const monumentOn = (g.data.scenarios[s.scenarioId].victory || []).includes('monument');   // o capítulo 2 não tem vitória pelo Templo em terraço

  // Estações (core/seasons.js): a fase em vigor decide o canal antes das fazendas novas quando
  // a seca se aproxima, e o calendário das ondas em volta da cheia, quando os vaus fecham.
  // (Guardar mais comida no verão foi medido e descartado: deixava o difícil sem a 1ª onda.)
  // Ano seco anunciado no inverno: canais desde já e até dois a mais, e mais gente na comida.
  const season = currentSeason(g);
  const dryYear = !!season && season.climate === 'dry' && season.index >= announceIndex(g.data.seasons);
  const droughtYears = dryYear ? season.streak || 1 : 0;   // 1 no primeiro ano seco; 2 e 3 na seca seguida: um canal a mais por ano, mais gente na comida e compra de grão mais cedo
  const nextPhase = season ? g.data.seasons.phases[(season.index + 1) % g.data.seasons.phases.length] : null;
  const dryingSoon = !!season && (season.phase.dry || (!!nextPhase.dry && season.left <= 60) || dryYear);   // a fase seca vem a seguir: na Mesopotâmia depois da cheia, no Níger depois da vazante

  // Poupança: quando só faltam recursos para o avanço institucional, segura gastos. Faltar
  // cobre também conta (ele vem de barco). A pesquisa já paga também conta, por uma decisão:
  // as obras e os treinos (seções 1–3) saem antes da pesquisa (seção 4) na mesma decisão e
  // gastavam o custo dela — medido: a irrigação do normal era recusada três vezes seguidas.
  const onlyRes = (tech) => {
    const st = techStatus(g, pid, tech);
    return !st.done && !st.busy && st.reasons.every((r) => r.key === 'why.needRes' || r.key === 'why.copperImport');
  };
  const saving = onlyRes('citystate');
  // Terceira fase: poupa para a Realeza de Kish só com o templo em terraço já erguido (ela
  // disputa os mesmos recursos), e só segura ofícios e trabalhadores novos, não o exército.
  // Eras (rodada 35, core/eras.js): a próxima pesquisa de era, depois de eras.after segundos na era atual; a poupança
  // para ela vale como a da Realeza de Kish.
  const eraNow = eraOf(g, pid);
  if (s.eras && M.era !== eraNow) { M.era = eraNow; M.eraSince = t; if (eraNow >= 4 && M.navyFrom === undefined) M.navyFrom = t; }
  const nextEra = nextEraTech(g, pid);
  const eraDue = !!nextEra && !!d.eras && t >= (M.eraSince ?? 0) + d.eras.after;
  const savingEra = eraDue && onlyRes(nextEra);
  const savingHeg = (g.data.techs.hegemony && t >= (d.hegemonyAt ?? Infinity) && (countBuildings(g, pid, 'monument') > 0 || t >= d.monumentAfter + 300) && onlyRes('hegemony')) || savingEra;

  // Exército mínimo: depois do quartel, soldados passam à frente de novos trabalhadores.
  const barracks = snap.buildings.filter((b) => b.type === 'barracks' && b.complete);
  const wantArmy = barracks.length ? Math.min(d.armyMax, d.armyBase + Math.floor(d.armyPerMin * Math.max(0, t - d.barracksAt) / 60)) : 0;
  const armyShort = snap.military.length + queueLen(snap, 'barracks') < wantArmy;

  // Irrigação e bronze passam à frente de novos trabalhadores, fazendas e soldados além do
  // mínimo quando só falta juntar o custo. Sem essa reserva, a produção contínua do difícil
  // gastava a comida antes e as duas pesquisas não saíam.
  const granary = snap.buildings.some((b) => b.type === 'granary' && b.complete);
  const nextTech = (t > 300 && granary && onlyRes('irrigation') && 'irrigation') ||
    (t >= d.militaryTechAt && barracks.length && onlyRes(d.branches.metal) && d.branches.metal) || null;
  // (O cobre da pesquisa não entra na reserva: vem de barco, e a comida das viagens não é
  // reservada — reservá-la mudava a ordem de obras e soldados do difícil e atrasava a queda do
  // jogador parado de 8,9 para 9,5 min, medido. Os custos de comida, madeira e barro do bronze
  // e das ferramentas são os de antes do cobre, pelo mesmo motivo.)
  const techReserve = nextTech ? getCost(g, pid, 'tech', nextTech) : {};
  // Torre de cerco (seção 7b): com a muralha rival no caminho e a Oficina pronta, guarda o custo da
  // pesquisa ou da torre que falta. Só com a sobra, a madeira acabava antes (medido: nenhuma torre em 25 partidas).
  const engineCount = (type) => snap.engines.filter((u) => u.type === type).length + snap.buildings.reduce((a, b) => a + b.queue.filter((q) => q.kind === 'unit' && q.type === type).length, 0);
  const wallAhead = !!M.walled || t < (M.walledUntil || 0);
  // A torre vem com a muralha rival à vista (três tramos ou mais), mesmo com caminho aberto: contra quem
  // só tem muralha a brecha abre em segundos e a lembrança do obstáculo acabava antes de a torre sair (medido).
  const towerWanted = !!d.engines && !!d.engines.towers && !savingHeg && p.techs.citystate && rivalWalls(g, pid) >= 3;
  const siegeReady = towerWanted || (!!d.engines && wallAhead && !savingHeg && p.techs.citystate);
  const needShop = siegeReady && countBuildings(g, pid, 'workshop') === 0;
  const towerGoal = needShop ? { kind: 'building', type: 'workshop' }
    : towerWanted && snap.buildings.some((b) => b.type === 'workshop' && b.complete) && engineCount('siegeTower') < d.engines.towers && popUsed(g, pid) + g.data.units.siegeTower.pop <= popCap(g, pid)
      ? (p.techs.towers ? { kind: 'unit', type: 'siegeTower' } : { kind: 'tech', type: 'towers' }) : null;
  // Escada: com a muralha no caminho e a Oficina pronta, a madeira dela não vira soldado (a escada saía 3 min depois da brecha: medido).
  const ladderGoal = !needShop && !towerGoal && !!d.engines && wallAhead && !savingHeg && p.techs.citystate && snap.buildings.some((b) => b.type === 'workshop' && b.complete) && engineCount('ladder') < d.engines.ladders && popUsed(g, pid) + g.data.units.ladder.pop <= popCap(g, pid) ? { kind: 'unit', type: 'ladder' } : null;
  const engineGoal = towerGoal || ladderGoal;
  const reserved = nextTech ? techReserve : engineGoal ? getCost(g, pid, engineGoal.kind, engineGoal.type) : {};
  const spare = (kind, type) => {
    const cost = getCost(g, pid, kind, type);
    return Object.keys(cost).every((r) => res[r] - cost[r] >= (reserved[r] || 0));
  };
  // A reserva vale quando é a irrigação ou o metal já com o cobre em estoque; o metal à espera
  // do cobre (que chega de barco, às vezes tarde) reservava 100 de madeira que a IA normal
  // nunca juntava, e nenhum ofício nem técnica opcional saía (medido): aí basta sobrar 30 de
  // madeira além do custo.
  const metalWaiting = !!nextTech && nextTech !== 'irrigation' && res.copper < (getCost(g, pid, 'tech', nextTech).copper || 0);
  const spareLoose = (kind, type) => {
    if (!metalWaiting) return spare(kind, type);
    const cost = getCost(g, pid, kind, type);
    return Object.keys(cost).every((r) => res[r] >= cost[r] + (r === 'wood' ? 30 : 0));
  };

  // 1) Trabalhadores
  const wantWorkers = Math.min(d.maxWorkers, 8 + Math.floor(t * d.workersPerMin / 60));
  const yieldToArmy = armyShort && res.food < 100 && snap.workers.length >= 10;
  if (!yieldToArmy && !((saving || savingHeg) && snap.workers.length >= 16) && snap.workers.length + queueLen(snap, 'center') < wantWorkers && snap.home.queue.length < 2 && unitStatus(g, pid, 'worker').ok && spare('unit', 'worker')) {
    enqueue(g, { type: 'train', player: pid, buildingId: snap.home.id, unitType: 'worker' });
  }

  // 2) Casas quando a população se aproxima do limite
  const cap = popCap(g, pid), used = popUsed(g, pid);
  if (cap < 100 && cap - used <= 3 && !underConstruction(snap, 'house')) {
    tryBuild(g, pid, snap, 'house', home, { minR: 3, maxR: 12 });
  }

  // 3) Ordem de construção
  const n = (type) => countBuildings(g, pid, type);
  const canStart = !underConstruction(snap) || snap.buildings.filter((b) => !b.complete).length < 2;
  if (canStart && t - M.lastBuild > 6) {
    let built = false, wait = false;
    // Muralha rival no caminho (seção 7b): a Oficina dos engenhos é a primeira obra, já na Cidade-Estado. Sem
    // isso ela só saía aos 15–18 min, mesmo com o muro visto aos 6 (medido), e a torre nunca chegava a tempo.
    if (needShop && !saving) built = tryBuild(g, pid, snap, 'workshop', home, { minR: 3, maxR: 12 });
    const want = (type, cond, opts) => {
      if (built || wait || !cond || n(type) > 0) return;
      built = tryBuild(g, pid, snap, type, opts?.near || home, opts);
    };
    // Construção da ordem principal atrasada por falta de recursos: segura as seguintes
    // (2º quartel, 2º depósito, fazendas, Templo em terraço) até erguê-la. Sem isso, as fazendas
    // gastavam a madeira assim que ela chegava e a casa das tabuletas (escrita → cais → bronze)
    // podia não sair até os 10 min.
    // Obra que a missão esconde nunca fica pronta: em Kirina o porto fluvial precisa da rede de caminhos, que a
    // missão não tem, e esperar por ele prendia as obras seguintes; sem fazendas novas, a IA passava fome quando
    // os frutos perto de casa acabavam (medido na rodada 25: uma partida de 37 min).
    const short = (type, cond) => { if (built || !cond || n(type) > 0) return false; const st = buildingStatus(g, pid, type); return !st.ok && !st.hidden; };
    const palms = nearestNode(g, 'food', home.x, home.y, 14, pid);
    const woodNode = nearestNode(g, 'wood', home.x, home.y, 18, pid);
    const clayNode = nearestNode(g, 'clay', home.x, home.y, 18, pid);
    want('storehouse', snap.workers.length >= 6 && woodNode, { near: woodNode ? center(woodNode) : home, minR: 2, maxR: 6 });
    want('granary', snap.workers.length >= 7, { minR: 4, maxR: 10, score: (x, y) => farmScore(g, pid, x, y) });
    want('barracks', t > d.barracksAt, { minR: 4, maxR: 12 });
    wait ||= short('barracks', t > d.barracksAt + 30);
    want('tablethouse', snap.workers.length >= (d.tabletWorkers ?? 12), { minR: 4, maxR: 12 });   // a mercadora (rodada 29) começa a escrita mais cedo: o Mercado e o Cais dependem dela
    wait ||= short('tablethouse', snap.workers.length >= (d.tabletWorkers ?? 12));
    want('quay', p.techs.writing, { minR: 2, maxR: 18, score: (x, y) => -Math.hypot(x - home.x, y - home.y) });
    wait ||= short('quay', p.techs.writing) && !!findSpot(g, pid, 'quay', home, 2, 18); // só se houver margem de rio
    want('market', p.techs.writing && t > ((d.trade && d.trade.marketAt) ?? Infinity) && !saving, { minR: 3, maxR: 10 });   // Mercado: trocas e caravanas (data/buildings.json)
    want('mosque', ((!!p.techs.hajj && !saving) || (!!s.eras && eraNow >= 3 && !saving && !savingHeg)) && n('mosque') === 0, { minR: 3, maxR: 12 });   // capítulo 3: a Grande Mesquita, depois da peregrinação; com eras, da 3 em diante
    if (!built && !wait && d.barracks2At && t > d.barracks2At && n('barracks') === 1 && !saving) {
      built = tryBuild(g, pid, snap, 'barracks', home, { minR: 5, maxR: 13 });
    }
    // Segundo depósito perto do barro, se estiver longe
    if (!built && !wait && clayNode && n('storehouse') === 1 && snap.workers.length >= 14) {
      const st = snap.buildings.find((b) => b.type === 'storehouse');
      const cc = center(clayNode);
      if (st && distTo(cc.x, cc.y, st) > 6) built = tryBuild(g, pid, snap, 'storehouse', cc, { minR: 2, maxR: 5 });
    }
    // Depósito avançado (rodada 26): quando a madeira ou o barro perto dos depósitos acaba, a coleta vai
    // longe; no mapa Enorme, aos 16 min, havia lenhadores a 23 e 47 tiles do depósito mais próximo (medido).
    // Com três ou mais coletores de madeira ou barro a mais de 12 tiles de onde descarregar, a IA ergue um
    // depósito junto ao nó mais perto de casa entre esses; no máximo um a cada 2 min e cinco ao todo. Por ora só nos
    // mapas maiores que os das campanhas (acima de 88 × 88): no mapa de 72 a regra também agia e mudava as partidas
    // medidas, e as missões foram equilibradas sem ela.
    if (!built && !wait && !saving && g.s.map.w > 88 && n('storehouse') >= 1 && n('storehouse') < 5 && t - (M.lastForward ?? -999) > 120) {
      const far = [];
      for (const u of snap.workers) {
        const nd = u.order && u.order.type === 'gather' ? g.s.entities.get(u.order.target) : null;
        const r = nd && nd.kind === 'node' ? g.data.nodes[nd.type].resource : null;
        if (r !== 'wood' && r !== 'clay') continue;
        const near = snap.buildings.some((b) => b.complete && (g.data.buildings[b.type].dropoff || []).includes(r) && distTo(nd.x + 0.5, nd.y + 0.5, b) <= 12);
        if (!near) far.push(nd);
      }
      if (far.length >= 3) {
        const nd = far.reduce((a, b) => (Math.hypot(a.x - home.x, a.y - home.y) <= Math.hypot(b.x - home.x, b.y - home.y) ? a : b));
        built = tryBuild(g, pid, snap, 'storehouse', { x: nd.x + 0.5, y: nd.y + 0.5 }, { minR: 1, maxR: 4 });
        if (built) M.lastForward = t;
      }
    }
    // Gu'edena: depois da primeira onda, um celeiro na planície disputada e fazendas em volta
    // (a fertilidade aluvial e o bônus de domínio valem a viagem — e criam a disputa). Vem
    // antes das fazendas de casa, que senão ocupavam todos os ciclos de construção.
    const gd = g.s.map.guedena;
    if (!built && !wait && gd && t > d.guedenaAt && snap.military.length >= 3 && res.wood >= 100) {
      const inRegion = (b) => inGuedena(g.s.map, Math.floor(b.x + b.size / 2), Math.floor(b.y + b.size / 2));
      const gran = snap.buildings.find((b) => b.type === 'granary' && inRegion(b));
      // (Do lado do rio da própria cidade: com os vaus murados, a outra margem fica atrás do portão rival.)
      const ringN = g.s.map.rim ? g.s.map.symmetry : 0;   // anel (rodada 33): a fatia da ilha voltada para casa, de 360°/N
      const side = ringN ? (x, y) => { let da = Math.abs(Math.atan2(y + 1 - gd.y, x + 1 - gd.x) - Math.atan2(home.y - gd.y, home.x - gd.x)) % (2 * Math.PI); if (da > Math.PI) da = 2 * Math.PI - da; return da <= Math.PI / ringN; }
        : (x, y) => Math.sign(x + 1 - gd.x) === Math.sign(home.x - gd.x) && (g.s.map.starts.length !== 4 || Math.sign(y + 1 - gd.y) === Math.sign(home.y - gd.y));   // quatro jogadores: o canto da ilha voltado para casa
      if (!gran) built = tryBuild(g, pid, snap, 'granary', { x: gd.x, y: gd.y }, { minR: 0, maxR: 5, builders: 2, score: (x, y) => (side(x, y) ? 0 : -50) - Math.hypot(x - gd.x, y - gd.y) * 0.1 });
      else if (gran.complete && snap.buildings.filter((b) => b.type === 'farm' && inRegion(b)).length < (d.guedenaFarms || 3) && spare('building', 'farm')) {
        built = tryBuild(g, pid, snap, 'farm', center(gran), { minR: 1, maxR: 5, score: (x, y) => farmScore(g, pid, x, y) });
      }
    }
    // Canal: leva a água, um tile por vez, até a fazenda que menos rende. Com a seca à porta
    // (fim da cheia ou verão, ano seco anunciado), passa à frente dos ofícios e das fazendas
    // novas: um campo sem água rende metade.
    const wantCanal = (t > (d.canalAt ?? Infinity) || (dryYear && d.canalAt !== undefined)) && res.wood >= 60 && (p.stats.canals || 0) < (d.maxCanals || 0) + (dryYear ? 1 + droughtYears : 0) && !snap.buildings.some((b) => b.type === 'canal');
    if (!built && !wait && wantCanal && dryingSoon) built = digCanal(g, pid, snap, droughtYears >= 2);
    // Ofícios (data/buildings.json): pesqueiro à beira d'água (pântano ao lado vale mais),
    // palmeiral o mais perto possível da água, curral (um; outro no ano seco anunciado, de
    // preferência na estepe), oficina, cervejaria com comida de sobra e santuário — cada um
    // no seu tempo do nível, fora da poupança e sem tocar a reserva da pesquisa, depois da
    // expansão para Gu'edena (antes dela, as partidas normal × normal passavam de 30 min: a
    // planície e o tratado vinham tarde — medido) e antes das fazendas de casa.
    const craftsOk = !built && !wait && !saving && !savingHeg;
    const spareCraft = (type) => spareLoose('building', type);
    if (!built && craftsOk && t > (cr.fisheryAt ?? Infinity) && n('fishery') === 0 && spareCraft('fishery')) built = tryBuild(g, pid, snap, 'fishery', home, { minR: 2, maxR: 14, score: (x, y) => -Math.hypot(x - home.x, y - home.y) + (marshNear(g, x, y) ? 3 : 0) });
    if (!built && craftsOk && t > (cr.orchardAt ?? Infinity) && n('orchard') === 0 && spareCraft('orchard')) built = tryBuild(g, pid, snap, 'orchard', home, { minR: 2, maxR: 12, score: (x, y) => -waterDistAt(g, x, y) * 2 - Math.hypot(x - home.x, y - home.y) * 0.1 });
    const wantPastures = t > (cr.pastureAt ?? Infinity) ? 1 + (dryYear ? 1 : 0) : 0;
    if (!built && craftsOk && n('pasture') < wantPastures && spareCraft('pasture')) built = tryBuild(g, pid, snap, 'pasture', home, { minR: 3, maxR: 12, score: (x, y) => steppeAt(g, x, y) * 2 - Math.hypot(x - home.x, y - home.y) * 0.1 });
    if (!built && craftsOk && t > (cr.workshopAt ?? Infinity) && n('workshop') === 0 && spareCraft('workshop')) built = tryBuild(g, pid, snap, 'workshop', home, { minR: 3, maxR: 12 });
    if (!built && craftsOk && t > (cr.breweryAt ?? Infinity) && n('brewery') === 0 && res.food >= 100 && spareCraft('brewery')) built = tryBuild(g, pid, snap, 'brewery', home, { minR: 3, maxR: 12 });
    if (!built && craftsOk && t > (cr.shrineAt ?? Infinity) && n('shrine') === 0 && spareCraft('shrine')) built = tryBuild(g, pid, snap, 'shrine', home, { minR: 3, maxR: 12 });
    // Fazendas: cobrem a meta de coletores de alimento que as tamareiras não sustentam.
    // Um campo salgado (sal > 0,5) conta pela metade: a IA abre outro em vez de insistir.
    // Os campos de outro tipo (palmeiral, curral, pesqueiro) contam como 0,7 fazenda cada.
    const farms = n('farm') + 0.7 * (n('orchard') + n('pasture') + n('fishery')) - 0.5 * snap.buildings.filter((b) => b.type === 'farm' && (b.salt || 0) > 0.5).length;
    const palmsNear = countNodes(g, 'food', home, 14, pid);
    const foodTarget = Math.round(snap.workers.length * workerRatio(p).food);
    const wantFarms = t < 120 ? 0 : Math.min(12, Math.max(0, foodTarget - Math.floor(palmsNear * 0.7)));
    if (!built && !wait && n('granary') && farms < wantFarms && res.wood >= 50 * (1 + d.reserve * 0.5) && spare('building', 'farm')) {
      const gr = snap.buildings.find((b) => b.type === 'granary') || snap.home;
      built = tryBuild(g, pid, snap, 'farm', center(gr), { minR: 2, maxR: 9, score: (x, y) => farmScore(g, pid, x, y) - Math.hypot(x - gr.x, y - gr.y) * 0.05 });
    }
    if (!built && !wait && wantCanal) built = digCanal(g, pid, snap, droughtYears >= 2);
    // Monumento: caminho de vitória por prosperidade
    if (!built && !wait && monumentOn && p.techs.citystate && t > d.monumentAfter && n('monument') === 0) {
      built = tryBuild(g, pid, snap, 'monument', home, { minR: 5, maxR: 14, builders: 3 });
    }
    if (built) M.lastBuild = t;
  }

  // 3b) Muralhas nos vaus (data/buildings.json, wall e gate; ficha "A muralha de Lagash"): a
  // partir de walls.at, fecha com tramos de muralha as saídas dos vaus do rio no seu lado,
  // deixando um portão por travessia (só as próprias unidades passam). Um tramo a cada 3 s, fora
  // da poupança, sem tocar a reserva e com 60 de barro de sobra; tiles ocupados (árvores, obras)
  // ficam de fora e entram quando se abrem. Canteiros de muralha não contam para `canStart`.
  // Nada se ergue sob fogo (soldado rival a 8 tiles do tile), o Templo em terraço à espera de
  // barro passa à frente, e há um orçamento de tramos (três por saída, mais seis): refazer cada
  // tramo que o rival derruba drenava o barro do templo, e a partida 4242 normal × normal ia aos
  // 40 min sem vencedor com 140 brechas abertas (medido).
  if (d.walls && t >= d.walls.at && !saving && t - (M.lastWall ?? -99) >= 3 && g.data.buildings.wall && (!s.provinces || (d.teppo && isJapan(g)))) {   // no mapa de região os vaus ficam longe de casa: a muralha da IA guardaria nada; no Japão a cerca de estacas vai só aos vaus perto de casa (teppo.wallReach)
    const foes = [];
    for (const e of s.entities.values()) if (e.kind === 'unit' && hostile(g, pid, e.owner) && !['civilian', 'boat', 'caravan', 'train', 'siege'].includes(g.data.units[e.type].class)) foes.push(e);
    const calm = (x, y) => !foes.some((f) => Math.hypot(f.x - x - 0.5, f.y - y - 0.5) <= 8);
    const monumentFirst = monumentOn && p.techs.citystate && t > d.monumentAfter && n('monument') === 0 && res.clay < (getCost(g, pid, 'building', 'monument').clay || 0) + 60;
    const budget = Math.min(d.walls.max ?? 99, 3 * wallSites(g, pid, home).reduce((a, sites) => a + sites.length, 0) + 6);   // walls.max: no mapa 31337 o normal gastava 375 de barro em 25 tramos e o templo atrasava (medido)
    // Canteiro de muralha sem construtor (o construtor desistiu: a cheia fechou os vaus do canal no
    // caminho, medido): o trabalhador mais próximo retoma a obra, antes de abrir tramo novo.
    const orphan = snap.walls.find((b) => !b.complete && calm(b.x, b.y) && !snap.workers.some((w) => w.order && w.order.type === 'build' && w.order.target === b.id));
    const site = orphan || monumentFirst || (M.wallsBuilt || 0) >= budget ? null : nextFordWall(g, pid, home, d.teppo && isJapan(g) ? d.teppo.wallReach : Infinity);
    if (orphan) {
      const builder = pickBuilder(g, snap, center(orphan), []);
      if (builder) { enqueue(g, { type: 'gather', player: pid, unitIds: [builder.id], targetId: orphan.id }); snap.reserved.add(builder.id); M.lastWall = t; }
    } else if (site && calm(site.x, site.y) && spareLoose('building', site.type) && res.clay >= (getCost(g, pid, 'building', site.type).clay || 0) + 60) {
      const builder = pickBuilder(g, snap, { x: site.x + 0.5, y: site.y + 0.5 }, []);
      if (builder) {
        enqueue(g, { type: 'build', player: pid, buildingType: site.type, x: site.x, y: site.y, unitIds: [builder.id] });
        snap.reserved.add(builder.id);
        M.lastWall = t;
        M.wallsBuilt = (M.wallsBuilt || 0) + 1;
      }
    }
  }

  // 3c) Reparo (data/combat.json, bloco repair; ficha "Refazer a muralha"): a construção abaixo de
  // `below` da vida e sem soldado rival a 8 tiles recebe o trabalhador mais próximo, até `crew` ao
  // mesmo tempo, a mais danificada primeiro. Fora da poupança, sem tocar a reserva, com 60 de sobra
  // de cada recurso pago e deixando o Templo em terraço à espera de barro passar à frente.
  if (d.repair && g.data.combat && !saving && t >= (M.repairAt || 0)) {
    M.repairAt = t + 3;
    const fixing = snap.workers.filter((w) => w.order && w.order.type === 'repair');
    const monumentWaits = monumentOn && p.techs.citystate && t > d.monumentAfter && n('monument') === 0 && res.clay < (getCost(g, pid, 'building', 'monument').clay || 0) + 60;
    if (fixing.length < d.repair.crew && !monumentWaits) {
      const frac = (b) => b.hp / g.data.buildings[b.type].hp;
      const hurt = [...snap.buildings, ...snap.walls]
        .filter((b) => !b.city && needsRepair(g, b) && frac(b) < d.repair.below && !fixing.some((w) => w.order.target === b.id) && calmAt(g, pid, b.x, b.y))   // cidades distantes ficam de fora: mandar trabalhadores pela planície os perdia
        .sort((a, b) => frac(a) - frac(b) || a.id - b.id);
      const target = hurt[0];
      if (target) {
        const full = repairFullCost(g, target);
        if (Object.keys(full).every((r) => res[r] - full[r] >= (reserved[r] || 0) + 60)) {
          const builder = pickBuilder(g, snap, center(target), []);
          if (builder) { enqueue(g, { type: 'repair', player: pid, unitIds: [builder.id], targetId: target.id }); snap.reserved.add(builder.id); }
        }
      }
    }
  }

  // 4) Pesquisas
  const research = (bType, tech) => {
    if (!tech) return;
    const b = snap.buildings.find((x) => x.type === bType && x.complete && x.queue.length === 0);
    if (b && techStatus(g, pid, tech).ok) enqueue(g, { type: 'research', player: pid, buildingId: b.id, techId: tech });
  };
  research('tablethouse', 'writing');
  if (t >= (d.branchWritingAt || 0)) research('tablethouse', d.branches.writing);
  if (t > 300) research('granary', 'irrigation');
  if (p.techs.irrigation && t >= (d.branchIrrigationAt || 0)) research('granary', d.branches.irrigation);
  research('center', 'citystate');
  if (t >= d.militaryTechAt) research(d.branches.metal === 'tools' ? 'storehouse' : 'barracks', d.branches.metal);
  if (t > Math.max(700, d.militaryTechAt)) research('barracks', 'wagons');
  // Técnicas opcionais (ofícios e fases): nunca durante a poupança de um avanço, nem sobre a
  // reserva da próxima pesquisa (com a folga do metal à espera do cobre), e só deixando 100 de
  // comida no celeiro — sem isso, o arado e os selos comiam a comida da Cidade-Estado (o normal
  // só avançava aos 17 min) e, depois dela, seis técnicas drenavam 600 de comida e o cobre do
  // templo em terraço nunca vinha (medido).
  const researchOpt = (bType, tech) => {
    if (saving || savingHeg || !spareLoose('tech', tech)) return;
    if (res.food - (getCost(g, pid, 'tech', tech).food || 0) < 100) return;
    research(bType, tech);
  };
  // Ofícios: redes e tecelagem no celeiro só depois da irrigação e do seu ramo (senão a fila
  // do celeiro atrasava a irrigação); olaria, betume e capacetes na oficina (capacetes depois
  // do ramo de metal: o cobre vai primeiro para ele); festa do malte com o santuário pronto.
  const granaryFree = p.techs.irrigation && (p.techs[d.branches.irrigation] || t > 900);
  if (granaryFree && n('fishery') > 0) researchOpt('granary', 'nets');
  if (granaryFree && n('pasture') > 0) researchOpt('granary', 'weaving');
  if (t > (cr.workshopAt ?? Infinity) + 60) researchOpt('workshop', 'pottery');
  if (p.techs.pottery) researchOpt('workshop', 'bitumen');
  if (p.techs[d.branches.metal] && t >= d.militaryTechAt) researchOpt('workshop', 'helmets');
  if (n('shrine') > 0) researchOpt('brewery', 'maltFestival');
  // Fases: arado depois da irrigação e do seu ramo; selos depois do ramo da escrita; medidas e
  // escudos na Cidade-Estado; a Realeza de Kish na hora do nível, com o templo em terraço já
  // erguido ou já tarde; a formação cerrada depois dela.
  // (Arado e selos só depois da Cidade-Estado para a IA: antes dela, os 200 de comida dos dois
  // adiavam o avanço de 10 para 14 min — medido; o jogador pode pesquisá-los antes.)
  if (granaryFree && p.techs.citystate) researchOpt('granary', 'plow');
  if (p.techs[d.branches.writing] && p.techs.citystate) researchOpt('tablethouse', 'seals');
  if (p.techs.citystate) researchOpt('tablethouse', 'measures');
  // Fundeiros (ficha "Fundas e balas de barro"): só contra quem tem soldados; contra gente parada, a lança derruba mais depressa.
  if (d.slingers && t >= d.slingers.at && M.rivalArmed && barracks.length) researchOpt('barracks', 'sling');
  if (p.techs.citystate && t >= d.militaryTechAt + 120) researchOpt('barracks', 'shields');
  if (t >= (d.hegemonyAt ?? Infinity) && (n('monument') > 0 || t >= d.monumentAfter + 300 || !monumentOn)) research('center', 'hegemony');
  if (p.techs.hegemony) researchOpt('barracks', 'phalanx');
  // Capítulo 2: o arco com a Cidade-Estado e o exército já mínimo; o gur de Agade com uma cidade
  // submetida, os filhos do rei com dois governadores do rei.
  // Capítulo 3: cavalos com ouro de sobra, postos e selas no Mercado, escolas com a Grande Mesquita.
  if (g.data.techs.horses && inChapter(g, g.data.techs.horses)) {
    if (barracks.length && (s.eras ? rareOk(getCost(g, pid, 'tech', 'horses'), res) : res.gold >= (getCost(g, pid, 'tech', 'horses').gold || 0) + 15) && t >= 120) researchOpt('barracks', 'horses');
    if (t >= 300) { researchOpt('market', 'tollPosts'); researchOpt('market', 'camels'); }
    if (n('mosque') > 0) researchOpt('mosque', 'quranSchools');
  }
  if (s.provinces) {
    if (p.techs.citystate && snap.military.length >= 4) researchOpt('barracks', 'compositeBow');
    if (citiesHeld(g, pid) >= 1) researchOpt('tablethouse', 'gurAgade');
    if (cityEntities(g).filter((b) => b.owner === pid && b.city.gov === 'royal').length >= 2) researchOpt('tablethouse', 'royalKin');
  }
  // Eras: as técnicas da era atual, com as que a próxima pede (o Arco, o Estribo, as Bombardas) passando à frente da
  // poupança; e a própria pesquisa da era, na hora do nível.
  if (s.eras) {
    const need = new Set(nextEra ? ((g.data.techs[nextEra].requires || {}).techs || []) : []);
    for (const [id, def] of Object.entries(g.data.techs)) {
      if (!def.era || def.era[0] !== eraNow || def.advancement || p.techs[id]) continue;
      const bt = Object.keys(g.data.buildings).find((b) => (g.data.buildings[b].researches || []).includes(id) && n(b) > 0);
      if (bt) { if (need.has(id)) research(bt, id); else researchOpt(bt, id); }
    }
    if (eraDue) research('center', nextEra);
  }
  // Trabalho de sapa (ficha "Cerco e brecha"): quando o rival ergueu muralhas que a IA já viu, ou tarde.
  if (p.techs.citystate && (t > 1200 || rivalWalls(g, pid) > 0)) researchOpt('barracks', 'sapping');
  if (towerGoal && towerGoal.kind === 'tech') research('workshop', 'towers');   // já reservada: sai assim que der
  else if (d.engines && d.engines.towers && p.techs.citystate && rivalWalls(g, pid) > 0) researchOpt('workshop', 'towers');   // torre de cerco: muralha rival à vista

  // 4b) Decretos: um por grupo, pelo perfil do nível. São baratos e valem a partida inteira,
  // então saem fora da poupança e da reserva de pesquisa (com a reserva, o difícil, sempre
  // curto de comida, não promulgava nada em 9 min); no difícil, só depois da primeira onda
  // (decreesAt): comida gasta cedo atrasava o exército.
  if (g.data.decrees && t >= (d.decreesAt || 0)) {
    for (const grp of Object.keys(g.data.decrees.groups)) {
      const pref = d.decrees[grp];
      const want = typeof pref === 'function' ? pref(t) : pref;
      if (!want || activeDecree(g, pid, grp) === want) continue;
      if (decreeStatus(g, pid, want).ok) enqueue(g, { type: 'decree', player: pid, id: want });
    }
  }

  // 4c) Cargos (data/people.json): na ordem do nível (posts), um por decisão, com a construção
  // de pé, a vaga da fase livre, fora da poupança de um avanço, sem tocar a reserva da pesquisa
  // (spareLoose, como os ofícios), com 100 de comida no celeiro e deixando 100 de cada recurso
  // pago (a madeira da planície de Gu'edena e dos canais). Os cargos custam madeira ou barro,
  // não alimento: com 50 de alimento aos 5 min, o normal atrasava a Cidade-Estado em 2 min e
  // ficava sem comida na partida de referência; com 50 de madeira aos 6 min, o difícil não
  // chegava à planície em 10 min (medidos contra o commit anterior).
  if (g.data.people && t >= (d.postsAt || 0) && !saving && !savingHeg && res.food >= 100) {
    for (const post of d.posts || []) {
      if (activePost(g, pid, post) || !appointStatus(g, pid, post).ok || !spareLoose('post', post)) continue;
      if (!Object.entries(getCost(g, pid, 'post', post)).every(([r, v]) => res[r] - v >= 100)) continue;
      enqueue(g, { type: 'appoint', player: pid, post });
      break;
    }
  }

  // 5) Distribuição de trabalhadores ociosos (no ano seco, mais gente na comida)
  assignIdleWorkers(g, pid, snap, home, t, d, dryYear ? 0.05 + 0.05 * droughtYears : 0);

  // Cais: o destino segue o que falta (wantRoute) — cobre para o ramo de metal ou o templo,
  // senão madeira enquanto sobra comida além da reserva da pesquisa; sem sobra, a rota fecha
  // (trocando sempre, o difícil passava fome com centenas de madeira parada, e uma viagem de
  // 60 na hora errada deixava o normal sem a comida da irrigação). Avaliado a cada decisão.
  const quays = snap.buildings.filter((b) => b.type === 'quay' && b.complete);
  if (quays.length && g.data.trade) {
    M.routed ||= {};
    for (const q of quays) {
      if (d.teppo && isJapan(g)) {   // Japão: o Porto busca salitre quando falta, ou prata com o arroz que sobra
        const want = teppoRoute(d, res, q);
        if (q.route !== want && (!want || routeStatus(g, pid, q, want).ok)) enqueue(g, { type: 'setRoute', player: pid, buildingId: q.id, route: want });
        continue;
      }
      // Cais novo: começa como a troca antiga começava, ligada (limiares de "manter"): a
      // primeira viagem de madeira sai logo, e a irrigação do normal não fica sem os 80.
      const want = wantRoute(g, pid, d, p, res, t, snap, M.routed[q.id] ? q.route : 'mountains', techReserve.food || 0);
      M.routed[q.id] = true;
      if (q.route === want || (want && !routeStatus(g, pid, q, want).ok)) continue;
      enqueue(g, { type: 'setRoute', player: pid, buildingId: q.id, route: want });
    }
  }

  // 4d) Mercado (data/buildings.json, bloco `market`): troca um lote por decisão quando falta
  // alimento (o recurso escasso da IA) ou quando um estoque passa de 400 e outro está abaixo de
  // 60 — só com o preço do dia a pelo menos 60% do normal, sem tocar a reserva da pesquisa e
  // deixando 150 do recurso dado. A caravana vai ao planalto quando falta madeira e sobra
  // comida (as mesmas folgas da rota das montanhas) e, sem Cais, a Elam por terra pelo cobre.
  const markets = snap.buildings.filter((b) => b.type === marketType(g) && b.complete);
  if (markets.length && g.data.trade) {
    const mdef = marketDef(g), lot = mdef.lot;
    const free = (r) => res[r] - (techReserve[r] || 0);   // a reserva da torre não fecha o Mercado: é ele que troca o barro que sobra pela madeira que falta
    const famine = droughtFoodPrice(g);   // na seca seguida o grão caro continua "justo": a IA não fica sem comer por causa do preço
    const val = (r) => (mdef.value && mdef.value[r]) || 1;   // Japão: salitre e prata valem mais (o preço justo leva isso em conta)
    const fair = (give, get) => exchangeAmount(g, pid, give, get) >= lot * mdef.rate * 0.6 * val(give) / val(get) / (get === 'food' ? famine : 1);
    let give = null, get = null;
    const lowX = (d.trade && d.trade.exchangeLow) ?? 60, highX = (d.trade && d.trade.exchangeHigh) ?? 400;   // a mercadora (rodada 29) troca mais cedo
    if (res.food < lowX * Math.max(1, droughtYears)) { const r = ['wood', 'clay'].filter((x) => free(x) >= lot + 150).sort((a, b) => res[b] - res[a])[0]; if (r) { give = r; get = 'food'; } }
    else if (towerGoal && res.wood < (getCost(g, pid, towerGoal.kind, towerGoal.type).wood || 0) && free('clay') >= lot + 150) { give = 'clay'; get = 'wood'; }   // o barro que sobra paga a madeira da torre
    else if (res.wood < lowX && free('clay') >= highX) { give = 'clay'; get = 'wood'; }
    else if (res.clay < lowX && free('wood') >= highX) { give = 'wood'; get = 'clay'; }
    // Japão: sem salitre para os arcabuzes (ou sem prata), o Mercado troca a comida ou o barro que sobram.
    if (!give && d.teppo && isJapan(g)) {
      const want = (res.saltpeter || 0) < d.teppo.keep * 2 ? 'saltpeter' : (res.silver || 0) < 20 ? 'silver' : null;
      const r = want && ['food', 'clay', 'wood'].filter((x) => free(x) >= lot + 150).sort((a, b) => res[b] - res[a])[0];
      if (r) { give = r; get = want; }
    }
    if (give && fair(give, get) && exchangeStatus(g, pid, give, get).ok) enqueue(g, { type: 'exchange', player: pid, give, get });
    const copperRoute = (d.trade && d.trade.copper) || 'dilmun';
    for (const mk of markets) {
      const food = res.food - (techReserve.food || 0);
      let want = null;
      if (g.data.scenarios[s.scenarioId].navy) continue;   // capítulo 4: o Bazar só troca e pesquisa
      if (s.network) {   // capítulo 3: o sal que falta às cidades, o ouro que falta aos cavalos e, para o mansa, a peregrinação
        const held = citiesHeld(g, pid), saltFloor = 20 + held * 4;
        const hajj = routesOf(g, mk).includes('hajj') && !p.techs.hajj && !p.absent && t >= d.cities.hajjAt && res.gold >= g.data.trade.routes.hajj.give.gold + 30 && food >= g.data.trade.routes.hajj.give.food + 120;
        if (hajj || mk.route === 'hajj') want = 'hajj';
        else if (res.salt < saltFloor && res.gold >= 16) want = 'saltNorth';
        else if (res.gold < 60 && res.salt >= saltFloor + 30) want = 'goldSouth';
        else if (mk.route === 'saltNorth' && res.salt < saltFloor + 40 && res.gold >= 16) want = 'saltNorth';
        else if (mk.route === 'goldSouth' && res.gold < 100 && res.salt >= saltFloor + 10) want = 'goldSouth';
        if (mk.route !== want && (!want || routeStatus(g, pid, mk, want).ok)) enqueue(g, { type: 'setRoute', player: pid, buildingId: mk.id, route: want });
        continue;
      }
      if ((!quays.length || boatsAground(g)) && wantRoute(g, pid, d, p, res, t, snap, mk.route === 'elamLand' ? copperRoute : mk.route === 'highlands' ? 'mountains' : null, techReserve.food || 0) === copperRoute) want = 'elamLand';
      else if (mk.route === 'highlands' ? res.wood <= 300 && food >= 100 : res.wood < ((d.trade && d.trade.caravanWood) ?? 150) && food > ((d.trade && d.trade.caravanFood) ?? 200)) want = 'highlands';
      // Diplomacia entre várias cidades (rodada 36): com embaixada em cidade aliada, o cobre vem por ela, pela terra dos
      // aliados (a caravana de Elam atravessa terra de quem estiver no caminho); sem falta de madeira, a caravana vai à
      // embaixada mais perto enquanto sobra comida.
      if (s.relations && want !== 'highlands' && (want === 'elamLand' || (food >= 200 && (res.copper || 0) < 200))) {
        const m0 = center(mk), dist = (r) => { const e = embassyOf(g, pid, Number(r.slice(8))); return e ? Math.hypot(center(e).x - m0.x, center(e).y - m0.y) : Infinity; };
        const ally = routesOf(g, mk).filter(isAllyRoute).sort((a, b) => dist(a) - dist(b) || (a < b ? -1 : 1))[0];
        if (ally) want = ally;
      }
      if (mk.route === want || (want && !routeStatus(g, pid, mk, want).ok)) continue;
      enqueue(g, { type: 'setRoute', player: pid, buildingId: mk.id, route: want });
    }
  }


  // Sem ponto de reunião, a unidade treinada surge no canto de baixo à direita da construção.
  // A IA marca o canto equivalente na sua metade do mapa, para os dois lados ficarem espelhados.
  for (const b of snap.buildings) {
    if (b.rally || !b.complete || !g.data.buildings[b.type].trains) continue;
    const tc = toCenter(g, pid, center(b));
    const hillUp = g.data.buildings[b.type].trains.some((u) => g.data.units[u] && g.data.units[u].class !== 'civilian') ? hillRally(g, pid, home, rallyPoint(g, pid, home)) : null;   // relevo: o soldado novo vai direto à colina do passo
    const corner = hillUp || (g.s.map.starts.length === 4 || g.s.map.rim ? { x: tc.ox > 0 ? b.x + b.size + 0.5 : b.x - 0.5, y: tc.oy > 0 ? b.y + b.size + 0.5 : b.y - 0.5 }   // quatro jogadores e anel: o canto voltado para o meio
      : facing(g, pid) === 1 ? { x: b.x + b.size + 0.5, y: b.y + b.size + 0.5 } : { x: b.x - 0.5, y: b.y - 0.5 });
    enqueue(g, { type: 'rally', player: pid, buildingId: b.id, ...corner });
  }

  // 6) Exército
  const armyCap = Math.min(d.armyMax, 6 + Math.floor(t / 60) * 2);
  const reserveOk = res.food > 60 * d.reserve && !p.hungry;
  // Contra-unidades (rodada 27; data/combat.json counters): o normal e o difícil leem o exército rival visto nos últimos
  // 150 s e puxam a mistura para o que vence aquilo; o fácil mantém a mistura fixa.
  const mix = d.reads ? enemyMix(g, M) : null;
  const read = !!mix && mix.total >= d.reads.min;
  const vsMounted = read && mix.mounted >= d.reads.share * mix.total;
  const vsMissile = read && mix.missile >= d.reads.share * mix.total;
  const vsSpear = read && !vsMounted && mix.spear >= 2 * d.reads.share * mix.total;
  // Era 6 (rodada 38): sem lanceiro, a infantaria é o fuzileiro; antes da Bala Minié, o cavaleiro.
  const footman = s.eras && eraNow >= 6 ? (unitStatus(g, pid, 'rifleman').ok ? 'rifleman' : 'horseman') : 'spearman';
  for (const b of barracks) {
    if (b.queue.length >= 2 || snap.military.length >= armyCap || !reserveOk) continue;
    if ((saving || savingHeg) && !armyShort) continue;   // poupando para um avanço: só o exército mínimo
    const wantBow = !!p.techs.compositeBow && !vsMounted && snap.military.length % (vsSpear ? 2 : 3) === 1 && unitStatus(g, pid, 'archer').ok;   // capítulo 2: um arqueiro a cada três soldados
    // Um fundeiro para cada quatro soldados, atrás das lanças, até o teto do nível. A conta inclui a fila, senão parava num número que não é múltiplo (medido: 11 lanças e nenhum fundeiro).
    // Sem teto, as ondas perdiam força e as partidas entre IAs passavam dos 30 min (medido: normal × normal até 31,9).
    const slingers = snap.military.filter((u) => u.type === 'slinger').length + snap.buildings.reduce((a, q) => a + q.queue.filter((x) => x.kind === 'unit' && x.type === 'slinger').length, 0);
    // Na hora do templo em terraço, o barro dele vem primeiro: fundeiros repostos seguravam os 500 de barro e o templo saía só aos 38 min (medido).
    const templeClay = monumentOn && p.techs.citystate && t > d.monumentAfter && n('monument') === 0 && res.clay < (getCost(g, pid, 'building', 'monument').clay || 0) + 60 + (getCost(g, pid, 'unit', 'slinger').clay || 0);
    const wantSling = !wantBow && !!d.slingers && !templeClay && !!p.techs.sling && M.rivalArmed && !vsMounted && slingers < d.slingers.max + (vsSpear ? 2 : 0) && slingers * (vsSpear ? 3 : 4) < snap.military.length + queueLen(snap, 'barracks') && unitStatus(g, pid, 'slinger').ok;
    // Capítulo 3: um cavaleiro a cada horseShare soldados, com o ouro dele em caixa (e sem gastar o da peregrinação).
    const horses = snap.military.filter((u) => u.type === 'horseman').length + snap.buildings.reduce((a, q) => a + q.queue.filter((x) => x.kind === 'unit' && x.type === 'horseman').length, 0);
    const wantHorse = !wantBow && !!d.cities && !!p.techs.horses && !vsMounted && horses * (vsMissile ? 2 : d.cities.horseShare) < snap.military.length + queueLen(snap, 'barracks') && rareOk(getCost(g, pid, 'unit', 'horseman'), res) && unitStatus(g, pid, 'horseman').ok;
    // Japão: arcabuzeiros até a parte `share` do exército, com salitre para atirar (d.teppo.keep).
    const guns = snap.military.filter((u) => u.type === 'arquebusier').length + snap.buildings.reduce((a, q) => a + q.queue.filter((x) => x.kind === 'unit' && x.type === 'arquebusier').length, 0);
    const wantGun = !!d.teppo && (res.saltpeter || 0) >= d.teppo.keep && guns < (vsMounted ? Math.min(0.6, d.teppo.share + 0.15) : d.teppo.share) * (snap.military.length + queueLen(snap, 'barracks') + 1) && unitStatus(g, pid, 'arquebusier').ok;
    const type = wantGun ? 'arquebusier' : wantBow ? 'archer' : wantSling ? 'slinger' : wantHorse ? 'horseman' : p.techs.wagons && !vsMounted && snap.military.length % (vsMissile ? 2 : 3) === (vsMissile ? 0 : 2) && unitStatus(g, pid, 'wagon').ok ? 'wagon' : footman;
    // Na defesa e no cerco (vantagem a aproveitar), os soldados saem mesmo com pesquisa reservada;
    // o exército mínimo também, mas só nos 3 min antes da primeira onda (antes disso há folga, e
    // os primeiros soldados comiam a comida da irrigação enquanto a madeira do cais chegava —
    // medido: sem isso a irrigação do normal não saía até 10 min). O difícil (techFirst) reserva sempre.
    const armyUrgent = armyShort && !d.techFirst && t >= d.firstAttack - 180;
    // Guardando para a Oficina, a pesquisa ou a torre com o exército já crescido: o engenho vem antes de mais soldados,
    // mesmo no cerco (sem isso toda a madeira virava soldado: medido, nunca mais de 74 de madeira dos 10 aos 17 min).
    if (engineGoal && !M.defending && snap.military.length >= 8) continue;
    if (!M.defending && !M.besieging && !armyUrgent && !spare('unit', type)) continue;
    if (unitStatus(g, pid, type).ok) enqueue(g, { type: 'train', player: pid, buildingId: b.id, unitType: type });
  }

  // Com eras, a frota só da era 4 e com o relógio dela (o tamanho cresce a partir da entrada na era), e o arcabuz da 5,
  // com as técnicas e as casas do salitre já devidas.
  if (d.navy && navyOn(g) && (!s.eras || eraNow >= 4)) navyPolicy(g, pid, M, d, snap, home, s.eras ? t - (M.navyFrom ?? t) : t, season, spare);
  if (d.teppo && (isJapan(g) || (!!s.eras && eraNow === 5))) teppoPolicy(g, pid, d, snap, home, s.eras ? Math.max(t, 1e6) : t, spare);
  // Era 6 (rodada 38, ai/steam.js): a estação no veio de carvão, o trilho até a borda, o trem e os canhões.
  if (s.eras && eraNow >= 6) steamTick(g, pid, d, M, snap, home, t, spare);
  const enemyBy = {};
  const enemyPower = rememberEnemies(g, pid, M, t, enemyBy);
  M.rivalArmed = enemyPower > 0;
  const rival = rivalCenter(g, pid);
  const rivalPower = rival ? enemyBy[rival.owner] || 0 : enemyPower;   // com dois jogadores, a mesma soma

  // 6b) Diplomacia: responde a cada proposta recebida pelas regras declaradas (as mesmas que
  // a interface mostra como resposta provável), quita dívida quando sobra alimento e, se o
  // perfil toma a iniciativa, propõe: fronteira jurada quando domina Gu'edena com exército
  // superior; tributo depois da segunda onda, quando está bem mais forte (antes disso a
  // exigência adiava a primeira onda e tirava o difícil da meta de 5–7 min); trégua quando
  // está mais fraca. A IA cumpre o que jura: só rompe diante de um templo rival anunciado (§7).
  const dip = g.s.diplomacy, dd = d.diplomacy || { propose: false, tolerance: 1 };
  if (dip && g.data.diplomacy && rival && diplomacyOn(g)) {   // quatro jogadores (rodada 30): sem diplomacia
    for (const pr of incoming(g, pid)) {
      const ans = predictAnswer(g, pid, pr, dd.tolerance);
      enqueue(g, { type: 'answer', player: pid, id: pr.id, accept: ans.accept, why: ans.reasons[0] && ans.reasons[0].key });
    }
    const debt = dip.debts[pid] || 0;
    if (debt > 0 && res.food >= debt + 100) enqueue(g, { type: 'payDebt', player: pid });
    if (dd.propose && t >= (M.nextDiplomacy || 0)) {
      const own = militaryPower(g, pid), theirs = militaryPower(g, rival.owner);
      let kind = null;
      if (g.s.guedena && g.s.guedena.owner === pid && own > 0 && own >= (dd.treatyRatio ?? 1.5) * theirs && t >= d.guedenaAt + 120) kind = 'treaty';
      else if (own > 0 && own >= (dd.demandRatio ?? 1.8) * theirs && M.wave >= 2 && !M.attacking && !inTruce(g) && !s.provinces) kind = 'demand';   // capítulo 2: o tributo aceito recolhia a onda para casa e a IA mais forte nunca fechava a partida (medido)
      else if ((own < 0.6 * theirs || (p.siege && p.siege.active && res.food < 100)) && t > 240 && !inTruce(g) && (M.truces || 0) < 2) kind = 'truce';   // sitiada e sem comida, pede paz mesmo sem estar muito mais fraca
      if (kind && proposalStatus(g, pid, kind).ok) {
        enqueue(g, { type: 'propose', player: pid, kind });
        M.nextDiplomacy = t + 120;
        if (kind === 'truce') M.truces = (M.truces || 0) + 1;
      }
    }
  }

  if (s.relations) relationsPolicy(g, pid, M, d, snap, home, t);   // diplomacia entre várias cidades (rodada 36)

  // 7) Templo em terraço rival anunciado: tudo contra ele (é vitória do outro em 2 min).
  const monument = rivalMonument(g, pid);
  if (monument && snap.military.length && inTruce(g)) {
    // Juramento em vigor, mas o templo anunciado decide a partida em 2 min: a IA rompe a
    // trégua (paga compensação e desconfiança como qualquer jogador) e ataca no tick seguinte.
    enqueue(g, { type: 'breakOath', player: pid });
    return;
  }
  if (monument && snap.military.length) {
    // quem já luta contra unidades termina a luta antes
    const busy = (u) => u.order && u.order.type === 'attack' && (u.order.target === monument.id || s.entities.get(u.order.target)?.kind === 'unit');
    const free = snap.military.filter((u) => !busy(u));
    if (free.length) enqueue(g, { type: 'attack', player: pid, unitIds: free.map((u) => u.id), targetId: monument.id });
    M.attacking = M.besieging = false;
    return;
  }

  // 8) Defesa: inimigos visíveis perto da cidade. Com três ou mais soldados e o inimigo junto ao
  // centro (8 tiles), os defensores cerram a formação (muro de escudos, data/combat.json); contra
  // incursões na periferia seguem soltos, mais rápidos.
  const threat = findThreat(g, pid, snap, home);
  if (threat) {
    // Capítulo 4: com a sede ameaçada, as guarnições das cidades próximas vêm ajudar (medido: o difícil espalhava soldados pelas cidades e perdia a sede para o normal).
    if (navyOn(g) && M.garrison) for (const u of snap.garrisoned) {
      if (Math.hypot(u.x - home.x, u.y - home.y) > 30) continue;
      delete M.garrison[u.id];
      snap.military.push(u);
    }
    const idle = snap.military.filter((u) => !u.order || u.order.type !== 'attack');
    if (idle.length) enqueue(g, { type: 'attack', player: pid, unitIds: idle.map((u) => u.id), targetId: threat.id });
    if (d.formation) setStance(g, pid, snap.military, snap.military.length >= 3 && Math.hypot(threat.x - home.x, threat.y - home.y) <= 8);
    M.defending = true;
    return;
  }
  if (M.defending) {
    M.defending = false;
    if (d.formation) setStance(g, pid, snap.military, false);   // a defesa acabou: marcha solta
  }

  // 8a) Acudir à muralha (ficha "Cerco e brecha"): tramo próprio atingido há menos de 15 s por um
  // agressor fora do raio da defesa → metade dos soldados ociosos (ao menos três) vão a ele, a cada
  // 20 s, sem prender o resto da decisão (as ondas seguem o calendário). Mandar o exército inteiro
  // a cada golpe em qualquer construção longe de casa entregava a partida: no mapa 31337 o fácil
  // venceu o normal dos dois lados, com o normal sempre "defendendo" a 30 tiles do centro (medido).
  const hb = p.hitBy;
  if (d.sally && hb && s.tick - hb.tick < 150 && t >= (M.sallyAt || 0) && !M.attacking) {
    const foe = s.entities.get(hb.attacker), hit = s.entities.get(hb.building);
    if (foe && foe.kind === 'unit' && hostile(g, pid, foe.owner) && hit && g.data.buildings[hit.type].wall && Math.hypot(foe.x - home.x, foe.y - home.y) > 14) {
      const idle = snap.military.filter((u) => !u.order);
      const n = Math.min(idle.length, Math.max(3, Math.ceil(idle.length / 2)));
      if (n >= 3) { enqueue(g, { type: 'attack', player: pid, unitIds: idle.slice(0, n).map((u) => u.id), targetId: foe.id }); M.sallyAt = t + 20; }
    }
  }

  // 8b) Bloqueio (difícil): barco rival à vista perto de soldados ociosos → os dois mais
  // próximos vão à margem, adiante do barco, segurá-lo (retido 15 s, a carga é apreendida).
  // Só com soldados sobrando e sem onda em curso; a ordem se repete no máximo a cada 20 s.
  if (d.trade && d.trade.blockade && !M.attacking && t >= (M.picketAt || 0) && snap.military.length >= 4) {
    const boat = visibleRivalBoat(g, pid, snap);
    if (boat) {
      const T = boat.trade, ahead = T && T.path ? T.path[Math.min(T.idx + 6, T.path.length - 1)] : boat;
      const spot = nearestFreeTile(g.s.map, Math.floor(ahead.x), Math.floor(ahead.y), 3);
      const idle = snap.military.filter((u) => !u.order).sort((a, b) => Math.hypot(a.x - boat.x, a.y - boat.y) - Math.hypot(b.x - boat.x, b.y - boat.y)).slice(0, 2);
      if (spot && idle.length) {
        enqueue(g, { type: 'attackMove', player: pid, unitIds: idle.map((u) => u.id), x: spot.x + 0.5, y: spot.y + 0.5 });
        M.picketAt = t + 20;
      }
    }
  }

  // 8c) Cidades submetidas (capítulo 2): governador em cada cidade tomada, muralha derrubada
  // conforme o nível, guarnição onde a lealdade cai.
  if (s.provinces) cityPolicy(g, pid, M, d, snap, home, t);

  // 9) Ondas de ataque
  if (!rival) return;
  if (inTruce(g)) {
    // Juramento em vigor: nenhuma onda sai até o prazo; a que estava fora volta para casa.
    M.nextAttack = Math.max(M.nextAttack, g.s.diplomacy.truceUntil / 10 + 5);
    if (M.attacking) {
      M.attacking = M.besieging = false;
      const out = snap.military.filter((u) => Math.hypot(u.x - home.x, u.y - home.y) > 14);
      if (out.length) enqueue(g, { type: 'move', player: pid, unitIds: out.map((u) => u.id), ...rallyPoint(g, pid, home) });
    }
    return;
  }
  let rc = center(rival), rcBuilding = rival;
  // Capítulo 2: a onda vai à cidade da vez; só sem cidade a tomar é que marcha ao centro rival.
  if (s.provinces && d.cities) {
    const goal = cityGoal(g, pid, M, home, t);
    M.goalCity = goal ? goal.id : null;
    if (goal) { rc = center(goal); rcBuilding = goal; }
  }
  // Cheia: com os vaus fechados, ou prestes a fechar antes de a onda chegar ao rio (30 s), a
  // onda espera a água baixar — como as campanhas que esperavam a estação seca.
  const floodUntil = floodBlockUntil(g, 30);
  if (floodUntil !== null && !M.attacking) M.nextAttack = Math.max(M.nextAttack, floodUntil + 2);
  // Japão: exército de armas espera a chuva passar (ficha "As chuvas de junho"), como a onda espera a cheia.
  if (d.teppo && isJapan(g) && !M.attacking && snap.military.length && snap.military.filter((u) => u.type === 'arquebusier').length >= d.teppo.rainShare * snap.military.length) {
    const rainUntil = rainBlockUntil(g, 30);
    if (rainUntil !== null) M.nextAttack = Math.max(M.nextAttack, rainUntil + 2);
  }
  const four = g.s.map.starts.length >= 3;   // três cidades ou mais (rodadas 30 e 33): a onda não cresce além do exército que a comida sustenta, como no capítulo 2 (medido: com 13 soldados e a onda pedindo 22, a IA não atacava mais e a partida ia aos 60 min)
  const waveSize = s.provinces || four ? Math.min(d.baseWave + M.wave * d.waveGrowth, Math.max(d.baseWave, Math.floor(armyCap * 0.6))) : d.baseWave + M.wave * d.waveGrowth;   // capítulo 2: a onda cresceria além do exército (as guarnições tiram soldados dele) e a IA nunca mais atacava (medido: 40 min sem vencedor)
  const ownPower = snap.military.reduce((sum, u) => sum + power(g, u), 0);
  // Capítulo 4, difícil: a sede rival e a cidade colada a ela são defendidas pelo exército dele; a onda só sai mais forte que os
  // soldados rivais por lá, vistos ou não, nem com o exército no teto; aos 20 min a batalha decisiva sai como antes (medido no
  // estreito: com Temasek em ilha, a primeira onda ia a Kedah, junto de Sião, com 10 soldados contra 12, e morria lá).
  const rivalC = center(rival), gr = navyOn(g) && d.navy && d.navy.guardedCity;
  const guarded = gr && Math.hypot(rc.x - rivalC.x, rc.y - rivalC.y) <= gr ? powerNear(g, rival.owner, rivalC, gr) : 0;
  const outguarded = guarded > 0 && ownPower < d.attackRatio * guarded;
  // Batalha decisiva: no capítulo 2 depois de 20 min; com quatro cidades (rodada 30) depois de 30 min, quando as duas que sobram,
  // em cantos opostos e atrás das muralhas dos vaus, ficavam se olhando até os 60 min (medido: 2 de 18 partidas). Com relevo
  // (rodada 31), também depois de 30 min: na Estepe seca do Médio, semente 3, a partida chegou aos 45 min sem vencedor, com 32
  // soldados de um lado e 9 do outro, atrás dos passos e das muralhas (medido).
  const decisive = (s.provinces && t >= 1200) || ((g.s.map.starts.length >= 3 || !!g.s.map.hill) && t >= 1800);   // três cidades ou mais: também a batalha decisiva aos 30 min
  const strongEnough = d.attackRatio === 0 || (!outguarded && (ownPower >= d.attackRatio * rivalPower || snap.military.length >= armyCap)) || decisive;   // capítulo 2: dois exércitos parecidos ficavam se olhando até os 40 min (medido)
  // Contra-ataque (ficha "A perseguição de Ur-Lumma"): acabou de repelir um ataque
  // (systems.updateRaids marca p.raid.endedAt) e está mais forte que o rival que recuou — sai
  // com todo o exército, fora do calendário das ondas, uma vez por ataque repelido.
  const raid = p.raid, cn = d.counter, cwin = g.data.combat ? g.data.combat.raid.counterWindow : 90;
  const counterNow = !!cn && !!raid && raid.endedAt >= 0 && raid.endedAt !== M.counterSeen && s.tick - raid.endedAt <= cwin * 10
    && t >= cn.after && t >= (M.counterNext || 0) && snap.military.length >= Math.max(cn.min, waveSize) && ownPower >= cn.ratio * rivalPower && floodUntil === null;
  // 7b) Engenhos de cerco (data/units.json, classe siege; fichas "Escadas de assalto" e "Torres de
  // cerco"): com muralha rival fechando o caminho, treina na Oficina; durante a onda, cada engenho
  // parado vai ao tramo que mais encurta o caminho até o centro rival (a mesma conta da brecha).
  const walled = !!d.engines && routeWalled(g, pid, M, t, snap, rival);
  if ((walled || towerWanted) && !saving && !savingHeg && !M.defending) {
    const shop = snap.buildings.find((b) => b.type === 'workshop' && b.complete && b.queue.length < 2);
    if (shop) {
      const spareEngine = (type) => { const c = getCost(g, pid, 'unit', type); return Object.keys(c).every((r) => res[r] - c[r] >= (techReserve[r] || 0)); };   // a reserva da própria torre não vale contra os engenhos
      const want = engineCount('siegeTower') < d.engines.towers && unitStatus(g, pid, 'siegeTower').ok && spareEngine('siegeTower') ? 'siegeTower'
        : walled && engineCount('ladder') < d.engines.ladders && unitStatus(g, pid, 'ladder').ok && (engineCount('ladder') === 0 || spareEngine('ladder')) ? 'ladder' : null;   // a primeira não espera a reserva da pesquisa de metal, que segurou a escada até depois da brecha (medido)
      if (want) enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: want });
    }
  }
  if (M.attacking && snap.engines.length && t >= (M.scaleAt || 0)) {
    M.scaleAt = t + 3;
    const taken = new Set();
    for (const u of snap.engines) {
      if (u.order) continue;
      const wall = engineSite(g, pid, M, u, rcBuilding, taken);
      if (!wall) { M.scaleAt = t + 20; break; }   // nenhum tramo serve agora: não repete a busca a cada decisão
      taken.add(wall.id);
      enqueue(g, { type: 'scale', player: pid, unitIds: [u.id], targetId: wall.id });
    }
  }
  // Domínio rival anunciado (scenario.empire): a onda sai agora, fora do calendário.
  if (s.provinces && !M.attacking && ((s.players[rival.owner].empireHold || 0) > 0 || (s.players[rival.owner].chainHold || 0) > 0)) M.nextAttack = Math.min(M.nextAttack, t);
  // Cidade tomada pela onda: deixa guarnição e segue à próxima, se ainda houver gente.
  if (s.provinces && M.attacking && M.goalWas && M.goalWas !== M.goalCity) {
    const taken = s.entities.get(M.goalWas);
    if (taken && taken.city && taken.owner === pid) {
      const alive = (M.waveIds || []).map((id) => s.entities.get(id)).filter(Boolean);
      leaveGarrison(g, M, d, taken, alive);
      const rest = alive.filter((u) => !(M.garrison && M.garrison[u.id]));
      if (rest.length >= 3 && M.goalCity) {
        enqueue(g, { type: 'attackMove', player: pid, unitIds: rest.map((u) => u.id), x: rc.x, y: rc.y });
        M.waveIds = rest.map((u) => u.id);
        M.attackUntil = t + 150;
        M.formed = false;
      } else M.attackUntil = t;
    }
  }
  M.goalWas = M.goalCity || null;
  if (!M.attacking && ((t >= M.nextAttack && (snap.military.length >= waveSize || ((four || !!g.s.map.hill) && decisive && snap.military.length >= d.baseWave)) && strongEnough) || counterNow)) {   // quatro cidades e relevo, batalha decisiva: sai com o que tiver
    const wave = d.waveAll || decisive ? snap.military : snap.military.slice(0, waveSize);   // capítulo 2: depois de 20 min, a batalha decisiva (medido: partidas sem vencedor aos 40 min)   // o contra-ataque do normal sai com o tamanho da onda; o difícil vai com tudo, como sempre
    if (counterNow) { M.counterSeen = raid.endedAt; M.counterNext = t + cn.cooldown; M.counters = (M.counters || 0) + 1; }
    M.formed = false;
    // Se o rival domina Gu'edena, a onda passa primeiro pelas fazendas dele na planície.
    let target = rc;
    const gd = g.s.guedena;
    if (gd && gd.owner && hostile(g, pid, gd.owner)) { const f = rivalFarmInGuedena(g, pid); if (f) target = center(f); }
    enqueue(g, { type: 'attackMove', player: pid, unitIds: wave.map((u) => u.id), x: target.x, y: target.y });
    if (!counterNow) M.wave++;   // o contra-ataque não conta para o tamanho das ondas seguintes
    M.nextAttack = t + d.waveEvery;
    M.attacking = true;
    M.besieging = false;
    M.attackUntil = t + 150;
    M.waveIds = wave.map((u) => u.id);
    if (s.relations) M.waveOwner = rcBuilding.owner;   // rodada 36: a paz ou a aliança com ela chama a onda de volta
  } else if (M.attacking && t < M.attackUntil) {
    const launched = M.waveIds || [];
    const alive = launched.map((id) => s.entities.get(id)).filter(Boolean);
    if (g.s.map.flood && alive.length && alive.every((u) => Math.hypot(u.x - home.x, u.y - home.y) < Math.hypot(u.x - rc.x, u.y - rc.y))) {
      // A cheia fechou os vaus antes da travessia: a onda volta e sai de novo com a água baixa.
      if (d.formation) setStance(g, pid, alive, false);
      enqueue(g, { type: 'move', player: pid, unitIds: alive.map((u) => u.id), ...rallyPoint(g, pid, home) });
      M.attacking = M.besieging = false;
      M.nextAttack = Math.max(M.nextAttack, (floodBlockUntil(g, 0) ?? t) + 2);
      return;
    }
    if (d.retreatAt > 0 && !decisive && shouldRetreat(g, pid, alive, launched.length, d)) {   // capítulo 2: depois de 20 min ninguém recua; duas IAs iguais trocavam ondas sem fim (medido)
      // Recuar preserva o exército para a próxima onda (em marcha solta, mais rápida).
      if (d.formation) setStance(g, pid, alive, false);
      enqueue(g, { type: 'move', player: pid, unitIds: alive.map((u) => u.id), ...rallyPoint(g, pid, home) });
      M.attacking = M.besieging = false;
      M.nextAttack = Math.max(M.nextAttack, t + 60);
      return;
    }
    // Formação ao chegar perto do alvo (12 tiles): a onda marcha solta e cerra a linha para a
    // batalha, como os exércitos que se formavam diante do inimigo (ficha "A falange da Estela").
    if (d.formation && !M.formed && alive.length >= 3 && alive.some((u) => Math.hypot(u.x - rc.x, u.y - rc.y) < 12)) { setStance(g, pid, alive, true); M.formed = true; }
    const fighting = alive.length > 0 && enemyPowerNear(g, pid, alive) > 0;
    // Cerco: a onda chegou ao templo rival sem soldados por perto, ou está abrindo brecha numa
    // muralha rival (ordem de ataque a um tramo). Com `siege`, o ataque segue até o fim (sem ele, a
    // onda volta para casa aos 150 s mesmo com o templo quase no chão ou a brecha quase aberta).
    // Quem atira não conta: o dano dele num tramo é mínimo e não justifica segurar a onda.
    const breaching = alive.some((u) => !g.data.units[u.type].shot && u.order && u.order.type === 'attack' && isRivalWall(g, pid, u.order.target));
    M.besieging = !fighting && (breaching || alive.some((u) => Math.hypot(u.x - rc.x, u.y - rc.y) < 8));
    if (M.besieging && d.siege) M.attackUntil = Math.max(M.attackUntil, t + 10);
    if (d.reinforce && (d.reinforce !== 'battle' || fighting)) {
      const idle = snap.military.filter((u) => !u.order);
      if (idle.length) enqueue(g, { type: 'attackMove', player: pid, unitIds: idle.map((u) => u.id), x: rc.x, y: rc.y });
    }
  } else if (M.attacking) {
    M.attacking = M.besieging = false;
    if (d.formation) setStance(g, pid, snap.military, false);   // a onda acabou: marcha solta
    const out = snap.military.filter((u) => Math.hypot(u.x - home.x, u.y - home.y) > 14);
    if (out.length) enqueue(g, { type: 'move', player: pid, unitIds: out.map((u) => u.id), ...rallyPoint(g, pid, home) });
  }
}

// Capítulo 2 (core/provinces.js). A cidade a tomar: uma que se revoltou contra a IA primeiro,
// depois a mais perto de casa; a independente pesa menos que a do rival. Sem nenhuma a tomar, uma
// onda sim, outra não depois de 8 min e todas depois de 15 min vão ao centro rival (null): sem
// isso, as duas IAs trocavam cidades até os 40 min sem vencedor (medido; com 10 e 20 min, 30 a 40).
// Capítulo 4: a frota (core/navy.js). Treina no Estaleiro e pesquisa as técnicas do mar. Perto da monção
// de sudoeste volta ao porto; fora dela acode a porto atacado e, com navios bastantes, vai à cidade da
// costa mais perto: primeiro as que a infantaria não alcança, depois as da cadeia, depois as outras.
function ownPorts(g, pid) {
  const out = [];
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.owner === pid && e.complete && (e.type === 'quay' || e.city)) out.push(center(e));
  return out;
}

function harbor(g, pid, ships) {
  const ports = ownPorts(g, pid);
  if (!ports.length) return null;
  const cx = ships.reduce((a, u) => a + u.x, 0) / ships.length, cy = ships.reduce((a, u) => a + u.y, 0) / ships.length;
  const near = ports.reduce((b, c) => (Math.hypot(c.x - cx, c.y - cy) < Math.hypot(b.x - cx, b.y - cy) ? c : b), ports[0]);
  return nearestFreeTile(g.s.map, Math.floor(near.x), Math.floor(near.y), 18, pid, 'naval');
}

function fleetTarget(g, pid, home) {
  const pr = g.s.provinces, neutral = pr ? pr.neutral : -1, m = g.s.map, ports = ownPorts(g, pid);
  if (!ports.length) return null;
  const chain = hasChainVictory(g) ? chainTowns(g) : null;
  const coastal = (b) => { const c = center(b); return m.dist[Math.floor(c.y) * m.w + Math.floor(c.x)] <= 9; };
  // Partida com eras (rodada 35): sem cidades da região, a frota vai ao cais e ao centro rivais junto da água.
  const list = [...cityEntities(g).filter((b) => b.owner !== pid), ...[...g.s.entities.values()].filter((e) => e.kind === 'building' && (e.type === 'quay' || (g.s.eras && e.type === 'center')) && e.owner !== pid && e.owner !== neutral && hostile(g, pid, e.owner))].filter(coastal);
  if (!list.length) return null;
  const score = (b) => {
    const c = center(b), far = Math.min(...ports.map((q) => Math.hypot(q.x - c.x, q.y - c.y)));
    return far + (b.city && b.owner === neutral ? 0 : g.s.eras && b.type === 'quay' ? 0 : 8) - (sameLand(g, home, c) ? 0 : 30) - (b.city && chain && chain.includes(b.city.id) ? 40 : 0);
  };
  return list.reduce((best, b) => (score(b) < score(best) || (score(b) === score(best) && b.id < best.id) ? b : best), list[0]);
}

// Quem desembarcou age sozinho: vai à cidade mais perto na mesma terra; sem alvo, fica onde está.
function overseasOrders(g, pid, snap) {
  const idle = snap.overseas.filter((u) => !u.order);
  if (!idle.length) return;
  const from = idle[0], list = cityEntities(g).filter((b) => b.owner !== pid && sameLand(g, from, center(b)));
  // Japão: sem cidade a tomar nesta terra, quem desceu vai à sede rival que estiver nela (a ilha de Tanegashima)
  if (!list.length && isJapan(g)) { const seat = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner !== pid && e.owner !== 0 && !g.s.players[e.owner].neutral && sameLand(g, from, center(e))); if (seat) enqueue(g, { type: 'attack', player: pid, unitIds: idle.map((u) => u.id), targetId: seat.id }); return; }
  if (!list.length) return;
  const far = (b) => { const c = center(b); return Math.hypot(c.x - from.x, c.y - from.y); };
  const goal = list.reduce((best, b) => (far(b) < far(best) || (far(b) === far(best) && b.id < best.id) ? b : best), list[0]);
  enqueue(g, { type: 'attack', player: pid, unitIds: idle.map((u) => u.id), targetId: goal.id });
}

// Soldados a pé do dono da cidade perto dela: navio não segura muro.
function soldiersOnLand(g, b) {
  const c = center(b), R = provincesDef(g).loyalty.radius;
  let n = 0;
  for (const e of g.s.entities.values()) if (e.kind === 'unit' && !e.aboard && !e.ship && e.owner === b.owner && g.data.units[e.type].class === 'infantry' && Math.hypot(e.x - c.x, e.y - c.y) <= R) n++;
  return n;
}

// Japão: a região do cenário (core/chapters.js).
function isJapan(g) { return (g.data.scenarios[g.s.scenarioId] || {}).region === 'jp'; }

// Recursos raros do custo (ouro no Mali, prata no Japão), com folga de 10; comida, madeira e barro ficam com spare().
function rareOk(cost, res) {
  return Object.entries(cost).every(([r, v]) => ['food', 'wood', 'clay'].includes(r) || (res[r] || 0) >= v + 10);
}

// Arcabuz (fichas "O arcabuz chega a Tanegashima" e "A cópia de Yaita Kinbei"): uma técnica por vez, na ordem
// do nível; a compra e a rosca esperam o navio de fora sem segurar as outras. Com as armas compradas, a Forja vem
// logo; com a cópia, as casas do salitre.
function teppoPolicy(g, pid, d, snap, home, t, spare) {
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
function teppoRoute(d, res, q) {
  const T = d.teppo, silver = res.silver || 0, salt = res.saltpeter || 0, price = 24;
  if (silver >= price + T.silverKeep && (salt < T.keep * 3 || (q.route === 'saltpeterImport' && salt < T.keep * 6))) return 'saltpeterImport';
  if (res.food > 250 && (silver < 40 || (q.route === 'silverTrade' && silver < 80))) return 'silverTrade';
  return null;
}

// Força dos soldados de um dono a até R tiles de um ponto, fora dos navios (capítulo 4: quem defende a cidade colada à sede).
function powerNear(g, owner, c, R) {
  let sum = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.owner !== owner || e.aboard || ['civilian', 'boat', 'caravan', 'train', 'siege', 'ship'].includes(g.data.units[e.type].class)) continue;
    if (Math.hypot(e.x - c.x, e.y - c.y) <= R) sum += power(g, e);
  }
  return sum;
}

// Soldados rivais na mesma terra que a casa, vistos ou não (capítulo 4: quantos deixar em casa ao embarcar).
function foesOnLand(g, pid, home) {
  let n = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.aboard || e.owner === pid || e.owner === 0 || g.s.players[e.owner].neutral || ['civilian', 'boat', 'caravan', 'train', 'siege', 'ship'].includes(g.data.units[e.type].class)) continue;
    if (sameLand(g, home, e)) n++;
  }
  return n;
}

// A cidade fora da terra ligada mais perto de um porto meu: é aonde as tropas vão de navio. Sem cidade
// alheia por lá, vale uma cidade minha sem guarnição: quem desce a segura.
function overseasTarget(g, pid, home) {
  const m = g.s.map, ports = ownPorts(g, pid), P = provincesDef(g);
  if (!ports.length) return null;
  const coastal = (b) => { const c = center(b); return m.dist[Math.floor(c.y) * m.w + Math.floor(c.x)] <= 9; };
  const beyond = cityEntities(g).filter((b) => !sameLand(g, home, center(b)) && coastal(b));
  let list = beyond.filter((b) => b.owner !== pid);
  if (!list.length) list = beyond.filter((b) => soldiersOnLand(g, b) < P.loyalty.garrisonMin);
  if (!list.length) return null;
  const far = (b) => { const c = center(b); return Math.min(...ports.map((q) => Math.hypot(q.x - c.x, q.y - c.y))); };
  return list.reduce((best, b) => (far(b) < far(best) || (far(b) === far(best) && b.id < best.id) ? b : best), list[0]);
}

// Tropas pelo mar (ficha "Tropas a bordo"): escolhe soldados parados perto do Estaleiro, enche os navios
// livres, espera embarcar e manda desembarcar junto da cidade. Só para o que a infantaria não alcança.
function landingPolicy(g, pid, M, N, snap, home, t, season, next) {
  const L = N.landing, carried = (u) => !!u.cargo && u.cargo.length > 0, ids = (list) => list.map((u) => u.id);
  const ships = snap.ships.filter((u) => seatsOf(g, u) > 0);
  const sail = (list, goal) => { const c = center(goal); enqueue(g, { type: 'land', player: pid, unitIds: ids(list), x: c.x, y: c.y }); };
  const stop = () => { M.landing = null; M.landingAt = t + L.every; };
  if (M.landing) {
    const T = M.landing, group = ships.filter((u) => T.ships.includes(u.id));
    if (T.phase === 'load') {
      if (snap.boarding.length && t < T.until) return;
      const full = group.filter(carried), goal = g.s.entities.get(T.goal);
      if (!full.length || !goal) return stop();
      sail(full, goal);
      T.phase = 'sail';
    } else if (!group.some(carried)) stop();
    return;
  }
  if (t < L.at || t < (M.landingAt || 0)) return;
  if (season && next.sea === 'closed' && season.left <= N.homeBefore + 30) return;
  const goal = overseasTarget(g, pid, home);
  if (!goal) return;
  const waiting = ships.filter(carried);
  if (waiting.length) {   // voltaram da monção com gente a bordo: partem primeiro
    sail(waiting, goal);
    M.landing = { goal: goal.id, ships: ids(waiting), phase: 'sail' };
    return;
  }
  const quay = snap.buildings.find((b) => b.type === 'quay' && b.complete);
  if (!quay) return;
  const qc = center(quay), near = (u) => Math.hypot(u.x - qc.x, u.y - qc.y);
  let crew = snap.military.filter((u) => (!u.order || u.order.type === 'move') && isBoardable(g, u) && near(u) <= 26).sort((a, b) => near(a) - near(b) || a.id - b.id).slice(0, L.size);
  // Difícil: fica em casa ao menos L.keep dos soldados rivais na mesma terra (medido no estreito: embarcava 6 de 9 com 17
  // rivais do mesmo lado do mar; a sede caiu, e os que desceram ficaram parados em Sumatra).
  if (L.keep) crew = crew.slice(0, Math.max(0, snap.military.filter((u) => !u.aboard && sameLand(g, home, u)).length - Math.ceil(L.keep * foesOnLand(g, pid, home))));
  if (crew.length < L.min) return;
  const boats = ships.filter((u) => !u.order || u.order.type !== 'attack').sort((a, b) => seatsOf(g, b) - seatsOf(g, a) || near(a) - near(b) || a.id - b.id);
  const T = { goal: goal.id, ships: [], phase: 'load', until: t + L.wait };
  let rest = crew;
  for (const b of boats) {
    if (!rest.length) break;
    const n = seatsFree(g, b);
    if (n <= 0) continue;
    enqueue(g, { type: 'board', player: pid, unitIds: ids(rest.slice(0, n)), shipId: b.id });
    rest = rest.slice(n);
    T.ships.push(b.id);
  }
  if (T.ships.length) M.landing = T;
}

function navyPolicy(g, pid, M, d, snap, home, t, season, spare) {
  const N = d.navy, s = g.s, p = s.players[pid];
  // Uma técnica do mar por vez, na ordem do nível; as que a facção não pode ter ficam de fora.
  // Enquanto a vez é de uma técnica sem recursos, os navios esperam, depois da frota mínima.
  let techDue = false;
  for (const tech of N.techs) {
    if (p.techs[tech.id] || t < tech.at) continue;
    if (isResearching(g, pid, tech.id)) break;
    const st = techStatus(g, pid, tech.id);
    if (st.hidden) continue;
    const b = snap.buildings.find((x) => x.complete && x.queue.length < 4 && (g.data.buildings[x.type].researches || []).includes(tech.id));   // a fila de navios não pode barrar a pesquisa
    if (b && st.ok) enqueue(g, { type: 'research', player: pid, buildingId: b.id, techId: tech.id });
    else if (b) techDue = true;
    break;
  }
  const quays = snap.buildings.filter((b) => b.type === 'quay' && b.complete);
  const queued = (type) => quays.reduce((a, q) => a + q.queue.filter((x) => x.kind === 'unit' && (!type || x.type === type)).length, 0);
  const fleet = snap.ships.length + queued();
  const want = Math.min(N.max, N.base + Math.floor(Math.max(0, t - N.from) * N.perMin / 60));
  for (const q of quays) {
    if (q.queue.length >= 2 || fleet >= want || p.hungry || (techDue && fleet >= N.base)) continue;
    const naus = snap.ships.filter((u) => u.type === 'nau').length + queued('nau');
    const nauTurn = !!p.techs.bombards && naus * N.nauEvery <= fleet;
    if (nauTurn && !unitStatus(g, pid, 'nau').ok && fleet >= N.base && t >= N.from + 120) continue;   // a vez da nau: junta madeira e ouro para ela
    const type = nauTurn && unitStatus(g, pid, 'nau').ok ? 'nau' : unitStatus(g, pid, 'dhow').ok ? 'dhow' : 'prau';
    if (unitStatus(g, pid, type).ok && (type === 'nau' || spare('unit', type))) enqueue(g, { type: 'train', player: pid, buildingId: q.id, unitType: type });
  }
  if (t < (M.navyAt || 0)) return;
  M.navyAt = t + N.think;
  overseasOrders(g, pid, snap);
  if (!snap.ships.length) return;
  const ids = (list) => list.map((u) => u.id);
  const goHome = (list) => {
    const away = list.filter((u) => !nearOwnPort(g, u, navyDef(g).portRadius - 1));
    if (!away.length) return;
    const spot = harbor(g, pid, away);
    if (spot) enqueue(g, { type: 'move', player: pid, unitIds: ids(away), x: spot.x + 0.5, y: spot.y + 0.5 });
  };
  // A monção vem ou já chegou: todos para o porto.
  const next = season && g.data.seasons.phases[(season.index + 1) % g.data.seasons.phases.length];
  if (seaClosed(g) || (season && next.sea === 'closed' && season.left <= N.homeBefore)) { goHome(snap.ships); M.fleetGoal = null; M.landing = null; return; }
  if (N.landing) landingPolicy(g, pid, M, N, snap, home, t, season, next);
  const warships = M.landing ? snap.ships.filter((u) => !M.landing.ships.includes(u.id)) : snap.ships;
  if (!warships.length) return;
  // Navio rival perto de um porto meu.
  const vis = p.visible, ports = ownPorts(g, pid);
  let foe = null, foeD = Infinity;
  for (const e of s.entities.values()) {
    if (e.kind !== 'unit' || !e.ship || e.owner === pid || !vis[Math.floor(e.y) * s.map.w + Math.floor(e.x)]) continue;
    const dd = Math.min(...ports.map((c) => Math.hypot(c.x - e.x, c.y - e.y)));
    if (dd <= N.guard && dd < foeD) { foe = e; foeD = dd; }
  }
  if (foe) {
    const free = warships.filter((u) => !u.order || u.order.type !== 'attack');
    if (free.length) enqueue(g, { type: 'attack', player: pid, unitIds: ids(free), targetId: foe.id });
    return;
  }
  // Frota muito ferida volta para consertar e só sai de novo refeita.
  const health = warships.reduce((a, u) => a + u.hp / g.data.units[u.type].hp, 0) / warships.length;
  if (M.fleetRepair && health >= 0.8) M.fleetRepair = false;
  if (M.fleetGoal && N.retreatAt && health < N.retreatAt) { M.fleetRepair = true; M.fleetGoal = null; }
  if (M.fleetRepair) { goHome(warships); return; }
  let goal = M.fleetGoal ? s.entities.get(M.fleetGoal) : null;
  if (!goal || goal.owner === pid) {
    M.fleetGoal = null;
    if (warships.length < N.wave + (M.fleetWave || 0) * N.waveGrowth) return;
    goal = fleetTarget(g, pid, home);
    if (!goal) return;
    M.fleetGoal = goal.id;
    M.fleetWave = (M.fleetWave || 0) + 1;
  }
  const c = center(goal), spot = nearestFreeTile(s.map, Math.floor(c.x), Math.floor(c.y), 18, pid, 'naval');
  const free = warships.filter((u) => !u.order || u.order.type !== 'attack');
  if (spot && free.length) enqueue(g, { type: 'attackMove', player: pid, unitIds: ids(free), x: spot.x + 0.5, y: spot.y + 0.5 });
}

function cityGoal(g, pid, M, home, t) {
  const pr = g.s.provinces;
  if (M.attacking) {
    const cur = M.goalCity ? g.s.entities.get(M.goalCity) : null;
    if (cur && cur.city && cur.owner !== pid) return cur;   // onda em curso: mantém o alvo
    if (M.goalCenter) return null;
  }
  M.goalCenter = false;
  const others = cityEntities(g).filter((b) => b.owner !== pid && (!navyOn(g) || sameLand(g, home, center(b))));   // capítulo 4: a pé, só o que está em terra ligada
  if (!others.length) return null;
  const free = others.some((b) => b.owner === pr.neutral);
  // Capítulo 3, com a vitória pela cadeia: a corrida é pelas cidades do caminho; só com a cadeia inteira a onda vai ao Complexo rival.
  // Depois de 25 min a corrida acaba: o exército vai ao Complexo, senão as duas IAs trocavam as mesmas cidades até os 40 min (medido).
  const racing = hasChainVictory(g) && t < 1500 && others.some((b) => chainTowns(g).includes(b.city.id));
  if (!racing && (t >= 900 || (t >= 480 && !free && M.wave % 2 === 1))) { M.goalCenter = true; return null; }
  // Capítulo 3: as cidades da cadeia do sal ao ouro valem mais que as outras; o que falta para fechar a corrida vem primeiro.
  const chain = g.s.network && g.s.network.ends ? chainTowns(g) : null;
  const score = (b) => { const c = center(b); return Math.hypot(c.x - home.x, c.y - home.y) - (b.city.revolted ? 10 : 0) + (b.owner === pr.neutral ? 0 : 6) - (chain && chain.includes(b.city.id) ? (racing ? 200 : 14) : 0); };
  return others.reduce((best, b) => (score(b) < score(best) ? b : best), others[0]);
}

// Deixa soldados na cidade tomada, os mais próximos dela; eles ficam fora das ondas (snapshot).
function leaveGarrison(g, M, d, b, units) {
  const c = center(b);
  const near = [...units].sort((x, y) => Math.hypot(x.x - c.x, x.y - c.y) - Math.hypot(y.x - c.x, y.y - c.y) || x.id - y.id).slice(0, d.cities.garrison);
  M.garrison ||= {};
  for (const u of near) M.garrison[u.id] = b.id;
  if (near.length) enqueue(g, { type: 'move', player: b.owner, unitIds: near.map((u) => u.id), x: c.x + 3, y: c.y + 3 });
}

// As cidades da rota principal, da mina de sal ao ouro.
function chainTowns(g) {
  const N = g.s.network, f = N.flows[0], out = [f.from];
  for (const [li, fwd] of f.route) out.push(fwd ? N.links[li].b : N.links[li].a);
  return out;
}

// Capítulo 3: uma aliança por vez com a cidade independente mais perto de casa, deixando uma folga
// de cada recurso pago (os mesmos motivos que a interface mostra).
function tryPact(g, pid, M, d, home, t) {
  const pr = g.s.provinces;
  if (!g.data.scenarios[g.s.scenarioId].pacts || d.cities.pactAt === undefined || t < d.cities.pactAt || t < (M.pactAt || 0)) return;
  const res = g.s.players[pid].resources, cost = pactCost(g, pid);
  if (!Object.entries(cost).every(([r, v]) => res[r] >= v + (r === 'food' ? 100 : 15))) return;
  const free = cityEntities(g).filter((b) => b.owner === pr.neutral && pactStatus(g, pid, b).ok);
  if (!free.length) return;
  const near = (b) => Math.hypot(b.x - home.x, b.y - home.y);
  const b = free.reduce((best, x) => (near(x) < near(best) ? x : best), free[0]);
  enqueue(g, { type: 'pact', player: pid, buildingId: b.id });
  M.pactAt = t + d.cities.pactEvery;
}

function cityPolicy(g, pid, M, d, snap, home, t) {
  const P = provincesDef(g), s = g.s;
  if (d.cities) tryPact(g, pid, M, d, home, t);
  // Guarnição: tira da lista quem morreu ou cuja cidade se perdeu.
  if (M.garrison) for (const id of Object.keys(M.garrison)) {
    const u = s.entities.get(Number(id)), b = s.entities.get(M.garrison[id]);
    if (!u || !b || b.owner !== pid) delete M.garrison[id];
  }
  const res = s.players[pid].resources;
  for (const b of cityEntities(g)) {
    if (b.owner !== pid) continue;
    const c = b.city;
    if (d.cities && !c.gov) {
      // O homem do rei quando dá para pagar e a lealdade aguenta; senão o ensi local fica.
      const wanted = d.cities.gov === 'royal' && c.loyalty > 25 && Object.entries(P.governors.royal.cost).every(([r, v]) => res[r] >= v + 60) ? 'royal' : 'local';
      if (governorStatus(g, pid, b, wanted).ok) enqueue(g, { type: 'governor', player: pid, buildingId: b.id, kind: wanted });
    }
    if (d.cities && c.gov && !c.razed && (d.cities.raze === 'always' || (d.cities.raze === 'revolted' && c.revolted > 0)) && c.loyalty > 40 && res.food >= P.raze.cost.food + 80 && razeStatus(g, pid, b).ok && t >= (M.razeAt || 0)) {
      enqueue(g, { type: 'razeWalls', player: pid, buildingId: b.id });
      M.razeAt = t + 20;
    }
    // Lealdade caindo sem guarnição: manda soldados ociosos, se houver de sobra.
    if (d.cities && c.loyalty < 40 && !M.attacking && t >= (M.garrisonAt || 0)) {
      const near = soldiersNear(g, b);
      if (near.enemy === 0 && near.own < P.loyalty.garrisonMin && snap.military.length >= 6) {
        const idle = snap.military.filter((u) => !u.order);
        if (idle.length >= P.loyalty.garrisonMin) { leaveGarrison(g, M, { cities: { garrison: P.loyalty.garrisonMin } }, b, idle); M.garrisonAt = t + 15; break; }
      }
    }
  }
}

// 6c) Diplomacia entre várias cidades (rodada 36; core/relations.js; fichas "Pactos entre muitas cidades" e "Emissários
// invioláveis"). A IA responde a cada proposta pela regra de predictMany, a mesma que o painel mostra como resposta
// provável, e chama de volta a onda que marchava contra quem fez a paz ou a aliança com ela. Se o nível propõe
// (diplomacy.propose; o fácil não), a partir dos 3 min e no máximo uma proposta por minuto, a qualquer cidade, vista
// ou não (o emissário a acha): a paz com a rival mais forte que não é o alvo das ondas quando luta em duas frentes, ou
// com a que tem mais de 1,6 vez a força dela; a aliança com quem está em paz e luta contra o mesmo inimigo, ou contra
// uma rival que a ameaça (1,1 vez a força dela); e, sem guerra nenhuma há 2 min (1 min na conduta guerreira), a guerra
// à cidade em paz mais fraca: sem isso, todas em paz, ninguém venceria. A conduta guerreira, uma vez por partida e
// depois de 12 min, com no máximo uma guerra e 1,2 vez a força do inimigo, trai o aliado com menos de 60% da força dela
// que tem embaixada na sua cidade.
function relationsPolicy(g, pid, M, d, snap, home, t) {
  const s = g.s, R = s.relations, dd = d.diplomacy || { propose: false, tolerance: 1 };
  for (const pr of incomingMany(g, pid)) {
    const ans = predictMany(g, pid, pr, dd.tolerance);
    enqueue(g, { type: 'relAnswer', player: pid, id: pr.id, accept: ans.accept, why: ans.reasons[0] && ans.reasons[0].key });
  }
  if (M.attacking && M.waveOwner && !hostile(g, pid, M.waveOwner)) {
    const alive = (M.waveIds || []).map((id) => s.entities.get(id)).filter(Boolean);
    if (alive.length) enqueue(g, { type: 'move', player: pid, unitIds: alive.map((u) => u.id), ...rallyPoint(g, pid, home) });
    M.attacking = M.besieging = false;
    M.waveOwner = null;
    M.nextAttack = Math.max(M.nextAttack, t + 20);
  }
  const wars = warsOf(g, pid);
  if (wars.length || M.peaceSince === undefined) M.peaceSince = t;
  if (!dd.propose || t < 180 || t < (M.nextRel || 0)) return;
  M.nextRel = t + 20;
  const own = militaryPower(g, pid), pw = (q) => militaryPower(g, q), me = s.players[pid];
  const ok = (q, kind) => (R.distrust[q] || 0) <= s.tick && manyProposalStatus(g, pid, q, kind).ok;
  const send = (q, kind) => { enqueue(g, { type: 'relPropose', player: pid, to: q, kind }); M.nextRel = t + 60; };
  const others = realPlayers(g).filter((q) => q !== pid && !s.players[q].defeated);
  const target = rivalCenter(g, pid), main = target ? target.owner : 0;
  const byPower = (a, b) => pw(b) - pw(a) || a - b;
  const friends = alliesNow(g, pid), foeOfFriend = (q) => friends.some((f) => relation(g, f, q) === 'war');
  const settled = (q) => { const since = relationSince(g, pid, q); return since === 0 || s.tick - since >= FRESH * 10; };   // a guerra ou a paz de agora já dura FRESH segundos
  // A paz: nunca com quem está em guerra com uma aliada dela, a menos que esteja em perigo (a mesma regra da resposta).
  const peaceWith = wars.filter((q) => ok(q, 'peace') && settled(q) && (!foeOfFriend(q) || pw(q) > 1.6 * own) && ((wars.length >= 2 && q !== main) || pw(q) > 1.6 * own)).sort(byPower)[0];
  if (peaceWith) return send(peaceWith, 'peace');
  // A aliança: só enquanto ela tem menos aliadas que metade das outras cidades em jogo (blocAllowed, core/relations.js).
  if (blocAllowed(g, pid)) {
    const atPeace = others.filter((q) => relation(g, pid, q) === 'peace' && ok(q, 'alliance') && blocAllowed(g, q));
    const common = atPeace.filter((q) => wars.some((f) => relation(g, q, f) === 'war')).sort(byPower)[0];
    const threatened = wars.reduce((a, f) => Math.max(a, pw(f)), 0) > 1.1 * own;
    const ally = common || (threatened ? atPeace.filter((q) => pw(q) >= 0.25 * own).sort(byPower)[0] : null);
    if (ally) return send(ally, 'alliance');
  }
  // A guerra: à vizinha em paz, escolhida como o alvo das ondas, e não à mais fraca (medido: com a mais fraca, as três
  // outras IAs declaravam guerra à mesma cidade, a derrubavam aos 10 min e venciam juntas). Fora as aliadas das aliadas.
  const warrior = me.conduct === 'warrior';
  if (!wars.length && t >= 300 && t - M.peaceSince >= (warrior ? 60 : 120) && snap.military.length >= d.baseWave) {
    const calm = others.filter((q) => relation(g, pid, q) === 'peace' && settled(q) && ok(q, 'war'));
    const loose = calm.filter((q) => !friends.some((f) => relation(g, f, q) === 'alliance'));
    const pool = new Set(loose.length ? loose : calm);
    const own2 = [], prey = [];
    for (const e of s.entities.values()) {
      if (e.kind !== 'building' || e.type !== 'center' || !e.owner) continue;
      if (pool.has(e.owner)) prey.push(e); else if (e.owner === pid || friends.includes(e.owner)) own2.push(e);
    }
    const pick = prey.length && own2.length ? pickFoe(g, pid, prey, own2) : null;
    if (pick) return send(pick.owner, 'war');
  }
  if (warrior && !M.betrayed && t >= 720 && wars.length <= 1 && own >= 1.2 * wars.reduce((a, f) => a + pw(f), 0)) {
    for (const q of alliesNow(g, pid)) {
      const emb = embassyOf(g, q, pid);
      if (!emb || pw(q) >= 0.6 * own || !betrayStatus(g, pid, emb).ok) continue;
      // Os soldados fora da onda em curso, ou o exército inteiro se forem poucos (medido: com só os de perto da embaixada,
      // o exército estava sempre fora, e nenhuma guerreira traiu em 14 partidas).
      const wave = new Set(M.attacking ? M.waveIds || [] : []), home2 = snap.military.filter((u) => !wave.has(u.id));
      const troops = (home2.length >= 3 ? home2 : snap.military).map((u) => u.id);
      if (troops.length < 3) continue;
      enqueue(g, { type: 'betray', player: pid, targetId: emb.id, unitIds: troops });
      M.betrayed = true;
      return;
    }
  }
}

// Formação em linha (data/combat.json): manda formar ou desfazer só a quem ainda não está no
// estado pedido (um comando por decisão, como as outras ordens da IA).
function setStance(g, pid, units, line) {
  const ids = units.filter((u) => canForm(g, u) && (u.stance === 'line') !== line).map((u) => u.id);
  if (ids.length) enqueue(g, { type: line ? 'formation' : 'loose', player: pid, unitIds: ids });
}

// Travessias do rio (ficha "A muralha de Lagash"): componentes de vau com terra firme dos dois
// lados (os vaus do canal, de água a leste e a oeste, ficam de fora). Para cada uma, as saídas
// do meu lado: os tiles de terra 8-vizinhos do vau na margem voltada para a minha cidade, com o
// da linha do meio marcado para o portão. Guardado por versão do mapa (canais mudam o terreno).
export function wallSites(g, pid, home) {
  const m = g.s.map, key = pid + ':' + (m.version || 0);
  g._wallSites ||= new Map();   // fora do estado salvo (como g._farmers): recalculado ao carregar, sem divergência
  if (g._wallSites.has(key)) return g._wallSites.get(key);
  if (m.rim) { const r = wallSitesRing(g, pid, home); g._wallSites.set(key, r); return r; }
  // Quatro jogadores (rodada 30): a conta corre no mapa visto do quadrante da primeira cidade (o terreno girado de volta,
  // com os canais de cada um) e as saídas giram para o quadrante de quem mura. A conta por linhas (rio em pé) e a por
  // colunas (rio deitado) não eram o giro uma da outra: as cidades pares muravam com uma saída e um portão a mais ou
  // fora do lugar e venciam 8 de 11 partidas no todos contra todos (medido).
  const four = m.starts.length === 4, q = four ? (pid - 1) % 4 : 0, n = m.w;
  let T = m.terrain, hv = home;
  if (q) {
    T = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let ax = x, ay = y; for (let k = 0; k < q; k++) [ax, ay] = [n - 1 - ay, ax]; T[y * n + x] = m.terrain[ay * n + ax]; }
    let hx = home.x, hy = home.y; for (let k = 0; k < q; k++) [hx, hy] = [hy, n - hx];
    hv = { x: hx, y: hy };
  }
  const w = m.w, h = m.h, seen = new Uint8Array(w * h), crossings = [];
  const land = (x, y) => x >= 0 && y >= 0 && x < w && y < h && T[y * w + x] !== TERRAIN.WATER && T[y * w + x] !== TERRAIN.FORD;
  for (let i = 0; i < w * h; i++) {
    if (T[i] !== TERRAIN.FORD || seen[i]) continue;
    const comp = [], stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop(); comp.push(j);
      const x = j % w, y = (j - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {   // 8 vizinhos: o rio que serpenteia parte o vau em pedaços só diagonais
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (T[k] === TERRAIN.FORD && !seen[k]) { seen[k] = 1; stack.push(k); }
      }
    }
    const rows = new Map();
    for (const j of comp) { const x = j % w, y = (j - x) / w; const r = rows.get(y) || { a: x, b: x }; r.a = Math.min(r.a, x); r.b = Math.max(r.b, x); rows.set(y, r); }
    const ys = [...rows.keys()].sort((p, q) => p - q), mid = ys[Math.floor(ys.length / 2)], rm = rows.get(mid);
    const cm0 = (w - 1) / 2;
    if (!land(rm.a - 1, mid) || !land(rm.b + 1, mid)) {   // sem terra dos dois lados: vau de canal...
      if (four) { const ns = crossingNS(comp, w, land, hv); if (ns && Math.sign(ns[0].x - cm0) === Math.sign(hv.x - cm0)) crossings.push(ns); }   // ...ou, com quatro (rodada 30), vau do rio deitado, na metade de casa
      continue;
    }
    if (four && Math.sign(mid - cm0) !== Math.sign(hv.y - cm0)) continue;   // quatro jogadores: só os vaus da borda do próprio quadrante
    const east = hv.x > (rm.a + rm.b) / 2;
    const out = new Map();
    for (const j of comp) {
      const x = j % w, y = (j - x) / w, r = rows.get(y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (!land(nx, ny) || (east ? nx < (r.a + r.b) / 2 : nx > (r.a + r.b) / 2)) continue;   // a outra margem (pelo centro da linha do vau: os tiles ao norte e ao sul da faixa também contam)
        out.set(ny * w + nx, { x: nx, y: ny, gate: ny === mid && nx === (east ? rm.b + 1 : rm.a - 1) });
      }
    }
    if (out.size) crossings.push([...out.values()]);
  }
  if (q) for (const sites of crossings) for (const st of sites) { let x = st.x, y = st.y; for (let k = 0; k < q; k++) [x, y] = [n - 1 - y, x]; st.x = x; st.y = y; }   // de volta ao quadrante de quem mura
  crossings.sort((a, b) => Math.hypot(a[0].x - home.x, a[0].y - home.y) - Math.hypot(b[0].x - home.x, b[0].y - home.y));   // as travessias mais perto de casa primeiro
  g._wallSites.set(key, crossings);
  return crossings;
}

// Anel (rodada 33): os vaus que saem do setor de pid. Um vau é travessia para ele quando tem saída de terra no setor dele
// (pelo ângulo em volta do centro, fora da ilha) e terra do outro lado, num setor vizinho ou na ilha: os vaus dos dois
// rios das divisas e o do lago. O vau do canal, com terra só no próprio setor, fica de fora. O portão vai na saída mais
// perto do meio do vau. Cada setor mede os próprios tiles, sem giro: a diferença entre eles é a do arredondamento.
function wallSitesRing(g, pid, home) {
  const m = g.s.map, w = m.w, h = m.h, T = m.terrain, N = m.symmetry, c = (w - 1) / 2, { ri } = ringGeometry(w);
  const step = 2 * Math.PI / N, phi0 = Math.PI / 4, mine = (pid - 1) % N;
  const sectorOf = (x, y) => { const a = (((Math.atan2(y - c, x - c) - phi0 + step / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return Math.floor(a / step) % N; };
  const land = (x, y) => x >= 0 && y >= 0 && x < w && y < h && T[y * w + x] !== TERRAIN.WATER && T[y * w + x] !== TERRAIN.FORD && T[y * w + x] !== TERRAIN.ROCK;
  const seen = new Uint8Array(w * h), crossings = [];
  for (let i = 0; i < w * h; i++) {
    if (T[i] !== TERRAIN.FORD || seen[i]) continue;
    const comp = [], stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop(); comp.push(j);
      const x = j % w, y = (j - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (T[k] === TERRAIN.FORD && !seen[k]) { seen[k] = 1; stack.push(k); }
      }
    }
    let sx = 0, sy = 0, other = false;
    for (const j of comp) { sx += j % w; sy += (j - (j % w)) / w; }
    const fx = sx / comp.length, fy = sy / comp.length, out = new Map();
    for (const j of comp) {
      const x = j % w, y = (j - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || !land(nx, ny)) continue;
        const island = Math.hypot(nx - c, ny - c) <= ri + 0.5, s = island ? -1 : sectorOf(nx, ny);
        if (s === mine) out.set(ny * w + nx, { x: nx, y: ny, gate: false });
        else if (island || hostile(g, pid, s + 1)) other = true;   // a divisa com o aliado fica aberta: o portão só deixa passar o dono
      }
    }
    if (!out.size || !other) continue;
    let gate = null, gd = Infinity;
    for (const st of out.values()) { const d = Math.hypot(st.x - fx, st.y - fy); if (d < gd) { gd = d; gate = st; } }
    gate.gate = true;
    crossings.push([...out.values()]);
  }
  crossings.sort((a, b) => Math.hypot(a[0].x - home.x, a[0].y - home.y) - Math.hypot(b[0].x - home.x, b[0].y - home.y));
  return crossings;
}

// Vau do rio deitado (quatro jogadores, rodada 30): o mesmo de wallSites com linhas e colunas trocadas; as saídas do
// lado de casa (norte ou sul), com a da coluna do meio marcada para o portão. Null se não há terra acima e abaixo.
function crossingNS(comp, w, land, home) {
  const cols = new Map();
  for (const j of comp) { const x = j % w, y = (j - x) / w; const c = cols.get(x) || { a: y, b: y }; c.a = Math.min(c.a, y); c.b = Math.max(c.b, y); cols.set(x, c); }
  const xs = [...cols.keys()].sort((p, q) => p - q), mx = xs[Math.floor(xs.length / 2)], cm = cols.get(mx);
  if (!land(mx, cm.a - 1) || !land(mx, cm.b + 1)) return null;
  const south = home.y > (cm.a + cm.b) / 2, out = new Map();
  for (const j of comp) {
    const x = j % w, y = (j - x) / w, c = cols.get(x);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (!land(nx, ny) || (south ? ny < (c.a + c.b) / 2 : ny > (c.a + c.b) / 2)) continue;
      out.set(ny * w + nx, { x: nx, y: ny, gate: nx === mx && ny === (south ? cm.b + 1 : cm.a - 1) });
    }
  }
  return out.size ? [...out.values()] : null;
}

// Próximo tramo a erguer: numa travessia ainda sem portão próprio, o portão (na saída marcada
// ou, se ela está tomada, na primeira livre); senão o primeiro tile livre e edificável.
function nextFordWall(g, pid, home, reach = Infinity) {
  const m = g.s.map;
  for (const sites of wallSites(g, pid, home)) {
    if (Math.hypot(sites[0].x - home.x, sites[0].y - home.y) > reach) continue;   // Japão: só os vaus perto de casa
    const own = (s) => { const e = g.s.entities.get(m.occ[s.y * m.w + s.x]); return e && e.kind === 'building' && e.owner === pid ? e : null; };
    const free = sites.filter((s) => m.occ[s.y * m.w + s.x] === 0 && placementStatus(g, pid, 'wall', s.x, s.y).ok);
    if (!free.length) continue;
    const hasGate = sites.some((s) => { const e = own(s); return !!e && !!g.data.buildings[e.type].gate; });
    if (!hasGate) { const g0 = free.find((s) => s.gate) || free[0]; return { x: g0.x, y: g0.y, type: 'gate' }; }
    return { x: free[0].x, y: free[0].y, type: 'wall' };
  }
  return null;
}

// A entidade é uma muralha ou um portão rival?
function isRivalWall(g, pid, id) {
  const e = g.s.entities.get(id);
  return !!e && e.kind === 'building' && hostile(g, pid, e.owner) && !!g.data.buildings[e.type].wall;
}

// Tramo onde encostar o engenho: o que abre caminho para a vanguarda da onda, na travessia em que ela
// está, e que o engenho alcança. Com o caminho já aberto, só vale se encurtar bem a volta. (Medido contra
// quem mura as travessias: indo ao tramo mais em linha reta a partir da Oficina, 54 engenhos encostados
// levaram 5 soldados: iam a outra travessia, ou a um tramo de quina, que não abre passagem.)
export function engineSite(g, pid, M, u, target, taken = new Set()) {
  const s = g.s, m = s.map, tc = center(target);
  const goal = { x0: target.x, y0: target.y, x1: target.x + target.size - 1, y1: target.y + target.size - 1, touch: true };
  const wave = (M.waveIds || []).map((id) => s.entities.get(id)).filter(Boolean);
  const gap = (e) => Math.hypot(e.x - tc.x, e.y - tc.y);
  const from = wave.length ? wave.reduce((a, b) => (gap(b) < gap(a) ? b : a)) : u;   // quem vai na frente
  const fx = Math.floor(from.x), fy = Math.floor(from.y);
  const now = findPath(m, fx, fy, goal, 9000, pid, true);
  const closed = !now || now.partial;
  const cands = [];
  for (const e of s.entities.values()) {
    if (taken.has(e.id) || !canScale(g, pid, e) || m.scale[e.y * m.w + e.x]) continue;
    const c = center(e);
    cands.push({ e, cost: Math.hypot(c.x - from.x, c.y - from.y) + Math.hypot(tc.x - c.x, tc.y - c.y) });
  }
  cands.sort((a, b) => a.cost - b.cost || a.e.id - b.e.id);
  const climb = g.data.units[u.type].scale.climb;
  for (const { e } of cands.slice(0, 16)) {
    const i = e.y * m.w + e.x;
    m.scale[i] = pid; m.climb[i] = climb;   // só para a conta: desfeito antes de seguir, nada muda no estado
    const q = findPath(m, fx, fy, goal, 9000, pid, true);
    m.scale[i] = 0; m.climb[i] = 0;
    if (!q || q.partial || (!closed && q.length > 0.85 * now.length)) continue;
    const reach = findPath(m, Math.floor(u.x), Math.floor(u.y), { x0: e.x, y0: e.y, x1: e.x, y1: e.y, touch: true }, 9000, pid);
    if (reach && !reach.partial) return e;
  }
  return null;
}

// A muralha rival fecha o caminho até o centro rival ou força uma volta maior que 25% da linha reta? (Entre IAs
// a muralha quase nunca fecha tudo: medido, só a volta acontecia.) Uma busca a cada 30 s, só com
// muralha rival já vista; na cheia vale a resposta anterior (vau fechado não é muralha).
function routeWalled(g, pid, M, t, snap, rival) {
  if (!rival || rivalWalls(g, pid) === 0) return false;
  // Lembra por 3 min: a Oficina e a madeira costumam vir depois do encontro com a muralha (medido), e a onda seguinte ainda precisa do engenho.
  const answer = (v) => { M.walled = v; if (v) M.walledUntil = t + 180; return v || t < (M.walledUntil || 0); };
  // Soldado abrindo brecha agora: a muralha rival está no caminho, qualquer que seja a rota geral.
  if (snap.military.some((u) => u.order && u.order.breach)) { M.walledAt = t + 30; return answer(true); }
  if (t < (M.walledAt || 0) || g.s.map.flood) return !!M.walled || t < (M.walledUntil || 0);
  M.walledAt = t + 30;
  const from = snap.engines[0] || snap.military[0];
  if (!from) return answer(false);
  const p = findPath(g.s.map, Math.floor(from.x), Math.floor(from.y), { x0: rival.x, y0: rival.y, x1: rival.x + rival.size - 1, y1: rival.y + rival.size - 1, touch: true }, 9000, pid);
  const direct = Math.hypot(from.x - (rival.x + rival.size / 2), from.y - (rival.y + rival.size / 2));
  return answer(!p || !!p.partial || p.length > 1.25 * direct);   // fechado, ou aberto só por uma volta grande
}

// Muralhas rivais já vistas (tiles explorados): com elas, vale pesquisar o Trabalho de sapa.
function rivalWalls(g, pid) {
  const p = g.s.players[pid], w = g.s.map.w;
  let n = 0;
  for (const e of g.s.entities.values()) if (e.kind === 'building' && hostile(g, pid, e.owner) && g.data.buildings[e.type].wall && p.explored[e.y * w + e.x]) n++;
  return n;
}

// Nenhum soldado rival a `r` tiles do tile (x, y)?
function calmAt(g, pid, x, y, r = 8) {
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || !hostile(g, pid, e.owner) || ['civilian', 'boat', 'caravan', 'train', 'siege'].includes(g.data.units[e.type].class)) continue;
    if (Math.hypot(e.x - x - 0.5, e.y - y - 0.5) <= r) return false;
  }
  return true;
}

// Força aproximada de uma unidade — a mesma medida da diplomacia (core/diplomacy.js).
function power(g, u) {
  return unitPower(g, u);
}

// Destino de um cais pelo que falta: cobre para o ramo de metal (a partir de trade.copperAt,
// com onde pesquisá-lo) ou para o templo (perto da hora de erguê-lo); senão madeira. Cada
// rota abre com folga de comida e só fecha quando ela acaba (histerese, como a troca antiga),
// e a carga de ida (60) nunca sai da comida reservada para a próxima pesquisa (`reservedFood`):
// sem isso o barco partia a cada 60 de comida e a irrigação do normal nunca saía — medido.
// null fecha a rota; o barco em viagem termina a viagem.
function wantRoute(g, pid, d, p, res, t, snap, current, reservedFood = 0) {
  const has = (type) => snap.buildings.some((b) => b.type === type && b.complete);
  const metal = d.branches.metal;
  let copper = 0;
  if (metal && !p.techs[metal] && !isResearching(g, pid, metal) && t >= ((d.trade && d.trade.copperAt) ?? 600) && has(metal === 'tools' ? 'storehouse' : 'barracks')) copper = Math.max(copper, getCost(g, pid, 'tech', metal).copper || 0);
  if ((g.data.scenarios[g.s.scenarioId].victory || []).includes('monument') && p.techs.citystate && t >= d.monumentAfter - 240 && !snap.buildings.some((b) => b.type === 'monument')) copper = Math.max(copper, getCost(g, pid, 'building', 'monument').copper || 0);
  // Realeza de Kish (terceira fase): o cobre dela entra perto da hora do nível.
  if (g.data.techs.hegemony && p.techs.citystate && !p.techs.hegemony && !isResearching(g, pid, 'hegemony') && t >= (d.hegemonyAt ?? Infinity) - 120) copper = Math.max(copper, getCost(g, pid, 'tech', 'hegemony').copper || 0);
  // Capacetes de cobre (oficina): só depois do ramo de metal, que leva o cobre primeiro.
  if (metal && p.techs[metal] && g.data.techs.helmets && !p.techs.helmets && !isResearching(g, pid, 'helmets') && has('workshop') && t >= ((d.trade && d.trade.copperAt) ?? 600)) copper = Math.max(copper, getCost(g, pid, 'tech', 'helmets').copper || 0);
  // Capítulo 2: o arco e os filhos do rei pedem cobre; ele vem de Magan, pelo cais de Agade.
  if (g.s.provinces && p.techs.citystate) {
    for (const tech of ['compositeBow', 'royalKin']) if (!p.techs[tech] && !isResearching(g, pid, tech) && techStatus(g, pid, tech).reasons.every((r) => r.key === 'why.needRes' || r.key === 'why.copperImport')) copper = Math.max(copper, getCost(g, pid, 'tech', tech).copper || 0);
  }
  if (g.data.scenarios[g.s.scenarioId].navy) {   // capítulo 4: a pimenta vira ouro; com ouro em caixa, arroz ou madeira
    const sell = p.faction === 'portugal' ? 'carreira' : 'redSea', lot = g.data.trade.routes[sell].give.pepper;
    // O que falta vem antes: com ouro em caixa, arroz e madeira; sem falta, a pimenta vira ouro.
    if (res.food < 250 && res.gold >= 20) return 'coromandel';
    if (res.wood < 200 && res.gold >= 20) return 'beyporeWood';
    if (res.pepper >= lot + 4 || (current === sell && res.pepper >= lot)) return sell;
    return null;
  }
  if (g.s.network) return res.food < 400 && res.salt >= 30 ? 'deltaRice' : null;   // capítulo 3: o Porto de pirogas só traz arroz
  // Eras (rodada 35): o cobre da próxima pesquisa de era e, da era 3 em diante, uma reserva para cavaleiros, navios e
  // arcabuzes; da era 2, a rota de Magan, que traz mais.
  if (g.s.eras) {
    const next = nextEraTech(g, pid);
    if (next && !isResearching(g, pid, next)) copper = Math.max(copper, getCost(g, pid, 'tech', next).copper || 0);
    if (eraOf(g, pid) >= 3) copper = Math.max(copper, (d.eras && d.eras.copper) || 60);
  }
  const copperRoute = g.s.provinces || (g.s.eras && eraOf(g, pid) >= 2) ? 'magan' : (d.trade && d.trade.copper) || 'dilmun';
  const food = res.food - reservedFood;   // comida livre, fora da reserva da pesquisa
  if (g.s.provinces && res.copper < 40 && res.wood < 200 && (current === 'meluhha' ? food >= 80 : food >= 160)) return 'meluhha';   // Meluhha traz madeira e cobre juntos
  if (copper > res.copper && (current === copperRoute ? food >= 60 : food >= 120)) return copperRoute;
  // Sem madeira (árvores perto de casa já cortadas, no fim da partida) a rota das montanhas abre
  // com 100 de comida: o normal ficava com 1.400 de barro e 50 de madeira, sem templo nem
  // Realeza de Kish (medido).
  if (res.wood < 80 && food >= 100) return 'mountains';
  if (current === 'mountains' ? res.wood <= 300 && food >= 100 : res.wood < 150 && food > 200) return 'mountains';
  return null;
}

// Barco rival em viagem (não atracado nem fora do mapa) visível e a até 10 tiles de um
// soldado ocioso próprio.
function visibleRivalBoat(g, pid, snap) {
  const vis = g.s.players[pid].visible, w = g.s.map.w;
  const idle = snap.military.filter((u) => !u.order);
  if (!idle.length) return null;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || !hostile(g, pid, e.owner) || !['boat', 'caravan', 'train'].includes(g.data.units[e.type].class)) continue;
    if (e.abroad || !e.trade || !vis[Math.floor(e.y) * w + Math.floor(e.x)]) continue;
    if (idle.some((u) => Math.hypot(u.x - e.x, u.y - e.y) <= 10)) return e;
  }
  return null;
}

// Exército rival visto nos últimos 150 s (M.seen, de rememberEnemies), contado pelos grupos de contra-unidade de
// data/combat.json; total conta todos os soldados vistos.
export function enemyMix(g, M) {
  const groups = (g.data.combat && g.data.combat.counters && g.data.combat.counters.groups) || {};
  const out = { spear: 0, mounted: 0, missile: 0, total: 0 };
  for (const id of Object.keys(M.seen || {})) {
    const e = g.s.entities.get(Number(id));
    if (!e) continue;
    out.total++;
    for (const [k, types] of Object.entries(groups)) if (types.includes(e.type)) out[k] = (out[k] || 0) + 1;
  }
  return out;
}

// Memória das unidades militares rivais vistas nos últimos 150 s; devolve a força estimada. `by` (rodada 30) recebe
// a força por dono: com quatro jogadores, a onda compara a sua força com a do rival que vai atacar, não com a de todos.
function rememberEnemies(g, pid, M, t, by = null) {
  M.seen ||= {};
  const vis = g.s.players[pid].visible, w = g.s.map.w;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.aboard || !hostile(g, pid, e.owner) || g.s.players[e.owner].neutral || ['civilian', 'boat', 'caravan', 'train', 'siege', 'ship'].includes(g.data.units[e.type].class)) continue;   // guarnições de cidades independentes não são o exército rival
    if (vis[Math.floor(e.y) * w + Math.floor(e.x)]) M.seen[e.id] = t;
  }
  let sum = 0;
  for (const id of Object.keys(M.seen)) {
    const e = g.s.entities.get(Number(id));
    if (!e || t - M.seen[id] > 150) { delete M.seen[id]; continue; }
    const pw = power(g, e);
    sum += pw;
    if (by) by[e.owner] = (by[e.owner] || 0) + pw;
  }
  return sum;
}

// Recua quando os rivais visíveis por perto são mais fortes e a onda já perdeu a fração
// retreatAt, ou sem esperar perdas se a desvantagem passa de `outmatch`. Sem esse recuo
// imediato, o normal gastava o exército contra quem só defende (perdia ~3 soldados por 1).
function shouldRetreat(g, pid, alive, launched, d) {
  if (!alive.length) return false;
  if (g.s.map.flood) return false;   // do outro lado do rio na cheia: sem volta até a água baixar, luta
  const enemy = enemyPowerNear(g, pid, alive), own = alive.reduce((sum, u) => sum + power(g, u), 0);
  if (d.outmatch && enemy >= d.outmatch * own) return true;
  return alive.length <= launched * (1 - d.retreatAt) && enemy > own;
}

// Força dos soldados rivais visíveis a até 9 tiles do centro de um grupo.
function enemyPowerNear(g, pid, group) {
  let cx = 0, cy = 0;
  for (const u of group) { cx += u.x; cy += u.y; }
  cx /= group.length; cy /= group.length;
  const vis = g.s.players[pid].visible, w = g.s.map.w;
  let enemy = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || !hostile(g, pid, e.owner) || ['civilian', 'boat', 'caravan', 'train', 'siege'].includes(g.data.units[e.type].class)) continue;
    if (Math.hypot(e.x - cx, e.y - cy) > 9 || !vis[Math.floor(e.y) * w + Math.floor(e.x)]) continue;
    enemy += power(g, e);
  }
  return enemy;
}

function rivalMonument(g, pid) {
  for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && e.type === 'monument' && e.complete && hostile(g, pid, e.owner) && g.s.players[e.owner].monumentHold > 0) return e;
  }
  return null;
}

// Fertilidade dos 4 tiles mais a estação (core/seasons.js): a beira do rio alaga na cheia
// sem Diques; junto à água escavada, o campo rende no verão.
function farmScore(g, pid, x, y) {
  const m = g.s.map, fc = fertilityContext(g, pid);
  let sum = 0;
  for (let ty = y; ty < y + 2; ty++) for (let tx = x; tx < x + 2; tx++) sum += tileFertility(m, tx, ty, fc) + seasonTileBonus(g, pid, ty * m.w + tx);
  return sum;
}

// Fazenda rival dentro de Gu'edena mais perto da própria cidade (alvo da onda).
function rivalFarmInGuedena(g, pid) {
  const m = g.s.map, st = m.starts[pid - 1];
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || e.type !== 'farm' || !e.complete || !hostile(g, pid, e.owner)) continue;
    if (!inGuedena(m, Math.floor(e.x + e.size / 2), Math.floor(e.y + e.size / 2))) continue;
    const d = Math.hypot(e.x - st.x, e.y - st.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

// Escava um tile de canal à beira d'água, o mais perto possível da fazenda que menos rende
// (a água avança um tile por canal; a fertilidade sobe com a distância menor).
function digCanal(g, pid, snap, drought = false) {
  const m = g.s.map;
  let worst = null, worstF = 1.0;
  // Seca seguida: o que custa é o verão longe da água, mesmo em terra fértil (medido: sem isto,
  // nenhum canal em anos seguidos, porque todo campo tinha fertilidade cheia). Vai primeiro ao
  // campo que menos tiles de canal pedem para ficar junto à água.
  if (drought) {
    let nearest = Infinity;
    for (const b of snap.buildings) {
      if (b.type !== 'farm' || !b.complete) continue;
      const d = farmWaterDist(m, b);
      if (d > g.data.seasons.dry.watered && d < nearest) { nearest = d; worst = b; }
    }
  }
  if (!worst) for (const b of snap.buildings) {
    if (b.type !== 'farm' || !b.complete) continue;
    const f = farmFertility(g, b);
    if (f < worstF) { worstF = f; worst = b; }
  }
  if (!worst) return false;
  const fx = worst.x + 1, fy = worst.y + 1;
  let best = null, bestD = Infinity;
  for (let y = fy - 10; y <= fy + 10; y++) {
    for (let x = fx - 10; x <= fx + 10; x++) {
      if (x < 1 || y < 1 || x >= m.w - 1 || y >= m.h - 1) continue;
      const i = y * m.w + x;
      if (m.dist[i] !== 1 || !TERRAIN_BUILDABLE[m.terrain[i]] || m.occ[i]) continue;
      const d = Math.max(Math.abs(x - fx), Math.abs(y - fy));
      if (d < 2) continue;
      if (d < bestD || (d === bestD && nearerMiddle(g, x, y, best.x, best.y))) { bestD = d; best = { x, y }; }
    }
  }
  if (!best || !placementStatus(g, pid, 'canal', best.x, best.y).ok) return false;
  const builder = pickBuilder(g, snap, { x: best.x + 0.5, y: best.y + 0.5 }, []);
  if (!builder) return false;
  enqueue(g, { type: 'build', player: pid, buildingType: 'canal', x: best.x, y: best.y, unitIds: [builder.id] });
  snap.reserved.add(builder.id);
  return true;
}

function findThreat(g, pid, snap, home) {
  if (inTruce(g)) return null;   // trégua: soldados rivais de passagem não são ameaça
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.aboard || !hostile(g, pid, e.owner) || ['boat', 'caravan', 'train', 'ship'].includes(g.data.units[e.type].class)) continue;   // barcos, caravanas e navios não são ameaça para a infantaria; o aliado (rodada 30) também não
    const d = Math.hypot(e.x - home.x, e.y - home.y);
    if (d > 14) continue;
    const i = Math.floor(e.y) * g.s.map.w + Math.floor(e.x);
    if (!g.s.players[pid].visible[i]) continue;
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

// Razão de trabalhadores por recurso. Quando um estoque sobra (> 300) e o outro falta (< 100),
// um décimo passa de um para o outro: medido no difícil (semente 7), 838 de madeira parada
// com o barro em zero seguravam o avanço institucional e os ofícios por seis minutos.
function workerRatio(p) {
  const r = p.techs.citystate ? { food: 0.45, wood: 0.2, clay: 0.35 } : { food: 0.55, wood: 0.27, clay: 0.18 };
  const res = p.resources;
  // Dois décimos quando a sobra passa de 800: com 1.400 de barro parado e 50 de madeira, um
  // décimo não bastava e o normal nunca juntava os 250 de madeira da Realeza de Kish (medido).
  if (res.wood > 300 && res.clay < 100) { const k = res.wood > 800 ? 0.2 : 0.1; r.wood -= k; r.clay += k; }
  else if (res.clay > 300 && res.wood < 100) { const k = res.clay > 800 ? 0.2 : 0.1; r.clay -= k; r.wood += k; }
  return r;
}

function countNodes(g, res, c, r, pid) {
  let n = 0;
  const ex = g.s.players[pid].explored, w = g.s.map.w;
  for (const e of g.s.entities.values()) {
    if (e.kind === 'node' && g.data.nodes[e.type].resource === res && ex[e.y * w + e.x] && Math.hypot(e.x + 0.5 - c.x, e.y + 0.5 - c.y) <= r) n++;
  }
  return n;
}

// A cheia tira rendimento deste campo? (O pesqueiro rende mais na cheia: não conta; no Níger, o
// campo alagado também não, porque o arroz cresce na água.)
function floodHurts(g, b) {
  const wk = g.data.buildings[b.type].work;
  return farmFlooded(g, b) && (wk ? (wk.flooded ?? 0) < 1 : g.data.seasons.flood.floodedMult < 1);
}

export function foodTargetFor(g, pid, snap, home) {
  // Prefere um campo livre e pouco salgado (campos de outro tipo não têm sal); um campo
  // salgado só em último caso (pousio). Um campo alagado pela cheia fica de fora até a água baixar.
  const free = (b) => g.data.buildings[b.type].farm && b.complete && !floodHurts(g, b) && !snap.reserved.has('farm:' + b.id) && !snap.workers.some((x) => x.order && x.order.target === b.id);
  const farm = snap.buildings.find((b) => free(b) && (b.salt || 0) < 0.6) || snap.buildings.find(free);
  return farm || nearestNode(g, 'food', home.x, home.y, 22, pid);
}

// Distância à água dos 4 tiles de um lote 2×2 (para o palmeiral), tiles de estepe nele (para
// o curral) e pântano em volta de um tile (para o pesqueiro).
function waterDistAt(g, x, y) {
  const m = g.s.map;
  let d = Infinity;
  for (let ty = y; ty < y + 2; ty++) for (let tx = x; tx < x + 2; tx++) d = Math.min(d, m.dist[ty * m.w + tx]);
  return d;
}

function steppeAt(g, x, y) {
  const m = g.s.map;
  let n = 0;
  for (let ty = y; ty < y + 2; ty++) for (let tx = x; tx < x + 2; tx++) if (m.terrain[ty * m.w + tx] === TERRAIN.STEPPE) n++;
  return n;
}

function marshNear(g, x, y) {
  const m = g.s.map;
  for (let ty = y - 1; ty <= y + 1; ty++) {
    for (let tx = x - 1; tx <= x + 1; tx++) {
      if (tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) continue;
      if (m.terrain[ty * m.w + tx] === TERRAIN.MARSH) return true;
    }
  }
  return false;
}

function assignIdleWorkers(g, pid, snap, home, t, d, foodBoost = 0) {
  const counts = { food: 0, wood: 0, clay: 0 };
  for (const w of snap.workers) if (w.order && w.order.type === 'gather') counts[w.order.res]++;
  const p = g.s.players[pid];
  const ratio = { ...workerRatio(p) };
  ratio.food += foodBoost;
  const total = snap.workers.length;

  // Rebalanceamento: um trabalhador por vez sai do recurso mais sobrecarregado
  // para o alimento, quando há onde coletar.
  const foodShort = counts.food < Math.round(total * ratio.food) - 1;
  if (foodShort) {
    const over = ['wood', 'clay'].sort((a, b) => counts[b] / Math.max(1, total * ratio[b]) - counts[a] / Math.max(1, total * ratio[a]))[0];
    if (counts[over] > Math.round(total * ratio[over]) + 1) {
      const target = foodTargetFor(g, pid, snap, home);
      const mover = snap.workers.find((w) => w.order && w.order.type === 'gather' && w.order.res === over && !w.carry && !snap.reserved.has(w.id));
      if (target && mover) {
        enqueue(g, { type: 'gather', player: pid, unitIds: [mover.id], targetId: target.id });
        snap.reserved.add(mover.id);
        if (target.kind === 'building') snap.reserved.add('farm:' + target.id);
        counts[over]--; counts.food++;
      }
    }
  }

  // Madeira ↔ barro: um trabalhador por decisão sai do recurso que sobra para o que falta
  // (a razão muda com os estoques: workerRatio). Antes só os ociosos seguiam a razão, e quem
  // cortava madeira cortava para sempre: medido, 838 de madeira com o barro em zero.
  for (const [from, to] of [['wood', 'clay'], ['clay', 'wood']]) {
    if (counts[to] >= Math.round(total * ratio[to]) - 1 || counts[from] <= Math.round(total * ratio[from]) + 1) continue;
    const mover = snap.workers.find((w) => w.order && w.order.type === 'gather' && w.order.res === from && !w.carry && !snap.reserved.has(w.id));
    const target = mover && (nearestNode(g, to, mover.x, mover.y, 22, pid) || nearestNode(g, to, home.x, home.y, 30, pid));
    if (mover && target) {
      enqueue(g, { type: 'gather', player: pid, unitIds: [mover.id], targetId: target.id });
      snap.reserved.add(mover.id);
      counts[from]--; counts[to]++;
      break;
    }
  }

  // Cheia: quem colhe num campo alagado (rendimento zero) vai a outro campo ou às tamareiras,
  // um trabalhador por decisão.
  if (g.s.season && g.s.season.flood) {
    const onFlooded = (w) => {
      if (!w.order || w.order.type !== 'gather' || !w.order.target || snap.reserved.has(w.id)) return false;
      const b = g.s.entities.get(w.order.target);
      return !!b && b.kind === 'building' && floodHurts(g, b);
    };
    const stuck = snap.workers.find(onFlooded);
    if (stuck) {
      const target = foodTargetFor(g, pid, snap, home);
      if (target && target.id !== stuck.order.target) {
        enqueue(g, { type: 'gather', player: pid, unitIds: [stuck.id], targetId: target.id });
        snap.reserved.add(stuck.id);
        if (target.kind === 'building') snap.reserved.add('farm:' + target.id);
      }
    }
  }

  const idle = snap.workers.filter((w) => !w.order && !snap.reserved.has(w.id));
  for (const w of idle) {
    let pick = 'food', worst = Infinity;
    for (const r of ['food', 'wood', 'clay']) {
      const v = counts[r] / Math.max(1, total * ratio[r]);
      if (v < worst) { worst = v; pick = r; }
    }
    let target = null;
    if (pick === 'food') target = foodTargetFor(g, pid, snap, home); // fazenda livre, depois tamareiras
    if (!target) target = nearestNode(g, pick, w.x, w.y, 22, pid) || nearestNode(g, pick, home.x, home.y, 30, pid);
    if (!target) {
      for (const r of ['wood', 'clay', 'food']) { target = nearestNode(g, r, home.x, home.y, 30, pid); if (target) { pick = r; break; } }
    }
    if (!target) continue;
    counts[pick]++;
    enqueue(g, { type: 'gather', player: pid, unitIds: [w.id], targetId: target.id });
    if (target.kind === 'building') snap.reserved.add('farm:' + target.id);
  }
}

registerController('ai', aiTick);
