import {loadingPresentation,welcomeToMap,dismissLoading} from './ui/journey.js';
import {interfaceScale} from './ui/display-scale.js';
import {prepareSceneArt} from './render/scene-preload.js';
import {artArrivals} from './render/legacy-art.js';
import {UnitResponses} from './audio/responses.js';
import {musicTheme} from './audio/music.js';
import {shotCue, impactCue, wreckCue, impactMaterial, CombatAudio, repairCue} from './audio/combat.js';
import {loadTerrainMaterials} from './render/terrain-materials.js';
import {prepareTerrain} from './render/terrain.js';
import {SettlementAmbience} from './audio/ambience.js';
import { setArtStyle } from './ui/visual.js';
// Ponto de entrada: liga dados, simulação, IA, apresentação, entrada e interface.
// Laço: simulação em passo fixo (10 ticks/s × velocidade); desenho a cada quadro.

import { loadData } from './core/data.js';
import { createGame, humanPid } from './core/state.js';
import { step } from './core/sim.js';
import { updateFog } from './core/systems.js';
import { allied } from './core/teams.js';
import { startCampaign, currentMission } from './core/campaign.js';
import { recordResult } from './core/progress.js';
import { DT } from './core/constants.js';
import './ai/ai.js';
import { loadLocales } from './i18n/i18n.js';
import { Renderer } from './render/renderer.js';
import { Minimap } from './render/minimap.js';
import { idleWorkers, enemiesNear } from './ui/alerts.js';
const QUIET_BUILT = new Set(['wall', 'gate', 'canal', 'rail', 'unrail']);   // obras feitas em muitos trechos não piscam no minimapa
// Avisos da simulação que trazem o lugar e viram sinal de ataque no minimapa (core/systems.js, network.js, trade.js).
const ATTACK_NOTES = new Set(['msg.underAttack', 'msg.buildingLost', 'msg.ladderUp', 'msg.siegeStart', 'msg.roadRaided', 'msg.cargoSeized', 'msg.cargoRaided']);
import { Intents, MouseKeyboard } from './input/input.js';
import { Keybinds } from './input/keybinds.js';
import { Hud } from './ui/hud.js';
import { Panels, writeSave } from './ui/panels.js';
import { Menu } from './ui/menu.js';
import { MultiplayerMenu, writeMpSave } from './ui/multiplayer.js';
import { loadSettings, saveSettings, Glossary, loadCampaign, saveCampaign } from './ui/profile.js';
import { Speech } from './audio/speech.js';
import { Sound, spatial } from './audio/sound.js';
import { el } from './ui/dom.js';

const SPEEDS = [0.5, 1, 2, 3];
const AUTOSAVE_TICKS = 1200;   // a cada 2 minutos de jogo
const TENSION_MS = 30000;      // música tensa por 30 s depois de um combate

// Avisos que também soam (o aviso escrito continua sendo a informação principal).
const NOTIFY_CUES = {
  'msg.gasAttack': 'gasAlert', 'msg.underAttack': 'alert', 'msg.buildComplete': 'complete', 'msg.unitReady': 'ready',
  'msg.researchDone': 'research', 'msg.tradeDone': 'trade', 'msg.trainDone': 'trade', 'msg.caravanDone': 'trade', 'msg.tradeBlocked': 'warn',
  'msg.boatHeld': 'warn', 'msg.cargoSeized': 'warn', 'msg.cargoRaided': 'warn', 'msg.cargoTaken': 'trade', 'msg.noSeaRoute': 'warn',
  'msg.needDropoff': 'warn', 'msg.needFood': 'hunger', 'msg.fed': 'good', 'msg.monumentStarted': 'monument',
  'msg.floodSoon': 'warn',
  'msg.siegeStart': 'alert', 'msg.siegeEnd': 'good', 'msg.starved': 'hunger',
  'msg.ladderUp': 'alert', 'msg.scaleUp': 'good',
  'msg.season.flood': 'warn', 'msg.floodedFarms': 'warn', 'msg.climate.dry': 'warn', 'msg.climate.wet': 'warn',
  'msg.climate.drought2': 'warn', 'msg.climate.drought3': 'warn', 'msg.climate.droughtOver': 'good', 'msg.boatsAground': 'warn',
};

// Rodada 58: no site público, sw.js guarda no navegador os arquivos já baixados, pela lista arquivos.json da versão, e a
// próxima abertura não baixa de novo o que não mudou. Fica de fora no exe e no servidor local, onde os arquivos já estão
// no computador (?sw força, para testar), e onde não há a lista, como a página de teste.
function registerWorker() {
  try {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    if (local && !new URLSearchParams(location.search).has('sw')) return;
    fetch('arquivos.json', { cache: 'no-store' }).then((r) => { if (r.ok) return navigator.serviceWorker.register('sw.js'); }).catch(() => {});
  } catch (e) { /* sem service worker: o jogo segue igual */ }
}

