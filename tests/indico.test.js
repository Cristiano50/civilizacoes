// Capítulo 4, O mar das monções: mar navegável, navios, porto que conserta, monção que fecha o mar,
// pimenta, cartaz, frotas do roteiro, IA da frota, desenho e salvamento.

import { describe, it, assert } from './harness.js';
import { newGame, data, buildings, units, spawn, exploreAll } from './helpers.js';
import { step, enqueue } from '../src/core/sim.js';
import { TERRAIN, RESOURCES } from '../src/core/constants.js';
import { nearestFreeTile } from '../src/core/pathfinding.js';
import { findEnemyNear } from '../src/core/systems.js';
import { cityEntities, cityById } from '../src/core/provinces.js';
import { unitStatus, techStatus, vicKey, popUsed } from '../src/core/rules.js';
import { recordResult, legacyFor } from '../src/core/progress.js';
import { routesOf, routeStatus } from '../src/core/trade.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { center } from '../src/core/state.js';
import { dataForChapter } from '../src/core/chapters.js';
import { seaClosed, nearOwnPort, sameLand, isBoardable, embark } from '../src/core/navy.js';
import { paintBuilding } from '../src/render/sprites.js';
import { paintShip, shipKey, shipThumbnail, coastThumbnail } from '../src/render/coast.js';

const SCENARIOS = ['in_malacca', 'in_calicut', 'in_diu'];
const G = (scenario, seed = 7, opts = {}) => newGame({ scenario, seed, ...opts });
const ticks = (g, n) => { for (let i = 0; i < n; i++) { step(g); g.events.length = 0; } };
const shipsOf = (g, pid) => [...g.s.entities.values()].filter((e) => e.ship && e.owner === pid);
const merchants = (g) => [...g.s.entities.values()].filter((e) => e.net);
const under = (g, u) => g.s.map.terrain[Math.floor(u.y) * g.s.map.w + Math.floor(u.x)];
const seaBy = (g, x, y, pid = 1) => { const t = nearestFreeTile(g.s.map, Math.floor(x), Math.floor(y), 26, pid, 'naval'); return { x: t.x + 0.5, y: t.y + 0.5 }; };
const openSea = (g) => {   // longe de todos os portos
  const m = g.s.map;
  for (let y = m.h - 3; y > 2; y--) for (let x = m.w - 3; x > 2; x--) {
    if (m.terrain[y * m.w + x] !== TERRAIN.WATER) continue;
    let far = true;
    for (const e of g.s.entities.values()) if (e.kind === 'building' && Math.hypot(e.x - x, e.y - y) < 14) far = false;
    if (far) return { x: x + 0.5, y: y + 0.5 };
  }
  return null;
};
// Mercador no mar, num trecho em que `owner` não governa nenhuma das pontas.
const merchantAway = (g, owner) => {
  const N = g.s.network;
  return merchants(g).find((u) => {
    if (u.net.wait > 0 || u.abroad) return false;
    const l = N.links[N.flows[u.net.flow].route[u.net.step][0]];
    return l.kind === 'sea' && cityById(g, l.a).owner !== owner && cityById(g, l.b).owner !== owner;
  });
};
const clearAround = (g, x, y, r, pid) => { for (const e of [...g.s.entities.values()]) if (e.kind === 'unit' && e.owner !== pid && !e.net && Math.hypot(e.x - x, e.y - y) <= r) g.s.entities.delete(e.id); };
const toPhase = (g, id, extra = 2) => {
  const def = g.data.seasons;
  let acc = 0;
  for (const p of def.phases) { if (p.id === id) break; acc += p.share; }
  g.s.tick = Math.round((acc * def.yearSeconds + extra) * 10);
  ticks(g, 2);
};

