// Terceira fase e técnicas por fase (2026-11-07, rodada 2): Realeza de Kish (Cidade
// hegemônica), Arado com bois, Selos cilíndricos, Medidas do celeiro, Escudos de couro,
// Formação cerrada e o grupo de decretos Reino, com a IA chegando lá.

import { describe, it, assert } from './harness.js';
import { newGame, data, spawn, place, exploreAll } from './helpers.js';
import { createGame } from '../src/core/state.js';
import { updateFog } from '../src/core/systems.js';
import { DIFFICULTY } from '../src/ai/ai.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import {
  techStatus, popCap, gatherMult, tradeMult, getCost, upkeepMult, unitStat, decreeGroupOpen, decreeStatus, activeDecree,
  formationBonus, placementStatus, countBuildings,
} from '../src/core/rules.js';
import { validateData } from '../src/core/data.js';
import { lockTipContent, researchPlace, LockTip } from '../src/ui/lock-tip.js';
import { dataForChapter } from '../src/core/chapters.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';

function findSpot(g, pid, type, pred = null) {
  const m = g.s.map, sz = g.data.buildings[type].size;
  for (let y = 2; y < m.h - sz - 2; y++) {
    for (let x = 2; x < m.w - sz - 2; x++) {
      if (!placementStatus(g, pid, type, x, y).ok) continue;
      if (!pred || pred(x, y)) return { x, y };
    }
  }
  return null;
}

// Jogador 1 com tudo o que a Realeza de Kish exige, menos o que o teste quer provar.
async function ready() {
  const g = await newGame();
  exploreAll(g, 1);
  const p = g.s.players[1];
  p.techs.writing = true; p.techs.irrigation = true; p.techs.citystate = true; p.stage = 2;
  for (const type of ['shrine', 'workshop', 'barracks', 'quay']) { const sp = findSpot(g, 1, type); assert.ok(sp, type); place(g, type, 1, sp.x, sp.y); }
  for (let i = 0; i < 6; i++) { const sp = findSpot(g, 1, 'house'); place(g, 'house', 1, sp.x, sp.y); }
  const home = g.s.map.starts[0];
  for (let i = 0; i < 20; i++) spawn(g, 'worker', 1, home.x + 4 + (i % 5), home.y + 4 + Math.floor(i / 5));
  p.resources = { food: 500, wood: 300, clay: 300, copper: 40 };
  return g;
}

describe('Fases: dados', () => {
  it('62 técnicas com 7 avanços (as fases e, desde a rodada 35, as eras; a 6 desde a rodada 38), 13 decretos em 6 grupos, 4 fichas novas; efeitos inválidos são apontados', async () => {
    const d = await data();
    assert.equal(Object.keys(d.techs).length, 129);   // rodada 50: as 20 da corrida dos chips (capítulo 8); rodada 49: as 13 da corrida espacial (capítulo 7);   // a era 6 (rodada 38); a 7 (rodada 40); a 8 (rodada 41); a da era 9 e as nove dela (rodada 43); a da era 10 e as onze dela (rodada 44)
    assert.equal(Object.values(d.techs).filter((t) => t.advancement).length, 11);   // a pesquisa da era 6 (rodada 38), a da 7 (rodada 40), a da 8 (rodada 41), a da 9 (rodada 43) e a da 10 (rodada 44)
    assert.equal(Object.keys(d.decrees.decrees).length, 13);
    assert.equal(Object.keys(d.decrees.groups).length, 6);
    for (const h of ['h.hegemony', 'h.plow', 'h.seals', 'h.measures']) assert.ok(d.history.entries[h], h);
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const bad = JSON.parse(JSON.stringify(d));
    bad.techs.phalanx.effects[0].allies = 0;
    bad.techs.hegemony.effects[0].value = 4;
    bad.techs.hegemony.effects[1].add = -1;
    const errs = validateData(bad);
    assert.ok(errs.some((e) => e.includes('formação')), 'formação');
    assert.ok(errs.some((e) => e.includes('fase desconhecida')), 'fase');
    assert.ok(errs.some((e) => e.includes('população adicional')), 'população');
  });
});