class App {
  async init() {
    // Rodada 58: o menu não espera mais as folhas das unidades, do cenário e do trem (212 MB em PNG, render/legacy-art.js):
    // a partida as pede atrás da tela de carregamento, e a partida em rede, ao abrir a tela de criar ou entrar numa sala.
    // Baixá-las em segundo plano com o menu aberto travava o menu por segundos, no processamento de cada folha.
    this.data = await loadData('');
    this.i18n = await loadLocales('');
    this.settings = loadSettings();
    this.campaign = loadCampaign();   // progresso entre missões (core/progress.js)
    this.lastResult = null;
    this.glossary = new Glossary();
    this.i18n.onTerm = (k) => this.glossary.record(k);
    this.keybinds = new Keybinds();
    this.speech = new Speech(this.settings);
    this.sound = new Sound(this.settings);this.responses=new UnitResponses(this.settings,this.sound,()=>this.i18n.primary||'pt-BR');
    this.ambience = new SettlementAmbience();this.combatAudio=new CombatAudio();
    this.sound.onSuspend = () => { this.responses.stop(); this.speech.stop(); };
    this.speech.onBeforeSpeaking = () => this.responses.stop();
    this.speech.onSpeaking = (on) => this.sound.duck(on,'education');
    this.pid = 1;
    this.selection = new Set();
    this.groups = {};
    this.placement = null;
    this.mode = null;
    this.paused = false;
    this.speed = 1;
    this.simMs = 0;
    this.acc = 0;
    this.prev = new Map();
    this.net = null;                 // multijogador (rodada 32): a sessão em passo travado, quando há
    this.mp = new MultiplayerMenu(this);
    this.pendingEvents = [];

    const root = document.getElementById('app');
    this.gameEl = el('div', { id: 'game', hidden: true });
    this.canvas = el('canvas', { id: 'view', 'aria-label': this.i18n.t('ui.mapView') });
    this.minimapCanvas = el('canvas', { id: 'minimap', width: '220', height: '130', 'aria-label': this.i18n.t('ui.minimap') });
    this.gameEl.append(this.canvas);
    root.append(this.gameEl);
    this.renderer = new Renderer(this.canvas, this.i18n, this.settings);
    this.minimap = new Minimap(this.minimapCanvas);
    this.intents = new Intents(this);
    this.hud = new Hud(this, this.gameEl);
    this.panels = new Panels(this, root);
    this.menu = new Menu(this, root);
    this.input = new MouseKeyboard(this, this.canvas, this.minimap);
    window.addEventListener('resize', () => {this.applyDisplayScale();this.renderer.resize();});
    // Os navegadores só liberam áudio depois de um gesto: o primeiro clique ou tecla liga o som.
    window.addEventListener('pointerdown', () => this.sound.unlock(), true);
    window.addEventListener('keydown', () => this.sound.unlock(), true);
    // Toque discreto nos botões da interface (os de comando têm som próprio; o de pronúncia fala).
    root.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('button');
      if (b && !b.classList.contains('cmd') && !b.classList.contains('say') && !b.closest('.audition')) this.sound.play('click');
    });
    this.applySettings();
    document.getElementById('loading').remove();
    this.showMenu();
    registerWorker();
    this.last = performance.now();
    // Um único laço de quadros. frame() não se reagenda: os roteiros de teste o chamam
    // direto (com o painel oculto o navegador para o requestAnimationFrame), e cada chamada
    // externa criava mais um laço — milhares deles depois de um percurso do tutorial.
    const loop = (t) => { this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    window.__app = this;   // inspeção/depuração
    window.legadoBoot?.opened();   // rodada 59: a abertura chegou ao fim; a página zera a conta de tentativas (index.html)
  }

  applyDisplayScale() {
    const k=interfaceScale(innerWidth,innerHeight,this.settings.textScale,this.settings.autoUiScale!==false);
    document.documentElement.style.fontSize=(15*k)+'px';
    document.documentElement.style.setProperty('--ui-scale',k);
  }

  applySettings() {
    const s = this.settings;
    this.i18n.density = s.density;
    this.applyDisplayScale();
    this.renderer.settings = s;
    if (this.minimap) this.minimap.mode = s.miniSignals || 'all';
    this.sound.apply();
    this.speech.apply();this.responses.apply();
    if (this.hud) this.hud.refreshCommands();
    if (this.hud && this.hud.objectives) this.hud.objectives.dataset.sig = '';
  }

  showMenu() {
    document.querySelector('.journey-arrival')?.remove();
    this.leaveMultiplayer();
    this.g = null;
    this.gameEl.hidden = true;
    this.pendingEvents = [];
    this.panels.close();
    this.menu.main();
    this.sound.setMood('menu');
  }

  // opts.perspective: 2 para conduzir Umma (transição de perspectiva); opts.legacy: herança
  // da missão anterior, calculada no menu a partir do progresso guardado.
  startNew(scenarioId, opts = {}) {
    const g = createGame(this.data, scenarioId, opts);
    this.pid = humanPid(g);
    const camp = this.data.scenarios[scenarioId].campaign;
    if (camp) startCampaign(g, camp[0], camp[1], { player: this.pid, legacy: opts.legacy || null, chapter: opts.chapter || null });
    updateFog(g);
    this.lastResult = null;
    this.begin(g);
    // Conduta da IA (rodada 29): dita também ao começar, além da abertura e do painel de objetivos.
    const ais = g.s.players.filter((p) => p && p.conduct && p.controller === 'ai' && g.data.conducts && g.data.conducts.conducts[p.conduct]);
    if (ais.length > 1) this.hud.notify({ key: 'msg.conductMany', params: { list: ais.map((p) => this.i18n.t(g.data.factions[p.faction].nameKey) + ': ' + this.i18n.t(g.data.conducts.conducts[p.conduct].nameKey)).join('; ') }, level: 'info' }, true);   // quatro cidades (rodada 30)
    else if (ais.length) this.hud.notify({ key: 'msg.conduct', params: { f: g.data.factions[ais[0].faction].nameKey, c: g.data.conducts.conducts[ais[0].conduct].nameKey }, level: 'info' }, true);
  }

  // Multijogador (rodada 32; src/net/lockstep.js): a sessão já começou a partida em todas as janelas; esta janela joga a
  // vaga dela. O laço de quadros passa a mover a partida pelos turnos da sessão.
  startMultiplayer(session) {
    this.menu.hide();
    this.net = session;
    this.pid = session.pid;
    this.lastResult = null;
    session.beforeStep = (g) => { this.prev.clear(); for (const e of g.s.entities.values()) if (e.kind === 'unit') this.prev.set(e.id, { x: e.x, y: e.y }); };
    this.netOff = session.on((ev) => this.onNet(ev));
    this.begin(session.g);
    const people = session.slots.filter((s) => s.kind === 'human').map((s) => s.name).join(', ');
    this.hud.notify({ key: 'mp.begun', params: { names: people }, level: 'good' }, true);
  }

  onNet(ev) {
    const h = this.hud;
    if (ev.type === 'resynced') { this.g = ev.g; this.minimap.clear(); h.notify({ key: 'mp.resynced', level: 'warn' }, true); }
    else if (ev.type === 'desync') h.notify({ key: 'mp.desync', params: { name: ev.name }, level: 'warn' }, true);
    else if (ev.type === 'left') h.notify({ key: 'mp.leftAi', params: { name: ev.name }, level: 'warn' }, true);
    else if (ev.type === 'back') h.notify({ key: 'mp.backName', params: { name: ev.name }, level: 'good' }, true);
    else if (ev.type === 'hostLost') h.notify({ key: 'mp.hostLostGame', level: 'warn' }, true);
    else if (ev.type === 'chat') h.notify({ key: 'mp.chatLine', params: { name: ev.name, text: ev.text }, level: 'info' }, true);
  }

  // Sai da partida multijogador: avisa os outros e solta a sessão.
  leaveMultiplayer() {
    if (!this.net) return;
    if (this.netOff) { this.netOff(); this.netOff = null; }
    this.net.close();
    this.net = null;
  }

  // Só o anfitrião pausa e muda a velocidade da partida multijogador.
  hostOnly() {
    if (this.net && !this.net.isHost) { this.hud.notify({ key: 'mp.hostOnly', level: 'info' }, true); return false; }
    return true;
  }

  startLoaded(g) {
    this.leaveMultiplayer();
    this.menu.hide();
    this.pid = humanPid(g);
    this.lastResult = null;
    this.begin(g);
    this.hud.notify({ key: 'save.loaded', level: 'good' }, true);
  }

  // Resultado de uma missão da campanha, guardado no perfil ao fim da partida: vitória ou
  // derrota, tipo, duração, cidade conduzida, técnicas e objetivos — a próxima missão herda
  // disso (core/progress.js). Cenas de teste e o tutorial não contam.
  recordCampaign(ev) {
    const g = this.g, c = g.s.campaign;
    if (!c || g.s.mode === 'tutorial' || g.s.fordBattle || g.s.valley) return;
    const p = g.s.players[this.pid];
    const result = {
      won: ev.player === this.pid, victoryType: ev.victoryType, minutes: +(g.s.tick / 600).toFixed(1),
      perspective: p.faction, difficulty: g.s.difficulty, techs: Object.keys(p.techs), objectives: { ...c.objectives },
    };
    recordResult(this.campaign, c.campaignId, c.missionId, result);
    saveCampaign(this.campaign);
    this.lastResult = result;
  }

  begin(g) {
    this.g = g;
    this.minimap.clear();
    { const a = g.data.scenarios[g.s.scenarioId].architecture, mine = g.data.factions[g.s.players[this.pid || 1].faction].architecture; setArtStyle(a === 'faction' ? mine : g.s.civs && mine !== 'mudbrick' ? mine : a); }   // capítulo 3: retratos de banco nos botões; civilizações (rodada 37): os da civilização de quem joga
    this.revealAll = !!(g.s.fordBattle || g.s.valley);
    this.selection.clear();
    this.groups = {};
    this.placement = null;
    this.mode = null;
    this.tutMarker = null;
    this.paused = false;
    this.acc = 0;
    this.prev.clear();
    this.ended = !!g.s.winner;
    this.heardTick = g.s.tick;
    this.lastThreat = -Infinity;
    this.sound.setMood(g.s.winner ? 'off' : 'calm');
    this.gameEl.hidden = false;
    this.renderer.resize();
    const home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === this.pid);
    const c = home ? { x: home.x + 1.5, y: home.y + 1.5 } : g.s.map.starts[0];
    this.renderer.cam.setZoom(1.25);
    this.renderer.cam.centerOn(c.x, c.y);
    this.hud.lastSig = '';
    this.hud.objectives.dataset.sig = '';
    this.selectionChanged();
    this.preparePresentation(g);
  }

  preparePresentation(g) {
    this.artOverlay?.remove();this.artLoading=!this.net;
    // Rodada 53: atrás da tela de carregamento o mapa só volta a ser desenhado quando o chão está pronto (cada folha nova
    // refazia o chão e as construções, uns 13 s da largada do capítulo 8); no fim, quadros ainda cobertos terminam o
    // chão e os desenhos da tela antes de abrir (warmScene).
    this.artHold=!this.net;
    const arches=Object.keys(g.s.players).filter(id=>g.s.players[id]).map(id=>this.renderer.ownerStyle(g,Number(id)).arch);
    const english=this.i18n.primary==='en';
    let groundReady=false,sceneReady=false,released=false;
    const overlay=loadingPresentation(this,g);
    if(!this.net){this.artOverlay=overlay;document.body.append(overlay);}
    // Rodada 54: atrás da tela, um pedaço novo do chão por quadro (cada um leva de 0,2 a 0,5 s sem placa de vídeo), para a
    // página seguir respondendo; com a partida aberta, até 4 por quadro, como antes.
    this.renderer.chunksPerFrame=this.net?0:1;
    const release=()=>{if(released)return;released=true;clearInterval(watch);dismissLoading(overlay);if(this.g===g){this.artLoading=false;this.artHold=false;this.acc=0;this.renderer.chunksPerFrame=0;welcomeToMap(this,g);}};
    // Rodada 53: a tela conta as imagens que já chegaram e, depois de 15 s, deixa seguir com gráficos temporários enquanto
    // o resto termina de chegar (antes, aos 15 s aparecia o aviso de artes indisponíveis, mesmo com tudo a caminho).
    const from=artArrivals(),t0=performance.now(),note=overlay.querySelector('p');let offered=false;   // rodada 58: arquivos que chegaram
    const watch=this.net?0:setInterval(()=>{
      if(this.g!==g||!overlay.isConnected){clearInterval(watch);return;}
      const n=Math.max(0,artArrivals()-from);
      const activity=overlay.querySelector('.journey-downloads');if(activity)activity.textContent=n?(english?n+' artwork files received':n+' arquivos de arte recebidos'):(english?'Preparing artwork…':'Preparando as artes…');
      note.textContent=!groundReady?(english?'Preparing terrain…':'Preparando terreno…'):!sceneReady?(english?'Loading units and buildings…':'Carregando unidades e construções…'):(english?'Finishing your starting view…':'Finalizando a vista inicial…');
      if(!offered&&performance.now()-t0>15000){offered=true;overlay.querySelector('.journey-loading-card').append(el('div',{class:'journey-fallback'},el('p',{text:english?'You can wait for the painted artwork or enter now. Temporary graphics will be replaced as downloads finish.':'Você pode aguardar as artes pintadas ou entrar agora. Os gráficos temporários serão substituídos conforme os arquivos chegarem.'}),el('button',{class:'btn',onclick:release,text:english?'Enter with temporary graphics':'Entrar com gráficos temporários'})));}
    },500);
    // Rodada 54: as superfícies do rio e do relevo começam assim que os materiais do chão chegam, em passos curtos, e o mapa
    // só volta a ser desenhado quando elas e as artes do chão estão prontas.
    const ground=(this.net?Promise.resolve():loadTerrainMaterials().then(()=>this.prepareGround(g))).then(()=>{groundReady=true;});
    this.artReady=Promise.resolve().then(()=>prepareSceneArt(g,arches,{onScene:()=>ground.then(()=>{if(this.g===g)this.artHold=false;})})).catch(()=>({ready:false,timedOut:false})).then(status=>{sceneReady=true;return ground.then(()=>status);}).then(status=>{
      if(this.g===g)this.artHold=false;
      note.textContent=english?'Finishing your starting view…':'Finalizando a vista inicial…';
      return this.g!==g||this.net?status:this.warmScene(g).then(()=>status);
    }).then(status=>{
      clearInterval(watch);
      if(this.g!==g){overlay.remove();return status;}
      this.artStatus=status;
      if(status.ready||this.net)release();
      else{
        overlay.querySelector('.journey-loading-card').replaceChildren(el('strong',{text:english?'Some artwork is still unavailable':'Algumas artes ainda estão indisponíveis'}),el('p',{text:english?'You can play with temporary graphics. Downloads already in progress continue in the background.':'Você pode jogar com gráficos temporários. Os carregamentos em andamento continuam em segundo plano.'}),el('button',{class:'btn primary',onclick:release,text:english?'Continue to game':'Continuar para o jogo'}));
        overlay.querySelector('button').focus();
      }
      return status;
    });
  }

  // Rodada 54: as superfícies do rio e do relevo do mapa (de 1 a 3 s sem placa de vídeo) em passos de 30 ms atrás da tela
  // de carregamento; antes eram feitas de uma vez no primeiro quadro do mapa, com a página parada. Se algo falhar aqui, o
  // primeiro desenho do chão as termina, como antes.
  prepareGround(g) {
    return new Promise(resolve=>{
      const step=()=>{
        if(this.g!==g)return resolve();
        let done=true;
        try{done=prepareTerrain(g.s.map,performance.now()+30);}catch(e){console.warn('superfícies do chão',e);}
        if(done)resolve();else setTimeout(step,0);
      };
      setTimeout(step,0);
    });
  }

  // Rodada 53: ainda atrás da tela de carregamento, os quadros que terminam o chão visível e os desenhos novos das
  // construções e unidades na tela (no máximo 8 s), para a partida abrir sem pedaços faltando.
  warmScene(g) {
    const from=this.drawCount||0,t0=performance.now();
    return new Promise(resolve=>{
      const check=()=>{
        const r=this.renderer,s=r.sprites;
        if(this.g!==g||performance.now()-t0>8000||((this.drawCount||0)>from+1&&!r.terrainPending&&s.frameRenders<s.maxPerFrame))return resolve();
        setTimeout(check,50);
      };
      check();
    });
  }

  view() {
    return {
      pid: this.pid, selection: this.selection, placement: this.placement, mode:this.mode, lang:this.i18n.primary,
      drag: this.input.dragRect(), pointer: this.input.mouse, prev: this.prev, alpha: Math.min(1, this.acc / DT),
      revealAll: !!this.revealAll, marker: this.tutMarker,
      dt: this.lastDt || 0, running: !!this.running,   // o mundo só se mexe com a partida correndo
    };
  }

  blocked() {
    return !!this.artLoading || this.panels.isOpen() || this.menu.isOpen();
  }

  onPanelOpened() { this.panelPause = true; }
  onPanelClosed() {
    this.panelPause = false;
    if (this.pendingEvents.length) { this.panels.open('campaignEvent', this.pendingEvents.shift()); this.sound.play('page'); }
  }

  selectionChanged() {
    const unit=[...this.selection].map(id=>this.g?.s.entities.get(id)).find(e=>e?.kind==='unit');
    this.responses.prepare(unit);
    this.hud.submenu = null;
    this.hud.refreshCommands();
  }

  setSpeed(s) {
    if (this.net) { if (this.hostOnly()) { this.net.setSpeed(s); this.net.setPaused(false); } return; }
    this.speed = s; this.paused = false;
  }

  // Anel no ponto da ordem; a ordem de mover (sem cor própria) também finca uma bandeirola
  // na cor do jogador, como nos jogos de referência.
  ping(w, color) {
    this.renderer.addEffect('ping', w.x, w.y, { color });
    if (!color) this.renderer.addEffect('flag', w.x, w.y, { pid: this.pid });
  }

  // Vocabulário de ação: registra no glossário e mostra discretamente (com limite de repetição).
  eduAction(key) {
    if (this.i18n.showsLearning(key)) this.hud.notify({ key, level: 'info', quiet: true });
  }

  action(name) {
    const g = this.g;
    switch (name) {
      case 'pause': if (this.net) { if (this.hostOnly()) this.net.setPaused(!this.net.paused); } else this.paused = !this.paused; break;
      case 'speedUp': { const v = SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(this.speed) + 1)]; if (this.net) { if (this.hostOnly()) this.net.setSpeed(v); } else this.speed = v; break; }
      case 'speedDown': { const v = SPEEDS[Math.max(0, SPEEDS.indexOf(this.speed) - 1)]; if (this.net) { if (this.hostOnly()) this.net.setSpeed(v); } else this.speed = v; break; }
      case 'cancel': this.intents.cancel(); break;
      case 'help': this.panels.open('help'); break;
      case 'history': this.panels.open('history'); break;
      case 'glossary': this.panels.open('glossary'); break;
      case 'objectives': this.hud.toggleObjectives(); break;
      case 'debug': this.settings.showFps = !this.settings.showFps; break;
      case 'mute':
        this.settings.muted = !this.settings.muted;
        saveSettings(this.settings);
        this.applySettings();
        if (this.g) this.hud.notify({ key: this.settings.muted ? 'msg.soundOff' : 'msg.soundOn', params: { k: this.keybinds.label('mute') }, level: 'info' }, true);
        break;
      case 'quicksave': if (this.net) this.panels.saveMultiplayer(); else this.panels.trySave('slot1'); break;
      case 'quickload': if (!this.net) this.panels.tryLoad('slot1'); break;
      case 'selectCenter': {
        const c = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === this.pid);
        if (c) { this.selection = new Set([c.id]); this.selectionChanged(); this.intents.jumpTo(c.x + 1.5, c.y + 1.5); }
        break;
      }
      case 'idleWorker': {
        const idle = idleWorkers(g, this.pid);   // botão sobre o minimapa e tecla do ponto (ui/alerts.js)
        if (!idle.length) { this.hud.notify({ key: 'msg.noIdle', level: 'info' }, true); break; }
        this.idleIdx = ((this.idleIdx || 0) + 1) % idle.length;
        const u = idle[this.idleIdx];
        this.selection = new Set([u.id]); this.selectionChanged(); this.intents.jumpTo(u.x, u.y);
        break;
      }
      case 'lastAlert': {
        // Último aviso do minimapa; cada toque, dentro de 6 s, volta mais um.
        const list = this.minimap.recent();
        if (!list.length) { this.hud.notify({ key: 'msg.noAlert', level: 'info' }, true); break; }
        const now = performance.now();
        this.alertIdx = now - (this._alertKeyT || 0) < 6000 ? (this.alertIdx || 0) + 1 : 0;
        this._alertKeyT = now;
        const p = list[this.alertIdx % list.length];
        this.intents.jumpTo(p.x, p.y);
        break;
      }
      default:
        if (name.startsWith('cmd')) this.hud.trigger(Number(name.slice(3)));
    }
  }

  frame(now) {
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.lastDt = dt;
    const g = this.g;
    this.running = false;
    if(this.paused||this.panelPause||this.menu.isOpen())this.responses.stop();
    if(!g)this.ambience.stop();
    if (g && this.net) {
      // Multijogador: a sessão move a partida pelos turnos; painel aberto, menu e foco não param nada, porque a
      // partida é de todos. Pausa e velocidade são as do anfitrião.
      this.input.update(dt);
      const t0 = performance.now(), turns = this.net.stats.turns;
      this.net.update(dt * 1000);
      if (this.net.g !== g) this.g = this.net.g;
      const done = this.net.stats.turns - turns;
      if (done) this.simMs = this.simMs * 0.9 + ((performance.now() - t0) / (done * 2)) * 0.1;
      this.paused = this.net.paused;
      this.speed = this.net.speed;
      this.running = !this.g.s.winner && !this.net.paused;
      if (this.net.isHost && done && this.g.s.tick % AUTOSAVE_TICKS < done * 2) this.autosave();
      this.processEvents();
      if (this.running) this.watchEnemies(this.g);
      this.listen();
      for (const id of [...this.selection]) { const e = this.g.s.entities.get(id); if (!e || e.aboard) this.selection.delete(id); }
      this.renderer.draw(this.g, this.view());
      this.minimap.draw(this.g, this.pid, this.renderer.cam, !!this.revealAll);
      if (!this._hudT || now - this._hudT > 150) { this.hud.update(); this._hudT = now; }
    } else if (g) {
      this.input.update(dt);
      const running = !this.artLoading && !this.paused && !this.panelPause && !this.menu.isOpen() && !g.s.winner;
      this.running = running;
      if (running) {
        this.acc += dt * this.speed;
        let steps = 0;
        const t0 = performance.now();
        while (this.acc >= DT && steps < 30) {
          this.prev.clear();
          for (const e of g.s.entities.values()) if (e.kind === 'unit') this.prev.set(e.id, { x: e.x, y: e.y });
          step(g);
          this.acc -= DT;
          steps++;
          if (g.s.tick % AUTOSAVE_TICKS === 0) this.autosave();
        }
        if (steps) this.simMs = this.simMs * 0.9 + ((performance.now() - t0) / steps) * 0.1;
      }
      this.processEvents();
      if (running) this.watchEnemies(g);
      this.listen();
      for (const id of [...this.selection]) { const e = g.s.entities.get(id); if (!e || e.aboard) this.selection.delete(id); }
      if (!this.artHold) {   // rodada 53: atrás da tela de carregamento, nada é desenhado até o chão ficar pronto
        this.renderer.draw(g, this.view());
        this.drawCount = (this.drawCount || 0) + 1;
        this.minimap.draw(g, this.pid, this.renderer.cam, !!this.revealAll);
      }
      if (!this._hudT || now - this._hudT > 150) { this.hud.update(); this._hudT = now; }
    }
  }

  // O tutorial não usa o espaço automático: ele guarda a partida de verdade que "Continuar" retoma.
  autosave() {
    if (this.net) {   // multijogador: o anfitrião guarda a partida para retomá-la; as outras janelas não guardam
      if (this.net.isHost) try { writeMpSave(this.net.saveObject()); } catch (e) { console.warn('salvamento do multijogador falhou', e); }
      return;
    }
    if (this.g.s.mode === 'tutorial' || this.g.s.fordBattle || this.g.s.valley) return;
    try { writeSave(this.g, 'auto'); } catch (e) { console.warn('autosave falhou', e); }
  }

  // Sinais no minimapa (rodada 26): onde nos atacam, obra pronta e cidade tomada, perdida ou em revolta.
  signal(ev) {
    const g = this.g, pid = this.pid;
    const mid = (e) => { const n = (g.data.buildings[e.type] || {}).size || 1; return [e.x + n / 2, e.y + n / 2]; };
    if (ev.type === 'notify' && ev.player === pid && ATTACK_NOTES.has(ev.key) && !ev.quiet && ev.x !== undefined) this.minimap.ping('attack', ev.x, ev.y);
    else if (ev.type === 'notify' && ev.key === 'msg.monumentStarted') {
      // O Templo em terraço pronto começa a contar a vitória: sinal dourado onde ele está, se o lugar já foi visto.
      const me = g.s.players[pid], m = g.s.map;
      for (const e of g.s.entities.values()) {
        if (e.kind !== 'building' || e.type !== 'monument' || !e.complete) continue;
        if (g.data.factions[g.s.players[e.owner].faction].nameKey !== (ev.params || {}).faction) continue;
        if (e.owner === pid || me.explored[Math.floor(e.y) * m.w + Math.floor(e.x)]) this.minimap.ping('city', ...mid(e));
      }
    } else if (ev.type === 'buildingCompleted' && ev.owner === pid && !QUIET_BUILT.has(ev.building)) this.minimap.ping('built', ev.x + (ev.size || 1) / 2, ev.y + (ev.size || 1) / 2);
    else if (ev.type === 'city' && ['taken', 'revolt', 'razed'].includes(ev.action) && (ev.by === pid || ev.from === pid)) {
      const c = [...g.s.entities.values()].find((e) => e.city && e.city.id === ev.city);
      if (c) this.minimap.ping('city', ...mid(c));
    }
  }

  // Inimigos à vista: três ou mais soldados inimigos visíveis perto das nossas construções viram sinal no
  // minimapa, no máximo um por lugar a cada 40 s, e aviso curto, no máximo um por minuto. Só lê a partida.
  watchEnemies(g) {
    const now = performance.now();
    if (now - (this._watchT || 0) < 1000) return;
    this._watchT = now;
    const foes = enemiesNear(g, this.pid);
    if (foes.length < 3) return;
    const x = foes.reduce((a, e) => a + e.x, 0) / foes.length, y = foes.reduce((a, e) => a + e.y, 0) / foes.length;
    if (this.minimap.pinged('sighted', x, y, 12, 40000, now)) return;
    this.minimap.ping('sighted', x, y, now);
    if (now - (this._sightedNote || -Infinity) > 60000) { this._sightedNote = now; this.hud.notify({ key: 'msg.enemySighted', level: 'warn' }); }
  }

  processEvents() {
    const g = this.g;
    if (!g.events.length) return;
    const evs = g.events;
    g.events = [];
    const cam = this.renderer.cam;
    for (const ev of evs) {
      this.signal(ev);
      if(ev.type==='transportVisual'){if(this.seen(ev.x,ev.y)&&this.seen(ev.x1,ev.y1))this.renderer.addEffect('transport',ev.x,ev.y,{...ev,type:'transport'});
      } else if(ev.type==='buildingCompleted'||ev.type==='buildingRepaired'){
        const selected=this.selection.has(ev.id)||this.selection.has(ev.worker)||[...this.selection].some(id=>g.s.entities.get(id)?.order?.target===ev.id);
        if(ev.owner===this.pid&&selected&&this.seen(ev.x,ev.y))this.renderer.addEffect(ev.type==='buildingRepaired'?'repairDone':'constructionDone',ev.x,ev.y,{size:ev.size});
      } else if(ev.type==='lot'||ev.type==='lotLost'){   // capítulo 8 (rodada 50, core/chips.js): o capital do lote, ou o lote perdido, sobre a fábrica
        if(ev.player===this.pid&&this.seen(ev.x,ev.y))this.renderer.addEffect(ev.type==='lot'?'delivery':'lotLost',ev.x,ev.y,ev.type==='lot'?{amount:ev.income,res:'capital'}:{});
      } else if(ev.type==='toll'){
        if(ev.player===this.pid&&this.seen(ev.x,ev.y))this.renderer.addEffect('delivery',ev.x,ev.y,{amount:ev.n,res:ev.good});   // pedágio de um mercador (core/network.js)
      } else if(ev.type==='resourceDelivered'){
        if(['wood','food','clay'].includes(ev.res)&&ev.owner===this.pid&&this.selection.has(ev.id)&&this.seen(ev.x,ev.y))
          this.renderer.addEffect('delivery',ev.x,ev.y,{amount:ev.amount,res:ev.res});
      } else if(ev.type==='arrowReleased'){
        if(this.seen(ev.x,ev.y)){
          this.renderer.addEffect(ev.effect||'arrow',ev.x,ev.y,{sourceType:ev.sourceType,duration:ev.duration,x1:ev.x1,y1:ev.y1,target:ev.target,shotId:ev.shotId});
          if(ev.effect==='cannon')this.renderer.addEffect('dust',ev.x,ev.y,{});
          if(this.running){this.sound.play(shotCue(ev.sourceType,ev.effect),{...spatial(cam,ev.x,ev.y),important:this.selection.has(ev.sourceId)});this.combatAudio.release(g,ev);}
        }
      } else if(ev.type==='projectileImpact'){
        if(this.running&&this.seen(ev.x,ev.y))this.sound.play(impactCue(ev.sourceType,ev.effect,ev.targetClass,impactMaterial(g,ev.targetType,ev.targetKind,ev.targetOwner)),spatial(cam,ev.x,ev.y));
      } else if(ev.type==='meleeCombatHit'){
        if(!this.seen(ev.x,ev.y))continue;
        if(['worker','spearman','wagon','archer','slinger','horseman'].includes(ev.attackerType)){this.renderer.addEffect('hit',ev.x,ev.y,{unit:ev.targetKind==='unit'});if(this.running&&!g.data.units[ev.attackerType]?.shot)this.sound.play(ev.attackerType==='spearman'?'bladeImpact':'hit',spatial(cam,ev.x,ev.y));}
        if(['worker','spearman','wagon','archer','slinger','horseman'].includes(ev.targetType)){const a=this.renderer.anim.get(ev.target);if(a){a.damageStart=this.renderer.vt;const dx=ev.x-ev.fromX,dy=ev.y-ev.fromY;const sx=dx-dy,sy=(dx+dy)*.5,n=Math.hypot(sx,sy)||1;a.damageX=sx/n;a.damageY=sy/n;}}
      } else if (ev.type === 'death') {
        // Nuvem e som só onde o jogador enxerga (antes, a nuvem aparecia até sob a névoa).
        if (!this.seen(ev.x, ev.y)) continue;
          if(ev.kind==='unit'&&(ev.entityType==='siegeTower'||ev.entityType==='boat'&&!g.data.units.boat.art)){
            this.renderer.addEffect('ancientWreck',ev.x,ev.y,{unitType:ev.entityType,owner:ev.owner,id:ev.id,dir:ev.face===-1?4:0,duration:ev.entityType==='siegeTower'?5000:1400});
            this.sound.play(ev.entityType==='siegeTower'?'collapse':'shipSink',spatial(cam,ev.x,ev.y));continue;
          }
        if(ev.kind==='unit'&&['dhow','prau','nau','junk'].includes(g.data.units[ev.entityType]?.art)){this.renderer.addEffect('dhowSink',ev.x,ev.y,{shipKind:g.data.units[ev.entityType].art,cross:g.s.players[ev.owner]?.faction==='portugal',owner:ev.owner,id:ev.id,dir:ev.face===-1?4:0});this.sound.play('shipSink',spatial(cam,ev.x,ev.y));continue;}
        this.renderer.addEffect('death', ev.x, ev.y, { kind: ev.kind });
        const engine = ev.kind === 'unit' && ['siege', 'ship'].includes(g.data.units[ev.entityType].class);   // navios e engenhos não deixam corpo
        if(ev.entityType==='wagon')this.renderer.addEffect('chips',ev.x,ev.y,{ox:0,oy:-4});
        if (engine) this.renderer.addEffect('chips', ev.x, ev.y, { ox: 0, oy: -12 });   // engenho desfeito: lascas, sem corpo
        else if (ev.kind === 'unit') this.renderer.addEffect('corpse', ev.x, ev.y, { unitType: ev.entityType, owner: ev.owner, face: ev.face || 1, id: ev.id });
        else if (ev.kind === 'building') this.renderer.addEffect('ruin', ev.x, ev.y, { building: ev.entityType, owner: ev.owner, id:ev.id });
        this.sound.play(wreckCue(ev.entityType,ev.kind,g.data.units[ev.entityType]?.class,impactMaterial(g,ev.entityType,ev.kind,ev.owner)),spatial(cam,ev.x,ev.y));
      } else if (ev.type === 'notify' && (ev.player === this.pid || (ev.forAll && !(ev.except && ev.except.includes(this.pid))))) {   // except (rodada 36): o aviso do par vai às duas à parte
        this.hud.notify(ev);
        if (ev.key === 'msg.underAttack') this.lastThreat = performance.now();
        if (NOTIFY_CUES[ev.key]) this.sound.play(NOTIFY_CUES[ev.key]);
      } else if (ev.type === 'rejected' && ev.player === this.pid) {
        this.hud.notify({ key: ev.key, params: ev.params, level: 'warn' });
        this.sound.play('error');
      } else if (ev.type === 'objective' && ev.player === this.pid) {
        const step = currentMission(g).sequential;
        this.hud.notify({ key: ev.status === 'done' ? (step ? 'msg.stepDone' : 'msg.objectiveDone') : 'msg.objectiveFailed', params: { obj: ev.textKey }, level: ev.status === 'done' ? 'good' : 'warn' }, true);
        this.sound.play(ev.status === 'done' ? 'objective' : 'warn');
      } else if (ev.type === 'campaignEvent' && ev.player === this.pid) {
        const m = currentMission(g);
        const def = m && m.events.find((e) => e.id === ev.id);
        if (!def) continue;
        // O encerramento do tutorial sempre abre: é nele que estão os próximos passos.
        const show = this.settings.pauseOnEvents || def.end;
        if (show && !this.panels.isOpen()) { this.panels.open('campaignEvent', def); this.sound.play('page'); }
        else if (show) this.pendingEvents.push(def);
        else this.hud.notify({ key: def.titleKey, level: 'info' }, true);
      } else if (ev.type === 'proposal' && ev.player === this.pid) {
        this.sound.play('page');   // o aviso em si é a notificação, que abre o painel ao clicar
      } else if (ev.type === 'defeated' && ev.player === this.pid && !this.ended && !this.g.s.winner) {
        // Cidade caída com a partida seguindo entre as outras (três cidades ou mais, rodada 33): o mapa se abre para assistir
        // até o fim (em equipe, a vitória da aliança ainda é sua), e o menu segue disponível para sair.
        this.revealAll = true;
        this.hud.notify({ key: 'msg.youFell', level: 'warn' }, true);
      } else if (ev.type === 'victory' && !this.ended) {
        this.ended = true;
        this.autosave();
        this.recordCampaign(ev);
        this.sound.setMood('off');
        this.sound.play(allied(this.g, ev.player, this.pid) ? 'victory' : 'defeat');   // em equipes, a vitória do aliado é a sua (como na tela do fim)
        setTimeout(() => this.menu.end(), 1200);
      }
    }
  }

  // Sons que vêm do estado, não de eventos: golpes à vista desde o último quadro.
  // Também escolhe o clima da música: tensa logo depois de um ataque ou de um combate próprio.
  listen() {
    const g = this.g, s = g.s, from = this.heardTick;
    this.heardTick = s.tick;
    this.combatAudio.update(g,this.sound,this.renderer.cam,(x,y)=>this.seen(x,y),this.running);
    this.ambience.update(g,this.renderer.cam,this.pid,this.sound,this.running,!!this.revealAll,performance.now(),this.renderer.trails);
    const impacts=this.renderer.workSounds||[];this.renderer.workSounds=[];
    if(this.running)for(const hit of impacts){
      if(this.renderer.vt-hit.t>180||!this.seen(hit.x,hit.y))continue;
      const pos=spatial(this.renderer.cam,hit.x,hit.y);
      if(pos.gain>=.7)this.sound.play(hit.cue==='repairWork'?repairCue(hit.material):hit.cue||'craftWork',{...pos,gain:pos.gain*.65});
    }
    let workingCount=0;
    for (const e of s.entities.values()) {
      if(e.owner===this.pid && e.workT!=null && s.tick-e.workT>=0 && s.tick-e.workT<3)workingCount++;
      if (e.kind !== 'unit' || e.atkT === undefined || e.atkT < from || e.atkT >= s.tick) continue;
      if (e.owner === this.pid) this.lastThreat = performance.now();
      if ((!g.data.units[e.type]?.shot||e.gunAttack?.mode==='melee')&&!['worker','spearman','wagon','archer','slinger','horseman'].includes(e.type)&&this.seen(e.x, e.y)) this.sound.play('hit', { ...spatial(this.renderer.cam, e.x, e.y), variant: (e.id % 7) / 7 });
    }
    if(workingCount>=3)this.lastIndustry=performance.now();
    this.sound.setTheme(musicTheme(g,this.pid));
    this.sound.prepareScene(g.s.players[this.pid]?.era||1);
    this.sound.setMood(s.winner ? 'off' : performance.now() - this.lastThreat < TENSION_MS ? 'tension' : performance.now()-(this.lastIndustry||-1e9)<4000?'development':'calm');
  }

  seen(x, y) {
    const m = this.g.s.map;
    return !!this.revealAll || this.g.s.players[this.pid].visible[Math.floor(y) * m.w + Math.floor(x)] === 1;
  }
}

const app = new App();
app.init().catch((e) => {
  console.error(e);
  const text = 'Erro ao iniciar: ' + e.message;
  // Rodada 59: a página tenta de novo sozinha e, se não der, mostra o erro com o botão "Tentar de novo" (index.html).
  if (window.legadoBoot) { window.legadoBoot.failed(text); return; }
  const l = document.getElementById('loading');
  if (l) l.textContent = text;
});