describe('Capítulo 4: mapa, mar e calendário', () => {
  it('as três missões se criam em várias sementes: cidades em terra, navios na água, um estaleiro de cada lado', async () => {
    for (const id of SCENARIOS) for (const seed of [undefined, 7, 31337]) {
      const g = await G(id, seed), m = g.s.map;
      for (const b of cityEntities(g)) { const c = center(b); assert.notEqual(m.terrain[Math.floor(c.y) * m.w + Math.floor(c.x)], TERRAIN.WATER, `${id}/${seed}: ${b.city.id} em terra`); }
      for (const pid of [1, 2]) {
        assert.equal(buildings(g, pid, 'quay').length, 1, `${id}/${seed}: estaleiro de ${pid}`);
        assert.equal(shipsOf(g, pid).length, 2, `${id}/${seed}: dois dhows de ${pid}`);
        assert.ok(routesOf(g, buildings(g, pid, 'quay')[0]).length && routeStatus(g, pid, buildings(g, pid, 'quay')[0], 'coromandel').ok, `${id}/${seed}: o estaleiro de ${pid} chega ao mar aberto`);
        for (const u of shipsOf(g, pid)) assert.equal(under(g, u), TERRAIN.WATER, `${id}/${seed}: navio de ${pid} na água`);
      }
    }
  });

  it('a mesma semente dá o mesmo mapa', async () => {
    const a = await G('in_calicut', 11), b = await G('in_calicut', 11), c = await G('in_calicut', 12);
    assert.equal(a.s.map.terrain.join(''), b.s.map.terrain.join(''));
    assert.notEqual(a.s.map.terrain.join(''), c.s.map.terrain.join(''));
  });

  it('no estreito, os dois reinos ficam na mesma terra e Sumatra só se alcança pelo mar', async () => {
    const g = await G('in_malacca'), [a, b] = g.s.map.starts;
    assert.ok(sameLand(g, a, b), 'Malaca e Sião na península');
    for (const id of ['kedah', 'pahang', 'malaccaPort']) assert.ok(sameLand(g, a, center(cityById(g, id))), `${id} na península`);
    for (const id of ['pasai', 'aru', 'jambi', 'palembang', 'temasek']) assert.ok(!sameLand(g, a, center(cityById(g, id))), `${id} do outro lado`);
  });

  it('as ilhas: Ormuz, Diu e Temasek só por mar; Goa e Cochim também a pé, pelos vaus', async () => {
    const expected = { in_malacca: { temasek: false }, in_calicut: { hormuz: false, cochin: true }, in_diu: { hormuz: false, diu: false, goa: true, cochin: true } };
    for (const [id, cities] of Object.entries(expected)) for (const seed of [7, 31337, 4242]) {
      const g = await G(id, seed), m = g.s.map, home = m.starts[0];
      for (const [city, onFoot] of Object.entries(cities)) {
        const b = cityById(g, city), c = center(b);
        assert.equal(sameLand(g, home, c), onFoot, `${id}/${seed}: ${city} ${onFoot ? 'a pé' : 'só por mar'}`);
        let water = 0, ford = 0;
        for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
          const d = Math.hypot(x - c.x, y - c.y);
          if (d < 4.5 || d > 8.5) continue;
          if (m.terrain[y * m.w + x] === TERRAIN.WATER) water++;
          if (m.terrain[y * m.w + x] === TERRAIN.FORD) ford++;
        }
        assert.ok(water > 40, `${id}/${seed}: canal em volta de ${city} (${water})`);
        assert.equal(ford > 0, onFoot, `${id}/${seed}: vau em ${city} (${ford})`);
        const t = nearestFreeTile(m, Math.floor(c.x), Math.floor(c.y), 26, 1, 'naval');
        assert.ok(t, `${id}/${seed}: água ao lado de ${city}`);
      }
    }
  });

  it('o estaleiro inicial não fica preso num retalho de água, e o mapa sem ilhas não muda', async () => {
    for (const id of SCENARIOS) for (const seed of [7, 31337]) {
      const g = await G(id, seed);
      for (const pid of [1, 2]) assert.ok(routeStatus(g, pid, buildings(g, pid, 'quay')[0], 'coromandel').ok, `${id}/${seed}: estaleiro de ${pid}`);
    }
    const d = await data();
    for (const s of Object.values(d.scenarios)) if (s.chapter !== 4 && s.map && s.map.islands) assert.ok(false, 'só o capítulo 4 tem ilhas');
  });

  it('cada trecho de mar passa só por água, e toda cidade fica ao alcance de um dhow', async () => {
    for (const id of SCENARIOS) {
      const g = await G(id), m = g.s.map;
      for (const l of g.s.network.links) {
        if (l.kind !== 'sea') continue;
        assert.ok(l.path.length >= 8, `${id}: ${l.a}-${l.b} tem caminho de verdade (${l.path.length})`);
        for (const i of l.path) assert.equal(m.terrain[i], TERRAIN.WATER, `${id}: ${l.a}-${l.b} sobre água`);
      }
      for (const b of cityEntities(g)) {
        const c = center(b), t = nearestFreeTile(m, Math.floor(c.x), Math.floor(c.y), 26, 1, 'naval');
        const d = Math.max(0, Math.hypot(t.x + 0.5 - c.x, t.y + 0.5 - c.y) - b.size / 2);
        assert.ok(d <= g.data.units.dhow.range + 2, `${id}: ${b.city.id} a ${d.toFixed(1)} tiles do mar`);
      }
    }
  });

  it('a pimenta é recurso do capítulo 4; o calendário das monções só vale nele', async () => {
    assert.ok(RESOURCES.includes('pepper'));
    const d = await data(), c4 = dataForChapter(d, 4), c3 = dataForChapter(d, 3);
    assert.deepEqual(c4.seasons.phases.map((p) => p.id), ['ne', 'pre', 'sw', 'post']);
    assert.equal(+c4.seasons.phases.reduce((a, p) => a + p.share, 0).toFixed(6), 1);
    assert.ok(c3.seasons.phases.some((p) => p.flood), 'o capítulo 3 segue com a cheia');
    assert.ok(d.seasons.phases.some((p) => p.flood), 'os dados originais não mudam');
    const old = await newGame({ scenario: 'lagash_umma' });
    assert.equal(old.s.players[1].resources.pepper || 0, 0);
    assert.equal(seaClosed(old), false, 'fora do capítulo 4 o mar nunca fecha');
  });

  it('só a monção de sudoeste fecha o mar; os arrozais rendem mais nela', async () => {
    const g = await G('in_calicut');
    for (const [id, closed] of [['ne', false], ['pre', false], ['sw', true], ['post', false]]) {
      toPhase(g, id);
      assert.equal(g.s.season.id, id);
      assert.equal(seaClosed(g), closed, `${id}: mar ${closed ? 'fechado' : 'aberto'}`);
    }
    const ph = Object.fromEntries(g.data.seasons.phases.map((p) => [p.id, p.farmMult]));
    assert.ok(ph.sw > ph.ne && ph.ne > ph.pre);
  });

  it('nomes do capítulo: o Complexo vira Paço do porto e a vitória da cadeia tem texto próprio', async () => {
    const g = await G('in_diu');
    assert.equal(g.data.buildings.center.nameKey, 'bld.center.in');
    assert.equal(g.data.buildings.quay.nameKey, 'bld.quay.in');
    const scn = g.data.scenarios.in_diu;
    assert.equal(vicKey(scn, 'chain', 'goal'), 'vic.chain.in.goal');
    assert.equal(vicKey(g.data.scenarios.ml_gold, 'chain', 'goal'), 'vic.chain.goal');
    assert.equal(vicKey(g.data.scenarios.in_malacca, 'empire', 'goal'), 'vic.empire.in.goal');
  });
});

