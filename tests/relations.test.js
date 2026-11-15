// Diplomacia entre várias cidades (rodada 36; Parte 5 de docs/MULTIJOGADOR.md; core/relations.js): paz, aliança, guerra,
// embaixadas, comércio pela embaixada e traição, com a IA que negocia e a sala do multijogador.
import { describe, it, assert } from './harness.js';
import { data, place, spawn } from './helpers.js';
import { createGame, center, removeEntity } from '../src/core/state.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { relation, embassyOf, manyProposalStatus, predictMany, setRelation, betrayStatus, relationsOption, incomingMany } from '../src/core/relations.js';
import { allied, hostile } from '../src/core/teams.js';
import { homeOf, messengerDelay } from '../src/core/diplomacy.js';
import { routesOf, routeStatus, routeYield, carrierPath, boatOf, pathLength } from '../src/core/trade.js';
import { nearestFreeTile } from '../src/core/pathfinding.js';
import { stateHash, serialize, deserialize } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import '../src/ai/ai.js';

const FREE = { seed: 4, diplomacy: 'free', difficulty: 'normal' };
// Sem IA: só o que o teste manda acontece.
const quiet = (g) => { for (const p of g.s.players) if (p && p.controller === 'ai') p.controller = 'human'; return g; };
const embassies = (g) => [...g.s.entities.values()].filter((e) => e.kind === 'building' && e.type === 'embassy');
const homeTile = (g, pid) => { const h = homeOf(g, pid); return Math.floor(h.y + h.size / 2) * g.s.map.w + Math.floor(h.x + h.size / 2); };
const marketOf = (g, pid) => { const c = center(homeOf(g, pid)), t = nearestFreeTile(g.s.map, Math.floor(c.x) + 6, Math.floor(c.y) + 6, 8); return place(g, 'market', pid, t.x, t.y); };
const soldiersBy = (g, pid, target, n) => {
  const c = center(target), ids = [];
  for (let i = 0; i < n; i++) { const t = nearestFreeTile(g.s.map, Math.floor(c.x) + 3, Math.floor(c.y) + i - 1, 5); ids.push(spawn(g, 'spearman', pid, t.x + 0.5, t.y + 0.5).id); }
  return ids;
};