describe('Fases: Realeza de Kish', () => {
  it('exige Cidade-Estado, população 24, Santuário, Oficina, Quartel, contato e cobre; abre a fase 3 com +10 de população, +5% de coleta e o grupo Reino', async () => {
    const g0 = await newGame();
    const r0 = techStatus(g0, 1, 'hegemony').reasons.map((r) => r.key);
    for (const k of ['why.needTech', 'why.needPop', 'why.needBuilding', 'why.needTrade', 'why.needRes']) assert.ok(r0.includes(k), k);
    const g = await ready();
    const p = g.s.players[1];
    assert.ok(techStatus(g, 1, 'hegemony').ok, JSON.stringify(techStatus(g, 1, 'hegemony').reasons));
    assert.equal(decreeGroupOpen(g, 1, 'realm'), false);
    assert.ok(decreeStatus(g, 1, 'kingsWorks').reasons.some((r) => r.key === 'why.decreeStage'));
    assert.ok(techStatus(g, 1, 'phalanx').reasons.some((r) => r.key === 'why.needTech'), 'formação exige a realeza');
    const cap0 = popCap(g, 1), gm0 = gatherMult(g, 1, 'wood');
    const center = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 1);
    enqueue(g, { type: 'research', player: 1, buildingId: center.id, techId: 'hegemony' });
    runTicks(g, 760);
    assert.ok(p.techs.hegemony, 'pesquisada em 75 s');
    assert.equal(p.stage, 3);
    assert.equal(popCap(g, 1), Math.min(100, cap0 + 10));
    assert.ok(Math.abs(gatherMult(g, 1, 'wood') - (gm0 + 0.05)) < 1e-9);
    assert.equal(decreeGroupOpen(g, 1, 'realm'), true);
    p.resources.clay = 200;
    enqueue(g, { type: 'decree', player: 1, id: 'kingsWorks' });
    runTicks(g, 1);
    assert.equal(activeDecree(g, 1, 'realm'), 'kingsWorks');
    assert.equal(getCost(g, 1, 'building', 'tablethouse').wood, Math.round(80 * 0.85), 'obras do rei: construções 15% mais baratas');
    assert.ok(Math.abs(upkeepMult(g, 1) - 1.1) < 1e-9);
  });

  it('Arado +15% na colheita, Selos +20% nas trocas e decretos 10% mais baratos, Medidas −10% no consumo e +5% de alimento, Escudos +1 de armadura', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    const farm0 = gatherMult(g, 1, 'farm'), trade0 = tradeMult(g, 1), dec0 = getCost(g, 1, 'decree', 'rations').food, food0 = gatherMult(g, 1, 'food'), arm0 = unitStat(g, 1, 'spearman', 'armor');
    p.techs.plow = true;
    assert.ok(Math.abs(gatherMult(g, 1, 'farm') - (farm0 + 0.15)) < 1e-9);
    p.techs.seals = true;
    assert.ok(Math.abs(tradeMult(g, 1) - (trade0 + 0.2)) < 1e-9);
    assert.equal(getCost(g, 1, 'decree', 'rations').food, Math.round(dec0 * 0.9));
    p.techs.measures = true;
    assert.ok(Math.abs(upkeepMult(g, 1) - 0.9) < 1e-9);
    assert.ok(Math.abs(gatherMult(g, 1, 'food') - (food0 + 0.05)) < 1e-9);
    p.techs.shields = true;
    assert.equal(unitStat(g, 1, 'spearman', 'armor'), arm0 + 1);
    assert.ok(techStatus(g, 1, 'plow').reasons.some((r) => r.key === 'why.done'));
    const g2 = await newGame();
    assert.ok(techStatus(g2, 1, 'measures').reasons.some((r) => r.key === 'why.needTech'), 'medidas exigem a Cidade-Estado');
    assert.ok(techStatus(g2, 1, 'plow').reasons.some((r) => r.key === 'why.needTech'), 'arado exige irrigação');
  });

  it('Formação cerrada: três lanceiros juntos atacam com +2; um sozinho, não', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const p = g.s.players[1];
    const sp = findSpot(g, 1, 'house', (x, y) => Math.hypot(x - g.s.map.starts[0].x, y - g.s.map.starts[0].y) > 12);
    const target = place(g, 'house', 2, sp.x, sp.y);
    const a = spawn(g, 'spearman', 1, sp.x - 0.6, sp.y + 1), b = spawn(g, 'spearman', 1, sp.x - 0.6, sp.y + 1.6), c = spawn(g, 'spearman', 1, sp.x - 0.9, sp.y + 0.6);
    assert.equal(formationBonus(g, a), 0, 'sem a técnica, nada');
    p.techs.hegemony = true; p.techs.shields = true; p.techs.phalanx = true;
    assert.equal(formationBonus(g, a), 2, 'com dois companheiros perto, +2');
    const lone = spawn(g, 'spearman', 1, sp.x + 8, sp.y + 8);
    assert.equal(formationBonus(g, lone), 0, 'sozinho, nada');
    const hp0 = target.hp;
    enqueue(g, { type: 'attack', player: 1, unitIds: [a.id], targetId: target.id });
    runTicks(g, 16);
    const dmgFormation = hp0 - target.hp;
    assert.ok(dmgFormation > 0, 'atacou');
    const g2 = await newGame();
    exploreAll(g2, 1);
    const t2 = place(g2, 'house', 2, sp.x, sp.y);
    const a2 = spawn(g2, 'spearman', 1, sp.x - 0.6, sp.y + 1); spawn(g2, 'spearman', 1, sp.x - 0.6, sp.y + 1.6); spawn(g2, 'spearman', 1, sp.x - 0.9, sp.y + 0.6);
    enqueue(g2, { type: 'attack', player: 1, unitIds: [a2.id], targetId: t2.id });
    runTicks(g2, 16);
    const dmgPlain = t2.hp === undefined ? 0 : hp0 - t2.hp;
    assert.ok(dmgFormation > dmgPlain, `com formação ${dmgFormation} > sem ${dmgPlain}`);
  });
});

