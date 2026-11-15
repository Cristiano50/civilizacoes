// Medição de balanceamento das dificuldades (rodar no navegador, servidor local ativo):
//   const b = await import('/tests/balance.js'); const r = await b.runBalance(); b.report(r)
// Sem pessoas jogando, usa oponentes de referência que aproximam perfis de jogador:
//  idle   — não faz nada: mede quanto tempo a IA dá a quem ainda está aprendendo;
//  turtle — economia e defesa da IA "normal", mas nunca ataca: jogador cauteloso,
//           que tenta vencer pelo Templo em terraço;
//  easy/normal/hard — a própria IA, para conferir a ordem entre os níveis (IA × IA).
// runWalled mede a IA contra quem fecha todas as travessias do rio (escadas, torres e brecha).
// Cada confronto roda nos dois lados do mapa e em várias sementes.

import { newGame, place } from './helpers.js';
import { step } from '../src/core/sim.js';
import { DIFFICULTY, wallSites } from '../src/ai/ai.js';
import { placementStatus } from '../src/core/rules.js';
import { center } from '../src/core/state.js';

const TURTLE = 'test_turtle';

export const SEEDS = [
  ['lagash_umma', 2450], ['lagash_umma', 7], ['lagash_umma', 99],
  ['free_procedural', 31337], ['free_procedural', 4242],
];

// Fecha as travessias do rio do lado de pid, com um portão em cada: o que uma pessoa cautelosa faria.
// Devolve quantas saídas ainda faltam (um soldado em cima do tile impede o tramo; tenta de novo depois).
function sealCrossings(g, pid) {
  const home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === pid);
  let missing = 0;
  for (const sites of wallSites(g, pid, center(home))) for (const s of sites) {
    if (g.s.map.occ[s.y * g.s.map.w + s.x]) continue;
    g.s.players[pid].explored[s.y * g.s.map.w + s.x] = 1;   // quem mura conhece o lugar
    if (placementStatus(g, pid, 'wall', s.x, s.y).ok) place(g, s.gate ? 'gate' : 'wall', pid, s.x, s.y);
    else missing++;
  }
  return missing;
}