describe('Capítulo 4: navios', () => {
  it('só andam na água: mandar para a terra deixa o navio na beira', async () => {
    const g = await G('in_calicut'), s = shipsOf(g, 1)[0], c = center(buildings(g, 1, 'center')[0]);
    enqueue(g, { type: 'move', player: 1, unitIds: [s.id], x: c.x, y: c.y });
    for (let i = 0; i < 300; i++) { step(g); g.events.length = 0; assert.equal(under(g, s), TERRAIN.WATER, 'nunca sai da água'); }
  });

  it('treina no Estaleiro e nasce na água; a nau exige Bombardas', async () => {
    const g = await G('in_calicut'), q = buildings(g, 1, 'quay')[0], p = g.s.players[1];
    Object.assign(p.resources, { wood: 900, gold: 200, food: 500 });
    assert.equal(unitStatus(g, 1, 'nau').ok, false, 'sem Bombardas');
    enqueue(g, { type: 'train', player: 1, buildingId: q.id, unitType: 'dhow' });
    ticks(g, 230);
    assert.equal(shipsOf(g, 1).length, 3, 'um dhow a mais');
    for (const u of shipsOf(g, 1)) assert.equal(under(g, u), TERRAIN.WATER);
    p.techs.bombards = true;
    assert.equal(unitStatus(g, 1, 'nau').ok, true, 'com Bombardas');
    assert.equal(techStatus(g, 2, 'cartaz').hidden, undefined, 'Portugal vê o Cartaz');
    assert.equal(techStatus(g, 1, 'cartaz').hidden, true, 'os outros não');
  });

  it('a lança não acha o navio; o arco acha; de bordo, só o que está ao alcance', async () => {
    const g = await G('in_calicut'), pl = g.s.players;
    pl[1].explored.fill(1); pl[2].explored.fill(1);
    const at = seaBy(g, 45, 45);
    clearAround(g, at.x, at.y, 40, 0);
    const ship = spawn(g, 'dhow', 2, at.x, at.y);
    const shore = nearestFreeTile(g.s.map, Math.floor(at.x), Math.floor(at.y), 12, 1);
    const sp = spawn(g, 'spearman', 1, shore.x + 0.5, shore.y + 0.5), ar = spawn(g, 'archer', 1, shore.x + 0.5, shore.y + 0.5);
    for (const p of pl.slice(1)) if (p.visible) p.visible.fill(1);
    assert.notEqual(findEnemyNear(g, sp, 12)?.id, ship.id, 'lança');
    assert.equal(findEnemyNear(g, ar, 12)?.id, ship.id, 'arco');
    const far = spawn(g, 'spearman', 1, shore.x + 0.5, shore.y + 0.5);
    far.x -= 8; far.y -= 8;
    g.s.entities.delete(sp.id); g.s.entities.delete(ar.id);
    assert.ok(!findEnemyNear(g, ship, 30) || findEnemyNear(g, ship, 30).id !== far.id, 'de bordo não atira além do alcance');
  });

  it('um dhow afunda o outro quando está em maioria', async () => {
    const g = await G('in_calicut'), at = seaBy(g, 45, 45);
    for (const p of g.s.players.slice(1)) if (p.visible) p.visible.fill(1);
    const a = [0, 1, 2].map((i) => spawn(g, 'dhow', 1, at.x + i * 0.6, at.y)), b = spawn(g, 'dhow', 2, at.x + 2, at.y + 2);
    enqueue(g, { type: 'attack', player: 1, unitIds: a.map((u) => u.id), targetId: b.id });
    ticks(g, 500);
    assert.ok(!g.s.entities.has(b.id), 'afundou');
  });

  it('o porto conserta; a monção castiga quem fica longe; os pilotos cortam o dano pela metade', async () => {
    const g = await G('in_calicut'), q = buildings(g, 1, 'quay')[0], c = center(q);
    const near = seaBy(g, c.x, c.y), far = openSea(g);
    const a = spawn(g, 'dhow', 1, near.x, near.y), b = spawn(g, 'dhow', 1, far.x, far.y), e = spawn(g, 'dhow', 2, far.x - 18, far.y);
    assert.ok(nearOwnPort(g, a) && !nearOwnPort(g, b));
    a.hp = 50;
    ticks(g, 100);
    assert.ok(a.hp > 50, 'consertou no porto');
    b.hp = e.hp = 140; a.hp = 140;
    toPhase(g, 'sw');
    b.hp = 140; e.hp = 140;
    b.order = e.order = null;
    g.s.players[1].techs.monsoonPilots = true;
    ticks(g, 100);
    assert.equal(a.hp, 140, 'no porto não sofre');
    const lostP = 140 - b.hp, lostE = 140 - e.hp;
    assert.ok(lostE > 0 && Math.abs(lostP - lostE / 2) < 1.5, `com pilotos, metade (${lostP} e ${lostE})`);
  });

  it('navios bastam para tomar uma cidade da costa, e a fazem porto', async () => {
    const g = await G('in_malacca'), b = cityById(g, 'aru'), c = center(b), at = seaBy(g, c.x, c.y);
    for (const p of g.s.players.slice(1)) if (p.visible) p.visible.fill(1);
    const fl = Array.from({ length: 10 }, (_, i) => spawn(g, 'dhow', 1, at.x + (i % 4) * 0.5, at.y + (i >> 2) * 0.5));
    enqueue(g, { type: 'attack', player: 1, unitIds: fl.map((u) => u.id), targetId: b.id });
    for (let i = 0; i < 3000 && b.owner !== 1; i++) { step(g); g.events.length = 0; for (const u of fl) if (g.s.entities.has(u.id) && !u.order) u.order = { type: 'attack', target: b.id }; }
    assert.equal(b.owner, 1, 'a cidade mudou de dono');
    assert.ok(nearOwnPort(g, fl.find((u) => g.s.entities.has(u.id))), 'a cidade tomada conserta navios');
  });
});

