// Estações e cheia anual (DESIGN.md §8). O ano do jogo tem quatro fases em sequência fixa
// — semeadura, inverno, cheia (com a colheita) e verão —, definidas em data/seasons.json.
// A fase vem do relógio da partida (determinista); o estado guarda só a fase em vigor
// (s.season) e se o rio está cheio (map.flood), para avisos, caminhos e salvamento.
// Efeitos: o rendimento dos campos muda com a fase; na cheia os vaus fecham, quem estava
// neles sai para a margem, e os campos à beira do rio alagam (Diques protegem) e perdem o
// sal; no verão os campos longe da água rendem menos e salinizam mais depressa.
// Clima do ano: cada ano é normal, de cheia grande ou seco — fixado pela missão
// (scenario.climate) ou sorteado da semente — e muda a duração das fases, o que alaga, a
// colheita e o verão; o inverno o anuncia.
// Secas seguidas: um ano seco puxa outro no sorteio do modo livre, até o teto de
// climate.drought, e do segundo ano seco em diante um passo mais duro vale por cima do ano
// seco comum: colheita, verão, ofícios, sal, barcos e preço do alimento no Mercado.
// O Níger (capítulo 3, rodada 24): chuvas, cheia, vazante e estiagem. Na cheia o campo alagado rende
// flood.floodedMult (o arroz cresce na água, sem perda), e na vazante (fase com `recession`) o campo que
// a cheia do ano cobriu rende mais; o aviso de campo alagado só sai quando a cheia estraga o campo.
// Nenhum texto fixo aqui: as chaves ficam em data/locales.

import { TERRAIN } from './constants.js';
import { emit } from './state.js';
import { nearestFreeTile } from './pathfinding.js';
import { hashString, createRng, nextFloat } from './rng.js';

// Cenário sem estações (o tutorial declara "seasons": false) e cenas de teste.
export function seasonsOn(g) {
  const scn = g.data.scenarios[g.s.scenarioId];
  return !!(g.data.seasons && scn && scn.seasons !== false && !g.s.valley && !g.s.fordBattle);
}

// Definição de um clima (vazia para "normal" sem ajustes). `streak` é a posição do ano numa
// seca seguida: do segundo ano seco em diante vale o passo dele, somado ao ano seco comum.
export function climateDef(def, kind, streak = 1) {
  const step = streak >= 2 ? droughtStep(def, streak) : null;
  return step || (def.climate && def.climate.kinds && def.climate.kinds[kind]) || {};
}

const stepKinds = new WeakMap();   // passos já somados ao ano seco, por conjunto de dados

function droughtStep(def, streak) {
  const dr = def.climate && def.climate.drought;
  if (!dr) return null;
  let list = stepKinds.get(def);
  if (!list) {
    const base = def.climate.kinds.dry;
    list = dr.steps.map((st) => ({ ...base, ...st, dry: { ...base.dry, ...st.dry } }));
    stepKinds.set(def, list);
  }
  return list[Math.min(streak - 2, list.length - 1)];
}

// Anos secos seguidos até `year`, contando ele (0 se o ano não é seco); o teto é o último passo.
export function droughtStreakOf(def, year, climateOf) {
  const dr = def.climate && def.climate.drought;
  if (!dr || climateOf(year) !== 'dry') return 0;
  const max = dr.steps.length + 1;
  let n = 1;
  while (n < max && year - n >= 1 && climateOf(year - n) === 'dry') n++;
  return n;
}

export function droughtStreak(g, year) {
  return droughtStreakOf(g.data.seasons, year, (y) => yearClimate(g, y));
}

// Índice da fase em que o clima do ano é anunciado (o inverno: as chuvas dizem o que vem).
export function announceIndex(def) {
  const id = def.climate && def.climate.announce;
  const i = def.phases.findIndex((p) => p.id === id);
  return i < 0 ? 1 : i;
}

// Clima de um ano: a lista do cenário manda (por ano); sem ela, o primeiro ano é o
// firstYear e os demais saem de um sorteio determinista pela semente e pelo ano. Depois de um
// ano seco as chances são as de climate.drought.afterDry, e a sequência tem teto. Cada ano
// depende do anterior, por isso o resultado fica guardado por partida (cálculo puro da semente:
// não entra no salvamento).
const climateMemo = new WeakMap();