// levels: [nível do jogador 1, nível do jogador 2]; wallAt: segundo em que o jogador 1 fica com as travessias muradas
export async function match({ scenario = 'lagash_umma', seed, levels, maxMin = 40, wallAt = null }) {
  DIFFICULTY[TURTLE] ||= { ...DIFFICULTY.normal, firstAttack: 1e9 };
  const g = await newGame({ scenario, seed });
  const pl = g.s.players;
  levels.forEach((lv, i) => {
    const p = pl[i + 1];
    if (lv === 'idle') p.controller = 'none';
    else { p.controller = 'ai'; p.aiLevel = lv === 'turtle' ? TURTLE : lv; }
  });
  const homes = [null];
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.type === 'center') homes[e.owner] = { x: e.x + 1.5, y: e.y + 1.5 };
  const rec = [null, ...levels.map((lv) => ({ level: lv, waves: [], arrive: null, techs: {}, at: {}, engineIds: {} }))];
  const climbers = [null, new Set(), new Set()];
  while (!g.s.winner && g.s.tick < maxMin * 600) {
    step(g);
    g.events.length = 0;
    if (wallAt !== null && g.s.map.scale) {   // quem está em cima de um tramo com engenho encostado passou por ele
      const m = g.s.map;
      for (const e of g.s.entities.values()) {
        if (e.kind !== 'unit' || e.owner > 2) continue;
        const i = Math.floor(e.y) * m.w + Math.floor(e.x);
        if (m.occ[i] && m.scale[i] === e.owner && g.data.units[e.type].class !== 'siege') climbers[e.owner].add(e.id);
      }
    }
    if (g.s.tick % 10) continue;
    const t = g.s.tick / 10;
    if (wallAt !== null && t >= wallAt && t <= wallAt + 180 && t % 15 === 0) sealCrossings(g, 1);
    for (let pid = 1; pid <= 2; pid++) {
      const r = rec[pid], M = g.s.ai && g.s.ai[pid], st = pl[pid].stats;
      while (M && M.wave > r.waves.length) r.waves.push(t);
      for (const k of Object.keys(pl[pid].techs)) if (!(k in r.techs)) r.techs[k] = t;
      if (st.scaled && r.firstScale === undefined) r.firstScale = t;
      if (st.breaches && r.firstBreach === undefined) r.firstBreach = t;
    }
    const mil = [0, 0, 0], wk = [0, 0, 0];
    for (const e of g.s.entities.values()) {
      if (e.kind !== 'unit' || e.owner > 2) continue;   // guarnições das cidades independentes (capítulo 2) não entram
      const cls = g.data.units[e.type].class;
      if (cls === 'boat' || cls === 'caravan') continue;   // barco e caravana não são exército nem trabalhador
      if (cls === 'siege') { (rec[e.owner].engineIds[e.type] ||= new Set()).add(e.id); continue; }   // escada e torre: contadas à parte (rodada 9)
      if (cls === 'civilian') { wk[e.owner]++; continue; }
      mil[e.owner]++;
      if (e.type === 'slinger') (rec[e.owner].slingerIds ||= new Set()).add(e.id);
      const r = rec[e.owner], rival = homes[3 - e.owner];
      if (r.arrive === null && Math.hypot(e.x - rival.x, e.y - rival.y) <= 14) r.arrive = t;
    }
    if (t % 300 === 0) for (let pid = 1; pid <= 2; pid++) rec[pid].at[t / 60] = { workers: wk[pid], military: mil[pid], lost: pl[pid].stats.lost };
  }
  for (let pid = 1; pid <= 2; pid++) {
    const st = pl[pid].stats;
    rec[pid].slingers = rec[pid].slingerIds ? rec[pid].slingerIds.size : 0;
    rec[pid].trade = { trips: st.traded, copper: st.imported ? st.imported.copper : 0, wood: st.imported ? st.imported.wood : 0, seized: st.seized || 0, plundered: st.plundered || 0 };
    rec[pid].siege = { scaled: st.scaled || 0, breaches: st.breaches || 0, climbers: climbers[pid].size, ladders: rec[pid].engineIds.ladder ? rec[pid].engineIds.ladder.size : 0, towers: rec[pid].engineIds.siegeTower ? rec[pid].engineIds.siegeTower.size : 0 };
  }
  return {
    scenario, seed, levels,
    winner: g.s.winner, winnerLevel: g.s.winner ? levels[g.s.winner - 1] : null,
    victoryType: g.s.victoryType, minutes: +(g.s.tick / 600).toFixed(1),
    p1: rec[1], p2: rec[2],
  };
}

export function* plan(levels = ['easy', 'normal', 'hard']) {
  for (const lv of levels) for (const [scenario, seed] of SEEDS) yield { group: 'idle', scenario, seed, levels: ['idle', lv] };
  for (const lv of levels) for (const [scenario, seed] of SEEDS) yield { group: 'turtle', scenario, seed, levels: ['turtle', lv] };
  const pairs = [['hard', 'normal'], ['normal', 'easy'], ['hard', 'easy']].filter(([a, b]) => levels.includes(a) && levels.includes(b));
  for (const [a, b] of pairs) for (const [scenario, seed] of SEEDS) {
    yield { group: `${a}×${b}`, scenario, seed, levels: [a, b] };
    yield { group: `${a}×${b}`, scenario, seed, levels: [b, a] };
  }
  // partida padrão (duração-alvo de 15–30 min)
  if (levels.includes('normal')) for (const [scenario, seed] of SEEDS) yield { group: 'normal×normal', scenario, seed, levels: ['normal', 'normal'] };
}