describe('Capítulo 4: comércio', () => {
  it('com o mar fechado, nenhum mercador novo sai ao mar e quem está no porto fica', async () => {
    const g = await G('in_calicut');
    ticks(g, 400);
    toPhase(g, 'sw');
    const before = merchants(g).length, inPort = merchants(g).filter((u) => u.net.wait > 0);
    ticks(g, 400);
    assert.ok(merchants(g).length <= before, 'nenhum novo');
    for (const u of inPort) if (g.s.entities.has(u.id)) assert.ok(u.net.wait > 0, 'o mercador espera no porto');
    toPhase(g, 'post');
    ticks(g, 600);
    assert.ok(merchants(g).length > 0, 'a rede volta depois da monção');
  });

  it('pimenta paga pedágio; o navio português com Cartaz cobra licença em vez de roubar', async () => {
    const g = await G('in_calicut');
    ticks(g, 300);
    const m = merchantAway(g, 2);
    assert.ok(m, 'há mercador no mar');
    const p2 = g.s.players[2];
    p2.techs.cartaz = true;
    const gold0 = p2.resources.gold;
    spawn(g, 'dhow', 2, m.x, m.y);
    ticks(g, 40);
    assert.ok(g.s.entities.has(m.id), 'o mercador segue vivo');
    assert.equal(m.net.held, false, 'não foi retido');
    assert.ok(p2.resources.gold > gold0 && p2.stats.cartaz >= 1, 'recebeu a licença');
  });

  it('navio sem Cartaz retém o mercador', async () => {
    const g = await G('in_calicut');
    ticks(g, 300);
    const m = merchantAway(g, 2);
    spawn(g, 'dhow', 2, m.x, m.y);
    ticks(g, 40);
    assert.ok(!g.s.entities.has(m.id) || m.net.held, 'retido ou roubado');
  });

  it('Portugal usa a Carreira; os outros, o Mar Vermelho; o navio de carga não parte na monção', async () => {
    const g = await G('in_calicut'), a = buildings(g, 1, 'quay')[0], b = buildings(g, 2, 'quay')[0];
    assert.ok(routesOf(g, a).includes('redSea') && !routesOf(g, a).includes('carreira'));
    assert.ok(routesOf(g, b).includes('carreira') && !routesOf(g, b).includes('redSea'));
    assert.ok(!routesOf(g, a).includes('magan'), 'rotas de outros capítulos ficam de fora');
    g.s.players[1].resources.pepper = 200;
    assert.equal(routeStatus(g, 1, a, 'redSea').ok, true);
    toPhase(g, 'sw');
    assert.equal(routeStatus(g, 1, a, 'redSea').ok, false, 'mar fechado');
  });
});