export function yearClimate(g, year) {
  const cd = g.data.seasons && g.data.seasons.climate;
  if (!cd) return 'normal';
  const scn = g.data.scenarios[g.s.scenarioId];
  const fixed = scn && Array.isArray(scn.climate) ? scn.climate[year - 1] : undefined;
  if (fixed) return fixed;
  if (year <= 1) return cd.firstYear || 'normal';
  let memo = climateMemo.get(g.s);
  if (!memo) climateMemo.set(g.s, memo = new Map());
  let kind = memo.get(year);
  if (!kind) { kind = drawClimate(g, cd, year); memo.set(year, kind); }
  return kind;
}

function drawClimate(g, cd, year) {
  // Semente e ano misturados pelo gerador (mulberry32): o hash da cadeia sozinho mudava pouco
  // entre anos vizinhos e dava o mesmo clima anos a fio.
  const rng = createRng((hashString('climate:' + g.s.seed) + Math.imul(year, 0x9e3779b1)) >>> 0);
  const u = nextFloat(rng);
  const odds = Object.entries(climateOdds(g, cd, year));
  const total = odds.reduce((a, [, p]) => a + p, 0);
  let acc = 0;
  for (const [kind, p] of odds) { acc += p / total; if (u < acc) return kind; }
  return cd.firstYear || 'normal';
}

// Chances do ano: as comuns, ou as de depois de um ano seco; no teto da seca, sem o ano seco.
function climateOdds(g, cd, year) {
  const dr = cd.drought;
  if (!dr) return cd.odds || {};
  const streak = droughtStreak(g, year - 1);
  if (streak === 0) return cd.odds || {};
  if (streak <= dr.steps.length) return dr.afterDry;
  return Object.fromEntries(Object.entries(dr.afterDry).filter(([k]) => k !== 'dry'));
}

// Duração de cada fase em segundos num ano desse clima (frações arredondadas; a última
// fecha o ano).
export function phaseLengths(def, kind = 'normal') {
  const Y = def.yearSeconds, over = climateDef(def, kind).shares || {};
  const out = def.phases.map((p) => Math.round((over[p.id] ?? p.share) * Y));
  out[out.length - 1] += Y - out.reduce((a, b) => a + b, 0);
  return out;
}

// Fase do ano no instante t (segundos de partida): ano (desde 1), clima do ano, índice e
// definição da fase, segundos passados e restantes nela, e seus limites em segundos de
// partida. climateOf(ano) dá o clima; sem ele, tudo é "normal".
export function seasonAt(def, t, climateOf = () => 'normal') {
  const Y = def.yearSeconds;
  const year = Math.floor(t / Y) + 1;
  const climate = climateOf(year) || 'normal', streak = droughtStreakOf(def, year, climateOf);
  const kind = climateDef(def, climate, streak), lens = phaseLengths(def, climate);
  const yt = t - (year - 1) * Y;
  let acc = 0;
  for (let i = 0; i < def.phases.length; i++) {
    const len = lens[i];
    if (yt < acc + len || i === def.phases.length - 1) {
      const start = (year - 1) * Y + acc;
      return { year, climate, streak, kind, index: i, phase: def.phases[i], phaseT: yt - acc, left: acc + len - yt, start, end: start + len };
    }
    acc += len;
  }
  return null;
}

// A cheia desta fase fecha os vaus e alaga? (No ano seco o rio mal sobe.)
export function floods(cur) {
  return !!cur.phase.flood && cur.kind.closesFords !== false;
}

// Relógio do ano: o tempo de partida mais o `seasonOffset` do cenário (Nagashino começa perto das chuvas).
export function seasonClock(g, t = g.s.tick / 10) {
  return t + ((g.data.scenarios[g.s.scenarioId] || {}).seasonOffset || 0);
}

export function currentSeason(g) {
  return seasonsOn(g) ? seasonAt(g.data.seasons, seasonClock(g), (y) => yearClimate(g, y)) : null;
}

// Chove agora? (Japão: fase com `rain`, a estação das chuvas; o arcabuz de mecha não dispara.)
export function raining(g) {
  const se = g.s.season;
  return !!se && !!(g.data.seasons.phases[se.index] || {}).rain;
}