// Roda a matriz completa (ou o trecho [from, to) dela), cedendo a vez ao navegador
// entre partidas. O progresso fica em window.__balance (para acompanhar de fora).
// Em aba oculta o navegador atrasa os temporizadores: use noYield: true e trechos.
export async function runBalance(opts = {}) {
  const jobs = [...plan(opts.levels)].filter((j) => !opts.groups || opts.groups.includes(j.group));
  const from = opts.from || 0, to = Math.min(opts.to ?? jobs.length, jobs.length);
  if (!from || !window.__balance) window.__balance = { done: 0, total: jobs.length, results: [], finished: false };
  const out = window.__balance.results;
  for (let i = from; i < to; i++) {
    const r = await match(jobs[i]);
    r.group = jobs[i].group;
    out.push(r);
    window.__balance.done++;
    if (!opts.noYield) await new Promise((res) => setTimeout(res, 0));
  }
  window.__balance.finished = window.__balance.done >= jobs.length;
  return out;
}

const med = (a) => {
  const v = a.filter((x) => x !== null && x !== undefined).sort((x, y) => x - y);
  if (!v.length) return '—';
  const m = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  return `${(m / 60).toFixed(1)} (${(v[0] / 60).toFixed(1)}–${(v[v.length - 1] / 60).toFixed(1)})`;
};

// Resumo em texto: minutos como "mediana (mín–máx)".
export function report(results) {
  const lines = [];
  const groups = [...new Set(results.map((r) => r.group))];
  for (const gname of groups) {
    const rs = results.filter((r) => r.group === gname);
    if (gname === 'idle' || gname === 'turtle') {
      lines.push(`\n## IA contra ${gname === 'idle' ? 'jogador parado' : 'jogador defensivo (turtle)'}`);
      for (const lv of [...new Set(rs.map((r) => r.levels[1]))]) {
        const x = rs.filter((r) => r.levels[1] === lv);
        const ai = x.map((r) => r.p2);
        const wins = x.filter((r) => r.winner === 2).length, losses = x.filter((r) => r.winner === 1).length;
        lines.push(`${lv.padEnd(6)} 1ª onda ${med(ai.map((a) => a.waves[0]))} | chegada ${med(ai.map((a) => a.arrive))} | ` +
          `fim ${med(x.map((r) => r.minutes * 60))} | IA vence ${wins}/${x.length}, perde ${losses}` +
          ` | 10 min: ${x.map((r) => (r.p2.at[10] ? r.p2.at[10].workers + 'w/' + r.p2.at[10].military + 'm' : '-')).join(' ')}` +
          ` | bronze ${med(ai.map((a) => a.techs.bronze))} | cidade-Estado ${med(ai.map((a) => a.techs.citystate))}`);
      }
    } else {
      const [a, b] = gname.split('×');
      const dur = ` | duração ${med(rs.map((r) => r.minutes * 60))}`;
      if (a === b) {
        const w1 = rs.filter((r) => r.winner === 1).length, w2 = rs.filter((r) => r.winner === 2).length;
        lines.push(`\n## ${a} × ${b}: lado 1 vence ${w1}/${rs.length}, lado 2 vence ${w2}/${rs.length}${dur}`);
      } else {
        const winsA = rs.filter((r) => r.winnerLevel === a).length, winsB = rs.filter((r) => r.winnerLevel === b).length;
        lines.push(`\n## ${a} × ${b}: ${a} vence ${winsA}/${rs.length}, ${b} vence ${winsB}/${rs.length}, sem vencedor ${rs.length - winsA - winsB}${dur}`);
      }
      for (const r of rs) lines.push(`  ${r.scenario} ${r.seed} [${r.levels.join(' vs ')}] → ${r.winnerLevel || '—'} (${r.victoryType || '-'}) ${r.minutes} min`);
    }
  }
  return lines.join('\n');
}

// IA contra quem mura todas as travessias aos `wallAt` segundos. profiles: 'idle' (só as muralhas,
// sem ninguém atrás) ou 'turtle' (economia e defesa da IA normal, sem atacar).
export async function runWalled({ levels = ['easy', 'normal', 'hard'], profiles = ['idle', 'turtle'], seeds = SEEDS, wallAt = 480, maxMin = 40, noYield = true, out = [] } = {}) {
  window.__walled = out;
  for (const profile of profiles) for (const lv of levels) for (const [scenario, seed] of seeds) {
    const r = await match({ scenario, seed, levels: [profile, lv], maxMin, wallAt });
    r.profile = profile;
    out.push(r);
    if (!noYield) await new Promise((res) => setTimeout(res, 0));
  }
  return out;
}