describe('Diplomacia entre várias cidades (rodada 36)', () => {
  it('os dados e os textos se conferem nos dois idiomas', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
    }
    const M = d.diplomacy.many;
    assert.deepEqual(Object.keys(M.kinds).sort(), ['alliance', 'leave', 'peace', 'war']);
    assert.ok(d.buildings.embassy.embassy && d.buildings.embassy.buildable === false, 'a embaixada não se constrói');
    assert.ok(d.trade.routes.embassy.ally && d.trade.routes.embassy.carrier === 'caravan', 'a rota da embaixada é de caravana');
    for (const h of ['h.manyPacts', 'h.embassy', 'h.envoys', 'h.allyTrade']) assert.ok(d.history.entries[h].sources.length >= 2, h + ' com fontes');
  });

  it('sem a opção, com duas cidades ou numa campanha, tudo é como antes', async () => {
    const d = await data();
    assert.ok(!relationsOption({}, 4) && !relationsOption({ diplomacy: 'free' }, 2) && relationsOption({ diplomacy: 'free' }, 3));
    const fixed = createGame(d, 'free_four', { seed: 4, teams: 'duo' });
    assert.ok(!fixed.s.relations && allied(fixed, 1, 2) && hostile(fixed, 1, 3), 'equipes fixas: as de antes');
    assert.ok(!createGame(d, 'free_four', { seed: 4, diplomacy: 'teams' }).s.relations, 'Equipes fixas no cartão');
    assert.ok(!createGame(d, 'free_procedural', { seed: 4, diplomacy: 'free' }).s.relations, 'duas cidades: a diplomacia de duas');
    assert.ok(!createGame(d, 'lagash_umma', { seed: 4, diplomacy: 'free' }).s.relations, 'campanha');
    const a = createGame(d, 'free_four', { seed: 4 }), b = createGame(d, 'free_four', { seed: 4, diplomacy: 'teams' });
    runTicks(a, 300); runTicks(b, 300);
    assert.equal(stateHash(a), stateHash(b), 'sem a diplomacia livre, a mesma partida');
  });

  it('todos contra todos começam em guerra; as equipes começam aliadas, com as embaixadas no mesmo lugar de cada cidade', async () => {
    const d = await data();
    const ffa = createGame(d, 'free_four', FREE);
    assert.ok(Object.values(ffa.s.relations.pairs).every((p) => p.state === 'war') && embassies(ffa).length === 0);
    for (const [scn, teams, n] of [['free_four', 'duo', 4], ['free_6', 'halves', 12], ['free_6', 'pairs', 6]]) {
      const g = createGame(d, scn, { ...FREE, teams });
      const E = embassies(g);
      assert.equal(E.length, n, scn + '/' + teams + ': uma embaixada por aliada em cada cidade');
      for (const e of E) assert.ok(allied(g, e.owner, e.host) && e.owner !== e.host && e.complete, 'na cidade da aliada');
      const dist = E.map((e) => { const h = center(homeOf(g, e.host)), c = center(e); return Math.hypot(c.x - h.x, c.y - h.y); });
      assert.ok(Math.min(...dist) >= 5, 'longe do centro');
      assert.ok(Math.max(...dist) - Math.min(...dist) < 1.6, scn + '/' + teams + ': a mesma distância do centro em todas: ' + dist.map((x) => x.toFixed(1)).join(' '));
    }
  });

  it('na paz ninguém ataca nem vê pelo outro; na guerra, sim', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_four', FREE));
    setRelation(g, 1, 3, 'peace', 'agreed');
    assert.ok(!allied(g, 1, 3) && !hostile(g, 1, 3) && hostile(g, 1, 4), 'a paz não é aliança nem guerra');
    const target = spawn(g, 'spearman', 3, 60, 60), ids = soldiersBy(g, 1, target, 2);
    enqueue(g, { type: 'attack', player: 1, unitIds: ids, targetId: target.id });
    runTicks(g, 2);
    assert.ok(!g.s.entities.get(ids[0]).order, 'o ataque a quem está em paz é recusado');
    runTicks(g, 60);
    assert.ok(!g.s.players[1].visible[homeTile(g, 3)], 'em paz, não vê a cidade da outra');
    setRelation(g, 1, 3, 'war', 'declared');
    enqueue(g, { type: 'attack', player: 1, unitIds: ids, targetId: target.id });
    runTicks(g, 2);
    assert.equal(g.s.entities.get(ids[0]).order.type, 'attack', 'em guerra, ataca');
  });

  it('a proposta viaja, espera resposta, é aceita, recusada ou caduca; a guerra e o fim da aliança valem na chegada', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_four', FREE)), R = g.s.relations;
    enqueue(g, { type: 'relPropose', player: 1, to: 3, kind: 'alliance' });
    runTicks(g, 1);
    assert.equal(R.proposals.length, 0, 'aliança só depois da paz');
    assert.equal(manyProposalStatus(g, 1, 3, 'alliance').reasons[0].key, 'why.relNeedPeace');
    enqueue(g, { type: 'relPropose', player: 1, to: 3, kind: 'peace' });
    runTicks(g, 1);
    const p = R.proposals[0], delay = messengerDelay(g, 1, 3);
    assert.equal(p.status, 'travelling');
    assert.equal(manyProposalStatus(g, 1, 3, 'peace').reasons[0].key, 'why.dipPending', 'uma proposta por vez');
    runTicks(g, delay * 10 + 10);
    assert.equal(p.status, 'pending', 'chegou e espera');
    assert.equal(incomingMany(g, 3).length, 1);
    enqueue(g, { type: 'relAnswer', player: 3, id: p.id, accept: true });
    runTicks(g, 1);
    assert.equal(relation(g, 1, 3), 'peace', 'aceita');
    enqueue(g, { type: 'relPropose', player: 1, to: 3, kind: 'alliance' });
    runTicks(g, delay * 10 + 20);
    const q = R.proposals.find((x) => x.kind === 'alliance');
    enqueue(g, { type: 'relAnswer', player: 3, id: q.id, accept: false });
    runTicks(g, 1);
    assert.equal(q.status, 'refused');
    assert.equal(manyProposalStatus(g, 1, 3, 'alliance').reasons[0].key, 'why.dipCooldown', 'recusada, espera para repropor');
    runTicks(g, d.diplomacy.many.answerCooldown * 10 + 10);
    enqueue(g, { type: 'relPropose', player: 1, to: 3, kind: 'alliance' });
    runTicks(g, delay * 10 + 20 + d.diplomacy.many.expiry * 10);
    assert.equal(R.proposals.filter((x) => x.kind === 'alliance').pop().status, 'expired', 'sem resposta, caduca');
    enqueue(g, { type: 'relPropose', player: 3, to: 1, kind: 'war' });
    runTicks(g, 1);
    assert.equal(relation(g, 1, 3), 'peace', 'a guerra vale na chegada');
    runTicks(g, delay * 10 + 10);
    assert.equal(relation(g, 1, 3), 'war', 'declarada');
    setRelation(g, 1, 2, 'peace', 'agreed'); setRelation(g, 1, 2, 'alliance', 'agreed');
    assert.ok(embassyOf(g, 1, 2) && embassyOf(g, 2, 1), 'aliadas trocam embaixadas');
    enqueue(g, { type: 'relPropose', player: 2, to: 1, kind: 'leave' });
    runTicks(g, messengerDelay(g, 2, 1) * 10 + 10);
    assert.equal(relation(g, 1, 2), 'peace', 'o fim da aliança deixa em paz');
    assert.ok(!embassyOf(g, 1, 2) && !embassyOf(g, 2, 1), 'e as embaixadas voltam');
    assert.equal((R.distrust[2] || 0), 0, 'sem desconfiança');
  });

  it('a aliada vê pela embaixada e manda caravanas até ela; o cobre cresce com o caminho', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_four', FREE));
    runTicks(g, 20);
    assert.ok(!g.s.players[1].visible[homeTile(g, 3)], 'antes, não vê');
    setRelation(g, 1, 3, 'peace', 'agreed'); setRelation(g, 1, 3, 'alliance', 'agreed');
    runTicks(g, 20);
    assert.ok(g.s.players[1].visible[homeTile(g, 3)] && g.s.players[3].visible[homeTile(g, 1)], 'cada uma vê a cidade da outra');
    assert.ok(!g.s.players[1].visible[homeTile(g, 4)], 'e não a de quem não é aliada');
    const mk = marketOf(g, 1), route = d.trade.routes.embassy;
    assert.ok(routesOf(g, mk).includes('embassy:3') && !routesOf(g, mk).includes('embassy:2'), 'uma rota por embaixada própria em aliada');
    assert.ok(routeStatus(g, 1, mk, 'embassy:3').ok);
    const path = carrierPath(g, mk, 'embassy:3'), want = Math.round(route.get.copper + route.perTile * pathLength(path));
    assert.equal(routeYield(g, mk, 'embassy:3').copper, want, 'o cobre da viagem');
    g.s.players[1].resources.food = 2000;
    const cu = g.s.players[1].resources.copper || 0;
    enqueue(g, { type: 'setRoute', player: 1, buildingId: mk.id, route: 'embassy:3' });
    let seen = false;
    for (let i = 0; i < 6000 && (g.s.players[1].resources.copper || 0) === cu; i += 10) { runTicks(g, 10); const c = boatOf(g, mk); if (c && c.trade.state === 'abroad') seen = seen || Math.hypot(c.x - center(embassyOf(g, 1, 3)).x, c.y - center(embassyOf(g, 1, 3)).y) < 4; }
    assert.ok(seen, 'a caravana para à vista junto da embaixada');
    assert.equal((g.s.players[1].resources.copper || 0) - cu, want, 'e volta com o cobre');
  });

  it('a aliança desfeita fecha a rota, e a caravana em viagem volta com o que levava', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_four', FREE));
    setRelation(g, 1, 3, 'peace', 'agreed'); setRelation(g, 1, 3, 'alliance', 'agreed');
    const mk = marketOf(g, 1);
    g.s.players[1].resources.food = 500;
    enqueue(g, { type: 'setRoute', player: 1, buildingId: mk.id, route: 'embassy:3' });
    runTicks(g, 200);
    const car = boatOf(g, mk);
    assert.ok(car && car.trade.state === 'out', 'a caravana saiu');
    const imported = g.s.players[1].stats.imported.food || 0;
    assert.equal(car.trade.cargo.food, d.trade.routes.embassy.give.food, 'leva o alimento');
    setRelation(g, 1, 3, 'peace', 'left');
    assert.equal(mk.route, null, 'a rota fecha');
    for (let i = 0; i < 3000 && g.s.entities.get(car.id) && car.trade; i += 10) runTicks(g, 10);
    assert.ok(!g.s.entities.get(car.id) || !car.trade, 'a caravana chegou');
    assert.equal((g.s.players[1].stats.imported.food || 0) - imported, d.trade.routes.embassy.give.food, 'o alimento volta');
  });

  it('trair: a guerra na hora, os enviados expulsos, sem visão nem comércio, e a IA desconfia', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_four', { ...FREE, teams: 'duo' }));
    const emb = embassyOf(g, 2, 1);
    assert.ok(emb && embassyOf(g, 1, 2), 'as equipes começam com as embaixadas');
    const mk = marketOf(g, 2);
    g.s.players[2].resources.food = 500;
    enqueue(g, { type: 'setRoute', player: 2, buildingId: mk.id, route: 'embassy:1' });
    const ids = soldiersBy(g, 1, emb, 4);
    enqueue(g, { type: 'attack', player: 1, unitIds: ids, targetId: emb.id });
    runTicks(g, 2);
    assert.ok(!g.s.entities.get(ids[0]).order, 'atacar a aliada é recusado; trair é outro comando');
    assert.equal(betrayStatus(g, 3, emb).reasons[0].key, 'why.relNotYourCity', 'só na própria cidade');
    enqueue(g, { type: 'betray', player: 1, targetId: emb.id, unitIds: ids });
    runTicks(g, 2);
    assert.equal(relation(g, 1, 2), 'war', 'guerra na hora');
    assert.equal(g.s.entities.get(ids[0]).order.type, 'attack', 'os soldados atacam a embaixada');
    assert.ok(!embassyOf(g, 1, 2), 'os enviados de quem traiu são expulsos');
    assert.equal(mk.route, null, 'o comércio acaba');
    runTicks(g, 30);
    assert.ok(!g.s.players[1].visible[homeTile(g, 2)], 'sem visão da cidade traída');
    assert.equal(g.s.players[1].stats.betrayals, 1);
    assert.equal(predictMany(g, 3, { kind: 'peace', from: 1, to: 3 }).reasons[0].key, 'dip.m.r.traitor', 'a IA não confia em quem traiu');
    runTicks(g, d.diplomacy.many.betrayal.distrust * 10);
    assert.notEqual(predictMany(g, 3, { kind: 'peace', from: 1, to: 3 }).reasons[0].key, 'dip.m.r.traitor', 'até passar o prazo');
    for (let i = 0; i < 1200 && embassyOf(g, 2, 1); i += 10) runTicks(g, 10);
    assert.ok(!embassyOf(g, 2, 1), 'a embaixada traída cai');
  });

  it('as aliadas que restam vencem juntas', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_four', FREE));
    setRelation(g, 1, 2, 'peace', 'agreed'); setRelation(g, 1, 2, 'alliance', 'agreed');
    for (const pid of [3, 4]) removeEntity(g, [...g.s.entities.values()].find((e) => e.owner === pid && e.kind === 'building' && e.type === 'center'));
    runTicks(g, 10);
    assert.ok(g.s.players[3].defeated && g.s.players[4].defeated);
    assert.ok(g.s.winner === 1 || g.s.winner === 2, 'vitória das aliadas: ' + g.s.winner);
  });

  it('salvar e carregar mantém pares, propostas, desconfiança e embaixadas', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_four', { ...FREE, teams: 'duo' }));
    enqueue(g, { type: 'relPropose', player: 1, to: 3, kind: 'peace' });
    runTicks(g, 50);
    const h = deserialize(d, serialize(g));
    assert.deepEqual(h.s.relations, g.s.relations);
    assert.equal(stateHash(h), stateHash(g));
    runTicks(g, 700); runTicks(h, 700);
    assert.equal(stateHash(h), stateHash(g), 'e segue igual');
    assert.ok(embassyOf(h, 1, 2) && embassyOf(h, 2, 1));
  });

  it('a IA responde pela regra que o painel mostra e negocia sozinha', async () => {
    const d = await data();
    const g = createGame(d, 'free_four', FREE);
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    const seen = { peace: 0, alliance: 0 };
    let prev = JSON.stringify(g.s.relations.pairs);
    for (let t = 0; t < 15 * 600 && !g.s.winner; t += 100) {
      runTicks(g, 100);
      const now = g.s.relations.pairs, was = JSON.parse(prev);
      for (const k of Object.keys(now)) if (now[k].state !== was[k].state && now[k].state !== 'war') seen[now[k].state]++;
      prev = JSON.stringify(now);
    }
    assert.ok(seen.peace + seen.alliance >= 1, 'em 15 min as IAs fazem paz ou aliança: ' + JSON.stringify(seen));
    const h = quiet(createGame(d, 'free_four', FREE));
    h.s.players[3].controller = 'ai';
    enqueue(h, { type: 'relPropose', player: 1, to: 3, kind: 'peace' });
    runTicks(h, messengerDelay(h, 1, 3) * 10 + 60);
    assert.equal(relation(h, 1, 3), 'peace', 'sem exército, a IA aceita a paz (a resposta provável era aceitar)');
  });

  it('multijogador: duas pessoas e duas IAs fazem a paz e se aliam, e as janelas chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(36), now = () => hub.now(), FRAME = 16;
    const setup = { scenarioId: 'free_four', opts: { ...FREE, seed: 36 }, level: 'normal' };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'PACTO', name: 'Ana', host: true, setup, now });
    const bia = new Session({ transport: hub.connect({ latency: 60, jitter: 30 }), data: d, room: 'PACTO', name: 'Bia', now });
    const all = [host, bia];
    const step = (n) => { for (let i = 0; i < n; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); } };
    step(20); bia.pick(3); step(20);
    host.start();
    let sent = 0, answered = false, allied3 = false;
    for (let k = 0; host.nextTurn < 2400 && k < 200000; k++) {
      step(1);
      const a = host.g, b = bia.g;
      if (!a || !b || !host.started || !bia.started) continue;
      if (sent === 0 && a.s.tick > 20) { enqueue(a, { type: 'relPropose', player: host.pid, to: 3, kind: 'peace' }); sent = 1; }
      if (!answered) { const p = incomingMany(b, 3).find((x) => x.from === host.pid); if (p) { enqueue(b, { type: 'relAnswer', player: 3, id: p.id, accept: true }); answered = true; } }
      if (answered && sent === 1 && relation(a, host.pid, 3) === 'peace') { enqueue(a, { type: 'relPropose', player: host.pid, to: 3, kind: 'alliance' }); sent = 2; }
      if (sent === 2 && !allied3) { const p = incomingMany(b, 3).find((x) => x.from === host.pid && x.kind === 'alliance'); if (p) { enqueue(b, { type: 'relAnswer', player: 3, id: p.id, accept: true }); allied3 = true; } }
    }
    host.setPaused(true);
    step(400);
    assert.equal(relation(host.g, 1, 3), 'alliance', 'a aliança das duas pessoas');
    assert.ok(embassyOf(bia.g, 1, 3) && embassyOf(bia.g, 3, 1), 'com as embaixadas');
    assert.equal(bia.g.s.tick, host.g.s.tick);
    assert.equal(stateHash(bia.g), stateHash(host.g), 'o mesmo estado nas duas janelas');
    assert.equal(host.stats.desyncs, 0, 'nenhuma divergência');
  });
});
