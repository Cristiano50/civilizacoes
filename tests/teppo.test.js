// Capítulo 4, segunda campanha: O arcabuz de Tanegashima (região "jp"). Nomes da região sem tocar no Índico,
// ilhas sem cidade, o junco que vende as armas, o arcabuz (salitre, chuva, caixa laqueada), a casa do
// salitre, o reforço de Oda, o mercado com valores, as partidas por lado, o salvamento e a IA.

import { describe, it, assert } from './harness.js';
import { newGame, data, buildings, units, spawn } from './helpers.js';
import { step, enqueue } from '../src/core/sim.js';
import { techStatus, unitStatus, exchangeAmount, inChapter, getCost, knownByLegacy, researchTimeMult } from '../src/core/rules.js';
import { recordResult, legacyFor } from '../src/core/progress.js';
import { startCampaign } from '../src/core/campaign.js';
import { cityById, pactCost } from '../src/core/provinces.js';
import { sameLand } from '../src/core/navy.js';
import { center, addEntity, makeBuilding } from '../src/core/state.js';
import { raining, rainBlockUntil, currentSeason } from '../src/core/seasons.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { TERRAIN } from '../src/core/constants.js';

const SCN = ['jp_tanegashima', 'jp_sakai', 'jp_nagashino'];
const G = (scenario, seed = 7, opts = {}) => newGame({ scenario, seed, ...opts });
const ticks = (g, n) => { for (let i = 0; i < n; i++) { step(g); g.events.length = 0; } };
const tile = (g, p) => g.s.map.terrain[Math.floor(p.y) * g.s.map.w + Math.floor(p.x)];
const own = (g, cityId, pid) => { cityById(g, cityId).owner = pid; };
// Um arcabuzeiro de P1 contra um lanceiro de P2, a 4 tiles, no campo aberto perto da base de P1.
const duel = (g) => {
  const c = center(buildings(g, 1, 'center')[0]);
  let at = null;
  for (let r = 6; r < 20 && !at; r++) for (let a = 0; a < 16 && !at; a++) {
    const x = Math.floor(c.x + Math.cos(a * 0.39) * r), y = Math.floor(c.y + Math.sin(a * 0.39) * r);
    let ok = true;
    for (let dx = 0; dx <= 5; dx++) if (g.s.map.terrain[y * g.s.map.w + x + dx] !== TERRAIN.PLAIN || g.s.map.occ[y * g.s.map.w + x + dx]) ok = false;
    if (ok) at = { x, y };
  }
  const gun = spawn(g, 'arquebusier', 1, at.x + 0.5, at.y + 0.5), foe = spawn(g, 'spearman', 2, at.x + 4.5, at.y + 0.5);
  enqueue(g, { type: 'attack', player: 1, unitIds: [gun.id], targetId: foe.id });
  return { gun, foe };
};

describe('Japão: a região dentro do capítulo 4', () => {
  it('os três cenários são do capítulo 4, região jp, e têm prata e salitre', async () => {
    const d = await data();
    for (const id of SCN) {
      const s = d.scenarios[id];
      assert.equal(s.chapter, 4); assert.equal(s.region, 'jp');
      assert.deepEqual(s.extraResources, ['silver', 'saltpeter']);
      assert.equal(d.campaigns.teppo.missions.find((m) => m.scenario === id).scenario, id);
    }
  });

  it('o Japão usa os nomes dele, e o Índico continua com os seus', async () => {
    const jp = await G('jp_sakai'), ind = await G('in_calicut');
    assert.equal(jp.data.buildings.center.nameKey, 'bld.center.jp');
    assert.equal(jp.data.units.prau.nameKey, 'unit.prau.jp');
    assert.equal(jp.data.seasons.phases.some((p) => p.rain), true);
    assert.equal(ind.data.buildings.center.nameKey, 'bld.center.in');
    assert.equal(ind.data.units.prau.nameKey, 'unit.prau');
    assert.ok(!ind.data.seasons.phases.some((p) => p.rain), 'o Índico não tem chuva de mecha');
  });

  it('o que é só de uma região fica fora da outra', async () => {
    const jp = await G('jp_sakai'), ind = await G('in_calicut');
    assert.ok(techStatus(jp, 1, 'bombards').hidden, 'bombardas do Índico somem no Japão');
    assert.ok(!inChapter(jp, jp.data.units.junk), 'o junco de Zheng He fica no Índico');
    assert.ok(techStatus(ind, 1, 'gunCopy').hidden, 'a cópia do arcabuz não existe no Índico');
    assert.ok(!inChapter(ind, ind.data.units.arquebusier));
    assert.ok(!inChapter(ind, ind.data.units.horseman), 'o cavaleiro do Mali não vai ao Índico');
    assert.ok(inChapter(jp, jp.data.units.horseman), 'no Japão há samurais a cavalo');
    assert.ok(techStatus(jp, 1, 'atakebune').hidden, 'antes de 1578, sem atakebune');
  });
});

