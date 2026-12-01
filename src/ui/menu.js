import {decorateCampaign,decorateBriefing} from './lobby.js';
import {menuVisual, label} from './visual.js';
import { vicKey } from '../core/rules.js';
import { dataForChapter } from '../core/chapters.js';
import { resolveConduct, conductText } from '../core/conducts.js';
import { allied, teamModes, teamPlan } from '../core/teams.js';
// Telas fora da partida: menu principal, introdução do cenário e encerramento.

import { el, bi, fmtTime } from './dom.js';
import { civDefs, civOfFaction, civsOption, randomCivs, civInEra } from '../core/civs.js';
import { openGlobe } from './globe.js';
import { openMaps, choiceDef, mapName, mapTags, myMaps, DEFAULT_MAP } from './maps.js';
import { mapOptions, mapAvailable, mapSizeFor, randomMap } from '../core/map-library.js';
import { readSaveMeta } from './panels.js';
import { missionState, missionResult, legacyFor, nextMission, nextOpenMission, campaignComplete, chapterLegacyFor } from '../core/progress.js';
import { clearCampaign, loadCampaign } from './profile.js';

export class Menu {
  constructor(app, root) {
    this.app = app;
    this.layer = el('div', { id: 'menu', hidden: true });
    root.append(this.layer);
  }

  get ctx() { return { i18n: this.app.i18n, speech: this.app.speech, settings: this.app.settings }; }
  t(k, p) { return this.app.i18n.t(k, p); }
  isOpen() { return !this.layer.hidden; }
  hide() { this.layer.hidden = true; this.layer.replaceChildren(); }

  show(...content) {
    this.layer.replaceChildren(el('div', { class: 'menu-box' }, ...content));
    this.layer.hidden = false;
    const first = this.layer.querySelector('button, select, input');
    if (first) setTimeout(() => first.focus(), 0);
  }

