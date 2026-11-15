// Civilizações da partida livre e do multijogador (rodada 37; Parte 6 de docs/MULTIJOGADOR.md; data/civilizations.json).
//
// A civilização é escolhida por vaga (opts.civs: um id por jogador do cenário, ou null para a cidade do cenário). Quem
// escolhe recebe a primeira facção da civilização ainda livre na partida (assignCivs). As regras são as mesmas para todas:
// o que muda é a aparência das obras (a arquitetura da facção, render/renderer.js ownerStyle), os nomes regionais (os
// blocos ch3, ch4 e jp dos dados, só o nome e a ficha: localDef) e a história (a ficha da facção). Sem opts.civs, ou com
// todas as vagas na cidade do cenário, a partida é a de antes. Com civilizações (g.s.civs), ninguém tem governante, porque
// os documentados são de poucas facções e mudariam as regras de um lado só, e o cargo sem pessoa documentada na facção
// fica com alguém sem nome nas fontes (data/people.json, anon), com o mesmo efeito (rules.postHolderId).
//
// Nada aqui usa texto: as chaves ficam em data/locales.

export const CIV_BLOCKS = ['ch3', 'ch4', 'jp'];
const LOCAL_FIELDS = ['nameKey', 'historyRef'];

export function civDefs(data) { return (data && data.civilizations && data.civilizations.civs) || {}; }

// As civilizações na ordem do globo (data/civilizations.json, order).
export function civList(data) {
  const C = civDefs(data), order = (data.civilizations && data.civilizations.order) || Object.keys(C);
  return order.filter((id) => C[id]);
}

// A civilização de uma facção: a primeira que a lista; null se nenhuma.
export function civOfFaction(data, faction) {
  for (const id of civList(data)) if (civDefs(data)[id].factions.includes(faction)) return id;
  return null;
}

// Onde a escolha vale: a partida livre procedural do capítulo 1, com ou sem eras.
export function civsAllowed(scn) {
  return !!scn && scn.mode === 'alternative' && scn.chapter === 1 && !!scn.map && scn.map.kind === 'procedural';
}

// A facção e a civilização de cada vaga, ou null quando a partida é a de antes: sem a opção, fora da partida livre do
// capítulo 1, ou com todas as vagas na própria cidade do cenário.
export function civsOption(data, scn, opts) {
  if (!opts || !Array.isArray(opts.civs) || !data.civilizations || !civsAllowed(scn)) return null;
  const out = assignCivs(data, scn, opts.civs);
  return out.some((x, i) => x.faction !== scn.players[i].faction) ? out : null;
}

// A facção de cada vaga. Quem não escolhe, ou escolhe a civilização da própria cidade, fica com ela; quem escolhe outra
// recebe, na ordem das vagas, a primeira facção dela ainda livre. Sem facção livre na civilização (Mali só tem uma), a
// vaga fica com a primeira cidade da Suméria ainda livre.
export function assignCivs(data, scn, civs) {
  const C = civDefs(data), n = scn.players.length;
  const out = scn.players.map((p) => ({ faction: p.faction, civ: civOfFaction(data, p.faction) }));
  const want = Array.from({ length: n }, (_, i) => (civs && civs[i] && C[civs[i]] ? civs[i] : null));
  const used = new Set();
  for (let i = 0; i < n; i++) {
    if (want[i] && !C[want[i]].factions.includes(out[i].faction)) continue;
    used.add(out[i].faction);
    if (want[i]) out[i].civ = want[i];
    want[i] = null;
  }
  const free = (f) => !used.has(f) && !!data.factions[f];
  for (let i = 0; i < n; i++) {
    if (!want[i]) continue;
    let f = C[want[i]].factions.find(free), civ = want[i];
    if (!f) { f = (C.sumer ? C.sumer.factions : []).find(free) || out[i].faction; civ = civOfFaction(data, f); }
    out[i] = { faction: f, civ };
    used.add(f);
  }
  return out;
}

// Sorteio das civilizações das vagas da IA (cartão e sala: "sorteadas"), pela semente, uma por vaga, sem repetir a
// civilização enquanto houver outra livre. taken: as civilizações já escolhidas por pessoas.
export function randomCivs(data, seed, slots, taken = []) {
  const ids = civList(data), used = new Set(taken.filter(Boolean)), out = {};
  let h = (seed >>> 0) ^ 0x9e3779b9;
  const next = () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0; return (h ^ (h >>> 15)) >>> 0; };
  for (const pid of slots) {
    const pool = ids.filter((id) => !used.has(id));
    const list = pool.length ? pool : ids;
    const id = list[next() % list.length];
    out[pid] = id;
    used.add(id);
  }
  return out;
}

// A civilização de um jogador na partida com civilizações; null fora dela.
export function civOf(g, pid) {
  const p = g.s.civs && g.s.players[pid];
  return p && p.civ ? p.civ : null;
}

// A definição de uma unidade, obra ou técnica como o dono a chama: na partida com civilizações, o nome e a ficha do
// bloco regional da civilização dele (ch3, ch4 ou jp), quando o item tem um; as regras e a descrição não mudam.
export function localDef(g, pid, table, id) {
  const def = g.data[table] && g.data[table][id];
  const civ = def && civDefs(g.data)[civOf(g, pid)];
  const blk = civ && civ.block ? def[civ.block] : null;
  if (!blk || typeof blk !== 'object' || blk.off) return def;
  const out = { ...def };
  for (const k of LOCAL_FIELDS) if (blk[k]) out[k] = blk[k];
  return out;
}

// A civilização existia na era n (data/civilizations.json, eras)?
export function civInEra(data, civId, n) {
  const c = civDefs(data)[civId];
  return !!c && n >= c.eras[0] && n <= c.eras[1];
}