export function reportWalled(rs) {
  const m = (t) => (t === undefined || t === null ? '-' : (t / 60).toFixed(1));
  const lines = ['perfil nível mapa semente | vence (como) min | 1ª onda chega | brecha 1º engenho | escadas torres encostados subiram brechas | Sapa Oficina* Torres'];
  for (const r of rs) {
    const a = r.p2, s = a.siege;
    lines.push(`${r.profile} ${r.levels[1]} ${r.scenario === 'lagash_umma' ? 'LU' : 'free'} ${r.seed} | ${r.winnerLevel || '—'} (${r.victoryType || '-'}) ${r.minutes} | ${m(a.waves[0])} ${m(a.arrive)} | ${m(a.firstBreach)} ${m(a.firstScale)} | ${s.ladders} ${s.towers} ${s.scaled} ${s.climbers} ${s.breaches} | ${m(a.techs.sapping)} ${m(a.techs.citystate)} ${m(a.techs.towers)}`);
  }
  return lines.join('\n');
}

// Capítulo 2: partidas das três missões, por nível e semente, com o resumo do que importa ali
// (quem venceu, como, em quanto tempo, cidades de cada lado e o que a IA fez com elas).
export async function runAkkad({ levels = [['normal', 'normal']], seeds = [2300, 7, 99, 31337, 4242], scenarios = ['ak_sargon', 'ak_revolt', 'ak_curse'], maxMin = 40, noYield = true } = {}) {
  const out = [];
  for (const scenario of scenarios) for (const lv of levels) for (const seed of seeds) {
    const g = await newGame({ scenario, seed });
    const pl = g.s.players;
    lv.forEach((level, i) => { const p = pl[i + 1]; if (level === 'idle') p.controller = 'none'; else { p.controller = 'ai'; p.aiLevel = level; } });
    let firstCity = null, firstFood0 = 0;
    while (!g.s.winner && g.s.tick < maxMin * 600) {
      step(g); g.events.length = 0;
      if (g.s.tick % 50 === 0) {
        const cts = (pl[1].stats.citiesTaken || 0) + (pl[2].stats.citiesTaken || 0);
        if (firstCity === null && cts > 0) firstCity = g.s.tick / 600;
        if (pl[1].resources.food <= 0) firstFood0++;
      }
    }
    const cities = [...g.s.entities.values()].filter((e) => e.city).map((e) => e.owner === 1 ? 'a' : e.owner === 2 ? 'b' : '-').join('');
    const rec = { scenario, seed, levels: lv.join('×'), winner: g.s.winner, victoryType: g.s.victoryType, minutes: +(g.s.tick / 600).toFixed(1), cities, firstCity: firstCity === null ? null : +firstCity.toFixed(1), hungerSamples: firstFood0,
      p1: { taken: pl[1].stats.citiesTaken || 0, lost: pl[1].stats.citiesLost || 0, revolts: pl[1].stats.revolts || 0, razed: pl[1].stats.razed || 0, tribute: Math.floor(pl[1].stats.cityTribute || 0) },
      p2: { taken: pl[2].stats.citiesTaken || 0, lost: pl[2].stats.citiesLost || 0, revolts: pl[2].stats.revolts || 0, razed: pl[2].stats.razed || 0, tribute: Math.floor(pl[2].stats.cityTribute || 0) },
      extra: [1, 2].map((pid) => ({ bow: !!pl[pid].techs.compositeBow, gur: !!pl[pid].techs.gurAgade, kin: !!pl[pid].techs.royalKin, copper: Math.floor((pl[pid].stats.imported && pl[pid].stats.imported.copper) || 0), archers: [...g.s.entities.values()].filter((e) => e.kind === 'unit' && e.owner === pid && e.type === 'archer').length, govs: pl[pid].stats.governors || 0, posts: Object.values(pl[pid].posts || {}).filter((x) => x.person).length })) };
    out.push(rec);
    if (typeof window !== 'undefined') window.__ak = out;
    if (!noYield) await new Promise((res) => setTimeout(res, 0));
  }
  return out;
}