describe('Fases: a IA chega à terceira fase', () => {
  it('normal × normal: até 40 min um lado chegou à fase 3 ou venceu; salvar e continuar não diverge', async () => {
    const g = await newGame({ aiBoth: true, difficulty: 'normal' });
    runTicks(g, 9000);
    const g2 = deserialize(await data(), serialize(g));
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g), stateHash(g2));
    // Até 40 min, como o teste de partidas completas: com os cargos (rodada 3), a partida de referência
    // passou de 27,6 min pelo templo a 35,9 por tratado, sem templo erguido aos 30 min (caos medido e
    // anotado em docs/ACEITE.md); a matriz de 40 partidas manteve as metas.
    for (let i = 0; i < 24 && !g.s.winner && ![1, 2].some((pid) => g.s.players[pid].stage === 3); i++) runTicks(g, 600);
    const stage3 = [1, 2].some((pid) => g.s.players[pid].stage === 3);
    assert.ok(stage3 || g.s.winner, `ninguém chegou à fase 3 aos ${g.s.tick / 600} min: fases ${g.s.players[1].stage}/${g.s.players[2].stage}, templos ${countBuildings(g, 1, 'monument')}/${countBuildings(g, 2, 'monument')}`);
  });

  // As técnicas por fase da IA, medidas sem o fim da partida atrapalhar: a IA normal joga em paz
  // (sem ondas nem exército; o rival parado; o templo em terraço não dá vitória) e aos 30 min tem
  // arado, selos e escudos. (A partida de referência normal × normal passou a acabar por tratado
  // aos 21,8 min quando os cargos entraram, com as três técnicas por pesquisar.)
  it('a IA normal, em paz e sem exército, pesquisa arado, selos e escudos até 30 min', async () => {
    const d = JSON.parse(JSON.stringify(await data()));
    d.buildings.monument.victoryHold = 1e9;
    const saved = { ...DIFFICULTY.normal };
    Object.assign(DIFFICULTY.normal, { firstAttack: Infinity, armyMax: 0 });
    try {
      const g = createGame(d, 'lagash_umma', { seed: 2450, difficulty: 'normal' });
      g.s.players[1].controller = 'none';
      g.s.players[2].controller = 'ai';
      updateFog(g);
      runTicks(g, 18000);
      assert.equal(g.s.winner, null);
      for (const t of ['plow', 'seals', 'shields']) assert.ok(g.s.players[2].techs[t], `${t} aos 30 min: ${Object.keys(g.s.players[2].techs).join(',')}`);
    } finally {
      Object.assign(DIFFICULTY.normal, saved);
    }
  });
});