describe('Capítulo 4: roteiro', () => {
  it('a frota Ming chega, fica a favor de Malaca e vai embora', async () => {
    const g = await G('in_malacca');
    g.s.tick = 2990; ticks(g, 20);
    const j = units(g, 1, 'junk');
    assert.equal(j.length, g.data.scenarios.in_malacca.script.find((a) => a.id === 'zhengHe').fleet.count);
    for (const u of j) assert.equal(under(g, u), TERRAIN.WATER);
    g.s.tick = j[0].expires + 5; ticks(g, 15);
    assert.equal(units(g, 1, 'junk').length, 0, 'a frota partiu');
  });

  it('as armadas chegam à costa do lado português', async () => {
    const g = await G('in_calicut');
    g.s.tick = 4790; ticks(g, 20);
    const a = units(g, 2, 'nau');
    assert.ok(a.length >= 1);
    for (const u of a) assert.ok(!u.expires, 'a armada fica');
  });

  it('o domínio só conta depois do prazo do capítulo 4', async () => {
    const g = await G('in_calicut'), need = g.data.scenarios.in_calicut.empire.need;
    const list = cityEntities(g);
    for (const b of list.slice(0, need)) b.owner = 1;
    ticks(g, 200);
    assert.ok(!g.s.players[1].empireHold, 'antes do prazo não conta');
    g.s.tick = 8405; ticks(g, 30);
    assert.ok(g.s.players[1].empireHold > 0, 'depois conta');
  });
});

describe('Capítulo 4: IA e desenho', () => {
  it('a IA monta frota, pesquisa as técnicas do mar e volta ao porto na monção', async () => {
    const g = await newGame({ scenario: 'in_calicut', seed: 7, ai: true });
    g.s.players[1].controller = 'none';
    g.s.players[2].controller = 'ai'; g.s.players[2].aiLevel = 'hard';
    buildings(g, 1, 'center')[0].hp = 1e7;   // o jogador parado não cai: o que se olha é a frota
    ticks(g, 4800);   // 8 min
    assert.ok(g.s.season, 'há estação');
    assert.ok(shipsOf(g, 2).length >= 4, `treinou navios (${shipsOf(g, 2).length})`);

    const def = g.data.seasons, year = g.s.season.year;
    let acc = 0;
    for (const p of def.phases) { if (p.id === 'sw') break; acc += p.share; }
    const start = Math.round((((year - 1) + acc) * def.yearSeconds + 40) * 10);
    while (g.s.tick < start && !g.s.winner) { step(g); g.events.length = 0; }
    assert.ok(!g.s.winner, 'a partida segue');
    assert.ok(seaClosed(g));
    const out = shipsOf(g, 2).filter((u) => !nearOwnPort(g, u));
    assert.ok(out.length <= shipsOf(g, 2).length * 0.25, `a frota foi ao porto (${out.length} de ${shipsOf(g, 2).length} fora)`);
    const tk = g.s.players[2].techs;
    assert.ok(tk.bombards || tk.monsoonPilots || tk.teak, 'pesquisou técnicas do mar');
  });

  it('navios pintam nas 8 direções; construções de costa e de feitoria pintam todas', async () => {
    const c = document.createElement('canvas'); c.width = c.height = 320;
    const x = c.getContext('2d');
    const seen = new Set();
    for (const kind of ['prau', 'dhow', 'nau', 'junk']) for (let dir = 0; dir < 8; dir++) {
      const o = { kind, dir, color: '#d4b13a', cross: kind === 'nau', cargo: dir % 2 ? 'pepper' : null, held: false, wake: dir % 3 === 0 };
      x.clearRect(0, 0, 320, 320);
      x.save(); x.translate(160, 220); paintShip(x, o); x.restore();
      assert.ok(x.getImageData(0, 0, 320, 320).data.some((v) => v > 0), `${kind}/${dir} desenhou`);
      seen.add(shipKey(o));
    }
    assert.equal(seen.size, 32, 'cada direção tem a sua chave');
    for (const arch of ['coast', 'feitoria']) for (const [type, size] of [['center', 3], ['house', 2], ['granary', 2], ['storehouse', 2], ['farm', 3], ['tablethouse', 2], ['barracks', 3], ['quay', 2], ['market', 2], ['workshop', 2], ['shrine', 2], ['city', 4]]) {
      x.clearRect(0, 0, 320, 320);
      x.save(); x.translate(160, 180);
      paintBuilding(x, { type, size, x: 0, y: 0 }, { arch, complete: true, progress: 1, color: '#2a9d8f', shape: 'circle', stage: 2, faction: 'lagash', dye: { h: 0, s: 0, v: 0 } });
      x.restore();
      assert.ok(x.getImageData(0, 0, 320, 320).data.some((v) => v > 0), `${arch}/${type} desenhou`);
      assert.ok(coastThumbnail(type, arch), `${arch}/${type} tem retrato`);
    }
    assert.ok(shipThumbnail('nau', '#d9d9e8').startsWith('data:image'));
  });

  it('o salvamento leva navios, monção e nomes do capítulo', async () => {
    const g = await G('in_diu');
    ticks(g, 500);
    const save = serialize(g), h = await data();
    const b = deserialize(h, save);
    assert.equal(b.data.buildings.center.nameKey, 'bld.center.in');
    assert.deepEqual(b.data.seasons.phases.map((p) => p.id), ['ne', 'pre', 'sw', 'post']);
    assert.ok(shipsOf(b, 1).every((u) => u.ship));
    ticks(g, 200); ticks(b, 200);
    assert.equal(stateHash(b), stateHash(g));
  });

  it('nenhum texto do capítulo fica sem tradução', async () => {
    const d = await data();
    for (const l of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + l + '.json')).json();
      for (const [id, f] of Object.entries(d.factions)) if (f.chapter === 4 && id !== 'ports') {
        assert.ok(loc['fac.' + id + '.site'], `${l}: local de ${id}`);
      }
      for (const k of ['res.pepper', 'help.navy', 'msg.storm', 'vic.chain.in.goal', 'vic.empire.in.goal', 'why.seaClosed', 'menu.inText', 'camp.in.epilogue.text']) assert.ok(loc[k], `${l}: ${k}`);
    }
  });
});