// Capítulo 3: as três missões entre IAs ou contra o jogador parado, com o uso de cada sistema novo.
export async function runMali({ levels = [['normal', 'normal']], seeds = [1235, 7, 99, 31337, 4242], scenarios = ['ml_kirina', 'ml_gold', 'ml_gates'], maxMin = 40, noYield = true } = {}) {
  const out = [];
  for (const scenario of scenarios) for (const lv of levels) for (const seed of seeds) {
    const g = await newGame({ scenario, seed });
    const pl = g.s.players;
    lv.forEach((level, i) => { const p = pl[i + 1]; if (level === 'idle') p.controller = 'none'; else { p.controller = 'ai'; p.aiLevel = level; } });
    const horses = [0, 0, 0];
    while (!g.s.winner && g.s.tick < maxMin * 600) {
      step(g); g.events.length = 0;
      if (g.s.tick % 50 === 0) for (const e of g.s.entities.values()) if (e.kind === 'unit' && e.type === 'horseman' && pl[e.owner] && !pl[e.owner].neutral) horses[e.owner] = Math.max(horses[e.owner], [...g.s.entities.values()].filter((u) => u.type === 'horseman' && u.owner === e.owner).length);
    }
    const cities = [...g.s.entities.values()].filter((e) => e.city).map((e) => (e.owner === 1 ? 'a' : e.owner === 2 ? 'b' : '-')).join('');
    const st = (pid) => { const p = pl[pid].stats; return { taken: p.citiesTaken || 0, pacts: p.pacts || 0, revolts: p.revolts || 0, tolls: p.tolls || 0, gold: Math.floor((p.tollGoods || {}).gold || 0), salt: Math.floor((p.tollGoods || {}).salt || 0), hajj: !!pl[pid].techs.hajj, mosque: [...g.s.entities.values()].some((e) => e.type === 'mosque' && e.owner === pid), horses: horses[pid], res: Math.floor(pl[pid].resources.gold || 0) + '/' + Math.floor(pl[pid].resources.salt || 0), def: !!pl[pid].defeated, seized: p.seized || 0 }; };
    out.push({ scenario, seed, levels: lv.join('×'), winner: g.s.winner, victoryType: g.s.victoryType, minutes: +(g.s.tick / 600).toFixed(1), cities, p1: st(1), p2: st(2) });
    if (typeof window !== 'undefined') window.__ml = out;
    if (!noYield) await new Promise((res) => setTimeout(res, 0));
  }
  return out;
}

// Capítulo 4: as três missões do Índico, com o que importa na frota.
export async function runIndico({ levels = [['normal', 'normal']], seeds = [1405, 7, 99, 31337, 4242], scenarios = ['in_malacca', 'in_calicut', 'in_diu'], maxMin = 40, noYield = true } = {}) {
  const out = [];
  for (const scenario of scenarios) for (const lv of levels) for (const seed of seeds) {
    const g = await newGame({ scenario, seed });
    const pl = g.s.players;
    lv.forEach((level, i) => { const p = pl[i + 1]; if (level === 'idle') p.controller = 'none'; else { p.controller = 'ai'; p.aiLevel = level; } });
    const maxShips = [0, 0, 0], lost = [0, 0, 0], naus = [0, 0, 0];
    while (!g.s.winner && g.s.tick < maxMin * 600) {
      step(g);
      for (const ev of g.events) if (ev.type === 'death' && ev.kind === 'unit' && g.data.units[ev.entityType].class === 'ship' && ev.owner <= 2) lost[ev.owner]++;
      g.events.length = 0;
      if (g.s.tick % 50 === 0) {
        const n = [0, 0, 0], m = [0, 0, 0];
        for (const e of g.s.entities.values()) if (e.ship && e.owner <= 2) { n[e.owner]++; if (e.type === 'nau') m[e.owner]++; }
        for (const k of [1, 2]) { maxShips[k] = Math.max(maxShips[k], n[k]); naus[k] = Math.max(naus[k], m[k]); }
      }
    }
    const cities = [...g.s.entities.values()].filter((e) => e.city).map((e) => (e.owner === 1 ? 'a' : e.owner === 2 ? 'b' : '-')).join('');
    const st = (pid) => { const p = pl[pid].stats; return { taken: p.citiesTaken || 0, pacts: p.pacts || 0, revolts: p.revolts || 0, gold: Math.floor((p.tollGoods || {}).gold || 0), pepper: Math.floor((p.tollGoods || {}).pepper || 0), cartaz: p.cartaz || 0, landings: p.landings || 0, landed: p.landed || 0, ships: maxShips[pid], naus: naus[pid], lost: lost[pid], t: ['bombards', 'monsoonPilots', 'teak', 'shahbandar', 'cartaz'].filter((k) => pl[pid].techs[k]).map((k) => k[0]).join('') }; };
    out.push({ scenario, seed, levels: lv.join('×'), winner: g.s.winner, victoryType: g.s.victoryType, minutes: +(g.s.tick / 600).toFixed(1), cities, p1: st(1), p2: st(2) });
    if (typeof window !== 'undefined') window.__in = out;
    if (!noYield) await new Promise((res) => setTimeout(res, 0));
  }
  return out;
}