// Para a IA: chove agora, ou vai chover dentro de `lead` segundos? Devolve o segundo de partida em que a
// chuva acaba, ou null.
export function rainBlockUntil(g, lead = 30) {
  if (!seasonsOn(g)) return null;
  const def = g.data.seasons, off = seasonClock(g, 0), t = seasonClock(g), climateOf = (y) => yearClimate(g, y);
  const cur = seasonAt(def, t, climateOf);
  if (cur.phase.rain) return cur.end - off;
  const next = seasonAt(def, cur.end + 0.01, climateOf);
  if (next && next.phase.rain && next.start - t <= lead) return next.end - off;
  return null;
}

export function floodSoon(g, cur = currentSeason(g)) {
  return !!(cur && cur.left <= 30 && !cur.phase.flood && cur.kind.closesFords !== false &&
    g.data.seasons.phases[(cur.index + 1) % g.data.seasons.phases.length].flood);
}

// A cada tick, antes dos sistemas: mantém s.season e map.flood. Na virada de fase avisa os
// jogadores e emite { type: 'season' } (gatilho de eventos da campanha); no começo do
// inverno anuncia o clima do ano; no começo da cheia o mapa muda de versão (vaus fechados,
// desenho refeito), quem estava num vau vai para a margem e quem tem campos alagados é
// avisado. Sem estações, limpa o que houver.
export function updateSeasons(g) {
  const s = g.s, m = s.map;
  if (!seasonsOn(g)) {
    if (s.season || m.flood) { s.season = null; m.flood = false; }
    return;
  }
  const def = g.data.seasons;
  const climateOf = (y) => yearClimate(g, y);
  const cur = seasonAt(def, seasonClock(g), climateOf);
  if (floodSoon(g, cur) && s.floodWarningYear !== cur.year) {
    s.floodWarningYear = cur.year;
    for (let pid = 1; pid < s.players.length; pid++) {
      emit(g, { type: 'notify', player: pid, key: def.flood.soonKey || 'msg.floodSoon', params: { n: Math.ceil(cur.left) }, level: 'warn' });
    }
  }
  const prev = s.season;
  if (prev && prev.id === cur.phase.id && prev.year === cur.year) return;
  const flood = floods(cur);
  s.season = { id: cur.phase.id, index: cur.index, year: cur.year, flood, climate: cur.climate, streak: cur.streak, since: s.tick };
  if (!!m.flood !== flood) {
    m.flood = flood;
    m.version = (m.version || 0) + 1;
    m.occVersion = (m.occVersion || 0) + 1;   // vaus fecham ou abrem: destinos inalcançáveis podem mudar
    if (flood && def.flood.evictFords !== false) evictFords(g);
  }
  if (prev) {
    const announce = def.climate && cur.index === announceIndex(def);
    const ended = announce && cur.climate !== 'dry' ? droughtStreakOf(def, cur.year - 1, climateOf) : 0;   // anos da seca que acabou
    for (let pid = 1; pid < s.players.length; pid++) {
      emit(g, { type: 'notify', player: pid, key: 'msg.season.' + cur.phase.id, params: { year: cur.year }, level: flood ? 'warn' : 'info' });
      if (announce) {
        emit(g, { type: 'notify', player: pid, key: cur.kind.msgKey || 'msg.climate.' + cur.climate, params: { year: cur.year }, level: cur.climate === 'normal' ? 'info' : 'warn', quiet: cur.climate === 'normal' });
        if (ended >= 2) emit(g, { type: 'notify', player: pid, key: 'msg.climate.droughtOver', params: { n: ended }, level: 'good' });
      }
      if (flood && def.flood.floodedMult < 1) {   // no Níger o campo alagado não perde nada: sem aviso
        const n = floodedFarms(g, pid);
        if (n) emit(g, { type: 'notify', player: pid, key: 'msg.floodedFarms', params: { n }, level: 'warn' });
      }
    }
  }
  emit(g, { type: 'season', id: cur.phase.id, year: cur.year, flood, climate: cur.climate });
}

