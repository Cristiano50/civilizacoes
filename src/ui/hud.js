import {coldwarArtRevision} from '../render/coldwar-art.js';
import {coldwarStatus,statusStrip} from './coldwar-status.js';
import { spaceLine, spaceRows } from './space-status.js';
import { chipsLine, chipsRows } from './chips-status.js';
import {aviationRevision} from '../render/aviation-art.js';
import {fuelIndicator} from '../render/aviation-finish.js';
import {warRevision} from '../render/greatwar-art.js';
import {gunCycle,gunStatusText} from '../core/gun-state.js';
import {passengerGroups,passengerRoster} from './passenger-roster.js';
import {dhowCondition} from '../render/dhow-cycle.js';
import {merchantLines} from './trade-overview.js';
import {repairStage,repairKeys,repairCondition} from '../render/repair.js';
import {clayStage,clayKeys} from '../render/clay.js';
import {foodStage,foodKeys} from '../render/food.js';
import {constructionStage,constructionKeys,constructionProgress} from '../render/construction.js';
import {woodStage,woodStageKey} from '../render/woodcutting.js';
import {productionActivity,productionMessage} from '../render/activity.js';
import { floodRiskReach } from '../render/readability.js';
import {cityCondition,governorKey} from './kingdom.js';
import {artwork,commandArtwork,compactObjectives,setArtContext,portraitRevision} from './visual.js';
// HUD: barra superior, notificações, objetivos, painel de seleção e cartão de
// comandos. Os botões geram comandos de jogo (os mesmos que o teclado e a IA usam).

import { el, icon, bi, costEl, fmtTime } from './dom.js';
import { enqueue } from '../core/sim.js';
import {
  getCost, unitStatus, techStatus, buildingStatus, popUsed, popCap, farmFertility, farmYield, unitStat, hasTradeContact, knownByContact, seasonMultOf,
  orchardMaturity, buildTimeOf,
} from '../core/rules.js';
import { currentSeason, farmSeasonState, announceIndex, floodSoon } from '../core/seasons.js';
import { currentMission, campaignParams } from '../core/campaign.js';
import { inTruce, truceLeft, incoming, diplomacyOn } from '../core/diplomacy.js';
import { allied, alliesOf, hostile, realPlayers } from '../core/teams.js';
import { routeStatus, tripTime, boatOf, boatState, carrierOf, isCarrierClass, routesOf } from '../core/trade.js';
import { isEngine } from '../core/rules.js';
import { RESOURCES } from '../core/constants.js';
import { knownByLegacy } from '../core/rules.js';
import { idleWorkers } from './alerts.js';
import { counterInfo } from '../core/rules.js';
import { canForm, shieldWall, needsRepair, repairCostNow, besieged, onHill, reliefDef } from '../core/rules.js';
import { coachView, currentItem, markerFor } from './tutorial.js';
import { LockTip } from './lock-tip.js';
import { governorStatus, razeStatus, tributeNow, soldiersNear, loyaltyDecay, citiesHeld, empireNeed, hasEmpireVictory, pactStatus, pactCost, frontCities } from '../core/provinces.js';
import { chainStatus, hasChainVictory , chainText } from '../core/network.js';
import { vicKey, cargoOf } from '../core/rules.js';
import { seaClosed, navyOn, seatsOf, seatsFree, isBoardable, nearbyTroops, isTransport } from '../core/navy.js';
import { maxHpOf } from '../core/rules.js';
import { eraOf, nextEraTech } from '../core/eras.js';
import { betrayStatus, incomingMany, relation } from '../core/relations.js';
import { localDef } from '../core/civs.js';
import { routeDef, routeYield } from '../core/trade.js';

// Menu de construir em duas páginas de até 10 botões (a primeira com "Mais construções" e
// "Voltar"; a segunda com "Construções anteriores" e "Voltar"). O tutorial aponta só para a
// primeira (casa, campo, celeiro, quartel).
const BUILD_PAGES = [
  ['house', 'farm', 'granary', 'storehouse', 'tablethouse', 'barracks', 'quay', 'canal', 'rail', 'unrail', 'station'],   // trilho, tirar trilho e estação: só no capítulo 5
  ['orchard', 'pasture', 'fishery', 'brewery', 'workshop', 'shrine', 'market', 'mill'],   // fiação: só no capítulo 5
  ['wall', 'gate', 'monument', 'mosque'],
];
const BUILD_MENUS = ['build', 'build2', 'build3'];
const SPEEDS = [0.5, 1, 2, 3];
const SEASON_ICON = { sowing: '🌱', winter: '🌧', flood: '🌊', summer: '☀', ne: '⛵', pre: '🌤', sw: '⛈', post: '🌾', niRains: '🌧', niFlood: '🌊', niFall: '🌾', niDry: '☀' };   // símbolo da estação no relógio

// Recursos que só existem em alguns capítulos: a ficha some fora deles e o título diz de onde vêm.
const EXTRA_HINT = { water: 'ui.waterHint', capital: 'ui.capitalHint', salt: 'ui.saltHint', gold: 'ui.goldHint', pepper: 'ui.pepperHint', silver: 'ui.silverHint', saltpeter: 'ui.saltpeterHint', coal: 'ui.coalHint', iron: 'ui.ironHint', cotton: 'ui.cottonHint', yarn: 'ui.yarnHint', pounds: 'ui.poundsHint', oil: 'ui.oilHint', uranium: 'ui.uraniumHint' };