describe('Capítulo 4: tropas pelo mar', () => {
  const landBy = (g, s, pid = 1) => { const t = nearestFreeTile(g.s.map, Math.floor(s.x), Math.floor(s.y), 14, pid); return { x: t.x + 0.5, y: t.y + 0.5 }; };
  const troopsAt = (g, type, n, at) => Array.from({ length: n }, (_, i) => spawn(g, type, 1, at.x + (i % 3) * 0.3, at.y + (i >> 1) * 0.3));
  const untilClear = (g, ship, max = 2500) => { for (let i = 0; i < max && ship.cargo; i++) { step(g); g.events.length = 0; } };

  it('soldados sobem no navio, somem do mapa e descem em outra praia, avançando até o ponto', async () => {
    const g = await G('in_calicut'), ship = shipsOf(g, 1)[0], a = troopsAt(g, 'spearman', 3, landBy(g, ship));
    enqueue(g, { type: 'board', player: 1, unitIds: a.map((u) => u.id), shipId: ship.id });
    ticks(g, 120);
    assert.equal(ship.cargo.length, 3, 'três a bordo');
    for (const u of a) { assert.equal(u.aboard, ship.id); assert.ok(u.abroad, 'fora do desenho e da visão'); }
    const c = center(cityById(g, 'cranganore'));
    enqueue(g, { type: 'land', player: 1, unitIds: [ship.id], x: c.x, y: c.y });
    untilClear(g, ship);
    assert.ok(!ship.cargo, 'todos desceram');
    for (const u of a) {
      assert.ok(!u.aboard && !u.abroad, 'de volta ao mapa');
      assert.notEqual(under(g, u), TERRAIN.WATER, 'em terra');
      assert.ok(!u.order || ['attackMove', 'attack'].includes(u.order.type), 'avança até o ponto');
    }
    const st = g.s.players[1].stats;
    assert.equal(st.landings, 1); assert.equal(st.landed, 3);
  });

  it('o navio leva só o que cabe, e só gente a pé embarca', async () => {
    const g = await G('in_calicut'), at = shipsOf(g, 1)[0];
    assert.deepEqual(['prau', 'dhow', 'nau'].map((t) => g.data.units[t].seats), [2, 4, 8]);
    assert.equal(g.data.units.junk.seats || 0, 0, 'o junco é só do roteiro');
    const prau = spawn(g, 'prau', 1, at.x + 0.5, at.y), a = troopsAt(g, 'spearman', 3, landBy(g, prau));
    enqueue(g, { type: 'board', player: 1, unitIds: a.map((u) => u.id), shipId: prau.id });
    ticks(g, 120);
    assert.equal(prau.cargo.length, 2, 'dois lugares');
    assert.equal(a.filter((u) => u.aboard).length, 2);
    const fora = a.find((u) => !u.aboard);
    assert.ok(!fora.order, 'o terceiro desiste');
    const ladder = spawn(g, 'ladder', 1, fora.x, fora.y), worker = spawn(g, 'worker', 1, fora.x, fora.y), archer = spawn(g, 'archer', 1, fora.x, fora.y);
    assert.equal(isBoardable(g, ladder), false, 'escada não embarca');
    assert.equal(isBoardable(g, worker), true, 'trabalhador embarca');
    assert.equal(isBoardable(g, archer), true, 'arqueiro embarca');
    assert.equal(isBoardable(g, prau), false, 'navio não embarca');
  });

  it('a bordo: não é alvo, não recebe ordem, conta na população e não atrapalha ninguém', async () => {
    const g = await G('in_calicut'), ship = shipsOf(g, 1)[0], at = landBy(g, ship);
    const [u] = troopsAt(g, 'spearman', 1, at), pop = popUsed(g, 1);
    embark(g, u, ship);
    assert.equal(popUsed(g, 1), pop, 'segue na população');
    clearAround(g, at.x, at.y, 30, 1);
    for (const p of g.s.players.slice(1)) if (p.visible) p.visible.fill(1);
    const foe = spawn(g, 'spearman', 2, at.x, at.y);
    assert.notEqual(findEnemyNear(g, foe, 8)?.id, u.id, 'o inimigo não acha quem está a bordo');
    enqueue(g, { type: 'move', player: 1, unitIds: [u.id], x: at.x + 3, y: at.y });
    ticks(g, 5);
    assert.ok(!u.order, 'sem ordem a bordo');
    assert.ok(g.s.entities.has(u.id), 'continua na partida');
  });

  it('quem está a bordo afunda com o navio, com aviso e na conta das perdas', async () => {
    const g = await G('in_calicut'), far = openSea(g), ship = spawn(g, 'dhow', 1, far.x, far.y), at = landBy(g, shipsOf(g, 1)[0]);
    const a = troopsAt(g, 'spearman', 3, at);
    for (const u of a) embark(g, u, ship);
    const lost0 = g.s.players[1].stats.lost;
    toPhase(g, 'sw');
    ship.hp = 1;
    let aviso = false;
    for (let i = 0; i < 40; i++) { step(g); if (g.events.some((e) => e.key === 'msg.shipLostCargo')) aviso = true; g.events.length = 0; }
    assert.ok(!g.s.entities.has(ship.id), 'o navio afundou');
    for (const u of a) assert.ok(!g.s.entities.has(u.id), 'levou quem estava a bordo');
    assert.ok(aviso, 'avisou');
    assert.equal(g.s.players[1].stats.lost, lost0 + 4, 'navio e três soldados');
  });

  it('atravessa o estreito: Malaca desembarca em Sumatra, onde não se chega a pé', async () => {
    const g = await G('in_malacca'), ship = shipsOf(g, 1)[0], a = troopsAt(g, 'spearman', 3, landBy(g, ship));
    enqueue(g, { type: 'board', player: 1, unitIds: a.map((u) => u.id), shipId: ship.id });
    ticks(g, 150);
    assert.equal(ship.cargo.length, 3);
    const aru = cityById(g, 'aru'), c = center(aru);
    assert.ok(!sameLand(g, a[0], c) || a[0].aboard, 'antes, o outro lado');
    enqueue(g, { type: 'land', player: 1, unitIds: [ship.id], x: c.x, y: c.y });
    untilClear(g, ship, 3000);
    assert.ok(!ship.cargo);
    for (const u of a) assert.ok(sameLand(g, u, c), 'em Sumatra');
    assert.ok(g.data.campaigns.indico.missions[0].objectives.some((o) => o.type === 'landings'), 'há objetivo de desembarque');
  });

  it('sem terra por perto o navio não desce ninguém e avisa', async () => {
    const g = await G('in_calicut'), far = openSea(g), ship = spawn(g, 'dhow', 1, far.x, far.y), [u] = troopsAt(g, 'spearman', 1, landBy(g, shipsOf(g, 1)[0]));
    embark(g, u, ship);
    enqueue(g, { type: 'land', player: 1, unitIds: [ship.id], x: far.x, y: far.y });
    let aviso = false;
    for (let i = 0; i < 40; i++) { step(g); if (g.events.some((e) => e.key === 'msg.noLanding')) aviso = true; g.events.length = 0; }
    assert.ok(aviso, 'avisou');
    assert.equal(ship.cargo.length, 1, 'segue a bordo');
    assert.ok(!ship.order, 'a ordem acabou');
  });

  it('a IA leva tropas para a outra margem, e quem desce segue para a cidade', async () => {
    const g = await newGame({ scenario: 'in_malacca', seed: 7, ai: true });
    g.s.players[1].controller = 'none';
    g.s.players[2].controller = 'ai'; g.s.players[2].aiLevel = 'hard';
    buildings(g, 1, 'center')[0].hp = 1e7;   // o jogador parado não cai: o que se olha é a frota
    let foi = false;
    for (let i = 0; i < 9000 && !g.s.winner && !foi; i++) {
      step(g); g.events.length = 0;
      if ((g.s.players[2].stats.landed || 0) >= 2) foi = true;
    }
    assert.ok(foi, 'desembarcou');
    assert.ok(g.s.players[2].stats.landings >= 1);
  });

  // O difícil contra o jogador parado, com `extra` lanceiros a mais junto da sede de Sião, na mesma terra de Malaca.
  const hardVsCrowd = async (extra) => {
    const g = await newGame({ scenario: 'in_malacca', seed: 7, ai: true });
    g.s.players[1].controller = 'ai'; g.s.players[1].aiLevel = 'hard';
    g.s.players[2].controller = 'none';
    const c = center(buildings(g, 2, 'center')[0]), t = nearestFreeTile(g.s.map, Math.floor(c.x) + 3, Math.floor(c.y) + 3, 14, 2);
    for (let i = 0; i < extra; i++) spawn(g, 'spearman', 2, t.x + 0.2 + (i % 4) * 0.2, t.y + 0.2 + Math.floor(i / 4) * 0.15);
    return g;
  };

  it('o difícil só embarca deixando em casa quem segure os rivais da mesma terra', async () => {
    const embarks = async (extra) => {
      const g = await hardVsCrowd(extra);
      for (let i = 0; i < 4200; i++) {
        step(g); g.events.length = 0;
        if (g.s.ai[1]) g.s.ai[1].nextAttack = 1e9;   // sem ondas: o que se olha é o embarque
        if (i % 10 === 0 && units(g, 1).some((u) => u.aboard)) return true;
      }
      return false;
    };
    assert.ok(await embarks(0), 'com o rival fraco, embarca');
    assert.ok(!(await embarks(20)), 'com 26 rivais do mesmo lado, ninguém embarca');
  });

  it('o difícil não manda onda para junto da sede de um rival mais forte', async () => {
    const attacks = async (extra) => {
      const g = await hardVsCrowd(extra), c = center(buildings(g, 2, 'center')[0]);
      for (let i = 0; i < 3000; i++) {
        step(g); g.events.length = 0;
        if (i % 10 === 0 && units(g, 1).some((u) => u.type !== 'worker' && !u.ship && !u.aboard && Math.hypot(u.x - c.x, u.y - c.y) <= 16)) return true;
      }
      return false;
    };
    assert.ok(await attacks(0), 'contra o rival fraco, a onda sai');
    assert.ok(!(await attacks(20)), 'contra 26 soldados junto da sede, espera');
  });

  it('o salvamento leva quem está a bordo', async () => {
    const g = await G('in_calicut'), ship = shipsOf(g, 1)[0], a = troopsAt(g, 'spearman', 2, landBy(g, ship));
    enqueue(g, { type: 'board', player: 1, unitIds: a.map((u) => u.id), shipId: ship.id });
    ticks(g, 120);
    assert.equal(ship.cargo.length, 2);
    const b = deserialize(await data(), serialize(g)), s2 = b.s.entities.get(ship.id);
    assert.deepEqual(s2.cargo, ship.cargo);
    assert.equal(b.s.entities.get(a[0].id).aboard, ship.id);
    ticks(g, 100); ticks(b, 100);
    assert.equal(stateHash(b), stateHash(g));
  });

  it('o navio com gente tem outro desenho', () => {
    const base = { kind: 'dhow', dir: 2, color: '#2a9d8f', wake: false };
    assert.notEqual(shipKey({ ...base, troops: 3 }), shipKey({ ...base, troops: 0 }));
    const c = document.createElement('canvas'); c.width = c.height = 200;
    const x = c.getContext('2d');
    x.translate(100, 140);
    for (const kind of ['prau', 'dhow', 'nau']) paintShip(x, { ...base, kind, troops: 4 });
    assert.ok(x.getImageData(0, 0, 200, 200).data.some((v) => v > 0));
  });
});