// Capítulo 4, Japão: as três missões do arcabuz, com o uso das armas, do salitre, das cercas e do mar.
export async function runTeppo({ levels = [['normal', 'normal']], seeds = [1543, 7, 99, 31337, 4242], scenarios = ['jp_tanegashima', 'jp_sakai', 'jp_nagashino'], maxMin = 40, noYield = true } = {}) {
  const out = [];
  for (const scenario of scenarios) for (const lv of levels) for (const seed of seeds) {
    const g = await newGame({ scenario, seed });
    const pl = g.s.players;
    lv.forEach((level, i) => { const p = pl[i + 1]; if (level === 'idle') p.controller = 'none'; else { p.controller = 'ai'; p.aiLevel = level; } });
    const guns = [0, 0, 0], walls = [0, 0, 0], houses = [0, 0, 0], horses = [0, 0, 0];
    while (!g.s.winner && g.s.tick < maxMin * 600) {
      step(g); g.events.length = 0;
      if (g.s.tick % 50 === 0) {
        const n = { guns: [0, 0, 0], walls: [0, 0, 0], houses: [0, 0, 0], horses: [0, 0, 0] };
        for (const e of g.s.entities.values()) {
          if (e.owner !== 1 && e.owner !== 2) continue;
          if (e.type === 'arquebusier') n.guns[e.owner]++;
          else if (e.type === 'horseman') n.horses[e.owner]++;
          else if (e.type === 'wall' && e.complete) n.walls[e.owner]++;
          else if (e.type === 'saltpeterHouse' && e.complete) n.houses[e.owner]++;
        }
        for (const k of [1, 2]) { guns[k] = Math.max(guns[k], n.guns[k]); walls[k] = Math.max(walls[k], n.walls[k]); houses[k] = Math.max(houses[k], n.houses[k]); horses[k] = Math.max(horses[k], n.horses[k]); }
      }
    }
    const cities = [...g.s.entities.values()].filter((e) => e.city).map((e) => (e.owner === 1 ? 'a' : e.owner === 2 ? 'b' : '-')).join('');
    const st = (pid) => { const p = pl[pid], s = p.stats; return { taken: s.citiesTaken || 0, pacts: s.pacts || 0, landings: s.landings || 0, guns: guns[pid], horses: horses[pid], powder: Math.floor(s.powder || 0), houses: houses[pid], walls: walls[pid], salt: Math.floor(p.resources.saltpeter || 0), silver: Math.floor(p.resources.silver || 0), t: ['gunPurchase', 'gunCopy', 'breechScrew', 'hayago', 'lacquerBox'].filter((k) => p.techs[k]).map((k) => k[0]).join('') }; };
    out.push({ scenario, seed, levels: lv.join('×'), winner: g.s.winner, victoryType: g.s.victoryType, minutes: +(g.s.tick / 600).toFixed(1), cities, p1: st(1), p2: st(2) });
    if (typeof window !== 'undefined') window.__jp = out;
    if (!noYield) await new Promise((res) => setTimeout(res, 0));
  }
  return out;
}