describe('Japão: mapas', () => {
  it('Tanegashima é ilha comprida, sem canal, e o rio dela sobrevive', async () => {
    const g = await G('jp_tanegashima'), m = g.s.map, st = m.starts[0];
    assert.equal(tile(g, st), TERRAIN.PLAIN);
    assert.ok(sameLand(g, st, center(cityById(g, 'kadokura'))), 'Kadokura fica na mesma ilha');
    assert.ok(!sameLand(g, st, center(cityById(g, 'yakushima'))), 'Yakushima é outra ilha');
    assert.ok(!sameLand(g, st, m.starts[1]), 'os Nejime ficam em Kyūshū');
    let river = 0;
    for (let y = 26; y <= 40; y++) for (let x = 70; x <= 80; x++) if (m.terrain[y * m.w + x] === TERRAIN.WATER || m.terrain[y * m.w + x] === TERRAIN.FORD) river++;
    assert.ok(river > 6, 'o rio da ilha não foi coberto pela terra');
  });

  it('em Nagashino os rios têm vaus, e o castelo fica de pé entre eles', async () => {
    const g = await G('jp_nagashino'), m = g.s.map;
    assert.ok(m.terrain.some((t) => t === TERRAIN.FORD));
    const c = cityById(g, 'nagashino');
    assert.equal(c.owner, 1);
    assert.equal(cityById(g, 'tobigasu').owner, 2, 'o forte de Tobigasu é dos Takeda');
    assert.ok(!g.data.scenarios.jp_nagashino.navy, 'sem mar e sem navios');
  });
});

describe('Japão: o junco e as armas', () => {
  it('sem navio de fora, não se compra; com o junco em Kadokura, quem tem a cidade compra', async () => {
    const g = await G('jp_tanegashima');
    g.s.players[1].resources.silver = 200; g.s.players[1].resources.food = 500;
    assert.ok(techStatus(g, 1, 'gunPurchase').reasons.some((r) => r.key === 'why.needVisit'));
    ticks(g, 420);   // o roteiro traz o junco aos 40 s
    assert.ok(g.s.visit && g.s.visit.city === 'kadokura');
    assert.ok(!techStatus(g, 1, 'gunPurchase').ok, 'Kadokura ainda é independente');
    own(g, 'kadokura', 1);
    assert.ok(techStatus(g, 1, 'gunPurchase').ok);
    const before = units(g, 1, 'arquebusier').length, salt = g.s.players[1].resources.saltpeter;
    const quay = buildings(g, 1, 'quay')[0];
    enqueue(g, { type: 'research', player: 1, buildingId: quay.id, techId: 'gunPurchase' });
    ticks(g, 200);
    assert.ok(g.s.players[1].techs.gunPurchase);
    assert.equal(units(g, 1, 'arquebusier').length, before + 2);
    assert.equal(Math.round(g.s.players[1].resources.saltpeter - salt), 40);
  });

  it('a cópia libera o arcabuzeiro, e a rosca espera outro navio', async () => {
    const g = await G('jp_tanegashima'), p = g.s.players[1];
    p.techs.gunPurchase = true; p.resources.silver = 300; p.resources.food = 900; p.resources.wood = 900;
    assert.ok(!unitStatus(g, 1, 'arquebusier').ok);
    p.techs.gunCopy = true;
    assert.ok(unitStatus(g, 1, 'arquebusier').ok);
    assert.ok(techStatus(g, 1, 'breechScrew').reasons.some((r) => r.key === 'why.needVisit'));
    const full = getCost(g, 1, 'unit', 'arquebusier').silver;
    p.techs.breechScrew = true;
    assert.equal(getCost(g, 1, 'unit', 'arquebusier').silver, Math.round(full * 0.75), 'a rosca barateia em um quarto');
    assert.ok(pactCost(g, 1).silver > 0 && !pactCost(g, 1).gold, 'a aliança custa prata, não ouro');
  });
});