// A cheia expulsa do vau quem o atravessava: cada unidade de terra vai ao tile livre mais
// próximo (os vaus já contam como água). Ordem de criação: igual nos dois lados.
function evictFords(g) {
  const m = g.s.map;
  for (const u of g.s.entities.values()) {
    if (u.kind !== 'unit' || ['boat', 'caravan', 'train'].includes(g.data.units[u.type].class)) continue;
    const tx = Math.floor(u.x), ty = Math.floor(u.y);
    if (m.terrain[ty * m.w + tx] !== TERRAIN.FORD) continue;
    const t = nearestFreeTile(m, tx, ty, 8);
    if (t) { u.x = t.x + 0.5; u.y = t.y + 0.5; u.path = null; u.pathKey = null; }
  }
}

function floodedFarms(g, pid) {
  let n = 0;
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.owner === pid && e.type === 'farm' && e.complete && farmFlooded(g, e)) n++;
  return n;
}

// Clima do ano em vigor (definição), a partir do estado.
function currentKind(g) {
  const se = g.s.season;
  return se ? climateDef(g.data.seasons, se.climate, se.streak) : {};
}

// Menor distância dos tiles do campo à água de origem do mapa (rio e canais do modelo, não
// os escavados depois) e à água de agora (com os canais escavados).
export function farmRiverDist(m, b) {
  const grid = m.riverDist || m.dist;
  let d = Infinity;
  for (let y = b.y; y < b.y + b.size; y++) for (let x = b.x; x < b.x + b.size; x++) d = Math.min(d, grid[y * m.w + x]);
  return d;
}

export function farmWaterDist(m, b) {
  let d = Infinity;
  for (let y = b.y; y < b.y + b.size; y++) for (let x = b.x; x < b.x + b.size; x++) d = Math.min(d, m.dist[y * m.w + x]);
  return d;
}

// Campo alagado: na cheia, à beira do rio (até riverDist do clima do ano, ou da cheia
// comum), sem a tecnologia que protege (Diques).
export function farmFlooded(g, b) {
  const se = g.s.season;
  if (!se || !se.flood) return false;
  const fl = g.data.seasons.flood, p = g.s.players[b.owner];
  if (fl.protectedBy && p && p.techs[fl.protectedBy]) return false;
  const reach = currentKind(g).riverDist ?? fl.riverDist;
  return farmRiverDist(g.s.map, b) <= reach;
}

// Multiplicador do rendimento de um campo pela fase (1 sem estações). `reach` é o alcance
// extra da irrigação do dono (Canais maiores): no verão, água a essa distância ainda rega.
export function farmSeasonMult(g, b, reach = 0) {
  const se = g.s.season;
  if (!se) return 1;
  const def = g.data.seasons, ph = def.phases[se.index], kind = currentKind(g);
  const wk = g.data.buildings[b.type].work;
  if (wk) return workSeasonMult(g, b, wk, ph, se);
  if (ph.flood) {
    if (farmFlooded(g, b)) return def.flood.floodedMult;
    return kind.harvestMult ?? ph.farmMult;
  }
  if (ph.dry) {
    const d = farmWaterDist(g.s.map, b), dry = { ...def.dry, ...(kind.dry || {}) };
    return ph.farmMult * (d <= dry.watered + reach ? dry.wateredMult ?? 1 : d <= dry.near + reach ? dry.nearMult : dry.farMult);
  }
  if (ph.recession) {   // vazante (o Níger): a terra que a cheia do ano cobriu rende mais; no ano de cheia fraca, nada foi coberto
    const fr = kind.riverDist ?? def.flood.riverDist;
    if (fr >= 0 && farmRiverDist(g.s.map, b) <= fr) return ph.farmMult * ph.recession;
  }
  return ph.farmMult;
}

// Campos de outro tipo (data/buildings.json, `work`: palmeiral, curral, pesqueiro): tabela
// própria por fase; na cheia, o campo alagado vale `flooded` (metade para o curral e o
// palmeiral, mais peixe para o pesqueiro) e o ano seco vale `dryFlood`; no verão do ano seco,
// `drySummer` e, longe da água, `dryFar` (o palmeiral sem água perto).
function workSeasonMult(g, b, wk, ph, se) {
  const dry = se.climate === 'dry';
  let m = (wk.phase && wk.phase[ph.id]) ?? 1;
  if (ph.flood) {
    if (dry && wk.dryFlood !== undefined) m = wk.dryFlood;
    if (farmFlooded(g, b) && wk.flooded !== undefined) m = wk.flooded;
  }
  if (ph.dry && dry) {
    if (wk.drySummer !== undefined) m = wk.drySummer;
    if (wk.dryFar !== undefined && farmWaterDist(g.s.map, b) > (wk.waterNear ?? 3)) m = wk.dryFar;
  }
  return m * (droughtNow(g)?.work ?? 1);
}