export function reportMali(rs) {
  return rs.map((r) => `${r.scenario} ${r.levels} s${r.seed}: ${r.winner ? 'P' + r.winner + ' ' + r.victoryType : 'sem vencedor'} ${r.minutes} min, ${r.cities}, P1 ${JSON.stringify(r.p1)} P2 ${JSON.stringify(r.p2)}`).join('\n');
}

export function reportAkkad(rs) {
  return rs.map((r) => `${r.scenario} ${r.levels} s${r.seed}: ${r.winner ? 'P' + r.winner + ' ' + r.victoryType : 'sem vencedor'} ${r.minutes} min, cidades ${r.cities}, 1ª cidade ${r.firstCity}, P1 ${r.p1.taken}/${r.p1.lost}/${r.p1.revolts} rz${r.p1.razed} t${r.p1.tribute}, P2 ${r.p2.taken}/${r.p2.lost}/${r.p2.revolts} rz${r.p2.razed} t${r.p2.tribute}${r.extra ? " | " + r.extra.map((x) => (x.bow ? "arco " : "") + (x.gur ? "gur " : "") + (x.kin ? "kin " : "") + "cu" + x.copper + " ar" + x.archers + " gov" + x.govs + " post" + x.posts).join(" / ") : ""}`).join('\n');
}

// Capítulo 5 (O vapor e os trilhos): corrida pela carga entre IAs, sem exército. Para cada partida: vencedor,
// tipo, minutos, a carga de cada lado e o que cada IA ergueu (estações, fiações, docas, trilhos, contratos).
export async function runVapor({ levels = [['normal', 'normal']], seeds = [1825, 7, 99, 31337, 4242], scenarios = ['en_stockton', 'en_rainhill', 'en_ancoats'], maxMin = 30, noYield = true } = {}) {
  const out = [];
  for (const scenario of scenarios) for (const lv of levels) for (const seed of seeds) {
    const g = await newGame({ scenario, seed });
    const pl = g.s.players, cg = g.data.scenarios[scenario].cargo;
    lv.forEach((level, i) => { const p = pl[i + 1]; if (level === 'idle') p.controller = 'none'; else { p.controller = 'ai'; p.aiLevel = level; } });
    while (!g.s.winner && g.s.tick < maxMin * 600) { step(g); g.events.length = 0; }
    const count = (pid, type) => { let n = 0; for (const e of g.s.entities.values()) if (e.owner === pid && e.type === type) n++; return n; };
    const st = (pid) => { const s = pl[pid].stats; return { cargo: Math.floor(((cg.kind === 'import' ? s.imported : s.exported) || {})[cg.res] || 0), stations: count(pid, 'station'), mills: count(pid, 'mill'), quays: count(pid, 'quay'), rails: s.rails || 0, pacts: s.pacts || 0, tolls: (s.tollsOut || 0) + '/' + (s.tollsIn || 0), techs: Object.keys(pl[pid].techs).length }; };
    out.push({ scenario, seed, levels: lv.join('×'), winner: g.s.winner, victoryType: g.s.victoryType, minutes: +(g.s.tick / 600).toFixed(1), p1: st(1), p2: st(2) });
    if (typeof window !== 'undefined') window.__en = out;
    if (!noYield) await new Promise((res) => setTimeout(res, 0));
  }
  return out;
}

export function reportVapor(rs) {
  return rs.map((r) => `${r.scenario} ${r.levels} s${r.seed}: ${r.winner ? 'P' + r.winner + ' ' + r.victoryType : 'sem vencedor'} ${r.minutes} min, carga ${r.p1.cargo}/${r.p2.cargo}, P1 ${JSON.stringify(r.p1)} P2 ${JSON.stringify(r.p2)}`).join('\n');
}