  main() {
    const a = this.app, d = a.data;
    const diff = el('select', { id: 'difficulty', 'aria-label': this.t('menu.difficulty'), 'aria-describedby': 'diff-desc' },
      ...['easy', 'normal', 'hard'].map((k) => el('option', { value: k, selected: k === 'normal' }, this.t('diff.' + k))));
    const diffText = () => `${this.t('diff.' + diff.value + '.desc')} ${this.t('diff.fair')}`;
    const diffDesc = el('p', { class: 'small', id: 'diff-desc', 'aria-live': 'polite', text: diffText() });
    diff.onchange = () => { diffDesc.textContent = diffText(); };
    const seed = el('input', { id: 'seed', type: 'text', inputmode: 'numeric', placeholder: this.t('menu.seedRandom'), 'aria-label': this.t('menu.seed'), size: '12' });
    // Missões da campanha histórica (cada uma com seu mapa e seus governantes), com o progresso
    // guardado no perfil: a seguinte abre quando a anterior tem resultado; cada uma pode ser
    // conduzida por Lagash ou por Umma (transição de perspectiva); a herança vem do resultado
    // anterior (core/progress.js). Variantes de mapa do modo livre vêm dos dados.
    // (Uma campanha por capítulo: a mesma tela serve às duas.)
    const progress = a.campaign;
    const campaignBlock = (campId) => {
    const missions = d.campaigns[campId].missions;
    const startMission = (m, perspective) => {
      const faction = d.scenarios[m.scenario].players[perspective - 1].faction;
      this.intro(m.scenario, { difficulty: diff.value, perspective, legacy: legacyFor(d, progress, campId, m.id, faction), chapter: chapterLegacyFor(d, progress, campId, m.id) });
    };
    // Capítulo 7 (rodada 49, campaigns[id].followFaction): a mesma potência de uma missão a outra, mesmo quando ela muda
    // de posição no cenário; a sugestão e o Continuar seguem quem o jogador conduziu na missão anterior.
    const follow = !!d.campaigns[campId].followFaction;
    const suggestFor = (m, i) => {
      // Derrota na missão anterior: a transição de perspectiva sugere a outra cidade.
      const prev = i > 0 ? missionResult(progress, campId, missions[i - 1].id) : null;
      const factions = d.scenarios[m.scenario].players.map((p) => p.faction);
      const fell = prev && !prev.won ? factions.indexOf(prev.perspective) : -1;
      const same = follow && prev ? factions.indexOf(prev.perspective) + 1 : 0;
      const suggest = fell >= 0 ? 2 - fell : same && (m.perspectives || [1, 2]).includes(same) ? same : 1;   // caiu com a 1ª → sugere a 2ª, e vice-versa
      return { fell, suggest };
    };
    const missionList = el('ol', { class: 'missions' }, ...missions.map((m, i) => {
      const st = missionState(d, progress, campId, m.id), r = missionResult(progress, campId, m.id);
      const names = d.scenarios[m.scenario].players.map((p) => d.factions[p.faction].nameKey);
      const status = st === 'locked' ? this.t('camp.st.locked') : st === 'available' ? this.t('camp.st.available')
        : this.t(r.won ? 'camp.st.won' : 'camp.st.lost', { v: 'vic.' + r.victoryType + '.short', t: fmtTime(r.minutes * 60), f: 'fac.' + r.perspective });
      const { fell, suggest } = suggestFor(m, i);
      const btns = st === 'locked' ? [] : (m.perspectives || [1, 2]).map((persp) =>
        el('button', { class: 'btn' + (persp === suggest ? ' primary' : ''), 'data-mission': m.id, 'data-perspective': String(persp), onclick: () => startMission(m, persp) },
          persp === 1 ? this.t(st === 'available' ? 'camp.play' : 'camp.replay') + ' — ' + this.t(names[0]) : this.t('camp.asFaction', { f: names[1] })));
      return el('li', { class: 'mission ' + st },
        el('div', { class: 'mission-head' }, el('b', { text: (i + 1) + '. ' + this.t(m.titleKey) }), el('span', { class: 'badge st-' + st, text: status })),
        fell >= 0 ? el('p', { class: 'small', text: this.t(d.campaigns[campId].hintKey || 'camp.transitionHint', { prev: names[fell], f: names[suggest - 1] }) }) : null,
        btns.length ? el('div', { class: 'row' }, ...btns) : null);
    }));
    const open = nextOpenMission(d, progress, campId), complete = campaignComplete(d, progress, campId);
    const resetBtn = el('button', { class: 'btn', id: 'btn-camp-reset', onclick: () => {
      if (!resetBtn.dataset.armed) { resetBtn.dataset.armed = '1'; resetBtn.textContent = this.t('camp.resetConfirm'); return; }
      clearCampaign(); a.campaign = loadCampaign(); this.main();
    } }, this.t('camp.reset'));
    const campRow = el('div', { class: 'row' },
      open ? el('button', { class: 'btn primary', id: 'btn-camp-continue', onclick: () => startMission(open, follow ? suggestFor(open, missions.indexOf(open)).suggest : 1) }, this.t('camp.continue', { m: this.t(open.titleKey) })) : null,
      complete ? el('button', { class: 'btn primary', id: 'btn-epilogue', onclick: () => a.panels.open('epilogue', campId) }, this.t('camp.epilogue')) : null,
      Object.keys(progress.missions || {}).length ? resetBtn : null);
    return { missions, missionList, campRow };
    };
    // Transição entre capítulos (campaigns[id].transition): o que mudou entre um Estado e o outro.
    const transitionSection = (camp) => {
      const tr = camp.transition;
      if (!tr) return null;
      return el('section', { class: 'fact fact-hist chapter-transition', id: 'chapter-transition' },
        el('h3', { text: this.t(tr.titleKey) }),
        el('p', { text: this.t(tr.introKey) }),
        el('table', { class: 'stats' }, el('tbody', {}, ...tr.rows.map((r) => el('tr', {}, el('th', { text: this.t(r.labelKey) }), el('td', { text: this.t(r.fromKey) }), el('td', { text: this.t(r.toKey) }))))),
        el('p', { class: 'small', text: this.t(tr.playKey) }),
        el('div', { class: 'refs' }, ...(tr.refs || []).map((r) => el('button', { class: 'btn link', onclick: () => a.panels.open('history', r) }, '📜 ' + d.history.entries[r]['pt-BR'].title))));
    };
    const showCampaign = (campId = 'first_cities') => {
      const camp = d.campaigns[campId], B = campaignBlock(campId);
      this.show(
        el('button', { class: 'btn', id: 'btn-campaign-back', onclick: () => this.main() }, label(a, '← Voltar ao menu', '← Back to menu')),
        el('h1', { text: this.t(camp.titleKey) }),
        el('p', { class: 'subtitle', text: this.t(camp.textKey || (camp.chapter === 4 ? 'menu.inText' : camp.chapter === 3 ? 'menu.mlText' : camp.chapter === 2 ? 'menu.akText' : 'menu.histText')) }),
        transitionSection(camp),
        el('p', { class: 'small', text: this.t(camp.progressKey || (camp.chapter === 4 ? 'camp.progressNoteCh4' : camp.chapter === 3 ? 'camp.progressNoteCh3' : camp.chapter === 2 ? 'camp.progressNoteCh2' : 'camp.progressNote')) }),
        el('label', { class: 'opt' }, this.t('menu.difficulty') + ' ', diff), diffDesc,
        B.missionList, B.campRow);
      this.layer.querySelector('.menu-box').classList.add('campaign-screen');
      decorateCampaign(this.layer,a,campId);
    };
    const variants = d.scenarios.free_procedural.mapVariants || {};
    const mapSel = el('select', { id: 'map-variant', 'aria-label': this.t('menu.map') },
      ...Object.entries(variants).map(([k, v], i) => el('option', { value: k, selected: i === 0 }, this.t(v.nameKey))));
    // Tamanho do mapa do modo livre (core/map.js, scaledTemplate). O pequeno é o mapa de antes; desde a
    // rodada 26 o menu já vem no médio, porque os mapas estavam pequenos e as partidas medidas não ficaram
    // mais longas por isso (docs/ACEITE.md).
    const sizeSel = el('select', { id: 'map-size', 'aria-label': this.t('menu.mapSize') },
      ...[72, 96, 128, 160, 192, 224, 256].map((n) => el('option', { value: String(n), selected: n === 96 }, this.t('menu.mapSize.' + n))));   // 192 a 256: só o anel (rodada 33)
    // Relevo (rodada 31; ficha "O alto e o passo"): colinas e cristas com passos, o padrão, ou o mapa plano de antes.
    const reliefSel = el('select', { id: 'free-relief', 'aria-label': this.t('menu.freeRelief') },
      el('option', { value: 'tactical', selected: true }, this.t('menu.relief.tactical')), el('option', { value: 'hills' }, this.t('menu.relief.hills')), el('option', { value: 'flat' }, this.t('menu.relief.flat')));
    // Governantes do modo livre (data/rulers.json): sorteio, nenhum ou um nome por cidade; o
    // sorteio é feito aqui, fora da simulação, e o escolhido fica gravado no jogador (p.ruler).
    const freeFactions = d.scenarios.free_procedural.players.map((p) => p.faction);
    const rulersOf = (fac) => Object.entries(d.rulers ? d.rulers.rulers : {}).filter(([, r]) => r.faction === fac);
    const rulerSel = (fac, id) => el('select', { id, 'aria-label': this.t('menu.ruler', { f: 'fac.' + fac }) },
      el('option', { value: 'random', selected: true }, this.t('menu.rulerRandom')),
      el('option', { value: 'none' }, this.t('menu.rulerNone')),
      ...rulersOf(fac).map(([k, r]) => el('option', { value: k }, this.t(r.nameKey) + ' (' + r.period + ')')));
    const rulerSels = freeFactions.map((fac, i) => rulerSel(fac, 'ruler-' + (i + 1)));
    const pickRuler = (sel, fac) => {
      if (sel.value === 'none') return null;
      if (sel.value !== 'random') return sel.value;
      const ids = rulersOf(fac).map(([k]) => k);
      return ids.length ? ids[Math.floor(Math.random() * ids.length)] : null;
    };
    const freeRulers = () => freeFactions.map((fac, i) => pickRuler(rulerSels[i], fac));
    // Governantes na ordem dos jogadores do cenário (rodada 30): na partida de quatro, Uruk e Ur não têm governante.
    const freeRulersFor = (scn) => scn.players.map((p) => { const i = freeFactions.indexOf(p.faction); return i >= 0 ? pickRuler(rulerSels[i], p.faction) : null; });
    // Cidades (rodada 33): na partida livre do capítulo 1, o número de cidades escolhe o cenário: duas (o mapa espelhado),
    // quatro (o de quarto de volta, rodada 30) ou 3 e de 5 a 10 (o anel, core/map-ring.js).
    const isProc1 = (k) => (k === 'free_procedural' || d.scenarios[k].base === 'free_procedural') && !!d.scenarios[k].map && d.scenarios[k].map.kind === 'procedural';
    const procList = Object.keys(d.scenarios).filter(isProc1).sort((x, y) => d.scenarios[x].players.length - d.scenarios[y].players.length);
    const citiesSel = el('select', { id: 'free-cities', 'aria-label': this.t('menu.freeCities') },
      ...procList.map((k) => el('option', { value: k, selected: k === 'free_procedural' }, this.t('menu.cities', { n: d.scenarios[k].players.length }))));
    // Equipes: todos contra todos; com quatro, dois contra dois; no anel, metades, duplas ou trios conforme o número de
    // cidades (core/teams.js, teamModes). As opções mudam com as cidades.
    const teamsSel = el('select', { id: 'free-teams', 'aria-label': this.t('menu.freeTeams') });
    const teamsRow = el('div', {}, el('label', { class: 'opt' }, this.t('menu.freeTeams') + ' ', teamsSel));
    // Diplomacia (rodada 36; core/relations.js): livre, com paz, aliança, embaixadas e traição entre todas as cidades,
    // ou as equipes fixas de antes. Só com três cidades ou mais.
    const dipSel = el('select', { id: 'free-diplomacy', 'aria-label': this.t('menu.freeDiplomacy') },
      el('option', { value: 'free', selected: true }, this.t('menu.diplomacy.free')),
      el('option', { value: 'teams' }, this.t('menu.diplomacy.teams')));
    const dipRow = el('div', {}, el('label', { class: 'opt' }, this.t('menu.freeDiplomacy') + ' ', dipSel), el('p', { class: 'small', id: 'free-dip-note', text: this.t('menu.diplomacyNote') }));
    // Eras (rodada 35; core/eras.js, data/eras.json): a era em que todas as cidades começam e a última a que chegam.
    // Era 1 até a 1 é a partida de antes, sem eras.
    const eraList = ((d.eras && d.eras.eras) || []).map((e) => e.n);
    const eraOpts = (sel) => eraList.map((n) => el('option', { value: String(n), selected: n === sel }, this.t('menu.eraOpt', { n, era: 'era.' + n })));
    const eraSel = el('select', { id: 'free-era', 'aria-label': this.t('menu.era') }, ...eraOpts(1));
    const eraMaxSel = el('select', { id: 'free-era-max', 'aria-label': this.t('menu.eraMax') }, ...eraOpts(eraList[eraList.length - 1]));
    const syncEra = () => { for (const o of eraMaxSel.options) o.disabled = Number(o.value) < Number(eraSel.value); if (Number(eraMaxSel.value) < Number(eraSel.value)) eraMaxSel.value = eraSel.value; };
    eraSel.addEventListener('change', syncEra);
    const eraRow = el('div', {}, el('label', { class: 'opt' }, this.t('menu.era') + ' ', eraSel), el('label', { class: 'opt' }, this.t('menu.eraMax') + ' ', eraMaxSel), el('p', { class: 'small', id: 'free-era-note', text: this.t('menu.eraNote') }));
    const fourNote = el('p', { class: 'small', id: 'free-many-note' });
    // Civilização (rodada 37; core/civs.js, ui/globe.js): a sua, escolhida no globo, e a das outras cidades, as da Suméria
    // como antes ou sorteadas pela semente. Com civilizações, ninguém tem governante, e as escolhas dos governantes somem.
    let myCiv = null;
    const civBtn = el('button', { class: 'btn', id: 'free-civ', type: 'button' });
    const othersSel = el('select', { id: 'free-civ-others', 'aria-label': this.t('civ.othersLabel') },
      el('option', { value: 'default', selected: true }, this.t('civ.othersDefault')),
      el('option', { value: 'random' }, this.t('civ.othersRandom')));
    const civNote = el('p', { class: 'small', id: 'free-civ-note' });
    const civRow = el('div', {}, el('div', { class: 'civ-pick-row' }, el('span', { text: this.t('civ.yours') }), civBtn, el('label', { class: 'opt' }, this.t('civ.othersLabel') + ' ', othersSel)), civNote);
    const rulerRow = el('div', {}, ...rulerSels.map((sel, i) => el('label', { class: 'opt' }, this.t('menu.ruler', { f: 'fac.' + freeFactions[i] }) + ' ', sel)));
    const ownCiv = () => { const scn = d.scenarios[current()]; return civOfFaction(d, scn.players[(Number(sideSel.value) || 1) - 1].faction); };
    const civMode = () => (!!myCiv && myCiv !== ownCiv()) || othersSel.value === 'random';
    const syncCiv = () => {
      if (!d.civilizations) { civRow.hidden = true; return; }
      const mine = myCiv || ownCiv();
      civBtn.classList.add('bronze-globe');civBtn.textContent = this.t(civDefs(d)[mine].nameKey) + ' · ' + this.t('civ.button');
      rulerRow.hidden = civMode();
      civNote.textContent = civMode() ? this.t('civ.noRulers') : '';
    };
    civBtn.addEventListener('click', () => openGlobe(a, { current: myCiv || ownCiv(), onPick: (c) => { myCiv = c; syncCiv(); } }));
    othersSel.addEventListener('change', syncCiv);
    // Modo livre dos capítulos 2 a 5 (rodada 28): o mapa procedural do capítulo 1 ou um mapa de campanha sem
    // roteiro (cenários com `base`, data/scenarios.json), e o lado do jogador (perspective). O tipo e o
    // tamanho do mapa, as cidades e os governantes escolhidos valem só no capítulo 1.
    const freeIds = ['free_procedural', ...Object.keys(d.scenarios).filter((k) => d.scenarios[k].base && d.scenarios[k].menuKey && !isProc1(k)).sort((x, y) => d.scenarios[x].chapter - d.scenarios[y].chapter)];
    const chapSel = el('select', { id: 'free-scenario', 'aria-label': this.t('menu.freeChapter') },
      ...freeIds.map((k, i) => el('option', { value: k, selected: i === 0 }, this.t(d.scenarios[k].menuKey))));
    const sideSel = el('select', { id: 'free-side', 'aria-label': this.t('menu.freeSide') });
    // Mapa (rodada 55; ui/maps.js, core/map-library.js): um dos mapas prontos, o sorteio ou um mapa criado pela pessoa. O
    // tipo, o tamanho e o relevo vêm do mapa: os seletores de antes ficam escondidos e acompanham a escolha.
    a.freeMap ||= { ...DEFAULT_MAP };
    const en = a.i18n.primary === 'en';
    const mapNameEl = el('b', { id: 'free-map-name' }), mapTagsEl = el('span', { class: 'map-pick-tags', id: 'free-map-tags' });
    const mapNote = el('p', { class: 'small map-note', id: 'free-map-note', hidden: true });
    const mapBtn = el('button', { class: 'btn', id: 'free-map-choose', type: 'button' }, en ? 'Choose map…' : 'Escolher mapa…');
    const mapRow = el('div', { class: 'map-pick' }, el('span', { class: 'map-pick-label', text: this.t('menu.map') }), el('span', { class: 'map-pick-text' }, mapNameEl, mapTagsEl), mapBtn);
    // O mapa que a partida usa com as cidades escolhidas: o sorteado na largada, o escolhido ou, quando ele não serve a
    // essas cidades (dois rios e o lago são só de duas) ou foi apagado, o mapa de sempre.
    const freeMapDef = (scn) => { const def = choiceDef(a.freeMap, myMaps()); return def && mapAvailable(def, scn) ? def : choiceDef(DEFAULT_MAP); };
    const ch1Only = el('div', { class: 'free-ch1' },
      el('div', {}, el('label', { class: 'opt' }, this.t('menu.freeCities') + ' ', citiesSel)),
      mapRow, mapNote,
      el('div', { class: 'map-legacy', hidden: true }, el('label', { class: 'opt' }, this.t('menu.map') + ' ', mapSel), el('label', { class: 'opt' }, this.t('menu.mapSize') + ' ', sizeSel), el('label', { class: 'opt' }, this.t('menu.freeRelief') + ' ', reliefSel)),
      civRow,
      teamsRow,
      dipRow,
      eraList.length ? eraRow : null,
      rulerRow,
      fourNote);
    const procIds = new Set(procList);
    const current = () => (chapSel.value === 'free_procedural' ? citiesSel.value : chapSel.value);   // o cenário escolhido
    const previewSeed = () => (seed.value.trim() === '' ? (a.previewSeed ?? 1) : Number(seed.value.replace(/\D/g, '')) || 1);
    const syncMap = () => {
      const scn = d.scenarios[current()], random = a.freeMap.kind === 'random';
      const chosen = random ? null : choiceDef(a.freeMap, myMaps()), def = random ? null : freeMapDef(scn);
      if (!random && !chosen) a.freeMap = { ...DEFAULT_MAP };   // o mapa criado foi apagado
      mapNameEl.textContent = mapName(a, random ? null : def);
      mapTagsEl.textContent = random ? (en ? 'Type, size and relief drawn at the start' : 'Tipo, tamanho e relevo sorteados na largada') : mapTags(a, def, scn).join(' · ');
      const swapped = !!chosen && chosen !== def;
      mapNote.hidden = !swapped;
      mapNote.textContent = swapped ? (en ? `${mapName(a, chosen)} is for two cities only: with ${scn.players.length} the match uses ${mapName(a, def)}.` : `${mapName(a, chosen)} é só para duas cidades: com ${scn.players.length}, a partida usa ${mapName(a, def)}.`) : '';
      if (def) { mapSel.value = def.variant; sizeSel.value = String(mapSizeFor(def, scn)); reliefSel.value = def.relief; }
      mapRow.dispatchEvent(new Event('change', { bubbles: true }));   // a prévia do mapa (ui/lobby.js) acompanha
    };
    // As opções do mapa para a prévia (ui/lobby.js): { random: true } no sorteio, que não mostra o mapa.
    a.freeMapOptions = (scenarioId) => {
      const scn = d.scenarios[scenarioId];
      if (!scn || !procIds.has(scenarioId)) return null;
      return a.freeMap.kind === 'random' ? { random: true } : mapOptions(freeMapDef(scn), scn);
    };
    mapBtn.addEventListener('click', () => openMaps(a, { scenarioId: current(), seed: previewSeed(), side: Number(sideSel.value) || 1, current: a.freeMap, opener: mapBtn,
      onPick: (choice) => { a.freeMap = choice; syncMap(); }, onChange: syncMap }));
    const syncFree = (citiesChanged = false) => {
      const scn = d.scenarios[current()], N = scn.players.length, ring = !!scn.map.ring;
      sideSel.replaceChildren(...scn.players.map((p, i) => el('option', { value: String(i + 1) }, this.t('fac.' + p.faction))));
      ch1Only.hidden = chapSel.value !== 'free_procedural';
      // Os tipos de mapa do cenário; os tamanhos: até 160 com duas e quatro cidades, do mínimo do anel até 256 nele.
      const vars = scn.mapVariants || variants;
      for (const o of mapSel.options) o.hidden = o.disabled = !vars[o.value];
      if (!vars[mapSel.value]) mapSel.value = Object.keys(vars)[0];
      const min = N >= 3 ? scn.map.minSize || 0 : 0, max = ring ? 256 : 160;
      for (const o of sizeSel.options) o.hidden = o.disabled = Number(o.value) < min || Number(o.value) > max;
      if (citiesChanged) sizeSel.value = String(ring ? scn.map.size : N === 4 ? min : 96);   // o tamanho recomendado para essas cidades
      else if (Number(sizeSel.value) < min || Number(sizeSel.value) > max) sizeSel.value = String(Math.max(min, Math.min(max, Number(sizeSel.value))));
      const modes = N >= 3 ? teamModes(N) : ['ffa'], prev = teamsSel.value;
      teamsSel.replaceChildren(...modes.map((m) => el('option', { value: m }, this.t('menu.teams.' + m, { n: N / 2 }))));
      teamsSel.value = modes.includes(prev) ? prev : 'ffa';
      teamsRow.hidden = modes.length < 2;
      dipRow.hidden = N < 3;
      fourNote.hidden = N < 3;
      fourNote.textContent = N === 4 ? this.t('menu.freeFourNote') : this.t('menu.freeRingNote');
      syncMap();
      syncCiv();
    };
    chapSel.addEventListener('change', () => syncFree());
    citiesSel.addEventListener('change', () => syncFree(true));
    sideSel.addEventListener('change', syncCiv);
    syncFree();
    // Conduta da IA (rodada 29; data/conducts.json): sorteada pela semente (o padrão) ou escolhida; a equilibrada é a das campanhas.
    const conductSel = el('select', { id: 'free-conduct', 'aria-label': this.t('menu.freeConduct') },
      el('option', { value: 'random', selected: true }, this.t('menu.conduct.random')),
      ...Object.entries((d.conducts && d.conducts.conducts) || {}).map(([id, c]) => el('option', { value: id }, this.t(c.nameKey))));
    const startFree = () => {
      // A semente sorteada sai já aqui (e não ao criar a partida), para a abertura dizer a conduta que ela sorteou.
      const sd = seed.value.trim() === '' ? (a.previewSeed??Math.floor(Math.random() * 1e9)) : Number(seed.value.replace(/\D/g, '')) || 1, perspective = Number(sideSel.value) || 1;
      const conduct = conductSel.value;
      const id = current(), scn = d.scenarios[id];
      // Civilizações (rodada 37): a sua na vaga do lado escolhido; as outras, sorteadas pela semente ou as da Suméria.
      let civs = null;
      if (procIds.has(id) && d.civilizations && civMode()) {
        civs = scn.players.map(() => null);
        civs[perspective - 1] = myCiv;
        if (othersSel.value === 'random') { const rest = scn.players.map((_, i) => i + 1).filter((pid) => pid !== perspective), r = randomCivs(d, sd, rest, [myCiv || ownCiv()]); for (const pid of rest) civs[pid - 1] = r[pid]; }
      }
      // Rodada 55: o mapa escolhido no ambiente de mapas, ou o sorteado pela semente da partida (randomMap).
      const random = a.freeMap.kind === 'random', mapDef = !procIds.has(id) ? null : (random && randomMap(sd, scn)) || freeMapDef(scn);
      const mapPick = mapDef ? { ...mapOptions(mapDef, scn), mapName: mapName(a, mapDef), ...(random ? { mapRandom: true } : {}) } : {};
      if (procIds.has(id)) this.intro(id, { difficulty: diff.value, ...mapPick, rulers: freeRulersFor(scn), seed: sd, perspective, conduct, ...(scn.players.length >= 3 ? { teams: teamsSel.value, diplomacy: dipSel.value } : {}), ...(eraList.length ? { era: Number(eraSel.value), eraMax: Number(eraMaxSel.value) } : {}), ...(civs ? { civs } : {}) });
      else this.intro(id, { difficulty: diff.value, seed: sd, perspective, conduct });
    };
    const doneOf = (id) => { const ms = d.campaigns[id].missions; return ms.filter((m) => missionResult(progress, id, m.id)).length + ' / ' + ms.length + label(a, ' missões concluídas', ' missions completed'); };
    const auto = readSaveMeta('auto');
    const card = (id, titleKey, mode, textKey, extra, onStart, startKey = 'menu.start') => el('section', { class: 'card', id },
      el('div', { class: 'mode-badge ' + mode, text: this.t('mode.' + mode) }),
      el('h2', { text: this.t(titleKey) }),
      el('p', { text: this.t(textKey) }),
      extra,
      el('button', { class: 'btn primary', onclick: onStart }, this.t(startKey)));
    this.show(
      el('h1', { text: this.t('menu.title') }),
      el('p', { class: 'subtitle', text: this.t('menu.subtitle') }),
      el('div', { class: 'cards' },
        // O tutorial começa direto: não há adversário ativo nem dificuldade a escolher.
        card('card-tut', 'scn.tut.title', 'tutorial', 'menu.tutText', null, () => { this.hide(); a.startNew('tutorial', {}); }, 'menu.tutStart'),
        el('section', { class: 'card', id: 'card-hist' },
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') }),
          el('h2', { text: this.t('camp.fc.title') }),
          el('p', { text: this.t('menu.histText') }),
          el('p', { class: 'small', text: this.t('camp.progressNote') }),
          el('p', { class: 'campaign-progress', text: doneOf('first_cities') }),
          el('button', { class: 'btn primary', id: 'btn-campaign', onclick: () => showCampaign('first_cities') }, label(a, 'Abrir campanha', 'Open campaign'))),
        el('section', { class: 'card', id: 'card-akkad' },
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') + ' · ' + this.t('menu.chapter2') }),
          el('h2', { text: this.t('camp.ak.title') }),
          el('p', { text: this.t('menu.akText') }),
          el('p', { class: 'campaign-progress', text: doneOf('akkad') }),
          el('button', { class: 'btn primary', id: 'btn-campaign-ak', onclick: () => showCampaign('akkad') }, this.t('menu.openCampaign'))),
        el('section', { class: 'card', id: 'card-mali' },
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') + ' · ' + this.t('menu.chapter3') }),
          el('h2', { text: this.t('camp.ml.title') }),
          el('p', { text: this.t('menu.mlText') }),
          el('p', { class: 'campaign-progress', text: doneOf('mali') }),
          el('button', { class: 'btn primary', id: 'btn-campaign-ml', onclick: () => showCampaign('mali') }, this.t('menu.openCampaign'))),
        el('section', { class: 'card', id: 'card-indico' },
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') + ' · ' + this.t('menu.chapter4') }),
          el('h2', { text: this.t('camp.in.title') }),
          el('p', { text: this.t('menu.inText') }),
          el('p', { class: 'campaign-progress', text: doneOf('indico') }),
          el('button', { class: 'btn primary', id: 'btn-campaign-in', onclick: () => showCampaign('indico') }, this.t('menu.openCampaign'))),
        el('section', { class: 'card', id: 'card-teppo' },
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') + ' · ' + this.t('menu.chapter4') }),
          el('h2', { text: this.t('camp.jp.title') }),
          el('p', { text: this.t('menu.jpText') }),
          el('p', { class: 'campaign-progress', text: doneOf('teppo') }),
          el('button', { class: 'btn primary', id: 'btn-campaign-jp', onclick: () => showCampaign('teppo') }, this.t('menu.openCampaign'))),
        el('section', { class: 'card', id: 'card-vapor' },
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') + ' · ' + this.t('menu.chapter5') }),
          el('h2', { text: this.t('camp.en.title') }),
          el('p', { text: this.t('menu.enText') }),
          el('p', { class: 'campaign-progress', text: doneOf('vapor') }),
          el('button', { class: 'btn primary', id: 'btn-campaign-en', onclick: () => showCampaign('vapor') }, this.t('menu.openCampaign'))),
        el('section', { class: 'card', id: 'card-frente' },   // capítulo 6 (rodada 48): a Frente Ocidental
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') + ' · ' + this.t('menu.chapter6') }),
          el('h2', { text: this.t('camp.fr.title') }),
          el('p', { text: this.t('menu.frText') }),
          el('p', { class: 'campaign-progress', text: doneOf('frente') }),
          el('button', { class: 'btn primary', id: 'btn-campaign-fr', onclick: () => showCampaign('frente') }, this.t('menu.openCampaign'))),
        el('section', { class: 'card', id: 'card-espaco' },   // capítulo 7 (rodada 49): a corrida espacial
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') + ' · ' + this.t('menu.chapterN', { n: 7 }) }),
          el('h2', { text: this.t('camp.sp.title') }),
          el('p', { text: this.t('menu.spText') }),
          el('p', { class: 'campaign-progress', text: doneOf('espaco') }),
          el('button', { class: 'btn primary', id: 'btn-campaign-sp', onclick: () => showCampaign('espaco') }, this.t('menu.openCampaign'))),
        el('section', { class: 'card', id: 'card-chips' },   // capítulo 8 (rodada 50): a corrida dos chips
          el('div', { class: 'mode-badge historical', text: this.t('mode.historical') + ' · ' + this.t('menu.chapterN', { n: 8 }) }),
          el('h2', { text: this.t('camp.ch.title') }),
          el('p', { text: this.t('menu.chText') }),
          el('p', { class: 'campaign-progress', text: doneOf('chips') }),
          el('button', { class: 'btn primary', id: 'btn-campaign-ch', onclick: () => showCampaign('chips') }, this.t('menu.openCampaign'))),
        card('card-free', 'scn.free.title', 'alternative', 'menu.freeText',
          el('div', {},
            el('div', {}, el('label', { class: 'opt' }, this.t('menu.freeChapter') + ' ', chapSel), el('label', { class: 'opt' }, this.t('menu.freeSide') + ' ', sideSel), el('label', { class: 'opt' }, this.t('menu.seed') + ' ', seed)),
            ch1Only,
            el('div', {}, el('label', { class: 'opt' }, this.t('menu.freeConduct') + ' ', conductSel)),
            el('p', { class: 'small', text: this.t('menu.freeChapterNote') }),
            el('p', { class: 'small', text: this.t('menu.freeConductNote') })),
          startFree),
        a.mp ? a.mp.card() : null),   // multijogador (rodada 32, src/ui/multiplayer.js)
      el('div', { class: 'row' },
        el('label', { class: 'opt' }, this.t('menu.difficulty') + ' ', diff),
        auto ? el('button', { class: 'btn', id: 'btn-continue', onclick: () => a.panels.tryLoad('auto') }, this.t('menu.continue', { time: fmtTime(auto.tick / 10) })) : null,
        el('button', { class: 'btn', onclick: async () => {
          const {prepareFordBattle}=await import('../core/ford-battle.js');
          this.hide();a.startNew('lagash_umma',{seed:2450});
          a.g.s.campaign=null; a.g.s.fordBattle=true; a.g.events.length=0;
          const {x,y}=prepareFordBattle(a.g);
          a.renderer.cam.centerOn(x,y);a.paused=true;a.revealAll=true;
          a.selectionChanged();
        }},this.t('menu.fordBattle')),
        el('button',{class:'btn',onclick:async()=>{
          const {prepareValley}=await import('../core/valley.js');
          this.hide();a.startNew('lagash_umma',{seed:2450});
          const p=prepareValley(a.g);
          a.renderer.cam.setZoom(1.25);a.renderer.cam.centerOn(p.x,p.y);
          a.paused=true;a.revealAll=true;a.selectionChanged();
        }},this.t('menu.valley')),
        el('button', { class: 'btn', onclick: () => a.panels.open('saves') }, this.t('menu.load')),
        el('button', { class: 'btn', onclick: () => a.panels.open('settings') }, this.t('ui.settings')),
        el('button', { class: 'btn', onclick: () => a.panels.open('glossary') }, this.t('ui.glossary')),
        el('button', { class: 'btn', onclick: () => a.panels.open('history') }, this.t('ui.history'))),
      diffDesc,
      el('h3', { text: this.t('menu.chapters') }),
      el('ol', { class: 'chapters' }, ...d.intros.chapters.map((c) => el('li', { class: c.status },
        el('span', { text: this.t(c.titleKey) }), el('span', { class: 'ch-status', text: this.t('menu.ch.' + c.status) })))),
      el('p', { class: 'small', text: this.t('menu.chaptersNote') }),
      el('p', { class: 'small', text: this.t('glo.layerNote') }),
      el('p', { class: 'small', text: this.t('menu.cutoff', { date: d.intros.contentCutoff }) }),
      el('p', { class: 'small' }, el('a', { href: 'tests/leitura.html', target: '_blank' }, this.t('menu.readability')), ' · ', el('a', { href: 'tests/index.html', target: '_blank' }, this.t('menu.tests'))));
    menuVisual(this.layer,a);
    if (this.openNext) { const id = this.openNext; this.openNext = null; showCampaign(id); }   // vindo do fim de um capítulo
  }