// Situação do campo para a interface: 'flooded' (só quando a água tira rendimento), ou o id
// da fase; null sem estações.
export function farmSeasonState(g, b) {
  const se = g.s.season;
  if (!se) return null;
  const wk = g.data.buildings[b.type].work;
  const hurt = wk ? (wk.flooded ?? 0) < 1 : g.data.seasons.flood.floodedMult < 1;   // o Níger: o arroz cresce na água
  return farmFlooded(g, b) && hurt ? 'flooded' : se.id;
}

// O sal acumula mais depressa na fase seca (evaporação; o dobro no ano seco).
export function saltSeasonMult(g) {
  const se = g.s.season;
  if (!se) return 1;
  const def = g.data.seasons;
  if (!def.phases[se.index].dry) return 1;
  const kd = currentKind(g).dry;
  return (kd && kd.saltMult) ?? def.dry.saltMult;
}

// Passo da seca seguida em vigor, depois de anunciado no inverno (a semeadura não entrega o
// clima do ano); null fora dela.
function droughtNow(g) {
  const se = g.s.season;
  if (!se || !(se.streak >= 2) || se.index < announceIndex(g.data.seasons)) return null;
  return climateDef(g.data.seasons, se.climate, se.streak);
}

// Seca seguida fora dos campos: preço do alimento no Mercado, velocidade dos barcos e, no último
// passo, nenhum barco parte. Caravanas não dependem do rio.
export function droughtFoodPrice(g) { return droughtNow(g)?.foodPrice ?? 1; }
export function droughtBoatMult(g) { return droughtNow(g)?.boat ?? 1; }
export function boatsAground(g) { return !!droughtNow(g)?.boatsStop; }

// Sal lavado por segundo num campo alagado (mais na cheia grande).
export function leachRate(g) {
  const def = g.data.seasons;
  return currentKind(g).leach ?? def.flood.leach;
}

// Para a IA: a cheia fecha os vaus agora, ou vai fechá-los dentro de `lead` segundos (tempo
// de a onda chegar ao rio)? Devolve o segundo em que a água baixa, ou null. No ano seco
// não há bloqueio.
export function floodBlockUntil(g, lead = 30) {
  if (!seasonsOn(g)) return null;
  const def = g.data.seasons, off = seasonClock(g, 0), t = seasonClock(g), climateOf = (y) => yearClimate(g, y);
  const cur = seasonAt(def, t, climateOf);
  if (floods(cur)) return cur.end - off;
  const next = seasonAt(def, cur.end + 0.01, climateOf);
  if (next && floods(next) && next.start - t <= lead) return next.end - off;
  return null;
}

// Para a IA, ao escolher onde plantar: um tile à beira do rio alaga na cheia sem Diques
// (penaliza, mas menos do que um degrau de fertilidade: longe da água o verão castiga); o
// segundo anel alaga só na cheia grande (penaliza pouco); com Diques, ou junto a água
// escavada, rende no verão (favorece).
export function seasonTileBonus(g, pid, i) {
  if (!seasonsOn(g)) return 0;
  const m = g.s.map, def = g.data.seasons, p = g.s.players[pid];
  const dikes = !!(def.flood.protectedBy && p.techs[def.flood.protectedBy]) || def.flood.floodedMult >= 1;   // o Níger: a cheia rega a várzea, como se houvesse Diques
  const rd = (m.riverDist || m.dist)[i];
  const kinds = def.climate ? Object.values(def.climate.kinds) : [];
  const maxReach = Math.max(def.flood.riverDist, ...kinds.map((k) => k.riverDist || 0));
  if (rd <= def.flood.riverDist) return dikes ? 0.1 : -0.15;
  if (rd <= maxReach) return dikes ? 0.05 : -0.06;
  return m.dist[i] <= def.dry.watered ? 0.1 : 0;
}
