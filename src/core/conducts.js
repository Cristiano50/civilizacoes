// Condutas da IA (rodada 29; data/conducts.json; ficha "Três condutas de governo"). Na partida livre, cada
// jogador da IA segue uma conduta: construtora, guerreira ou mercadora, sorteada pela semente, ou a escolhida no
// cartão; a equilibrada é a IA das campanhas. A conduta muda os parâmetros do nível (ai/ai.js DIFFICULTY e
// ai/industry.js INDUSTRY), nunca recursos, visão ou produção. Fica em players[pid].conduct e vai para o salvamento.

import { hashString } from './rng.js';

export const CONDUCT_OPS = ['mul', 'add', 'min', 'max', 'set', 'front'];

// A conduta de um jogador: `choice` é o id de uma conduta ou 'random' (uma das de data.conducts.random, pela semente
// e pelo jogador, com um hash próprio: o gerador da simulação não é tocado, e a mesma semente dá a mesma conduta).
export function resolveConduct(data, choice, seed, pid) {
  const C = data && data.conducts;
  if (!C || !choice) return undefined;
  if (choice === 'random') {
    const list = (C.random || []).filter((id) => C.conducts[id]);
    return list.length ? list[hashString('conduct:' + (seed >>> 0) + ':' + pid) % list.length] : undefined;
  }
  return C.conducts[choice] ? choice : undefined;
}

function clone(v) {
  if (Array.isArray(v)) return v.map(clone);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = clone(v[k]); return o; }
  return v;   // números, textos e funções (um decreto pode ser função do tempo) seguem como são
}

const round = (x) => Math.round(x * 1000) / 1000;

// Aplica os passos [caminho, operação, valor] a uma cópia dos parâmetros do nível. Caminho com pontos entra nos
// blocos ("trade.marketAt", "navy.landing.at", "workers.1"); bloco que o nível não tem (o fácil não contra-ataca:
// counter null) fica como está. `k`, a força da conduta no nível (data/conducts.json, strength): mul m vale
// 1 + (m - 1) × k e add a vale a × k; min, max, set e front valem inteiros. `fixed`: caminhos que o nível não deixa
// a conduta mudar (o plano de ataque do difícil).
export function applyConduct(base, ops, k = 1, fixed = []) {
  const out = clone(base);
  for (const [path, op, val] of ops || []) {
    if (fixed.includes(path)) continue;
    const keys = String(path).split('.');
    let obj = out;
    for (let i = 0; i < keys.length - 1 && obj; i++) obj = obj[keys[i]];
    if (!obj || typeof obj !== 'object') continue;
    const key = keys[keys.length - 1], v = obj[key];
    const num = typeof v === 'number' && Number.isFinite(v);
    if (op === 'mul') { if (num) obj[key] = round(v * (1 + (val - 1) * k)); }
    else if (op === 'add') { if (num) obj[key] = round(v + val * k); }
    else if (op === 'min') obj[key] = typeof v === 'number' ? Math.min(v, val) : val;
    else if (op === 'max') obj[key] = typeof v === 'number' ? Math.max(v, val) : val;
    else if (op === 'set') obj[key] = clone(val);
    else if (op === 'front' && Array.isArray(v)) obj[key] = [...val.filter((x) => v.includes(x)), ...v.filter((x) => !val.includes(x))];
  }
  return out;
}

// Parâmetros do nível com a conduta do jogador (`field`: 'ai' ou 'industry'; `level`: 'easy', 'normal' ou 'hard',
// para a força), guardados por definição de conduta e por tabela de nível: a IA pergunta a cada decisão.
const memo = new WeakMap();
export function conductParams(g, pid, base, field = 'ai', level = 'normal') {
  const p = g.s.players[pid], C = g.data.conducts;
  const def = p && p.conduct && C ? C.conducts[p.conduct] : null;
  if (!def || !(def[field] || []).length) return base;
  let byField = memo.get(def);
  if (!byField) memo.set(def, (byField = {}));
  const m = (byField[field] ||= new Map());
  if (!m.has(base)) m.set(base, applyConduct(base, def[field], (C.strength && C.strength[level]) ?? 1, (C.fixed && C.fixed[level]) || []));   // cada tabela é de um nível só
  return m.get(base);
}

// Texto da conduta (ui): nome e descrição; no capítulo 5, a descrição da corrida entre companhias.
export function conductText(data, id, peace = false) {
  const def = data && data.conducts && data.conducts.conducts[id];
  if (!def) return null;
  return { nameKey: def.nameKey, descKey: (peace && def.peaceDescKey) || def.descKey, historyRef: def.historyRef };
}