export class Hud {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.submenu = null;
    this.lastSig = '';
    this.throttle = new Map();
    this.log = [];
    this.info = null;
    this.build();
  }

  get ctx() { return { i18n: this.app.i18n, speech: this.app.speech, settings: this.app.settings }; }
  t(k, p) { return this.app.i18n.t(k, p); }

  build() {
    const a = this.app;
    this.top = el('header', { id: 'topbar', role: 'toolbar', 'aria-label': this.t('ui.topbar') });
    this.resEls = {};
    const resWrap = el('div', { class: 'res-group' });
    for (const r of RESOURCES) {
      const v = el('b', { class: 'val', text: '0' });
      const chip = el('div', { class: 'chip', tabindex: '0', id: 'res-' + r }, icon(r), el('span', { class: 'lbl' }), v);
      this.resEls[r] = { chip, v, lbl: chip.querySelector('.lbl') };
      resWrap.append(chip);
    }
    this.popEl = el('div', { class: 'chip', id: 'pop' }, icon('pop'), el('span', { class: 'lbl' }), el('b', { class: 'val' }));
    resWrap.append(this.popEl);
    this.stageEl = el('div', { class: 'chip stage', id: 'stage' });
    this.alertEl = el('div', { class: 'chip alert', id: 'hunger', hidden: true });
    this.timeEl = el('div', { class: 'chip time', id: 'clock' });
    this.mpEl = el('div', { class: 'chip mp', id: 'mp-status', hidden: true });   // multijogador (rodada 32): a sala, quem joga e quem o anfitrião espera
    this.seasonEl = el('div', { class: 'chip season', id: 'season', hidden: true });   // estação do ano e quanto falta dela
    const speed = el('div', { class: 'speed', role: 'group', 'aria-label': this.t('ui.speed') });
    this.pauseBtn = el('button', { class: 'btn', id: 'btn-pause', onclick: () => a.action('pause') });
    speed.append(this.pauseBtn);
    this.speedBtns = SPEEDS.map((s) => {
      const b = el('button', { class: 'btn sp', 'data-speed': s, onclick: () => a.setSpeed(s), text: `${s}×` });
      speed.append(b);
      return b;
    });
    this.menuToggle = el('button', { class: 'btn menu-toggle', 'aria-expanded': 'false', 'aria-controls': 'menu-btns',
      onclick: () => { const open = this.top.classList.toggle('menu-open'); this.menuToggle.setAttribute('aria-expanded', String(open)); } }, '☰ ' + this.t('ui.menu'));
    const menu = el('div', { class: 'menu-btns', id: 'menu-btns', onclick: () => { this.top.classList.remove('menu-open'); this.menuToggle.setAttribute('aria-expanded', 'false'); } },
      el('button', { class: 'btn', id: 'btn-objectives', onclick: () => this.toggleObjectives() }, this.t('ui.objectives')),
      el('button', { class: 'btn', id: 'btn-decrees', onclick: () => a.panels.open('decrees') }, this.t('ui.decrees')),
      el('button', { class: 'btn', id: 'btn-posts', onclick: () => a.panels.open('posts') }, this.t('ui.posts')),
      (this.dipBtn = el('button', { class: 'btn', id: 'btn-diplomacy', onclick: () => a.panels.open('diplomacy') }, this.t('ui.diplomacy'))),
      el('button', { class: 'btn', id: 'btn-history', onclick: () => a.panels.open('history') }, this.t('ui.history')),
      el('button', { class: 'btn', id: 'btn-glossary', onclick: () => a.panels.open('glossary') }, this.t('ui.glossary')),
      el('button', { class: 'btn', id: 'btn-save', onclick: () => a.panels.open('saves') }, this.t('ui.saveLoad')),
      el('button', { class: 'btn', id: 'btn-settings', onclick: () => a.panels.open('settings') }, this.t('ui.settings')),
      el('button', { class: 'btn', id: 'btn-help', onclick: () => a.panels.open('help') }, this.t('ui.help')),
      el('button', { class: 'btn', id: 'btn-menu', onclick: () => a.panels.open('quit') }, this.t('ui.menu')));
    this.citiesEl = el('div', { class: 'chip', id: 'cities-held', hidden: true });   // capítulo 2: cidades do jogador e prazo do domínio
    const quick=el('div',{class:'quick-actions'});
    for(const id of ['btn-objectives','btn-decrees','btn-diplomacy'])quick.append(menu.querySelector('#'+id));
    this.top.addEventListener('keydown',e=>{if(e.key==='Escape'&&this.top.classList.contains('menu-open')){this.top.classList.remove('menu-open');this.menuToggle.setAttribute('aria-expanded','false');this.menuToggle.focus();e.stopPropagation();}});
    this.top.append(resWrap, this.stageEl, this.alertEl, el('div', { class: 'spacer' }), this.citiesEl, this.mpEl, this.timeEl, this.seasonEl, speed, quick, this.menuToggle, menu);

    // Barra de modo e notificações dividem a coluna da esquerda: a barra de modo,
    // centralizada, cobria o painel de objetivos e as notificações com texto ampliado.
    this.modeEl = el('div', { id: 'modebar', class: 'modebar', hidden: true });
    this.notifs = el('div', { id: 'notifs', 'aria-live': 'polite' });
    this.feed = el('div', { id: 'feed' }, this.modeEl, this.notifs);
    this.objectives = el('aside', { id: 'objectives', class: 'panel-box' });
    this.mapNotice = el('div', { id: 'mapnotice' });

    this.bottom = el('footer', { id: 'bottom' });
    this.miniWrap = el('div', { id: 'miniwrap' }, a.minimapCanvas);
    // Aldeões ociosos e último aviso, no canto do minimapa (teclas do ponto e Espaço; rodada 26).
    // blur: o foco não fica no botão, para o Espaço seguinte não o clicar de novo.
    this.idleBtn = el('button', { class: 'mini-tool', id: 'btn-idle', type: 'button', onclick: (e) => { e.currentTarget.blur(); a.action('idleWorker'); } });
    this.alertBtn = el('button', { class: 'mini-tool', id: 'btn-alert', type: 'button', onclick: (e) => { e.currentTarget.blur(); a.action('lastAlert'); } }, icon('alert'));
    const mapLabel=()=>a.i18n.primary==='en'?(this.miniWrap.classList.contains('expanded')?'Reduce minimap':'Expand minimap'):(this.miniWrap.classList.contains('expanded')?'Reduzir minimapa':'Ampliar minimapa');
    this.mapSizeBtn=el('button',{class:'mini-tool',id:'btn-map-size',type:'button','aria-pressed':'false','aria-label':mapLabel(),title:mapLabel(),onclick:e=>{
      const expanded=this.miniWrap.classList.toggle('expanded');
      e.currentTarget.textContent=expanded?'−':'+';e.currentTarget.setAttribute('aria-pressed',String(expanded));e.currentTarget.setAttribute('aria-label',mapLabel());e.currentTarget.title=mapLabel();
      a.minimap.resize(window.devicePixelRatio||1);e.currentTarget.blur();
    }},'+');
    this.miniWrap.append(el('div', { class: 'mini-tools' }, this.idleBtn,this.mapSizeBtn, this.alertBtn),el('div',{class:'mini-legend',text:a.i18n.primary==='en'?'● You · ◆ Allies · ▲ Hostiles · light outline: camera':'● Você · ◆ Aliados · ▲ Hostis · contorno claro: câmera'}));
    a.minimapCanvas.title = this.t('ui.miniLegend');
    this.selEl = el('section', { id: 'selection', 'aria-label': this.t('ui.selection') });
    this.cmdWrap = el('section', { id: 'commands', 'aria-label': this.t('ui.commands') });
    this.cmdGrid = el('div', { class: 'cmd-grid' });
    this.cmdInfo = el('div', { class: 'cmd-info', 'aria-live': 'polite' });
    this.cmdHelp=el('details',{class:'command-details',hidden:true},el('summary',{text:this.t('ui.commandDetails')}),this.cmdInfo);
    this.cmdWrap.append(this.cmdGrid,this.cmdHelp);
    this.bottom.append(this.miniWrap, this.selEl, this.cmdWrap);
    this.fpsEl = el('div', { id: 'fps', hidden: true });

    this.root.append(this.top, this.feed, this.objectives, this.mapNotice, this.bottom, this.fpsEl);
    this.noticeObserver?.disconnect();
    this.noticeObserver=new ResizeObserver(()=>{
      if(!this.root.isConnected)return;
      const panels=[this.bottom,this.selEl,this.cmdWrap,this.miniWrap];
      const tops=panels.map(p=>p.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0).map(r=>r.top);
      const bottom=this.root.getBoundingClientRect().bottom;
      if(tops.length)this.mapNotice.style.bottom=Math.max(0,bottom-Math.min(...tops)+8)+'px';
    });
    for(const p of [this.root,this.bottom,this.selEl,this.cmdWrap,this.miniWrap])this.noticeObserver.observe(p);
    this.lockTip = new LockTip(this.root, a);
  }

  // ------------------------------------------------------------ atualização

  update() {
    const a = this.app, g = a.g;
    if (!g) return;
    const p = g.s.players[a.pid];
    // Aldeões ociosos e avisos recentes nos botões do minimapa.
    const idle = idleWorkers(g, a.pid).length, alerts = a.minimap.recent().length;
    const idleSig = idle + ':' + a.keybinds.label('idleWorker'), alertSig = alerts + ':' + a.keybinds.label('lastAlert');
    if (idleSig !== this._idleSig) {
      this._idleSig = idleSig;
      this.idleBtn.replaceChildren(icon('idle'),document.createTextNode(String(idle)));
      this.idleBtn.disabled = !idle;
      this.idleBtn.classList.toggle('hot', idle > 0);
      this.idleBtn.title = this.t('ui.idleWorkers', { n: idle, k: a.keybinds.label('idleWorker') });
      this.idleBtn.setAttribute('aria-label', this.idleBtn.title);
    }
    if (alertSig !== this._alertSig) {
      this._alertSig = alertSig;
      this.alertBtn.disabled = !alerts;
      this.alertBtn.title = this.t('ui.lastAlert', { k: a.keybinds.label('lastAlert') });
      this.alertBtn.setAttribute('aria-label', this.alertBtn.title);
    }
    // Tela estreita ou texto ampliado: botões de menu viram menu suspenso.
    this.top.classList.add('compact');
    if(this.top.classList.contains('menu-open')){
      const menu=this.top.querySelector('#menu-btns');
      menu.style.right='auto';menu.style.left=Math.max(4,Math.min(this.menuToggle.offsetLeft,this.top.clientWidth-menu.offsetWidth-8))+'px';
    }
    // Painéis flutuantes se ajustam à altura real das barras (texto ampliado, telas estreitas).
    const th = this.top.offsetHeight, bh = this.bottom.offsetHeight;
    if (th !== this._th || bh !== this._bh) {
      this._th = th; this._bh = bh;
      this.root.style.setProperty('--top', th + 'px');
      this.root.style.setProperty('--bottom', bh + 'px');
    }
    for (const r of RESOURCES) {
      const e = this.resEls[r];
      e.v.textContent = Math.floor(p.resources[r] || 0);
      this.setBi(e.lbl, 'res.' + r);
      if (r === 'copper') e.chip.title = this.t('ui.copperHint');   // só chega pelo Cais
      if (!EXTRA_HINT[r]) e.chip.style.display = (g.data.scenarios[g.s.scenarioId].hideResources || []).includes(r) ? 'none' : '';   // capítulo 5: sem cobre
      if (EXTRA_HINT[r]) {   // só existem nos capítulos 3 e 4 (a prata e o salitre, só no Japão)
        const steamCoal = r === 'coal' && !!g.s.eras && g.s.eras.max >= 6;   // era 6 (rodada 38): o carvão dos veios
        const wellOil = r === 'oil' && !!g.s.eras && g.s.eras.max >= 7;   // era 7 (rodada 40): o petróleo dos poços
        const mineUranium = r === 'uranium' && !!g.s.eras && !!g.s.eras.uranium;   // era 10 (rodada 44): o urânio, com as minas no mapa
        const hidden = (g.data.scenarios[g.s.scenarioId].hideResources || []).includes(r);   // capítulo 7 (rodada 49): sem carvão nem urânio na barra
        e.chip.style.display = !hidden && (steamCoal || wellOil || mineUranium || (g.data.scenarios[g.s.scenarioId].extraResources || []).includes(r)) ? '' : 'none';
        e.chip.title = this.t(steamCoal ? 'ui.coalHint.era' : EXTRA_HINT[r]);
      }
    }
    this.setBi(this.popEl.querySelector('.lbl'), 'res.pop');
    this.popEl.querySelector('.val').textContent = `${popUsed(g, a.pid)}/${popCap(g, a.pid)}`;
    this.popEl.classList.toggle('full', popUsed(g, a.pid) >= popCap(g, a.pid));
    this.stageEl.hidden = g.data.scenarios[g.s.scenarioId].chapter === 5;   // capítulo 5: sem fases institucionais
    const eraKey = g.data.scenarios[g.s.scenarioId].eraKey;   // capítulo 8 (rodada 51): o nome do tempo do capítulo, no lugar da era 10 que não muda
    if (eraKey) { this.setText(this.stageEl, this.t(eraKey)); this.stageEl.title = this.t(eraKey + '.desc'); }
    else if (g.s.eras) {   // partida com eras (rodada 35): a era e, na 1, a fase da cidade; o título diz a próxima pesquisa de era
      const n = eraOf(g, a.pid), next = nextEraTech(g, a.pid);
      this.setText(this.stageEl, n === 1 ? this.t('ui.eraStage', { n, era: 'era.1', stage: 'stage.' + p.stage }) : this.t('ui.era', { n, era: 'era.' + n }));
      this.stageEl.title = this.t('era.' + n + '.desc') + (next ? ' ' + this.t('why.needTech', { tech: g.data.techs[next].nameKey }) : '');
    } else this.setText(this.stageEl, this.t('ui.stage', { stage: 'stage.' + p.stage + (g.data.scenarios[g.s.scenarioId].region === 'jp' ? '.jp' : g.data.scenarios[g.s.scenarioId].chapter === 4 ? '.in' : g.s.network || g.data.scenarios[g.s.scenarioId].chapter === 3 ? '.ml' : '') }));
    const sieged = besieged(g, a.pid);
    this.alertEl.hidden = !p.hungry && !sieged;
    if (sieged) this.setBi(this.alertEl, p.hungry ? 'ui.siegeHunger' : 'ui.siegeOn');
    else if (p.hungry) this.setBi(this.alertEl, 'msg.needFood');
    this.setText(this.timeEl, '⏱ ' + fmtTime(g.s.tick / 10));
    const net = a.net;
    this.mpEl.hidden = !net;
    if (net) {
      const people = net.slots.filter((s) => s.kind === 'human').length;
      const behind = net.isHost ? net.waiting : net.turns.size > 10 ? [this.t('mp.you', { name: net.name })] : [];
      this.setText(this.mpEl, '👥 ' + this.t('mp.status', { code: net.room, n: people }) + (behind.length ? ' · ⏳ ' + this.t('mp.waiting', { names: behind.join(', ') }) : '') + (net.isHost ? '' : net.hostLost ? ' · ⚠ ' + this.t('mp.hostGone') : ''));
      this.mpEl.classList.toggle('waiting', behind.length > 0 || !!net.hostLost);
      this.mpEl.title = this.t(net.isHost ? 'mp.statusHost' : 'mp.statusGuest');
    }
    // Estação do ano (core/seasons.js): símbolo, nome, ano, o clima do ano quando já
    // anunciado (inverno em diante) e quanto falta para a próxima fase.
    const se = currentSeason(g);
    const spaceText = spaceLine(g, a.pid, (k, p) => this.t(k, p));   // capítulo 7 (rodada 49): a corrida espacial, sua e do rival
    const chipsText = spaceText ? null : chipsLine(g, a.pid, (k, p) => this.t(k, p));   // capítulo 8 (rodada 50): as encomendas, suas e do rival
    this.citiesEl.hidden = !g.s.provinces && !spaceText && !chipsText;
    if (spaceText || chipsText) this.setText(this.citiesEl, spaceText || chipsText);
    if (g.s.provinces) {
      const need = empireNeed(g), hold = g.data.provinces.empire.hold;
      let text = this.t(frontCities(g) ? 'ui.cityHeld.fr' : 'ui.cityHeld', { n: citiesHeld(g, a.pid), need: g.s.provinces.ids.length });   // capítulo 6 (rodada 48): vilas e fortes
      if (hasEmpireVictory(g)) {
        const me = g.s.players[a.pid], rival = g.s.players.slice(1).find((p) => !p.neutral && p.id !== a.pid);
        if (me.empireHold) text = this.t('ui.empireHold', { s: Math.max(0, hold - me.empireHold) });
        else if (rival && rival.empireHold) text = this.t('ui.empireRival', { f: g.data.factions[rival.faction].nameKey, s: Math.max(0, hold - rival.empireHold) });
      }
      if (g.s.network) {   // capítulo 3: a cadeia do sal ao ouro
        const st = chainStatus(g, a.pid), me = g.s.players[a.pid], rival = g.s.players.slice(1).find((p) => !p.neutral && p.id !== a.pid), hold = g.data.network.chainHold;
        if (hasChainVictory(g) && me.chainHold) text = this.t('ui.chainHold', { s: Math.max(0, hold - me.chainHold) });
        else if (hasChainVictory(g) && rival && rival.chainHold) text = this.t('ui.chainRival', { f: g.data.factions[rival.faction].nameKey, s: Math.max(0, hold - rival.chainHold) });
        else if (g.data.scenarios[g.s.scenarioId].chapter !== 4 || hasChainVictory(g)) text += ' · ' + this.t(chainText(g, 'progress', 'ui.chainProgress'), { n: st.held, total: st.total });
      }
      const cg = g.data.scenarios[g.s.scenarioId].cargo;   // capítulo 5: a carga da vitória, sua e do rival
      if (cg) {
        const rival = g.s.players.slice(1).find((p) => !p.neutral && p.id !== a.pid);
        text = this.t('ui.cargoProgress', { res: 'res.' + cg.res, n: cargoOf(g, a.pid), need: cg.amount, r: rival ? cargoOf(g, rival.id) : 0 });
      }
      this.setText(this.citiesEl, text);
    }
    this.seasonEl.hidden = !se;
    if (se) {
      const imminent = floodSoon(g, se);
      this.seasonEl.classList.toggle('season-warning', imminent || !!g.s.map.flood);
      const known = se.climate !== 'normal' && se.index >= announceIndex(g.data.seasons) && se.kind.nameKey;
      this.setText(this.seasonEl, `${SEASON_ICON[se.phase.id] || ''} ${this.t(se.phase.nameKey)} · ${this.t('ui.year', { n: se.year })}${known ? ', ' + this.t(se.kind.nameKey) : ''} · ${fmtTime(se.left)}${imminent ? ' · ' + this.t('ui.floodSoon', { n: Math.ceil(se.left) }) : g.s.map.flood ? ' · ' + this.t('ui.fordsClosed') : se.phase.flood ? ' · ' + this.t('ui.fordsOpen') : ''}`);
      const sig = se.phase.id + ':' + (known ? se.climate + (se.streak || '') : '');
      if (this.seasonEl.dataset.sig !== sig) {
        this.seasonEl.dataset.sig = sig;
        this.seasonEl.dataset.phase = se.phase.id;
        this.seasonEl.dataset.climate = known ? se.climate : '';
        this.seasonEl.title = this.t(se.phase.descKey) + (known ? ' ' + this.t(se.kind.descKey) : '');
      }
    }
    this.setText(this.pauseBtn, a.paused ? '▶ ' + this.t('ui.resume') : '⏸ ' + this.t('ui.pause'));
    this.pauseBtn.setAttribute('aria-pressed', a.paused ? 'true' : 'false');
    for (const b of this.speedBtns) b.setAttribute('aria-pressed', Number(b.dataset.speed) === a.speed ? 'true' : 'false');
    this.fpsEl.hidden = !a.settings.showFps;
    if (a.settings.showFps) this.fpsEl.textContent = `${a.renderer.fps} fps · sim ${a.simMs.toFixed(2)} ms/tick · ${g.s.entities.size} ent.`;

    // Diplomacia: propostas à espera de resposta no botão; o tutorial não tem rival.
    const nIn = g.s.relations ? incomingMany(g, a.pid).length : g.s.diplomacy && g.s.mode !== 'tutorial' ? incoming(g, a.pid).length : 0;   // com a diplomacia entre várias cidades (rodada 36), as propostas dela
    const peace = !!g.data.scenarios[g.s.scenarioId].peace;   // capítulo 5: corrida sem guerra, sem decretos nem cargos
    this.dipBtn.hidden = g.s.mode === 'tutorial' || peace;
    for (const id of ['btn-decrees', 'btn-posts']) { const b = document.getElementById(id); if (b) b.hidden = peace; }
    this.setText(this.dipBtn, this.t('ui.diplomacy') + (nIn ? ` (${nIn})` : ''));
    this.dipBtn.classList.toggle('pending', nIn > 0);

    // modo (posicionar / atacar-movendo)
    const mode = a.placement ? 'mode.place' : a.mode === 'attackMove' ? 'mode.attackMove' : a.mode === 'scale' ? 'mode.scale' : a.mode === 'land' ? 'mode.land' : a.mode === 'board' ? 'mode.board' : null;
    this.modeEl.hidden = !mode;
    if (mode) this.setText(this.modeEl, this.t(mode, { bld: a.placement ? g.data.buildings[a.placement.type].nameKey : '' }) + ' — ' + this.t('mode.cancelHint') + (a.placement?.type === 'farm' && floodRiskReach(g,a.pid)>=0 ? ' · ' + this.t('ui.floodRisk') : ''));

    this.coach = coachView(a);
    a.tutMarker = markerFor(a, this.coach);
    this.renderSelection();
    const sig = this.signature();
    if (sig !== this.lastSig) { this.lastSig = sig; this.renderCommands(); }
    if (this.coach) this.renderCoach(); else this.renderObjectives();
  }

  setText(e, text) { if (e.textContent !== text) e.textContent = text; }

  setBi(target, key, params) {
    const sig = key + JSON.stringify(params || {}) + this.app.i18n.density + this.app.settings.pronunciation;
    if (target.dataset.sig === sig) return;
    target.dataset.sig = sig;
    target.replaceChildren(bi(this.ctx, key, params, { inline: true, record: false }));
  }

  signature() {
    const a = this.app, g = a.g, p = g.s.players[a.pid];
    setArtContext(g,a.pid);
    const parts = [p.era,portraitRevision(),coldwarArtRevision(),aviationRevision(),warRevision(),this.submenu, a.placement && a.placement.type, a.mode, Object.keys(p.techs).join(), a.i18n.density, a.settings.pronunciation];
    for (const id of a.selection) {
      const e = g.s.entities.get(id);
      if (!e) continue;
      parts.push(id, e.cargo ? e.cargo.length : 0, e.complete, e.queue && e.queue.length, e.route, e.boatId, e.stance, e.kind === 'building' && e.complete ? Math.ceil(10 * e.hp / g.data.buildings[e.type].hp) : 0, onHill(g, e) ? 1 : 0);
    }
    // disponibilidade muda com recursos e população
    for (const r of RESOURCES) parts.push(Math.floor((p.resources[r] || 0) / 10));
    parts.push(popUsed(g, a.pid), popCap(g, a.pid), hasTradeContact(g, a.pid));
    const it = currentItem(this.coach);
    parts.push(it ? this.coach.objective.id + ':' + it.key : '');
    return parts.join('|');
  }

  refreshCommands() { this.lastSig = ''; }

  // ------------------------------------------------------------ seleção

  selected() {
    const a = this.app;
    return [...a.selection].map((id) => a.g.s.entities.get(id)).filter(Boolean);
  }

  renderSelection() {
    const a = this.app, g = a.g;
    const sel = this.selected();
    this.selEl.classList.toggle('naval-selection',sel.length===1&&!!sel[0].ship);
    this.bottom.classList.toggle('selection-empty',!sel.length && !a.placement && !a.mode);
    const key = JSON.stringify(Object.values(a.g.s.players).map(p=>p?.era))+':'+portraitRevision()+':'+coldwarArtRevision()+':'+aviationRevision()+':'+warRevision()+':'+sel.map((e) => e.id).join(',');
    if (key !== this._selKey) { this._selKey = key; this.selEl.replaceChildren(); this._selBuilt = null; }
    if (!sel.length) {
      if (!this._selBuilt) { this.selEl.append(el('p', { class: 'hint', text: this.t('ui.noSelection') })); this._selBuilt = 'empty'; }
      return;
    }
    if (sel.length > 1) {
      if (this._selBuilt) { this.updateMulti(sel); return; }
      const counts = {};
      for (const e of sel) counts[e.type] = (counts[e.type] || 0) + 1;
      const box = el('div', { class: 'multi' });
      for (const [type, n] of Object.entries(counts)) {
        const def = g.data.units[type] || g.data.buildings[type];
        box.append(el('div', { class: 'mitem' }, bi(this.ctx, def.nameKey, null, { record: false }), el('b', { text: '× ' + n })));
      }
      this.selEl.append(el('h3', { text: this.t('ui.selectedCount', { n: sel.length }) }), box);
      this._selBuilt = 'multi';
      return;
    }
    const e = sel[0];
    if (!this._selBuilt) this.buildSingle(e);
    this.updateSingle(e);
  }

  updateMulti() {}

  buildSingle(e) {
    const g = this.app.g;
    const def = e.kind === 'unit' ? localDef(g, e.owner, 'units', e.type) : e.kind === 'building' ? localDef(g, e.owner, 'buildings', e.type) : g.data.nodes[e.type];   // civilizações (rodada 37): o nome e a ficha da região do dono
    const owner = e.owner ? g.s.players[e.owner] : null;
    const head = el('div', { class: 'sel-head' },
      el('h3', {}, bi(this.ctx, e.city ? 'city.' + e.city.id : def.nameKey)),
      owner ? el('span', { class: 'owner', text: this.t(g.data.factions[owner.faction].nameKey)
        + (owner.ruler && g.data.rulers ? ' · ' + this.t(g.data.rulers.rulers[owner.ruler].nameKey) : '')
        + (e.owner === this.app.pid ? ' · ' + this.t('ui.you') : allied(this.app.g, e.owner, this.app.pid) ? ' · ' + this.t('ui.ally') : g.s.relations && !hostile(g, e.owner, this.app.pid) ? ' · ' + this.t('ui.atPeace') : '')
        + (e.type === 'embassy' && e.host && g.s.players[e.host] ? ' · ' + this.t('ui.embassyIn', { f: g.data.factions[g.s.players[e.host].faction].nameKey }) : '') }) : null);   // rodada 36: a paz e a cidade que hospeda a embaixada
    head.prepend(artwork(e.type,owner?.faction || 'lagash',owner && this.app.g.data.factions[owner.faction],e.kind==='unit'));
    const hp=el('progress',{class:'unit-health',max:1,value:1,'aria-label':this.t('ui.hp',{hp:Math.ceil(e.hp||0),max:def.hp||0})});
    if(e.hp!=null)head.append(hp);
    const body = el('div', { class: 'sel-body' });
    const desc = def.descKey ? el('p', { class: 'desc', text: this.t(def.descKey) }) : null;
    const counters = e.kind === 'unit' ? this.counterLine(e.type) : null;   // contra-unidades (rodada 27)
    const actions = el('div', { class: 'sel-actions' });
    if (def.historyRef) actions.append(el('button', { class: 'btn link', onclick: () => this.app.panels.open('history', def.historyRef) }, '📜 ' + this.t('ui.learnMore')));
    const details=el('details',{class:'selection-details'},el('summary',{text:this.t('ui.selectionDetails')}));
    details.append(...[counters,desc,actions].filter(Boolean));
    this.selEl.append(head,body,details);
    this._selBuilt = { body, hp };
  }

  updateSingle(e) {
    const g = this.app.g, a = this.app;
    const body = this._selBuilt.body;
    body.classList.toggle('naval-body',!!e.ship);this.selEl.classList.toggle('naval-selection',!!e.ship);
    const maxHP=e.city?maxHpOf(g,e):(g.data.units[e.type] || g.data.buildings[e.type])?.hp;
    if(maxHP && this._selBuilt.hp){this._selBuilt.hp.value=Math.max(0,e.hp/maxHP);this._selBuilt.hp.setAttribute('aria-label',this.t('ui.hp',{hp:Math.ceil(e.hp),max:maxHP}));}
    const rows = [];
    const en=a.i18n.primary==='en';
    if (e.kind === 'building' && e.city) {
      const c = e.city, P = g.data.provinces, pr = g.s.provinces;
      if (e.owner === pr.neutral) rows.push(this.t(g.data.scenarios[g.s.scenarioId].peace ? (c.kind === 'port' ? 'ui.portOpen' : 'ui.mineFree') : g.data.scenarios[g.s.scenarioId].pacts ? 'ui.cityIndependentPact' : 'ui.cityIndependent'));   // capítulo 5: porto aberto ou mina sem contrato
      else if (g.data.scenarios[g.s.scenarioId].peace) rows.push(this.t('ui.contractTribute', { list: c.tribute || {}, s: P.tribute.every }));   // capítulo 5: contrato, sem lealdade nem guarnição
      else {
        const owner = g.s.players[e.owner];
        const govKey=governorKey(g,e.owner,c.gov);
        rows.push(this.t('ui.cityLoyalty', { n: Math.round(c.loyalty) }), this.t('ui.cityGovernor', { g: govKey }));
        if (e.owner === a.pid) {
          rows.push(this.t('ui.cityTribute', { list: tributeNow(g, e), s: P.tribute.every }));
          rows.push(this.t('ui.cityGarrison', { n: soldiersNear(g, e).own, min: P.loyalty.garrisonMin }));
          rows.push(this.t('ui.cityLoyaltyFall', { n: (loyaltyDecay(g, e) * 60).toFixed(1).replace('.', a.i18n.primary === 'en' ? '.' : ',') }));
        }
        if (c.razed) rows.push(this.t('ui.cityRazed'));
      }
    }
    if(e.owner===a.pid && e.kind==='unit' && !e.path && e.noPath && e.noPath.occ===(g.s.map.occVersion||0) && e.noPath.until>g.s.tick) rows.push(en?'Destination unreachable. Check gates, water and obstacles.':'Destino inacessível. Verifique portões, água e obstáculos.');
    if(e.owner===a.pid && e.kind==='building') {
      if(this.activityGame!==g||this.activityTick!==g.s.tick){this.activityGame=g;this.activityTick=g.s.tick;this.activity=productionActivity(g);}
      const msg=productionMessage(g,e,this.activity,en);if(msg)rows.push(msg);
    }
    if (e.kind === 'unit' && e.net) {   // mercador independente da rede (core/network.js)
      rows.push(this.t('ui.merchantCargo', { good: 'res.' + e.net.cargo }));
      rows.push(...merchantLines(a,e));
    } else if (e.kind === 'unit' && isCarrierClass(g.data.units[e.type].class)) {
      // Barco do cais: rota, fase da viagem e carga (não tem combate nem ordens).
      const T = e.trade || {}, route = T.route && g.data.trade ? g.data.trade.routes[T.route] : null;
      rows.push(this.t('ui.boatRoute', { route: route ? route.nameKey : 'ui.routeNoneShort' }));
      { const cls = g.data.units[e.type].class; rows.push(this.t('ui.status', { s: (cls === 'caravan' ? 'status.caravan.' : cls === 'train' ? 'status.train.' : 'status.boat.') + boatState(e) })); }
      if (T.cargo) rows.push(this.t('ui.cargo', { cargo: T.cargo }));
    } else if (e.kind === 'unit') {
      const max = g.data.units[e.type].hp;
      rows.push(this.t('ui.hp', { hp: Math.ceil(e.hp), max }));
      rows.push(this.t('ui.attackArmor', { atk: unitStat(g, e.owner, e.type, 'attack'), arm: unitStat(g, e.owner, e.type, 'armor') }));
      const ct = this.counterShort(e.type); if (ct) rows.push(ct);   // contra-unidades (rodada 27), sem precisar abrir os detalhes
      if (isTransport(g, e) && seatsOf(g, e)) rows.push(this.t('ui.aboard', { n: e.cargo ? e.cargo.length : 0, max: seatsOf(g, e) }));   // era 7 (rodada 40): também no caminhão
      { const fu = g.data.units[e.type].fuel; if (fu) { rows.push(this.t('ui.fuel') + ': ' + Math.max(0, Math.ceil((e.fuel ?? fu * 10) / 10)) + ' / ' + fu + ' s'); const status=fuelIndicator(e,g.data.units[e.type],g); if(status.refueling)rows.push(this.t('ui.fuel.refueling'));else if(status.returning)rows.push(this.t('ui.fuel.returning'));if(status.low)rows.push(this.t('ui.fuel.low')); } }   // era 9 (rodada 43): o combustível do avião
      if(e.type!=='arquebusier'||e.owner!==a.pid||gunCycle(g,e).phase==='ready')rows.push(this.t('ui.status', { s: repairKeys[repairStage(g,e)] || clayKeys[clayStage(g,e)] || foodKeys[foodStage(g,e)] || constructionKeys[constructionStage(g,e)] || woodStageKey[woodStage(g,e)] || this.statusKey(e) }));
      if(e.type==='arquebusier'&&e.owner===a.pid)rows.push(gunStatusText(gunCycle(g,e),en));
      if(e.ship){const n=dhowCondition(g,e);rows.push(n.repairing?(en?'Repairing at port: +':'Reparando no porto: +')+n.repair+' '+(en?'HP/s':'vida/s'):n.near?(en?'Sheltered at your port':'Protegido no seu porto'):n.storm?(en?'Monsoon damage: −':'Dano da monção: −')+n.loss.toFixed(1)+' '+(en?'HP/s · seek your port':'vida/s · busque seu porto'):(en?'Open sea · approach your port to repair':'Mar aberto · aproxime-se do seu porto para reparar'));}
      if(e.order?.type==='repair'){const target=g.s.entities.get(e.order.target);if(target?.kind==='building'&&target.owner===e.owner)rows.push(this.t('ui.repairCondition',{pct:repairCondition(g,target)}));}
        if(e.order?.type==='build'){
        const site=g.s.entities.get(e.order.target);
        if(site&&site.owner===e.owner&&!site.complete)rows.push(this.t('ui.constructing',{pct:constructionProgress(g,site)}));
      }
      if (e.stance === 'line' && g.data.combat) rows.push(this.t('ui.formation', { arm: shieldWall(g, e), hold: g.data.combat.formation.hold }));
      if (onHill(g, e)) { const rd = reliefDef(g); rows.push('⛰ ' + this.t('ui.onHill', { sight: rd.sight, up: Math.round((rd.downhill - 1) * 100) })); }   // relevo (rodada 31)
      if (e.carry && e.carry.amt > 0) rows.push(this.t('ui.carrying', { n: Math.floor(e.carry.amt), res: 'res.' + e.carry.res }));
    } else if (e.kind === 'building') {
      const def = g.data.buildings[e.type];
      rows.push(this.t('ui.hp', { hp: Math.ceil(e.hp), max: e.city?maxHpOf(g,e):def.hp }));
      if (!e.complete) rows.push(this.t('ui.constructing', { pct: Math.floor((100 * e.progress) / buildTimeOf(g, e.owner, e.type)) }));
      if (def.farm && !def.work) rows.push(this.t('ui.fertility', { pct: Math.round(farmFertility(g, e) * 100) }));
      if (def.farm && !def.work && e.complete) rows.push(this.t('ui.salt', { pct: Math.round((e.salt || 0) * 100), yieldPct: Math.round(farmYield(g, e) * 100) }));
      if (def.work && e.complete) {
        // Campo de outro tipo: rendimento efetivo e, no palmeiral, as palmeiras jovens.
        rows.push(this.t('ui.yield', { pct: Math.round(farmYield(g, e) * 100) }));
        const mat = orchardMaturity(g, e);
        if (mat !== null && mat < 1) rows.push(this.t('ui.maturing', { pct: Math.round(mat * 100) }));
      }
      if (def.beer && e.complete && e.owner) {
        // Cervejaria: rações em vigor (quanto falta) ou o estoque mínimo que falta.
        const left = Math.ceil(((g.s.players[e.owner].beerUntil || 0) - g.s.tick) / 10);
        rows.push(left > 0 ? this.t('ui.beerOn', { s: left }) : this.t('ui.beerOff', { n: def.beer.minFood }));
      }
      if (def.reactor && e.complete && e.owner) rows.push(this.t((g.s.players[e.owner].reactorUntil || 0) > g.s.tick ? 'ui.reactorOn' : 'ui.reactorOff'));   // era 10 (rodada 44): a Usina nuclear
      rows.push(...spaceRows(g, e, a.pid, (k, p) => this.t(k, p)));   // capítulo 7 (rodada 49): confiabilidade, último lançamento, Lua à vista
      rows.push(...chipsRows(g, e, a.pid, (k, p) => this.t(k, p)));   // capítulo 8 (rodada 50): rendimento, último lote, sala limpa, água
      if (def.trains && def.trains.some((t) => g.data.units[t] && g.data.units[t].orbit) && e.owner) {   // era 10 (rodada 44): a Base de lançamento
        const left = Math.ceil(((g.s.players[e.owner].satUntil || 0) - g.s.tick) / 10);
        if (left > 0) rows.push(this.t('ui.satellite', { s: left }));
      }
      if (def.farm && e.complete) {
        // Estação: alagado pela cheia, ou quanto a fase rende neste campo (core/seasons.js).
        const st = farmSeasonState(g, e);
        if (st) rows.push(this.t('ui.farmSeason.' + st, { pct: Math.round(seasonMultOf(g, e) * 100) }));
      }
      if (def.popCap && e.complete) rows.push(this.t('ui.housing', { n: def.popCap }));
      if (def.dropoff) rows.push(this.t('ui.dropoff', { list: def.dropoff.map((r) => this.t('res.' + r)).join(', ') }));
      if (e.city && e.city.kind === 'port' && e.city.price) for (const [r, v] of Object.entries(e.city.price)) rows.push(this.t('ui.portPrice', { res: 'res.' + r, n: Math.round(v * 100) }));   // capítulo 5: o preço que o porto paga agora
      if (def.converts && e.complete) rows.push(this.t(e.idle === 'hands' ? 'ui.millNoHands' : e.idle === 'input' ? 'ui.millNoInput' : 'ui.millRunning', { give: def.converts.in, get: def.converts.out, s: def.converts.every }));   // capítulo 5: a fiação
      if (e.city && e.city.kind && e.city.kind !== 'port' && e.owner === a.pid && g.s.map.rail) rows.push(this.t(e.city.unserved ? 'ui.contractNoRail' : 'ui.contractRail'));
      if (def.trade && e.complete && g.data.trade) {
        // Rota escolhida, termos, duração estimada da viagem e fase do barco.
        const route = e.route ? g.data.trade.routes[e.route] : null;
        if (!route) rows.push(this.t('ui.routeNone'));
        else {
          rows.push(this.t(route.free ? 'ui.routeActiveFree' : 'ui.routeActive', { route: route.nameKey, give: route.give, get: route.get, s: tripTime(g, e, e.route) ?? '?' }));   // frete: não leva nada
          { const cr = carrierOf(g, e); rows.push(this.t(cr === 'caravan' ? 'ui.caravanState' : cr === 'train' ? 'ui.trainState' : 'ui.boatState', { s: (cr === 'caravan' ? 'status.caravan.' : cr === 'train' ? 'status.train.' : 'status.boat.') + boatState(boatOf(g, e)) })); }
          if (e.tradeBlocked) rows.push(this.t('ui.tradeBlocked'));
          if (e.aground) rows.push(this.t(seaClosed(g) ? 'ui.seaClosed' : 'ui.boatsAground'));
        }
      }
      if (e.type === 'monument' && e.complete && e.owner) rows.push(this.t('ui.monumentHold', { n: Math.min(g.s.players[e.owner].monumentHold, def.victoryHold), max: def.victoryHold }));
    } else {
      rows.push(this.t('ui.amount', { n: Math.ceil(e.amount), res: 'res.' + g.data.nodes[e.type].resource }));
    }
    const counter=e.kind==='unit'?this.counterShort(e.type):null;
    const summary=e.city?rows.slice(0,2):rows.filter(r=>!counter||r!==counter);
    if(e.city&&e.owner===a.pid&&!g.data.scenarios[g.s.scenarioId].peace){const st=cityCondition(g,e);summary.push((st.risk?'⚠ ':st.falling?'↓ ':'↑ ')+(en?'Loyalty trend: ':'Tendência: ')+(st.drift>=0?'+':'')+st.drift.toFixed(1)+(en?'/min · Garrison ':'/min · Guarnição ')+st.guard+'/'+st.required);}
    const coldStatus=coldwarStatus(g,e,a.pid,en);
    const html = rows.join('\n')+(e.ship?JSON.stringify(passengerGroups(g,e)):'')+JSON.stringify(coldStatus);
    if (body.dataset.txt !== html) {
      body.dataset.txt = html;
      const counterOpen=body.querySelector('.counter-details')?.open||false;
      body.replaceChildren(...summary.map((r) => el('div', { text: r })));
      if(counter){const detail=el('details',{class:'counter-details'},el('summary',{text:en?'Combat strengths and weaknesses':'Vantagens e fraquezas em combate'}),el('div',{text:counter}));detail.open=counterOpen;body.append(detail);}
      if(coldStatus.length)body.prepend(statusStrip(coldStatus));
      if(e.ship&&seatsOf(g,e))body.append(passengerRoster(g,e,k=>this.t(k),en));
      if(e.city&&rows.length>2)body.append(el('details',{},el('summary',{text:en?'Tribute and condition':'Tributo e condição'}),...rows.slice(2).map(r=>el('div',{text:r}))));
    }
    // fila de produção
    if (e.kind === 'building' && e.owner === a.pid) {
      let q = this.selEl.querySelector('.queue');
      if (!q) { q = el('div', { class: 'queue' }); body.after(q); }
      const sig = e.queue.map((x) => x.type).join();
      if (q.dataset.sig !== sig) {
        q.dataset.sig = sig;
        q.replaceChildren(...e.queue.map((item, i) => {
          const def = localDef(g, e.owner, item.kind === 'unit' ? 'units' : 'techs', item.type);
          return el('div', { class: 'qitem' },
            el('span', { class: 'qname', text: this.t(def.nameKey) }),
            el('span', { class: 'bar' }, el('span', { class: 'fill' })),
            el('button', { class: 'btn x', title: this.t('ui.cancel'), 'aria-label': this.t('ui.cancel') + ' ' + this.t(def.nameKey), onclick: () => enqueue(g, { type: 'cancel', player: a.pid, buildingId: e.id, index: i }) }, '✕'));
        }));
      }
      e.queue.forEach((item, i) => {
        const total = item.kind === 'unit' ? g.data.units[item.type].trainTime : g.data.techs[item.type].time;
        const f = q.children[i] && q.children[i].querySelector('.fill');
        if (f) f.style.width = `${Math.round(100 * (1 - item.remaining / total))}%`;
      });
    }
  }

  statusKey(u) {
    const o = u.order;
    if (!o) return 'status.idle';
    if (o.type === 'gather') return o.phase === 'drop' ? 'status.returning' : 'status.gathering';
    if (o.type === 'scale') return o.up ? 'status.scaleUp' : 'status.scaling';
    if(['worker','spearman','wagon'].includes(u.type)&&o.type==='attack')return u.path?'status.combat.approach':'status.combat.fighting';
    return { move: 'status.moving', attackMove: 'status.attackMove', attack: 'status.attacking', build: 'status.building', repair: 'status.repairing', board: 'status.boarding', land: 'status.landing' }[o.type] || 'status.idle';
  }

  // ------------------------------------------------------------ comandos

  commandList() {
    const a = this.app, g = a.g, pid = a.pid, p = g.s.players[pid];
    const sel = this.selected().filter((e) => e.owner === pid);
    const cmds = [];
    if (a.placement || a.mode) {
      cmds.push({ id: 'cancel', key: 'cmd.cancel', edu: true, run: () => a.intents.cancel(), ok: true });
      return cmds;
    }
    // Capítulo 3: uma cidade independente pode ser trazida por acordo (core/provinces.js).
    const foreign = this.selected().find((e) => e.city && e.owner !== pid);
    const peaceScn = !!g.data.scenarios[g.s.scenarioId].peace;   // capítulo 5: contrato com a mina; o porto é de todos
    if (foreign && g.data.provinces.pact && !(peaceScn && foreign.city.kind === 'port')) {
      const st = pactStatus(g, pid, foreign);
      if (!st.hidden) cmds.push({ id: 'pact', key: peaceScn ? 'cmd.contract' : 'cmd.pact', edu: true, ok: st.ok, reasons: st.reasons, cost: pactCost(g, pid), descKey: peaceScn ? 'cmd.contract.desc' : 'cmd.pact.desc', historyRef: peaceScn ? 'h.collieries' : g.data.provinces.pact.historyRef,
        run: () => enqueue(g, { type: 'pact', player: pid, buildingId: foreign.id }) });
    }
    // Diplomacia entre várias cidades (rodada 36, core/relations.js): a embaixada do aliado na sua cidade pode ser
    // atacada, e isso é traição. Pede dois cliques; o segundo manda os seus soldados de perto contra ela.
    const emb = this.selected().find((e) => e.kind === 'building' && e.type === 'embassy' && e.owner !== pid && e.host === pid);
    if (emb && g.s.relations) {
      const st = betrayStatus(g, pid, emb), armed = this.betrayArmed === emb.id && g.s.tick - (this.betrayArmedAt || 0) < 100;
      cmds.push({ id: 'betray', key: armed ? 'cmd.betrayConfirm' : 'cmd.betray', edu: true, ok: st.ok, reasons: st.reasons, descKey: 'cmd.betray.desc', historyRef: 'h.envoys',
        run: () => {
          if (!armed) { this.betrayArmed = emb.id; this.betrayArmedAt = g.s.tick; this.refreshCommands(); return; }
          this.betrayArmed = null;
          const ex = emb.x + emb.size / 2, ey = emb.y + emb.size / 2;
          const near = [...g.s.entities.values()].filter((u) => u.kind === 'unit' && u.owner === pid && !u.aboard && !u.ship && !isCarrierClass(g.data.units[u.type].class) && !g.data.units[u.type].buildRate && !isEngine(g, u) && Math.hypot(u.x - ex, u.y - ey) <= 14).map((u) => u.id);
          enqueue(g, { type: 'betray', player: pid, targetId: emb.id, unitIds: near });
          a.eduAction('cmd.betray');
        } });
    }
    if (!sel.length) return cmds;
    const units = sel.filter((e) => e.kind === 'unit' && !isCarrierClass(g.data.units[e.type].class));   // barco e caravana não recebem ordens
    if (units.length) {
      const workers = units.filter((u) => g.data.units[u.type].buildRate);
      const military = units.filter((u) => !g.data.units[u.type].buildRate && !isEngine(g, u));
      if (workers.length && BUILD_MENUS.includes(this.submenu)) {
        const page = BUILD_MENUS.indexOf(this.submenu);
        for (const type of BUILD_PAGES[page]) {
          const def = localDef(g, pid, 'buildings', type);
          const st = buildingStatus(g, pid, type);
          if (st.hidden) continue;   // o Templo em terraço não existe no capítulo 2
          cmds.push({ id: 'build:' + type, key: def.nameKey, edu: true, cost: getCost(g, pid, 'building', type), ok: st.ok, reasons: st.reasons, descKey: def.descKey, historyRef: def.historyRef,
            run: () => { a.intents.startPlacement(type); this.submenu = null; a.eduAction('cmd.build'); } });
        }
        if (page < BUILD_PAGES.length - 1) cmds.push({ id: 'buildMore', key: 'cmd.buildMore', edu: true, ok: true, descKey: page === 0 ? 'cmd.buildMore.desc' : 'cmd.buildMore2.desc', run: () => { this.submenu = BUILD_MENUS[page + 1]; this.refreshCommands(); } });
        if (page > 0) cmds.push({ id: 'buildPrev', key: 'cmd.buildPrev', edu: true, ok: true, run: () => { this.submenu = BUILD_MENUS[page - 1]; this.refreshCommands(); } });
        cmds.push({ id: 'back', key: 'cmd.back', edu: true, ok: true, run: () => { this.submenu = null; this.refreshCommands(); } });
        return cmds;
      }
      if (workers.length) cmds.push({ id: 'build', key: 'cmd.build', edu: true, ok: true, descKey: 'cmd.build.desc', run: () => { this.submenu = 'build'; this.refreshCommands(); } });
      if (military.length) cmds.push({ id: 'attackMove', key: 'cmd.attackMove', edu: true, ok: true, descKey: 'cmd.attackMove.desc', run: () => { a.mode = 'attackMove'; this.refreshCommands(); } });
      // Formação em linha (data/combat.json): um botão que liga e desliga para os soldados selecionados.
      const soldiers = g.data.combat ? military.filter((u) => canForm(g, u)) : [];
      if (soldiers.length) {
        const all = soldiers.every((u) => u.stance === 'line');
        cmds.push({ id: 'formation', key: 'cmd.formation', edu: true, ok: true, active: all, activeKey: 'ui.formationOn', descKey: 'cmd.formation.desc', historyRef: g.data.combat.formation.historyRef,
          run: () => { enqueue(g, { type: all ? 'loose' : 'formation', player: pid, unitIds: soldiers.map((u) => u.id) }); a.eduAction('cmd.formation'); } });
      }
      // Escada e torre (data/units.json, bloco scale): escolher o tramo rival; o botão direito faz o mesmo.
      if (g.data.combat && g.data.combat.scale && units.some((u) => isEngine(g, u))) {
        cmds.push({ id: 'scale', key: 'cmd.scale', edu: true, ok: true, descKey: 'cmd.scale.desc', historyRef: g.data.combat.scale.historyRef, run: () => { a.mode = 'scale'; this.refreshCommands(); } });
      }
      // Capítulo 4: embarque e desembarque (core/navy.js). Era 7 (rodada 40): o caminhão também, com os textos dele.
      if (navyOn(g)) {
        const carriers = units.filter((u) => isTransport(g, u) && seatsOf(g, u) > 0);
        const trucks = carriers.length > 0 && carriers.every((u) => !u.ship);
        // Era 9 (rodada 43): o avião de transporte e o porta-aviões, com os textos e as fichas deles.
        const takesAir = (u) => (g.data.units[u.type].carries || []).includes('air');
        const planes = carriers.length > 0 && carriers.every((u) => g.data.units[u.type].air);
        const helis = planes && carriers.every((u) => g.data.units[u.type].landRadius);   // era 10 (rodada 44): o helicóptero de carga
        const decks = carriers.length > 0 && carriers.every(takesAir);
        const kind = decks ? 'carrier' : helis ? 'heli' : planes ? 'plane' : trucks ? 'truck' : null;
        const ref = decks ? 'h.carrier' : helis ? 'h.airmobile' : planes ? 'h.airlift' : trucks ? 'h.marneTaxis' : 'h.landings';
        if (carriers.some((u) => u.cargo && u.cargo.length)) cmds.push({ id: 'land', key: 'cmd.land', edu: true, ok: true, descKey: kind ? 'cmd.land.' + kind + '.desc' : 'cmd.land.desc', historyRef: ref, run: () => { a.mode = 'land'; this.refreshCommands(); } });
        if (carriers.length && !decks) {
          const can = carriers.some((u) => seatsFree(g, u) > 0 && nearbyTroops(g, u).length > 0);
          cmds.push({ id: 'callTroops', key: 'cmd.callTroops', edu: true, ok: can, reasons: can ? [] : [{ key: 'why.noTroopsNear' }], descKey: helis ? 'cmd.callTroops.heli.desc' : planes ? 'cmd.callTroops.plane.desc' : trucks ? 'cmd.callTroops.truck.desc' : 'cmd.callTroops.desc', historyRef: ref, run: () => a.intents.callTroops() });
        }
        if (units.some((u) => isBoardable(g, u))) {
          const air = units.every((u) => g.data.units[u.type].class === 'air');   // aviões escolhidos: só o porta-aviões os leva
          const mine = [...g.s.entities.values()].filter((e) => e.kind === 'unit' && e.owner === pid && isTransport(g, e) && takesAir(e) === air);
          const free = mine.some((e) => seatsFree(g, e) > 0), anyTruck = mine.some((e) => !e.ship);
          cmds.push({ id: 'board', key: 'cmd.board', edu: true, ok: free, reasons: free ? [] : [{ key: air ? 'why.noCarrier' : anyTruck ? 'why.noTransport' : 'why.noShip' }], descKey: air ? 'cmd.board.carrier.desc' : anyTruck ? 'cmd.board.truck.desc' : 'cmd.board.desc', historyRef: air ? 'h.carrier' : anyTruck ? 'h.marneTaxis' : 'h.landings', run: () => { a.mode = 'board'; this.refreshCommands(); } });
        }
      }
      cmds.push({ id: 'stop', key: 'cmd.stop', edu: true, ok: true, run: () => enqueue(g, { type: 'stop', player: pid, unitIds: units.map((u) => u.id) }) });
      return cmds;
    }
    const b = sel.find((e) => e.kind === 'building');
    if (!b) return cmds;
    const def = g.data.buildings[b.type];
    if (!b.complete) {
      cmds.push({ id: 'cancelBuild', key: 'cmd.cancelBuild', ok: true, descKey: 'cmd.cancelBuild.desc', run: () => enqueue(g, { type: 'cancel', player: pid, buildingId: b.id }) });
      return cmds;
    }
    // Cidade submetida (core/provinces.js): quem governa, a muralha e a lista do reino.
    if (b.city && !g.data.scenarios[g.s.scenarioId].peace) {   // capítulo 5: a mina com contrato não tem governador nem muralha
      const P = g.data.provinces, fdef = g.data.factions[p.faction], front = frontCities(g);   // capítulo 6 (rodada 48): na vila da frente, só a lista das vilas
      if (!front) for (const [kind, gd] of Object.entries(P.governors)) {
        const st = governorStatus(g, pid, b, kind);
        cmds.push({ id: 'gov:' + kind, key:governorKey(g,b.owner,kind), edu: true, ok: st.ok, active: !!st.active, reasons: st.reasons, cost: gd.cost, descKey:kind==='local'&&fdef.architecture==='banco'?'gov.local.ml.desc':gd.descKey, historyRef:kind==='local'&&fdef.architecture==='banco'?'h.banco':gd.historyRef,
          run: () => enqueue(g, { type: 'governor', player: pid, buildingId: b.id, kind }) });
      }
      if (!front) {
      const rz = razeStatus(g, pid, b);
      cmds.push({ id: 'raze', key: 'cmd.razeWalls', edu: true, ok: rz.ok, active: !!rz.active, reasons: rz.reasons, cost: P.raze.cost, descKey: 'cmd.razeWalls.desc', historyRef: P.raze.historyRef,
        run: () => {
          const en=a.i18n.primary==='en';
          a.panels.frame('cmd.razeWalls',el('p',{text:this.t('cmd.razeWalls.desc')}),
            el('p',{text:(en?'Loyalty: ':'Lealdade: ')+P.raze.loyalty+' · '+(en?'Maximum health: ':'Vida máxima: ')+Math.round(P.raze.hpMult*100)+'%'}),
            el('button',{class:'btn',text:en?'Keep walls':'Manter muralhas',onclick:()=>a.panels.close()}),
            el('button',{class:'btn danger-command',text:this.t('cmd.razeWalls'),onclick:()=>{enqueue(g,{type:'razeWalls',player:pid,buildingId:b.id});a.panels.close();}}));
        } });
      }
      cmds.push({ id: 'cities', key: 'cmd.cities', edu: true, ok: true, descKey: 'cmd.cities.desc', historyRef: P.historyRef, run: () => a.panels.open('cities') });
    }
    const queueFull = b.queue.length >= 5 ? [{ key: 'why.queueFull' }] : [];   // o cadeado diz tudo o que falta, inclusive a fila
    for (const type of def.trains || []) {
      const u = localDef(g, pid, 'units', type);
      const st = unitStatus(g, pid, type);
      if (st.hidden) continue;   // unidade de outro capítulo
      cmds.push({ id: 'train:' + type, key: 'cmd.train', params: { unit: u.nameKey }, labelKey: u.nameKey, edu: true, cost: getCost(g, pid, 'unit', type), ok: st.ok && b.queue.length < 5, reasons: [...st.reasons, ...queueFull], descKey: u.descKey, historyRef: u.historyRef,
        run: () => { enqueue(g, { type: 'train', player: pid, buildingId: b.id, unitType: type }); a.eduAction('cmd.trainVerb'); } });
    }
    for (const tech of def.researches || []) {
      const t = localDef(g, pid, 'techs', tech);
      if (p.techs[tech]) continue;
      const st = techStatus(g, pid, tech);
      if (st.hidden) continue;   // técnica de outro capítulo
      cmds.push({ id: 'research:' + tech, key: 'cmd.research', params: { tech: t.nameKey }, labelKey: t.nameKey, edu: true, research: true, advancement: t.advancement, cost: getCost(g, pid, 'tech', tech), ok: st.ok && b.queue.length < 5, reasons: [...st.reasons, ...queueFull], descKey: t.descKey, historyRef: t.historyRef,
        note: knownByLegacy(g, pid, tech) ? (((LR) => LR.knownKey || (LR.acrossFactions ? 'ui.knownByLegacySide' : 'ui.knownByLegacy'))((g.s.campaign && g.data.campaigns[g.s.campaign.campaignId].legacy) || {})) : knownByContact(g, pid, tech) ? 'ui.knownByContact' : (t.excludes || []).length ? { key: 'ui.excludes', params: { tech: t.excludes.map((x) => this.t(g.data.techs[x].nameKey)).join(', ') } } : null,
        run: () => { enqueue(g, { type: 'research', player: pid, buildingId: b.id, techId: tech }); a.eduAction('cmd.researchVerb'); } });
    }
    if (b.type === 'center') cmds.push({ id: 'decrees', key: 'cmd.decrees', edu: true, ok: true, descKey: 'cmd.decrees.desc', run: () => a.panels.open('decrees') });
    if (b.type === 'center' && g.s.provinces) cmds.push({ id: 'cities', key: 'cmd.cities', edu: true, ok: true, descKey: 'cmd.cities.desc', historyRef: g.data.provinces.historyRef, run: () => a.panels.open('cities') });
    // Cargos (data/people.json): a construção de um ofício abre o painel
    if (g.data.people && b.complete && Object.values(g.data.people.posts).some((x) => x.building === b.type)) cmds.push({ id: 'posts', key: 'cmd.posts', edu: true, ok: true, descKey: 'cmd.posts.desc', run: () => a.panels.open('posts') });
    if (b.type === 'center' && g.s.mode !== 'tutorial') cmds.push({ id: 'diplomacy', key: 'cmd.diplomacy', edu: true, ok: true, descKey: 'cmd.diplomacy.desc', historyRef: 'h.oaths', run: () => a.panels.open('diplomacy') });
    // Mercado (data/buildings.json, bloco `market`): as trocas ficam no painel
    if (def.market && b.complete) cmds.push({ id: 'market', key: 'cmd.market', edu: true, ok: true, descKey: 'cmd.market.desc', historyRef: def.historyRef, run: () => a.panels.open('market') });
    if (def.trade && g.data.trade) {
      // Um botão por destino (o escolhido fica marcado) e um para fechar a rota.
      for (const id of routesOf(g, b)) {
        const r = routeDef(g, id);   // a rota da embaixada (rodada 36) é feita na hora, com o nome da cidade aliada
        const st = routeStatus(g, pid, b, id);
        cmds.push({ id: 'route:' + id, key: r.nameKey, edu: true, ok: st.ok, active: !!st.active, reasons: st.reasons, descKey: r.descKey, historyRef: r.historyRef,
          note: { key: r.free ? 'ui.routeTermsFree' : 'ui.routeTerms', params: { give: r.give, get: routeYield(g, b, id) || r.get, s: tripTime(g, b, id) ?? '?' } },
          run: () => { enqueue(g, { type: 'setRoute', player: pid, buildingId: b.id, route: id }); a.eduAction('cmd.setRoute'); } });
      }
      if (b.route) cmds.push({ id: 'routeClose', key: 'cmd.closeRoute', edu: true, ok: true, descKey: 'cmd.closeRoute.desc', run: () => enqueue(g, { type: 'setRoute', player: pid, buildingId: b.id, route: null }) });
    }
    if ((def.trains || []).length) cmds.push({ id: 'rally', key: 'cmd.rallyHint', ok: true, info: true, run: () => this.showInfo({ key: 'cmd.rallyHint', descKey: 'cmd.rally.desc', ok: true }) });
    // Reparo (data/combat.json): chama os trabalhadores livres mais próximos, até três.
    if (needsRepair(g, b)) {
      const crew = () => [...g.s.entities.values()]
        .filter((e) => e.kind === 'unit' && e.owner === pid && g.data.units[e.type].buildRate && !(e.order && (e.order.type === 'build' || e.order.type === 'repair')))
        .sort((u1, u2) => (u1.order ? 1 : 0) - (u2.order ? 1 : 0) || Math.hypot(u1.x - b.x, u1.y - b.y) - Math.hypot(u2.x - b.x, u2.y - b.y) || u1.id - u2.id)
        .slice(0, 3);
      const can = crew().length > 0;
      cmds.push({ id: 'repair', key: 'cmd.repair', edu: true, ok: can, reasons: can ? [] : [{ key: 'why.noWorkers' }], cost: repairCostNow(g, b), descKey: 'cmd.repair.desc', historyRef: g.data.combat.repair.historyRef,
        run: () => { enqueue(g, { type: 'repair', player: pid, targetId: b.id, unitIds: crew().map((u) => u.id) }); a.eduAction('cmd.repair'); } });
    }
    return cmds;
  }

  // Botão que o tutorial manda usar agora (o primeiro da lista do guia que está na tela).
  focusId(cmds) {
    const it = currentItem(this.coach);
    return it && it.focus ? it.focus.find((f) => cmds.some((c) => c.id === f)) || null : null;
  }

  renderCommands() {
    const a = this.app;
    const cmds = this.commandList();
    this.cmds = cmds;
    this.bottom.classList.toggle('few-commands',cmds.length>0&&cmds.length<=4);
    const kb = a.keybinds;
    const focus = this.focusId(cmds);
    const focusedIdx = [...this.cmdGrid.children].indexOf(document.activeElement);
    this.cmdInfo.replaceChildren();this.cmdHelp.hidden=true;this.cmdWrap.classList.toggle('commands-empty',!cmds.length);
    this.cmdGrid.replaceChildren(...cmds.map((c, i) => {
      const label = c.labelKey ? c.labelKey : c.key;
      const btn = el('button', {
        class: 'cmd' + (c.ok ? '' : ' disabled') + (c.active ? ' active' : '') + (c.research ? ' research' : '') + (c.advancement ? ' advancement' : '') + (c.id === focus ? ' tut-focus' : ''),
        'aria-disabled': c.ok ? null : 'true',
        'aria-pressed': c.active ? 'true' : null,
        'data-slot': i,
        'data-id': c.id,
        onclick: () => this.trigger(i),
        onfocus: () => this.showInfo(c),
        onmouseenter: () => this.showInfo(c),
      });
      const verb = c.params && (c.key === 'cmd.train' || c.key === 'cmd.research') ? el('span', { class: 'verb' }, bi(this.ctx, c.key === 'cmd.train' ? 'cmd.trainVerb' : 'cmd.researchVerb', null, { inline: true, speak: false, record: false })) : null;
      btn.append(...[
        el('span', { class: 'hk', text: kb.label('cmd' + i) }),
        verb,
        c.edu ? bi(this.ctx, label, null, { speak: false, record: false }) : el('span', { class: 'bi' }, el('span', { class: 'm', text: this.t(label) })),
        c.cost ? costEl(this.ctx, c.cost, a.g.s.players[a.pid]) : null,
        c.id === focus ? el('span', { class: 'sr', text: ' (' + this.t('tut.focusHint') + ')' }) : null,
        c.active ? el('span', { class: 'sr', text: ' (' + this.t(c.activeKey || 'ui.routeCurrent') + ')' }) : null,
        c.ok || c.active ? null : el('span', { class: 'lock', 'aria-hidden': 'true', title: '', 'data-lock': c.id, text: '🔒', onmouseenter: (ev) => this.lockTip.open(c, ev.currentTarget) })].filter(Boolean));
      commandArtwork(btn,c,a);
      return btn;
    }));
    this.lockTip.sync(cmds, this.cmdGrid);
    if (focusedIdx >= 0 && this.cmdGrid.children[focusedIdx]) this.cmdGrid.children[focusedIdx].focus();
    if (!cmds.length) this.cmdInfo.replaceChildren();
  }

  trigger(i) {
    // Recalcula na hora: o atalho pode chegar antes da próxima atualização do HUD.
    if (this.signature() !== this.lastSig) { this.lastSig = this.signature(); this.renderCommands(); }
    const c = this.cmds && this.cmds[i];
    if (!c) return;
    if (!c.ok) { this.showInfo(c, true); this.app.sound.play('error'); return; }
    this.app.sound.play('click');
    c.run();
    this.refreshCommands();
  }

  // Informação do comando: aparece por foco, clique ou mouse (não depende só do mouse).
  showInfo(c, emphasize = false) {
    this.cmdHelp.hidden=false;if(emphasize)this.cmdHelp.open=true;
    const parts = [];
    const label = c.labelKey || c.key;
    parts.push(el('div', { class: 'ci-title' }, bi(this.ctx, label, null, { record: true })));
    if (c.descKey) parts.push(el('p', { text: this.t(c.descKey) }));
    if (c.id && c.id.startsWith('train:')) { const line = this.counterLine(c.id.slice(6)); if (line) parts.push(line); }
    if (c.note) parts.push(el('p', { class: 'small', text: typeof c.note === 'string' ? this.t(c.note) : this.t(c.note.key, c.note.params) }));
    if (!c.ok && c.reasons && c.reasons.length) {
      parts.push(el('ul', { class: 'reasons' + (emphasize ? ' emph' : '') }, ...c.reasons.map((r) => el('li', { text: '✕ ' + this.t(r.key, r.params) }))));
    }
    if (c.historyRef) parts.push(el('button', { class: 'btn link', onclick: () => this.app.panels.open('history', c.historyRef) }, '📜 ' + this.t('ui.learnMore')));
    this.cmdInfo.replaceChildren(...parts);
  }

  // Contra-unidades (rodada 27): contra quem a unidade é forte e quem é forte contra ela, entre as unidades do capítulo
  // (core/rules.js, counterInfo), com o multiplicador e a ficha.
  counterLine(type) {
    const g = this.app.g;
    if (!g || !g.data.units[type]) return null;
    const { strong, weak } = counterInfo(g, type);
    if (!strong.length && !weak.length) return null;
    const en = this.app.i18n.primary === 'en';
    const item = (c) => this.t(c.loose ? 'ui.vsLoose' : 'ui.vsItem', { unit: g.data.units[c.type].nameKey, m: en ? String(c.mult) : String(c.mult).replace('.', ',') });
    const text = [strong.length ? this.t('ui.strongVs', { list: strong.map(item).join('; ') }) : '', weak.length ? this.t('ui.weakVs', { list: weak.map(item).join('; ') }) : ''].filter(Boolean).join(' ');
    const ref = ((g.data.combat || {}).counters || {}).historyRef;
    return el('p', { class: 'small counters' }, text, ref ? el('button', { class: 'btn link', onclick: () => this.app.panels.open('history', ref) }, ' 📜') : null);
  }

  // Versão curta para o painel da unidade (rodada 27): "Forte: … · Fraco: …".
  counterShort(type) {
    const g = this.app.g;
    if (!g || !g.data.units[type]) return null;
    const { strong, weak } = counterInfo(g, type);
    if (!strong.length && !weak.length) return null;
    const en = this.app.i18n.primary === 'en';
    const nm = (c) => this.t(g.data.units[c.type].nameKey) + ' ×' + (en ? String(c.mult) : String(c.mult).replace('.', ',')) + (c.loose ? ' ' + this.t('ui.vsLooseShort') : '');
    return this.t('ui.countersShort', { strong: strong.length ? strong.map(nm).join(', ') : '–', weak: weak.length ? weak.map(nm).join(', ') : '–' });
  }

  flashReason(key, params = null) {
    if (!key) return;
    this.notify({ key, params, level: 'warn' }, true);
  }

  // ------------------------------------------------------------ notificações

  notify(ev, force = false) {
    const now = performance.now();
    const tkey = ev.key + JSON.stringify(ev.params || {});
    const gap = ev.quiet ? 45000 : 12000;
    if (!force && now - (this.throttle.get(tkey) || -1e9) < gap) return;
    this.throttle.set(tkey, now);
    const g = this.app.g;
    this.log.unshift({ key: ev.key, params: ev.params, level: ev.level, time: g ? g.s.tick / 10 : 0 });
    if (this.log.length > 150) this.log.pop();
    const sym = ev.level === 'warn' ? '⚠' : ev.level === 'good' ? '✓' : '•';
    const item = el('div', { class: 'notif ' + (ev.level || 'info'), role: 'status' },
      el('span', { class: 'sym', 'aria-hidden': 'true', text: sym }),
      bi(this.ctx, ev.key, ev.params));
    if (ev.x !== undefined) {
      item.classList.add('clickable');
      item.title = this.t('ui.jumpTo');
      item.addEventListener('click', () => this.app.intents.jumpTo(ev.x, ev.y));
    }
    if (ev.open) {
      // Aviso que abre um painel (proposta diplomática recebida).
      item.classList.add('clickable');
      item.title = this.t('ui.openPanel');
      item.addEventListener('click', () => this.app.panels.open(ev.open));
    }
    const weather=/^msg\.(season\.|climate\.|floodSoon|floodedFarms)/.test(ev.key);
    if(weather){
      // Preserve all messages in history, but show only the current weather group.
      const previous=this.notifs.querySelector('[data-weather]');
      const sameFlood=ev.key==='msg.floodedFarms' && previous?.dataset.key==='msg.season.flood';
      if(sameFlood){previous.append(el('div',{class:'weather-detail'},bi(this.ctx,ev.key,ev.params)));return;}
      if(previous)previous.remove();
      item.dataset.weather='true';item.dataset.key=ev.key;
    }
    this.notifs.prepend(item);
    while (this.notifs.children.length > 4) this.notifs.lastChild.remove();
    setTimeout(() => item.classList.add('fade'), 7000);
    setTimeout(() => item.remove(), 8000);
  }

  // ------------------------------------------------------------ objetivos

  toggleObjectives() {
    const collapsed=this.objectives.classList.toggle('collapsed');
    this.objectives.querySelector('.objective-toggle')?.setAttribute('aria-expanded',String(!collapsed));
  }

  renderObjectives() {
    const g = this.app.g;
    const m = currentMission(g);
    const c = g.s.campaign;
    const scn = g.data.scenarios[g.s.scenarioId];
    const gd = g.s.guedena || { owner: 0, counts: {} };
    const dipState = g.s.diplomacy && g.s.mode !== 'tutorial' && !g.data.scenarios[g.s.scenarioId].peace && diplomacyOn(g) ? this.dipStateText(g) : '';   // capítulo 5 e quatro cidades (rodada 30): sem diplomacia
    const sig = JSON.stringify(c && c.objectives) + g.s.scenarioId + this.app.i18n.density + JSON.stringify([gd.owner, gd.counts, dipState]);
    if (this.objectives.dataset.sig === sig) return;
    this.objectives.dataset.sig = sig;
    this.objectives.classList.remove('coach');
    const items = [];
    items.push(el('h3', {}, bi(this.ctx, 'ui.objectives.title', null, { record: false })));
    items.push(el('div', { class: 'mode-badge ' + scn.mode, text: this.t('mode.' + scn.mode) }));
    // Conduta da IA na partida livre (rodada 29; data/conducts.json): à vista, logo abaixo do selo (o fim do painel vai
    // para "Outros objetivos e regras", fechado); o que ela prioriza fica na dica.
    const conducts = g.s.players.filter((p) => p && p.conduct && p.controller === 'ai' && g.data.conducts && g.data.conducts.conducts[p.conduct]);
    if (conducts.length > 3) {   // de 5 a 10 cidades (rodada 33): as condutas numa linha só, a descrição de cada uma na dica
      const cdOf = (p) => g.data.conducts.conducts[p.conduct];
      items.push(el('p', { class: 'small conduct', title: conducts.map((p) => this.t(g.data.factions[p.faction].nameKey) + ': ' + this.t((scn.peace && cdOf(p).peaceDescKey) || cdOf(p).descKey)).join('\n'),
        text: '🎲 ' + this.t('ui.conductMany', { list: conducts.map((p) => this.t(g.data.factions[p.faction].nameKey) + ', ' + this.t(cdOf(p).nameKey)).join('; ') }) }));
    } else for (const p of conducts) {
      const cd = g.data.conducts.conducts[p.conduct];
      items.push(el('p', { class: 'small conduct', title: this.t((scn.peace && cd.peaceDescKey) || cd.descKey), text: '🎲 ' + this.t('ui.conduct', { f: g.data.factions[p.faction].nameKey, c: cd.nameKey }) }));
    }
    const many = realPlayers(g).length > 2;   // três cidades ou mais (rodadas 30 e 33)
    if (g.s.map.guedena) {
      // Quem domina a planície disputada (mais fazendas prontas dentro dela) e quantas: as suas e as dos rivais (as do
      // aliado não contam como rivais).
      const pid = this.app.pid, ownerName = gd.owner ? this.t(g.data.factions[g.s.players[gd.owner].faction].nameKey) : '';
      const who = gd.owner === pid ? this.t('ui.guedena.you') : gd.owner && allied(g, gd.owner, pid) ? this.t('ui.guedena.ally', { f: ownerName }) : gd.owner ? this.t('ui.guedena.rival', { f: ownerName }) : this.t('ui.guedena.contested');
      const theirs = Object.entries(gd.counts).filter(([k]) => hostile(g, Number(k), pid)).reduce((sum, [, n]) => sum + n, 0);
      items.push(el('p', { class: 'small guedena', text: this.t(many ? 'ui.guedenaStatusMany' : 'ui.guedenaStatus', { who, mine: gd.counts[pid] || 0, theirs }) }));
    }
    const rd = reliefDef(g);   // relevo (rodada 31): a regra da colina à vista; a da crista e dos passos, na dica
    if (rd) items.push(el('p', { class: 'small guedena relief', title: this.t('ui.reliefTitle'), text: '⛰ ' + this.t('ui.reliefLine', { sight: rd.sight, range: rd.range, up: Math.round((rd.downhill - 1) * 100), down: Math.round((1 - rd.uphill) * 100) }) }));
    if (dipState) items.push(el('p', { class: 'small guedena', text: this.t('ui.dipStatus', { state: dipState }) }));
    else if (g.s.relations && g.s.mode !== 'tutorial') {   // diplomacia entre várias cidades (rodada 36): o estado com cada uma
      const me = this.app.pid, others = realPlayers(g).filter((q) => q !== me && !g.s.players[q].defeated);
      const by = (st) => others.filter((q) => relation(g, me, q) === st).map((q) => this.t(g.data.factions[g.s.players[q].faction].nameKey)).join(', ') || this.t('ui.relNone');
      items.push(el('p', { class: 'small guedena', text: this.t('ui.relLine', { allies: by('alliance'), peace: by('peace'), war: by('war') }) }));
    } else if (!diplomacyOn(g) && g.s.mode !== 'tutorial') {   // quatro cidades (rodada 30)
      items.push(el('p', { class: 'small guedena', text: this.t('ui.dipFour') }));
      const mates = alliesOf(g, this.app.pid);   // a aliança inteira: com equipes de três ou mais, todas as cidades
      const team = [this.app.pid, ...mates].map((q) => this.t(g.data.factions[g.s.players[q].faction].nameKey));
      if (mates.length) items.push(el('p', { class: 'small guedena', text: this.t('ui.teamLine', { a: team.slice(0, -1).join(', '), b: team[team.length - 1] }) }));
    }
    if (m) {
      const cp = campaignParams(g, this.app.pid);   // "{rival}" e "{you}" nos textos: valem para as duas perspectivas
      for (const o of m.objectives) {
        const st = c.objectives[o.id];
        const sym = st === 'done' ? '✓' : st === 'failed' ? '✕' : '○';
        items.push(el('div', { class: 'obj ' + st }, el('span', { class: 'sym', text: sym, 'aria-label': this.t('obj.status.' + st) }),
          el('span', { text: this.t(o.textKey, cp) + (o.optional ? ' ' + this.t('ui.optional') : '') })));
      }
    } else {
      for (const v of scn.victory) items.push(el('div', { class: 'obj active' }, el('span', { class: 'sym', text: '○' }), el('span', { text: this.t(vicKey(scn, v, 'goal')) })));
    }
    if ((scn.chapter || 1) === 1) items.push(el('p', { class: 'small', text: this.t(many ? 'ui.victoryPathsMany' : 'ui.victoryPaths') }));   // o texto fala do templo e do tratado: só o capítulo 1 os tem; com três cidades ou mais, sem o tratado
    this.objectives.replaceChildren(...items);
    compactObjectives(this.objectives,this.app);
    this.mapNotice.textContent = this.t(scn.map.noticeKey);
  }

  // Relações com o rival, para o painel de objetivos (texto já traduzido): juramento em
  // vigor (trégua ou fronteira jurada, com o prazo) e tributo em curso.
  dipStateText(g) {
    const dp = g.s.diplomacy, fac = (pid) => this.t(g.data.factions[g.s.players[pid].faction].nameKey);
    const parts = [];
    if (dp.treaty) parts.push(this.t('dip.status.treaty', { f: fac(dp.treaty.owner), s: Math.ceil((dp.treaty.until - g.s.tick) / 10) }));
    else if (inTruce(g)) parts.push(this.t('dip.status.truce', { s: Math.ceil(truceLeft(g)) }));
    else parts.push(this.t('dip.status.war'));
    if (dp.tribute) parts.push(this.t('dip.status.tribute', { payer: fac(dp.tribute.payer), receiver: fac(dp.tribute.receiver), n: dp.tribute.amount, every: dp.tribute.every, s: Math.ceil((dp.tribute.until - g.s.tick) / 10) }));
    return parts.join(' · ');
  }

  // Tutorial: o passo atual, o que fazer agora e o que já foi feito (no lugar dos objetivos).
  renderCoach() {
    const a = this.app, v = this.coach, kb = a.keybinds;
    const focus = this.focusId(this.cmds || []);
    const slot = focus ? this.cmds.findIndex((c) => c.id === focus) : -1;
    const sig = JSON.stringify([v.complete, v.index, v.items && v.items.map((it) => it.state), v.progress && v.progress.n, slot >= 0 ? kb.label('cmd' + slot) : '', a.i18n.density, a.settings.pronunciation, a.g.s.scenarioId]);
    if (this.objectives.dataset.sig === sig) return;
    this.objectives.dataset.sig = sig;
    this.objectives.classList.add('coach');
    const scn = a.g.data.scenarios[a.g.s.scenarioId];
    const items = [el('h3', { text: this.t('tut.heading') }), el('div', { class: 'mode-badge ' + scn.mode, text: this.t('mode.' + scn.mode) })];
    if (v.complete) {
      items.push(el('div', { class: 'tut-title done' }, '✓ ', bi(this.ctx, 'tut.complete', null, { inline: true })),
        el('p', { class: 'tut-info', text: this.t('tut.complete.info') }),
        el('div', { class: 'row' }, el('button', { class: 'btn primary', onclick: () => a.showMenu() }, this.t('tut.toMenu'))));
    } else {
      const o = v.objective;
      const keys = { idle: kb.label('idleWorker'), center: kb.label('selectCenter') };
      const sym = { done: '✓', current: '➜', todo: '○' };
      // O que fazer vem antes da explicação: com texto ampliado o painel rola, e a
      // instrução atual precisa ficar à vista.
      items.push(el('div', { class: 'tut-step', text: this.t('tut.step', { n: v.index, total: v.total }) }),
        el('div', { class: 'tut-title' }, bi(this.ctx, o.textKey, null, { inline: true })),
        el('ol', { class: 'tut-guide' }, ...v.items.map((it) => el('li', { class: it.state },
          el('span', { class: 'sym', 'aria-hidden': 'true', text: sym[it.state] }),
          el('span', { text: this.t(it.key, keys) + (it.state === 'current' && slot >= 0 ? ' ' + this.t('tut.key', { k: kb.label('cmd' + slot) }) : '') }),
          el('span', { class: 'sr', text: ' (' + this.t('obj.status.' + (it.state === 'done' ? 'done' : 'active')) + ')' })))));
      if (v.progress) items.push(el('p', { class: 'tut-progress', text: this.t(v.progress.key, { n: Math.min(v.progress.n, v.progress.count), count: v.progress.count }) }));
      items.push(el('p', { class: 'tut-info', text: this.t(o.infoKey) }));
      if (o.refs) items.push(el('div', { class: 'refs' }, ...o.refs.map((r) => el('button', { class: 'btn link', onclick: () => a.panels.open('history', r) }, '📜 ' + a.data.history.entries[r]['pt-BR'].title))));
    }
    this.objectives.replaceChildren(...items);
    const box = this.objectives, cur = box.querySelector('.tut-guide .current');
    if (cur && cur.offsetTop + cur.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = cur.offsetTop + cur.offsetHeight - box.clientHeight;
    this.mapNotice.textContent = this.t(scn.map.noticeKey);
  }
}