describe('Japão: o arcabuz', () => {
  it('dispara de longe e gasta meio salitre por tiro', async () => {
    const g = await G('jp_sakai'), p = g.s.players[1];
    p.resources.saltpeter = 10;
    const { gun, foe } = duel(g);
    ticks(g, 120);
    assert.ok(gun.hp > 0);
    assert.ok(p.resources.saltpeter < 10, 'gastou salitre');
    assert.equal((10 - p.resources.saltpeter) % 0.5, 0);
    assert.ok(foe.hp < g.data.units.spearman.hp, 'feriu');
  });

  it('sem salitre, luta de perto e avisa', async () => {
    const g = await G('jp_sakai'), p = g.s.players[1];
    p.resources.saltpeter = 0;
    const { gun, foe } = duel(g);
    let aviso = false;
    for (let i = 0; i < 200; i++) { step(g); if (g.events.some((e) => e.key === 'msg.noPowder')) aviso = true; g.events.length = 0; }
    assert.ok(aviso, 'avisou');
    assert.ok(!(g.s.projectiles || []).some((x) => x.attacker.id === gun.id), 'não disparou');
    assert.ok(foe.hp < g.data.units.spearman.hp, 'foi de perto');
    assert.equal(p.resources.saltpeter, 0);
  });

  it('na chuva não dispara; com a caixa laqueada dispara mais devagar', async () => {
    const g = await G('jp_sakai'), p = g.s.players[1];
    ticks(g, 1000);   // 100 s: dentro das chuvas de junho (a fase começa aos 92 s do ano)
    assert.ok(raining(g), 'chove');
    p.resources.saltpeter = 50;
    const a = duel(g);
    ticks(g, 60);
    assert.equal(p.resources.saltpeter, 50, 'a mecha molhada não gasta salitre');
    p.techs.lacquerBox = true;
    a.foe.hp = 1e4;   // o alvo aguenta: o que se olha é a cadência
    a.gun.cd = 0;
    let fired = false;
    for (let i = 0; i < 60 && !fired; i++) { step(g); g.events.length = 0; fired = p.resources.saltpeter < 50; }
    assert.ok(fired, 'com a caixa laqueada, dispara na chuva');
    assert.ok(a.gun.cd > g.data.units.arquebusier.cooldown, 'e recarrega com o dobro do tempo');
  });

  it('a chuva das missões cai na fase tsuyu, e Nagashino começa perto dela', async () => {
    const g = await G('jp_nagashino');
    ticks(g, 1);
    const se = currentSeason(g);
    assert.equal(se.phase.id, 'haru', 'começa na primavera, adiantada 60 s');
    const until = rainBlockUntil(g, 60);
    assert.ok(until !== null && until > 32 && until < 120, 'a chuva vem antes do primeiro minuto e passa antes dos dois');
  });
});

describe('Japão: salitre, reforço, mercado e partidas', () => {
  it('a casa do salitre rende sozinha', async () => {
    const g = await G('jp_sakai'), p = g.s.players[1];
    const salt = p.resources.saltpeter;
    addEntity(g, makeBuilding(g, 'saltpeterHouse', 1, 3, 3, true));
    ticks(g, 100);
    assert.ok(p.resources.saltpeter - salt > 1.0, 'rendeu em 10 s');
  });

  it('o exército de Oda chega a Nagashino aos 150 s, para o lado 1', async () => {
    const g = await G('jp_nagashino');
    const before = units(g, 1, 'arquebusier').length;
    ticks(g, 1510);
    assert.equal(units(g, 1, 'arquebusier').length, before + 10);
  });

  it('cada lado começa com o seu: os Takeda têm cavaleiros e menos salitre', async () => {
    const g = await G('jp_nagashino');
    assert.equal(units(g, 2, 'horseman').length, 4);
    assert.equal(units(g, 1, 'horseman').length, 0);
    assert.equal(g.s.players[1].resources.saltpeter, 200);
    assert.equal(g.s.players[2].resources.saltpeter, 90);
    assert.ok(g.s.players[2].techs.horses && !g.s.players[1].techs.horses);
  });

  it('no Japão o mercado vende salitre caro; no Índico nada muda', async () => {
    const jp = await G('jp_sakai'), ind = await G('in_calicut');
    assert.equal(exchangeAmount(jp, 1, 'food', 'saltpeter'), 15);
    assert.equal(exchangeAmount(jp, 1, 'food', 'wood'), 60);
    assert.equal(exchangeAmount(ind, 1, 'food', 'wood'), 60);
  });

  it('o salvamento guarda a região e a visita', async () => {
    const g = await G('jp_tanegashima');
    ticks(g, 450);
    const b = deserialize(await data(), serialize(g));
    assert.equal(b.data.buildings.center.nameKey, 'bld.center.jp');
    assert.deepEqual(b.s.visit, g.s.visit);
    ticks(g, 100); ticks(b, 100);
    assert.equal(stateHash(b), stateHash(g));
  });
});