describe('Índico: a herança da campanha', () => {
  it('a herança segue o lado: Malaca, Calicute e Guzerate de um lado, Portugal do outro', async () => {
    const d = await data(), progress = {};
    recordResult(progress, 'indico', 'm1', { won: true, victoryType: 'conquest', minutes: 21, perspective: 'malacca', objectives: { palembang: 'done', tolls: 'done', landing: 'done' }, techs: ['writing', 'shahbandar', 'teak', 'horses'] });
    const L = legacyFor(d, progress, 'indico', 'm2', 'calicut');
    assert.ok(!L.prev.switched && L.prev.newHouse, 'outra casa, o mesmo lado');
    assert.deepEqual(L.bonuses, { gold: 60, food: 60 });
    assert.deepEqual(L.techs, ['shahbandar', 'teak'], 'sem o que a missão já dá e sem o que o Índico não tem');
    assert.ok(legacyFor(d, progress, 'indico', 'm2', 'portugal').prev.switched, 'Portugal está do outro lado');
    recordResult(progress, 'indico', 'm2', { won: true, victoryType: 'conquest', minutes: 23, perspective: 'calicut', objectives: { fleet: 'done', bombards: 'done' }, techs: ['bombards', 'cartaz', 'monsoonPilots'] });
    const G2 = legacyFor(d, progress, 'indico', 'm3', 'gujarat');
    assert.ok(!G2.prev.switched && G2.prev.newHouse);
    assert.deepEqual(G2.bonuses, { wood: 60, copper: 20 });
    assert.deepEqual(G2.techs, ['bombards', 'monsoonPilots'], 'o cartaz é só português');
    recordResult(progress, 'indico', 'm2', { won: false, victoryType: null, minutes: 25, perspective: 'portugal', objectives: {}, techs: ['bombards', 'cartaz'] });
    const P = legacyFor(d, progress, 'indico', 'm3', 'portugal');
    assert.ok(!P.prev.switched && !P.prev.newHouse, 'Portugal nas duas missões: a mesma casa');
    assert.deepEqual(P.techs, ['bombards', 'cartaz']);
    assert.ok(legacyFor(d, progress, 'indico', 'm3', 'gujarat').prev.switched);
  });
});