  // Abre direto a tela de uma campanha (transição entre capítulos).
  openCampaign(id) { this.openNext = id; this.main(); }

  // opts.perspective: 1 (Lagash) ou 2 (Umma); opts.legacy: herança da missão anterior.
  intro(scenarioId, opts = {}) {
    const a = this.app, d = a.data;
    const scn = d.scenarios[scenarioId];
    const me = (opts.perspective || 1) - 1, others = scn.players.map((_, i) => i).filter((i) => i !== me), other = others[0];   // com dois, o outro; com quatro (rodada 30), os três
    const assigned = civsOption(d, scn, opts);   // civilizações (rodada 37): a facção de cada vaga, ou null
    const facOf = (i) => (assigned ? assigned[i].faction : scn.players[i].faction);
    const fac = d.factions[facOf(me)];
    const rival = d.factions[facOf(other)];
    const N = scn.players.length, four = N === 4, many = N > 2;   // de 3 a 10 cidades (rodada 33): o que valia para quatro vale para todas
    const facName = (i) => this.t(d.factions[facOf(i)].nameKey);
    const names = (list) => (list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' ' + this.t('list.and') + ' ' + list[list.length - 1]);
    const plan = many && opts.teams ? teamPlan(N, opts.teams) : null;   // a equipe de cada cidade (core/teams.js)
    const factSection = (titleKey, textKey, cls) => el('section', { class: 'fact ' + cls }, el('h3', { text: this.t(titleKey) }), el('p', { text: this.t(textKey) }));
    // Missão da campanha (título) e governantes da partida, com ficha e vantagem situacional.
    const mission = scn.campaign ? d.campaigns[scn.campaign[0]].missions.find((m) => m.id === scn.campaign[1]) : null;
    const rulerOf = (p, i) => { const id = opts.rulers ? opts.rulers[i] : p.ruler; return id && d.rulers ? d.rulers.rulers[id] : null; };   // modo livre: os escolhidos no menu
    const you = assigned ? null : rulerOf(scn.players[me], me), foe = assigned ? null : rulerOf(scn.players[other], other);   // com civilizações, ninguém tem governante
    const rulerCard = (r, key) => el('div', { class: 'ruler' },
      el('h4', { text: this.t(key, { f: fac.nameKey, name: this.t(r.nameKey), title: this.t(r.titleKey), period: r.period }) }),
      el('p', { text: this.t(r.bioKey) }),
      el('p', { class: 'small', text: this.t('rul.traitLabel') + ': ' + this.t(r.traitKey) }),
      el('button', { class: 'btn link', onclick: () => a.panels.open('history', r.historyRef) }, '📜 ' + this.t('ui.learnMore')));
    // Herança da missão anterior (core/progress.js): técnicas conhecidas e recursos a mais;
    // ao mudar de cidade, nada se herda — e a transição de perspectiva é dita aqui. Nas campanhas
    // que trocam de casa a cada missão (legacy.acrossFactions), a herança segue o lado, e cada
    // uma traz a sua nota e a sua ficha; os nomes das técnicas são os do capítulo da missão.
    const L = opts.legacy;
    const LR = (mission && d.campaigns[scn.campaign[0]].legacy) || {}, bySide = !!LR.acrossFactions;
    const dch = dataForChapter(d, scn.chapter, scn.region);
    const legacySection = mission && L ? el('section', { class: 'fact fact-sim legacy', id: 'legacy' },
      el('h3', { text: this.t('camp.legacy.title') }),
      L.prev.switched ? el('p', { text: this.t(LR.switchedKey || (bySide ? 'camp.legacy.switchedSide' : 'camp.legacy.switched'), { f: fac.nameKey, prev: 'fac.' + L.prev.perspective }) }) : null,
      L.prev.newHouse ? el('p', { text: this.t('camp.legacy.newHouse', { f: fac.nameKey, prev: 'fac.' + L.prev.perspective }) }) : null,
      !L.prev.switched && L.techs.length ? el('p', { text: this.t(LR.techsKey || (bySide ? 'camp.legacy.techsSide' : 'camp.legacy.techs'), { list: L.techs.map((t) => this.t(dch.techs[t].nameKey)).join(', ') }) }) : null,
      !L.prev.switched && Object.keys(L.bonuses).length ? el('p', { text: this.t('camp.legacy.bonuses', { list: L.bonuses }) }) : null,
      !L.prev.switched && !L.techs.length && !Object.keys(L.bonuses).length ? el('p', { text: this.t('camp.legacy.none') }) : null,
      el('p', { class: 'small', text: this.t(LR.noteKey || 'camp.legacy.note') }),
      el('button', { class: 'btn link', onclick: () => a.panels.open('history', LR.historyRef || 'h.dynasty') }, '📜 ' + this.t('ui.learnMore'))) : null;
    // Primeira missão de um capítulo: o que ficou do anterior (core/progress.js), dito como simulação.
    const camp0 = scn.campaign ? d.campaigns[scn.campaign[0]] : null;
    const firstOfChapter = !!camp0 && !!camp0.chapterFrom && camp0.missions[0] === mission;
    const Ch = opts.chapter;
    // Conduta da IA na partida livre (rodada 29): a escolhida ou a que a semente sorteou para o lado da IA, dita aqui.
    const cid = scn.mode === 'alternative' && opts.conduct ? resolveConduct(d, opts.conduct, opts.seed ?? 0, other + 1) : null;
    const ct = cid ? conductText(d, cid, !!scn.peace) : null;
    // Três cidades ou mais (rodadas 30 e 33): a conduta de cada IA, numa linha.
    const manyConducts = many && opts.conduct ? others.map((i) => { const c = resolveConduct(d, opts.conduct, opts.seed ?? 0, i + 1); return c ? facName(i) + ': ' + this.t(d.conducts.conducts[c].nameKey) : null; }).filter(Boolean).join('; ') : '';
    const conductNote = many && manyConducts ? el('p', { class: 'notice', id: 'conduct' },
      '🎲 ' + this.t('menu.conductIntroMany', { list: manyConducts }) + ' ',
      el('button', { class: 'btn link', onclick: () => a.panels.open('history', 'h.conducts') }, '📜 ' + this.t('ui.learnMore')))
      : ct ? el('p', { class: 'notice', id: 'conduct' },
      '🎲 ' + this.t(opts.conduct === 'random' ? 'menu.conductIntroRandom' : 'menu.conductIntro', { f: rival.nameKey, c: ct.nameKey, d: ct.descKey }) + ' ',
      el('button', { class: 'btn link', onclick: () => a.panels.open('history', ct.historyRef) }, '📜 ' + this.t('ui.learnMore'))) : null;
    // As equipes, cada uma com os nomes das suas cidades (com quatro, o texto do dois contra dois).
    const teamGroups = plan ? [...new Set(plan)].map((t) => names(plan.map((x, i) => (x === t ? facName(i) : null)).filter(Boolean))) : [];
    const teamsNote = many ? el('p', { class: 'notice', id: 'teams' }, '⚔ ' + (four && opts.teams === 'duo' ? this.t('menu.teamsIntroDuo', { a: facName(0), b: facName(1), c: facName(2), d: facName(3) }) : plan ? this.t('menu.teamsIntroTeams', { list: teamGroups.join(' ' + this.t('list.versus') + ' ') }) : this.t('menu.teamsIntroFfa')) + ' ',
      el('button', { class: 'btn link', onclick: () => a.panels.open('history', four ? 'h.fourCities' : 'h.tenCities') }, '📜 ' + this.t('ui.learnMore'))) : null;
    // Diplomacia livre (rodada 36): o que se pode fazer e como se trai, com a ficha das embaixadas.
    const dipNote = many && opts.diplomacy === 'free' && scn.mode === 'alternative' ? el('p', { class: 'notice', id: 'diplomacy-many' }, '🤝 ' + this.t(plan ? 'menu.dipIntroTeams' : 'menu.dipIntroFfa') + ' ',
      el('button', { class: 'btn link', onclick: () => a.panels.open('history', 'h.embassy') }, '📜 ' + this.t('ui.learnMore'))) : null;
    // Civilizações (rodada 37): a de cada cidade e, quando a sua não existia na era inicial, a história alternativa.
    const C = civDefs(d), myCivId = assigned ? assigned[me].civ : null, startEra = opts.era || 1;
    const civNote = assigned ? el('p', { class: 'notice', id: 'civs' },
      '🌍 ' + this.t('civ.introLine', { list: assigned.map((x, i) => facName(i) + ' (' + this.t(C[x.civ].nameKey) + ')').join(', ') }) + ' '
        + (myCivId && !civInEra(d, myCivId, startEra) ? this.t(C[myCivId].eras[0] === C[myCivId].eras[1] ? 'civ.introAltOne' : 'civ.introAlt', { c: C[myCivId].nameKey, n: startEra, a: C[myCivId].eras[0], b: C[myCivId].eras[1] }) + ' ' : '')
        + this.t('civ.noRulers') + ' ',
      el('button', { class: 'btn link', onclick: () => a.panels.open('history', d.civilizations.historyRef) }, '📜 ' + this.t('ui.learnMore'))) : null;
    // Eras (rodada 35): a era inicial, a última e o que a inicial traz; da 2 em diante, a história alternativa.
    const eraN = opts.era || 0, eraTop = Math.max(eraN, opts.eraMax || 0);
    const eraNote = scn.mode === 'alternative' && eraN && eraTop > 1 ? el('p', { class: 'notice', id: 'eras' },
      '🏛 ' + this.t(eraN === eraTop ? 'menu.eraIntroOnly' : 'menu.eraIntro', { n: eraN, era: 'era.' + eraN, period: 'era.' + eraN + '.period', max: eraTop, last: 'era.' + eraTop, desc: 'era.' + eraN + '.desc' }) + (eraN > 1 ? ' ' + this.t('menu.eraIntroAlt') : '') + ' ',
      el('button', { class: 'btn link', onclick: () => a.panels.open('history', 'h.era' + eraN) }, '📜 ' + this.t('ui.learnMore'))) : null;
    const chapterSection = firstOfChapter && camp0.chapterLegacy ? el('section', { class: 'fact fact-sim legacy', id: 'chapter-legacy' },
      el('h3', { text: this.t('camp.chapter.title') }),
      el('p', { text: Ch && Ch.garrison ? this.t('camp.chapter.garrison', { f: 'fac.' + Ch.faction, n: Ch.garrison }) : this.t('camp.chapter.none') }),
      el('p', { class: 'small', text: this.t('camp.chapter.note') })) : null;
    this.show(
      el('div', { class: 'mode-badge ' + scn.mode, text: this.t('mode.' + scn.mode) }),
      el('h1', { text: this.t(scn.titleKey) }),
      mission ? el('p', { class: 'subtitle', text: this.t('menu.missionOf', { camp: this.t(d.campaigns[scn.campaign[0]].titleKey), mission: this.t(mission.titleKey) }) }) : null,
      el('p', { class: 'lead', text: this.t(scn.introKey) }),
      chapterSection,
      scn.mode === 'alternative' && many ? el('p', { class: 'notice', id: 'perspective', text: '⇄ ' + (four ? this.t('menu.fourSideNote', { f: fac.nameKey }) : this.t('menu.manySideNote', { f: fac.nameKey, n: N - 1 })) })   // três cidades ou mais (rodadas 30 e 33)
      : scn.mode === 'alternative' ? el('p', { class: 'notice', id: 'perspective', text: '⇄ ' + (you && foe ? this.t('menu.freeSideNote', { f: fac.nameKey, r: rival.nameKey, ruler: this.t(you.nameKey), ruler2: this.t(foe.nameKey) }) : this.t('menu.freeSideNoteNoRuler', { f: fac.nameKey, r: rival.nameKey })) })   // modo livre: o lado escolhido, sem o texto da campanha
      : me === 1 ? el('p', { class: 'notice', id: 'perspective', text: '⇄ ' + this.t('camp.perspectiveNote', { f: fac.nameKey, r: rival.nameKey, ruler: you ? this.t(you.nameKey) : '—', ruler2: foe ? this.t(foe.nameKey) : '—' }) }) : null,
      teamsNote,
      civNote,
      dipNote,
      eraNote,
      conductNote,
      legacySection,
      d.seasons && scn.seasons !== false ? el('p', { class: 'notice', id: 'seasons', text: (dch.seasons.noteIcon || '🌊') + ' ' + this.t(dch.seasons.noteKey || 'menu.seasonsNote') }) : null,   // o aviso do calendário da região (data/seasons.json, noteKey)
      you ? el('section', { class: 'rulers' },
        el('h3', { text: this.t('menu.rulers') }),
        rulerCard(you, 'menu.youAs'),
        foe ? rulerCard(foe, 'menu.rivalAs') : null,
        el('p', { class: 'small', text: this.t('rul.note') })) : null,
      el('div', { class: 'two' },
        factSection('menu.factTitle', scn.factKey, 'fact-hist'),
        factSection('menu.simTitle', scn.simKey, 'fact-sim')),
      el('p', { class: 'notice', text: '🗺 ' + this.t(scn.map.noticeKey) }),
      opts.relief === 'tactical' ? el('p', {class:'notice',id:'relief',text:this.t('menu.reliefTacticalIntro')}) : opts.relief === 'hills' && scn.map.relief ? el('p', { class: 'notice', id: 'relief' }, '⛰ ' + this.t('menu.reliefIntro') + ' ',   // relevo (rodada 31)
        el('button', { class: 'btn link', onclick: () => a.panels.open('history', 'h.highGround') }, '📜 ' + this.t('ui.learnMore'))) : null,
      scn.map.kind === 'procedural' && (opts.map || opts.size) ? el('p', { class: 'small', id: 'map-choice', text: this.t('menu.mapChoice', { map: opts.mapName   // rodada 55: o nome do mapa escolhido ou sorteado, com o tipo
        ? (opts.mapRandom ? (a.i18n.primary === 'en' ? 'drawn by lot, ' : 'sorteado, ') : '') + opts.mapName + ' (' + this.t(((scn.mapVariants || {})[opts.map] || {}).nameKey || 'map.variant.meanders') + ')'
        : ((scn.mapVariants || {})[opts.map] || {}).nameKey || 'map.variant.meanders', size: 'menu.mapSize.' + (opts.size || scn.map.size) }) }) : null,
      el('section', { class: 'faction' },
        el('h3', { text: this.t('menu.yourFaction', { f: fac.nameKey, r: many ? others.filter((i) => !plan || plan[i] !== plan[me]).map(facName).join(', ') : rival.nameKey }) }),   // em equipes, só as das outras equipes
        el('dl', {},
          el('dt', { text: this.t('fac.period') }), el('dd', { text: fac.period }),
          el('dt', { text: this.t('fac.region') }), el('dd', { text: fac.region }),
          el('dt', { text: this.t('fac.institutions') }), el('dd', { text: this.t(fac.institutionsKey) }),
          el('dt', { text: this.t('fac.economy') }), el('dd', { text: this.t(fac.economyKey) }),
          el('dt', { text: this.t('fac.advantages') }), el('dd', { text: this.t(fac.advantagesKey) }),
          el('dt', { text: this.t('fac.limits') }), el('dd', { text: this.t(fac.limitsKey) }),
          el('dt', { text: this.t('fac.contacts') }), el('dd', { text: this.t(fac.contactsKey) })),
        el('p', { class: 'small', text: this.t(fac.rulesNoteKey) })),
      el('section', {}, el('h3', { text: this.t('menu.howToWin') }),
        el('ul', {}, ...scn.victory.map((v) => el('li', { text: this.t(vicKey(scn, v, 'goal')) })))),
      el('p', { class: 'small', text: this.t('glo.layerNote') }),
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: () => this.main() }, this.t('ui.back')),
        el('button', { class: 'btn primary', id: 'btn-begin', onclick: () => { this.hide(); a.startNew(scenarioId, opts); } }, this.t('menu.begin'))));
    decorateBriefing(this.layer,a,scn);
  }

  end() {
    const a = this.app, g = a.g, d = a.data;
    const won = allied(g, g.s.winner, a.pid);   // dois contra dois (rodada 30): a vitória do aliado é a sua
    const scn = d.scenarios[g.s.scenarioId];
    const sides = g.s.players.slice(1).filter((p) => !p.neutral);   // o jogador das cidades independentes não entra no quadro
    const statRow = (label, f) => el('tr', {}, el('th', { text: label }), ...sides.map((p) => el('td', { text: f(p) })));
    this.show(
      el('div', { class: 'mode-badge ' + scn.mode, text: this.t('mode.' + scn.mode) }),
      el('h1', {}, bi(this.ctx, won ? 'end.victory' : 'end.defeat')),
      el('p', { class: 'lead', text: (() => {
        const team = g.s.players.map((p, i) => i).filter((i) => i && !g.s.players[i].neutral && allied(g, i, g.s.winner));
        if (team.length >= 2) {   // em equipes: todas as cidades da aliança vencedora (rodadas 30 e 33)
          const nm = team.map((i) => this.t(d.factions[g.s.players[i].faction].nameKey));
          return this.t('end.teamWin', { a: nm.slice(0, -1).join(', '), b: nm[nm.length - 1] });
        }
        return this.t(vicKey(d.scenarios[g.s.scenarioId], g.s.victoryType, 'done'), { f: d.factions[g.s.players[g.s.winner].faction].nameKey });
      })() }),
      el('p', { text: this.t('end.time', { t: fmtTime(g.s.tick / 10) }) }),
      el('table', { class: 'stats' },
        el('thead', {}, el('tr', {}, el('th'), ...sides.map((p) => el('th', { text: this.t(d.factions[p.faction].nameKey) })))),
        el('tbody', {},
          statRow(this.t('end.ruler'), (p) => (p.ruler && d.rulers ? this.t(d.rulers.rulers[p.ruler].nameKey) : '—')),
          statRow(this.t('end.posts'), (p) => Object.values(p.posts || {}).filter((x) => x.person).length),
          statRow(this.t('end.exchanges'), (p) => p.stats.exchanges || 0),
          statRow(this.t('res.food'), (p) => Math.floor(p.stats.gathered.food)),
          statRow(this.t('res.wood'), (p) => Math.floor(p.stats.gathered.wood)),
          statRow(this.t('res.clay'), (p) => Math.floor(p.stats.gathered.clay)),
          statRow(this.t('end.trained'), (p) => p.stats.trained),
          statRow(this.t('end.lost'), (p) => p.stats.lost),
          statRow(this.t('end.killed'), (p) => p.stats.killed),
          statRow(this.t('end.repelled'), (p) => p.stats.repelled || 0),
          statRow(this.t('end.counter'), (p) => p.stats.counterAttacks || 0),
          statRow(this.t('end.breaches'), (p) => p.stats.breaches || 0),
          statRow(this.t('end.sieges'), (p) => p.stats.sieges || 0),
          statRow(this.t('end.starved'), (p) => p.stats.starved || 0),
          statRow(this.t('end.repaired'), (p) => Math.floor(p.stats.repaired || 0)),
          statRow(this.t('end.scaled'), (p) => p.stats.scaled || 0),
          g.s.network ? statRow(this.t('end.tolls'), (p) => p.stats.tolls || 0) : null,
          g.s.provinces ? statRow(this.t('end.citiesTaken'), (p) => p.stats.citiesTaken || 0) : null,
          g.s.provinces ? statRow(this.t('end.revolts'), (p) => p.stats.revolts || 0) : null,
          g.s.provinces ? statRow(this.t('end.cityTribute'), (p) => Math.floor(p.stats.cityTribute || 0)) : null,
          statRow(this.t('end.trades'), (p) => p.stats.traded),
          statRow(this.t('end.imported'), (p) => { const im = p.stats.imported || {}; const parts = Object.keys(im).filter((r) => im[r] > 0).map((r) => Math.floor(im[r]) + ' ' + this.t('res.' + r)); return parts.join(', ') || '—'; }),
          statRow(this.t('end.seized'), (p) => p.stats.seized || 0),
          statRow(this.t('end.plundered'), (p) => p.stats.plundered || 0),
          statRow(this.t('end.techs'), (p) => Object.keys(p.techs).map((t) => this.t(d.techs[t].nameKey)).join(', ') || '—'),
          statRow(this.t('end.decrees'), (p) => Object.values(p.decrees || {}).map((x) => this.t(d.decrees.decrees[x.id].nameKey)).join(', ') || '—'),
          statRow(this.t('end.tributeReceived'), (p) => Math.floor(p.stats.tributeReceived || 0)),
          statRow(this.t('end.tributePaid'), (p) => Math.floor(p.stats.tributePaid || 0)),
          statRow(this.t('end.oaths'), (p) => p.stats.oathsBroken || 0))),
      el('section', { class: 'fact fact-sim' }, el('h3', { text: this.t('kind.simulated') }), el('p', { text: this.t(scn.outcomeKey) })),
      this.campaignNext(g),
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: () => a.panels.open('history', 'h.guedina') }, this.t('end.sources')),
        el('button', { class: 'btn', onclick: () => { this.hide(); a.paused = true; } }, this.t('end.look')),
        el('button', { class: 'btn primary', onclick: () => a.showMenu() }, this.t('end.menu'))));
  }

  // Fim de uma missão da campanha: o resultado guardado, a próxima missão (com herança), a
  // transição de perspectiva depois de uma derrota, jogar de novo — ou o epílogo do capítulo.
  campaignNext(g) {
    const a = this.app, d = a.data, r = a.lastResult, c = g.s.campaign;
    if (!r || !c || g.s.mode === 'tutorial') return null;
    const campId = c.campaignId, camp = d.campaigns[campId];
    const cur = camp.missions.find((m) => m.id === c.missionId), next = nextMission(d, campId, c.missionId);
    const me = a.pid, otherPid = me === 1 ? 2 : 1;
    const rivalName = d.factions[g.s.players[otherPid].faction].nameKey, myName = d.factions[g.s.players[me].faction].nameKey;
    // Com followFaction (capítulo 7), a próxima missão é da mesma potência, onde quer que ela esteja no cenário.
    const go = (m, perspective0, faction0) => {
      const allowed = m.perspectives || [1, 2];
      const same = camp.followFaction && faction0 ? d.scenarios[m.scenario].players.findIndex((p) => p.faction === faction0) + 1 : 0;
      const perspective = same && allowed.includes(same) ? same : allowed.includes(perspective0) ? perspective0 : 1;   // missão só por um dos lados
      const faction = d.scenarios[m.scenario].players[perspective - 1].faction;
      this.intro(m.scenario, { difficulty: g.s.difficulty, perspective, legacy: legacyFor(d, a.campaign, campId, m.id, faction), chapter: chapterLegacyFor(d, a.campaign, campId, m.id) });
    };
    const items = [el('h3', { text: this.t(camp.titleKey) }), el('p', { class: 'small', text: this.t('camp.recorded') })];
    if (next) {
      items.push(el('div', { class: 'row' },
        el('button', { class: 'btn' + (r.won ? ' primary' : ''), id: 'btn-next-mission', onclick: () => go(next, me, g.s.players[me].faction) }, this.t('camp.next', { m: this.t(next.titleKey) })),
        !r.won && (next.perspectives || [1, 2]).includes(otherPid) ? el('button', { class: 'btn primary', id: 'btn-next-as', onclick: () => go(next, otherPid, g.s.players[otherPid].faction) }, this.t('camp.nextAs', { f: rivalName, m: this.t(next.titleKey) })) : null,
        el('button', { class: 'btn', onclick: () => go(cur, me) }, this.t('camp.again'))));
      if (!r.won) items.push(el('p', { class: 'small', text: this.t(camp.hintKey || 'camp.transitionHint', { prev: myName, f: rivalName }) }));
    } else {
      const ep = camp.epilogue;
      items.push(el('p', { text: this.t('camp.complete') }));
      if (ep) items.push(el('div', { class: 'row' },
        el('button', { class: 'btn primary', id: 'btn-epilogue', onclick: () => a.panels.open('epilogue', campId) }, this.t('camp.epilogue')),
        nextChapterOf(d, campId) ? el('button', { class: 'btn primary', id: 'btn-next-chapter', onclick: () => { a.showMenu(); this.openCampaign(nextChapterOf(d, campId)); } }, this.t('camp.nextChapterN', { n: d.campaigns[nextChapterOf(d, campId)].chapter })) : null,
        el('button', { class: 'btn', onclick: () => go(cur, me) }, this.t('camp.again'))));
    }
    return el('section', { class: 'fact fact-hist campaign-next', id: 'campaign-next' }, ...items);
  }
}

// A campanha do capítulo seguinte a esta, se existir (campaigns[id].chapterFrom).
export function nextChapterOf(d, campId) {
  return Object.keys(d.campaigns).find((id) => d.campaigns[id].chapterFrom === campId) || null;
}