describe('Japão: a IA', () => {
  it('a IA de Tanegashima compra as armas quando o junco está em Kadokura', async () => {
    const g = await G('jp_tanegashima', 7, { ai: true });
    g.s.players[1].controller = 'ai'; g.s.players[1].aiLevel = 'normal';
    g.s.players[2].controller = 'none';
    buildings(g, 1, 'center')[0].hp = 1e7;
    let bought = false;
    for (let i = 0; i < 4000 && !bought; i++) { step(g); g.events.length = 0; if (g.s.players[1].techs.gunPurchase) bought = true; }
    assert.ok(bought, 'comprou');
  });

  it('a IA de Oda treina arcabuzeiros quando eles ficam abaixo da parte do exército', async () => {
    const g = await G('jp_sakai', 7, { ai: true });
    g.s.players[1].controller = 'ai'; g.s.players[1].aiLevel = 'normal';
    g.s.players[2].controller = 'none';
    buildings(g, 2, 'center')[0].hp = 1e7;
    const base = new Set(units(g, 1, 'arquebusier').map((u) => u.id));
    let trained = 0;
    for (let i = 1; i <= 6000 && !trained; i++) { step(g); g.events.length = 0; if (i % 50 === 0) trained = units(g, 1, 'arquebusier').filter((u) => !base.has(u.id)).length; }
    assert.ok(trained >= 1, 'treinou arcabuzeiros');
  });

  it('em Nagashino a IA ergue a casa do salitre e espera a chuva com o exército de armas', async () => {
    const g = await G('jp_nagashino', 7, { ai: true });
    g.s.players[1].controller = 'ai'; g.s.players[1].aiLevel = 'normal';
    g.s.players[2].controller = 'none';
    buildings(g, 2, 'center')[0].hp = 1e7;
    let houses = 0, rainWave = false;
    for (let i = 1; i <= 6000; i++) {
      step(g); g.events.length = 0;
      if (i % 50) continue;
      houses = buildings(g, 1, 'saltpeterHouse').length;
      const M = g.s.ai[1];
      if (M && raining(g) && M.wave && M.attacking && M.attackUntil > g.s.tick / 10 + 140) rainWave = true;
    }
    assert.ok(houses >= 1, 'ergueu a casa do salitre');
    assert.ok(!rainWave, 'nenhuma onda saiu debaixo de chuva');
  });
});

describe('Japão: a herança da campanha', () => {
  it('a herança segue o lado: de Tanegashima para Oda e Tokugawa; quem troca de lado começa sem nada', async () => {
    const d = await data(), progress = {};
    recordResult(progress, 'teppo', 'm1', { won: true, victoryType: 'conquest', minutes: 20, perspective: 'tanegashima', objectives: { screw: 'done', gunners: 'done', landing: 'failed' }, techs: ['writing', 'gunPurchase', 'gunCopy', 'breechScrew', 'tools'] });
    const L = legacyFor(d, progress, 'teppo', 'm2', 'oda');
    assert.ok(!L.prev.switched && L.prev.newHouse, 'outra casa, o mesmo lado');
    assert.deepEqual(L.bonuses, { silver: 30, food: 60 });
    assert.deepEqual(L.techs, ['tools'], 'o que a missão 2 já dá no começo sai da lista');
    const S = legacyFor(d, progress, 'teppo', 'm2', 'miyoshi');
    assert.ok(S.prev.switched && !S.techs.length && !Object.keys(S.bonuses).length, 'do outro lado, nada');
    recordResult(progress, 'teppo', 'm2', { won: false, victoryType: null, minutes: 25, perspective: 'miyoshi', objectives: { saltpeter: 'done' }, techs: ['tools', 'hayago'] });
    const T = legacyFor(d, progress, 'teppo', 'm3', 'takeda');
    assert.ok(!T.prev.switched && T.prev.newHouse, 'Miyoshi e Takeda estão do mesmo lado');
    assert.deepEqual(T.bonuses, { saltpeter: 60 });
    assert.deepEqual(T.techs, ['tools', 'hayago']);
    assert.ok(legacyFor(d, progress, 'teppo', 'm3', 'tokugawa').prev.switched);
  });

  it('na partida, o lado 1 recebe o estoque e a técnica herdada sai mais rápida; a IA não herda', async () => {
    const d = await data(), progress = {};
    recordResult(progress, 'teppo', 'm1', { won: true, victoryType: 'conquest', minutes: 20, perspective: 'tanegashima', objectives: { screw: 'done', gunners: 'done' }, techs: ['tools'] });
    const L = legacyFor(d, progress, 'teppo', 'm2', 'oda');
    const g = await G('jp_sakai'), p1 = g.s.players[1];
    const silver = p1.resources.silver, food = p1.resources.food, t0 = researchTimeMult(g, 1, 'tools');
    startCampaign(g, 'teppo', 'm2', { player: 1, legacy: L });
    assert.equal(p1.resources.silver, silver + 30);
    assert.equal(p1.resources.food, food + 60);
    assert.ok(knownByLegacy(g, 1, 'tools') && !knownByLegacy(g, 2, 'tools'));
    assert.ok(Math.abs(researchTimeMult(g, 1, 'tools') - t0 * 0.75) < 1e-9, 'tempo −25%');
  });
});