describe('Balão do cadeado (ui/lock-tip.js)', () => {
  const t = (k, p) => k + (p ? ':' + Object.values(p).join() : '');

  it('diz o que falta e onde pesquisar a tecnologia; sem saída, muda o título', async () => {
    const g = await newGame(), d = await data();
    const st = techStatus(g, 1, 'citystate');
    const view = lockTipContent(d, t, st.reasons);
    assert.equal(view.title, 'ui.lockTitle');
    assert.equal(view.lines.length, st.reasons.length, 'uma linha por motivo');
    const line = view.lines[st.reasons.findIndex((r) => r.key === 'why.needTech')];
    assert.equal(line.hint, 'ui.lockResearchAt:' + researchPlace(d, d.techs.writing.nameKey));
    assert.ok(view.lines.some((l) => l.text.startsWith('why.needRes')), 'também os recursos');
    assert.ok(view.lines.filter((l) => !l.text.startsWith('why.needTech')).every((l) => l.hint === null), 'o lugar da pesquisa só vale para tecnologia');
    assert.equal(lockTipContent(d, t, [{ key: 'why.excluded', params: { tech: d.techs.writing.nameKey } }]).title, 'ui.lockClosed');
    // Tudo o que uma construção, unidade ou tecnologia pede tem onde ser pesquisado.
    const asked = new Set();
    for (const x of [...Object.values(d.buildings), ...Object.values(d.units)]) for (const r of x.requires || []) asked.add(r);
    for (const x of Object.values(d.techs)) for (const r of (x.requires && x.requires.techs) || []) asked.add(r);
    // Rodada 49: o que só existe num capítulo (desligado na base, ligado no bloco chN) se pesquisa no prédio daquele capítulo.
    const placeOf = (id) => researchPlace(d, d.techs[id].nameKey) || [2, 3, 4, 5, 6, 7, 8].some((ch) => researchPlace(dataForChapter(d, ch), d.techs[id].nameKey));
    for (const id of asked) assert.ok(placeOf(id), 'sem lugar de pesquisa: ' + id);
  });

  it('fica com o botão refeito, acompanha os motivos e fecha quando libera ou o mouse sai', async () => {
    const g = await newGame();
    // A geometria do balão depende de position:fixed na folha usada pelo jogo.
    const css=document.createElement('link');css.rel='stylesheet';css.href='../interface.css';
    await new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=reject;document.head.append(css);});
    const parent = document.createElement('div'), grid = document.createElement('div');
    document.body.append(parent, grid);
    const lock = (id = 'build:x') => { const n = document.createElement('span'); n.className = 'lock'; n.dataset.lock = id; n.textContent = 'L'; grid.replaceChildren(n); return n; };
    const tip = new LockTip(parent, { g, i18n: { t } });
    const cmd = { id: 'build:x', ok: false, reasons: [{ key: 'why.queueFull' }] };
    try {
      assert.ok(tip.el.hidden, 'fechado no começo');
      tip.open({ ...cmd, reasons: [] }, lock());
      assert.ok(tip.el.hidden, 'sem motivo, não abre');
      tip.open(cmd, lock());
      assert.ok(!tip.el.hidden && tip.el.textContent.includes('why.queueFull'));
      const again = lock();
      tip.sync([{ ...cmd, reasons: [{ key: 'why.needHouses' }] }], grid);
      assert.equal(tip.anchor, again, 'o botão refeito vira a nova âncora');
      assert.ok(!tip.el.hidden && tip.el.textContent.includes('why.needHouses'), 'o texto acompanha os motivos');
      const box = tip.el.getBoundingClientRect();
      if (innerWidth > 0) assert.ok(box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, 'dentro da tela');   // aba oculta não tem tela
      const r = again.getBoundingClientRect();
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + 1, clientY: r.top + 1 }));
      assert.ok(!tip.el.hidden, 'mouse ainda no cadeado');
      document.dispatchEvent(new MouseEvent('mousemove', { clientX: r.right + 40, clientY: r.bottom + 40 }));
      assert.ok(tip.el.hidden && tip.id === null, 'mouse saiu: fecha');
      tip.open(cmd, lock());
      tip.sync([{ ...cmd, ok: true }], grid);
      assert.ok(tip.el.hidden, 'liberado: fecha');
      tip.open(cmd, lock());
      tip.sync([], grid);
      assert.ok(tip.el.hidden, 'botão sumiu: fecha');
    } finally { tip.close(); parent.remove(); grid.remove(); css.remove(); }
  });
});

