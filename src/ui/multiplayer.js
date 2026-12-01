// Telas do multijogador (rodada 32; src/net/lockstep.js): o cartão do menu principal, criar sala, entrar numa sala,
// retomar a partida salva e a sala de espera com as vagas. Valem as partidas livres do capítulo 1, de 2 a 10 cidades
// (o anel de 3 e de 5 a 10, rodada 33; docs/MULTIJOGADOR.md, Parte 2). A sala aberta "neste computador" junta janelas
// do mesmo computador; a "na rede local" usa o retransmissor do Civilizacoes.exe. Pela internet (rodada 34, Parte 3):
// "por convite", com um código de ida e um de volta por convidado e a ligação direta entre os computadores
// (src/net/rtc.js); ou "direto", pelo retransmissor com a porta aberta no roteador do anfitrião e o código de oito letras.

import { el } from './dom.js';
import {cityIdentity,roomPortrait,mapPreview} from './multiplayer-art.js';
import { Session, newRoomCode, PING_MS } from '../net/lockstep.js';
import { LocalTransport, LocalBeacon, findLocalRooms, WsTransport, openLanRelay } from '../net/transport.js';
import { RtcHostTransport, RtcGuestTransport, queryPublicAddress } from '../net/rtc.js';
import { teamModes } from '../core/teams.js';
import { civDefs, civOfFaction } from '../core/civs.js';
import { openGlobe } from './globe.js';
import { openMaps, choiceDef, mapName, mapTags, myMaps, DEFAULT_MAP } from './maps.js';
import { mapOptions, mapAvailable, randomMap } from '../core/map-library.js';
import { loadLegacyArt } from '../render/legacy-art.js';

const NAME_KEY = 'cls.mp.name';
const SAVE_KEY = 'cls.mp.save';
export const MP_SCENARIOS = ['free_procedural', 'free_3', 'free_four', 'free_5', 'free_6', 'free_7', 'free_8', 'free_9', 'free_10'];
const SIZES = [72, 96, 128, 160, 192, 224, 256];

export function readMpSave() {
  try { const raw = localStorage.getItem(SAVE_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export function writeMpSave(obj) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(obj));
}

export class MultiplayerMenu {
  constructor(app) {
    this.app = app;
    this.session = null;
    this.beacon = null;
    this.timer = null;
    this.off = null;
    this.chat = [];
    this.draft = '';
    this.lan = null;
    this.where = 'local';
    this.sig = '';
    this.rtc = null;           // anfitrião por convite: o transporte e os convites feitos
    this.invites = [];
    this.answerDraft = '';
    this.netMsg = '';
    this.publicIps = null;     // modo direto: o endereço desta casa na internet (null enquanto pergunta)
    this.pendingRtc = null;    // convidado: o transporte à espera de o anfitrião colar a resposta
    this.iceServers = null;    // testes: [] para o convite sem servidor de rota (src/net/rtc.js, STUN_SERVERS)
  }

  // Copia um código para a área de transferência; sem permissão, seleciona o texto para o Ctrl+C.
  copy(text, btn) {
    const select = () => { const ta = btn && btn.parentElement && btn.parentElement.querySelector('textarea'); if (ta) { ta.focus(); ta.select(); } };
    const done = () => { if (!btn) return; btn.textContent = this.t('mp.copied'); setTimeout(() => { btn.textContent = this.t('mp.copy'); }, 1500); };
    try { navigator.clipboard.writeText(text).then(done, select); } catch { select(); }
  }

  t(k, p) { return this.app.i18n.t(k, p); }

  // O nome da partida na sala: duas cidades, quatro cidades ou "N cidades em anel".
  scnLabel(id) {
    const scn = this.app.data.scenarios[id];
    return id === 'free_four' ? this.t('mp.scn.four') : scn && scn.map.ring ? this.t('mp.scn.many', { n: scn.players.length }) : this.t('mp.scn.two');
  }

  // O nome é de cada janela (sessionStorage): janelas do mesmo computador dividem o localStorage, e com ele todas
  // ficavam com o último nome digitado. O localStorage guarda só o nome que a próxima janela propõe.
  getName() { try { return sessionStorage.getItem(NAME_KEY) || localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } }
  setName(v) { try { sessionStorage.setItem(NAME_KEY, v); localStorage.setItem(NAME_KEY, v); } catch { /* sem armazenamento */ } }
  myName() { return (this.getName() || this.t('mp.anon')).slice(0, 24); }

  nameInput() {
    const inp = el('input', { type: 'text', id: 'mp-name', maxlength: '24', value: this.getName(), placeholder: this.t('mp.namePh'), 'aria-label': this.t('mp.name') });
    inp.addEventListener('input', () => this.setName(inp.value.trim()));
    return inp;
  }

  // Cartão do menu principal.
  card() {
    const save = readMpSave();
    return el('section', { class: 'card', id: 'card-mp' },
      el('div', { class: 'mode-badge alternative', text: this.t('mode.alternative') + ' · ' + this.t('mp.badge') }),
      el('h2', { text: this.t('mp.title') }),
      el('p', { text: this.t('mp.cardText') }),
      el('div', {}, el('label', { class: 'opt' }, this.t('mp.name') + ' ', this.nameInput())),
      el('div', { class: 'row' },
        el('button', { class: 'btn primary', id: 'btn-mp-create', onclick: () => this.showCreate() }, this.t('mp.create')),
        el('button', { class: 'btn', id: 'btn-mp-join', onclick: () => this.showJoin() }, this.t('mp.join'))),
      save ? el('button', { class: 'btn link', id: 'btn-mp-resume', onclick: () => this.showCreate(save) }, '↺ ' + this.t('mp.resume', { when: new Date(save.savedAt).toLocaleString('pt-BR') })) : null);
  }

  // Criar sala: a partida (nova, ou a salva quando `saved`) e onde abrir.
  showCreate(saved = null) {
    loadLegacyArt();   // rodada 58: as folhas que a partida em rede vai usar, antes do passo travado, que não espera por elas
    const d = this.app.data;
    const sel = (id, opts, value) => el('select', { id, 'aria-label': id }, ...opts.map(([v, label]) => el('option', { value: v, selected: v === value }, label)));
    const scnSel = sel('mp-scn', MP_SCENARIOS.filter((k) => d.scenarios[k]).map((k) => [k, this.scnLabel(k)]), 'free_procedural');
    const mapSel = el('select', { id: 'mp-map', 'aria-label': this.t('menu.map') });
    const sizeSel = el('select', { id: 'mp-size', 'aria-label': this.t('menu.mapSize') });
    const reliefSel = sel('mp-relief', [['tactical', this.t('menu.relief.tactical')], ['hills', this.t('menu.relief.hills')], ['flat', this.t('menu.relief.flat')]], 'tactical');
    const teamsSel = sel('mp-teams', [['ffa', this.t('menu.teams.ffa')]], 'ffa');   // as opções mudam com as cidades (core/teams.js)
    const levelSel = sel('mp-level', ['easy', 'normal', 'hard'].map((k) => [k, this.t('diff.' + k)]), 'normal');
    const conductSel = sel('mp-conduct', [['random', this.t('menu.conduct.random')], ...Object.entries((d.conducts && d.conducts.conducts) || {}).map(([id, c]) => [id, this.t(c.nameKey)])], 'random');
    // Eras (rodada 35, core/eras.js): a era inicial e a última, como no cartão da partida livre.
    const eraList = ((d.eras && d.eras.eras) || []).map((e) => e.n);
    const eraSel = sel('mp-era', eraList.map((n) => [String(n), this.t('menu.eraOpt', { n, era: 'era.' + n })]), '1');
    const eraMaxSel = sel('mp-era-max', eraList.map((n) => [String(n), this.t('menu.eraOpt', { n, era: 'era.' + n })]), String(eraList[eraList.length - 1] || 1));
    eraSel.addEventListener('change', () => { for (const o of eraMaxSel.options) o.disabled = Number(o.value) < Number(eraSel.value); if (Number(eraMaxSel.value) < Number(eraSel.value)) eraMaxSel.value = eraSel.value; });
    const whereSel = sel('mp-where', ['local', 'lan', 'net', 'direct'].map((k) => [k, this.t('mp.where.' + k)]), this.where);
    const whereNote = el('p', { class: 'small', id: 'mp-where-note' });
    const syncWhere = () => { whereNote.textContent = this.t(whereSel.value === 'net' || whereSel.value === 'direct' ? 'mp.whereNote.' + whereSel.value : 'mp.whereNote'); };
    whereSel.addEventListener('change', syncWhere);
    syncWhere();
    const teamsRow = el('div', {}, el('label', { class: 'opt' }, this.t('menu.freeTeams') + ' ', teamsSel));
    // Diplomacia (rodada 36, core/relations.js): livre ou as equipes fixas, com três cidades ou mais.
    const dipSel = sel('mp-diplomacy', [['free', this.t('menu.diplomacy.free')], ['teams', this.t('menu.diplomacy.teams')]], 'free');
    const dipRow = el('div', {}, el('label', { class: 'opt' }, this.t('menu.freeDiplomacy') + ' ', dipSel));
    // Civilizações (rodada 37, core/civs.js): cada pessoa escolhe a sua na sala; as vagas da IA ficam com as cidades da
    // Suméria, como antes, ou sorteadas pela semente.
    const aiCivsSel = sel('mp-ai-civs', [['default', this.t('civ.othersDefault')], ['random', this.t('civ.othersRandom')]], 'default');
    const aiCivsRow = el('div', {}, el('label', { class: 'opt' }, this.t('mp.civAi') + ' ', aiCivsSel));
    // Mapa (rodada 55; ui/maps.js): o mesmo ambiente de mapas da partida livre. A sala manda o tipo, o tamanho, o relevo,
    // os ajustes e, no mapa criado, a semente do desenho na configuração: todas as janelas criam o mesmo mapa.
    const a = this.app, en = a.i18n.primary === 'en';
    a.mpMap ||= { ...DEFAULT_MAP };
    this.mapPreviewSeed ||= Math.floor(Math.random() * 1e9);
    const mpMapDef = (scn) => { const def = choiceDef(a.mpMap, myMaps()); return def && mapAvailable(def, scn) ? def : choiceDef(DEFAULT_MAP); };
    const mapNameEl = el('b', { id: 'mp-map-name' }), mapTagsEl = el('span', { class: 'map-pick-tags' }), mapNote = el('p', { class: 'small map-note', hidden: true });
    const mapBtn = el('button', { class: 'btn', type: 'button', id: 'mp-map-choose' }, en ? 'Choose map…' : 'Escolher mapa…');
    const mapRow = el('div', { class: 'map-pick' }, el('span', { class: 'map-pick-label', text: this.t('menu.map') }), el('span', { class: 'map-pick-text' }, mapNameEl, mapTagsEl), mapBtn);
    const syncMap = () => {
      const scn = d.scenarios[scnSel.value], random = a.mpMap.kind === 'random', chosen = random ? null : choiceDef(a.mpMap, myMaps());
      if (!random && !chosen) a.mpMap = { ...DEFAULT_MAP };
      const def = random ? null : mpMapDef(scn);
      mapNameEl.textContent = mapName(a, def);
      mapTagsEl.textContent = random ? (en ? 'Type, size and relief drawn at the start' : 'Tipo, tamanho e relevo sorteados na largada') : mapTags(a, def, scn).join(' · ');
      const swapped = !!chosen && chosen !== def;
      mapNote.hidden = !swapped;
      mapNote.textContent = swapped ? (en ? `${mapName(a, chosen)} is for two cities only: this match uses ${mapName(a, def)}.` : `${mapName(a, chosen)} é só para duas cidades: esta partida usa ${mapName(a, def)}.`) : '';
    };
    mapBtn.addEventListener('click', () => openMaps(a, { scenarioId: scnSel.value, seed: this.mapPreviewSeed, current: a.mpMap, opener: mapBtn, onPick: (c) => { a.mpMap = c; syncMap(); }, onChange: syncMap }));
    const sync = () => {
      syncMap();
      const scn = d.scenarios[scnSel.value], N = scn.players.length, vars = scn.mapVariants || {};
      const prev = mapSel.value;
      mapSel.replaceChildren(...Object.entries(vars).map(([k, v]) => el('option', { value: k, selected: k === prev }, this.t(v.nameKey))));
      // Tamanhos: até 160 com duas e quatro cidades; no anel, do mínimo até 256, com o recomendado para as cidades.
      const min = scn.map.minSize || 0, max = scn.map.ring ? 256 : 160, want = scn.map.ring ? scn.map.size : Math.max(Number(sizeSel.value) || 96, min);
      sizeSel.replaceChildren(...SIZES.filter((n) => n >= min && n <= max).map((n) => el('option', { value: String(n), selected: n === Math.min(max, want) }, this.t('menu.mapSize.' + n))));
      const modes = N >= 3 ? teamModes(N) : ['ffa'], prevTeams = teamsSel.value;
      teamsSel.replaceChildren(...modes.map((m) => el('option', { value: m, selected: m === prevTeams }, this.t('menu.teams.' + m, { n: N / 2 }))));
      teamsRow.hidden = modes.length < 2;
      dipRow.hidden = N < 3;
    };
    scnSel.addEventListener('change', sync);
    sync();
    const msg = el('p', { class: 'notice', id: 'mp-msg', hidden: true });
    const open = async () => {
      this.where = whereSel.value;
      let setup = null;
      if (!saved) {
        const scenarioId = scnSel.value, scn = d.scenarios[scenarioId];
        const seed = Math.floor(Math.random() * 1e9);
        // Governantes sorteados aqui, fora da simulação, e mandados a todas as janelas com a configuração.
        const rulers = scn.players.map((p) => { const ids = Object.entries((d.rulers && d.rulers.rulers) || {}).filter(([, r]) => r.faction === p.faction).map(([k]) => k); return ids.length ? ids[Math.floor(Math.random() * ids.length)] : null; });
        const random = a.mpMap.kind === 'random', mapDef = (random && randomMap(seed, scn)) || mpMapDef(scn);   // rodada 55: o mapa escolhido ou o sorteado
        const mapPick = { ...mapOptions(mapDef, scn), mapName: mapName(a, mapDef), ...(random ? { mapRandom: true } : {}) };
        setup = { scenarioId, level: levelSel.value, opts: { seed, ...mapPick, difficulty: levelSel.value, conduct: conductSel.value, rulers, ...(scn.players.length >= 3 ? { teams: teamsSel.value, diplomacy: dipSel.value } : {}), ...(eraList.length ? { era: Number(eraSel.value), eraMax: Number(eraMaxSel.value) } : {}), ...(d.civilizations && aiCivsSel.value === 'random' ? { aiCivs: 'random' } : {}) } };
      }
      try { await this.openRoom(setup, saved); } catch (e) { msg.hidden = false; msg.textContent = this.t(this.where === 'lan' || this.where === 'direct' ? 'mp.lanNeedsExe' : 'mp.openFailed', { msg: e.message }); }
    };
    const rows = saved
      ? [el('p', { text: this.t('mp.resumeText', { scn: this.t(d.scenarios[saved.setup.scenarioId].titleKey), names: saved.slots.filter((s) => s.kind === 'human').map((s) => s.name).join(', '), when: new Date(saved.savedAt).toLocaleString('pt-BR') }) })]
      : [el('div', {}, el('label', { class: 'opt' }, this.t('mp.match') + ' ', scnSel)),
        mapRow, mapNote,
        el('div', { class: 'map-legacy', hidden: true }, el('label', { class: 'opt' }, this.t('menu.map') + ' ', mapSel), el('label', { class: 'opt' }, this.t('menu.mapSize') + ' ', sizeSel), el('label', { class: 'opt' }, this.t('menu.freeRelief') + ' ', reliefSel)),
        teamsRow,
        dipRow,
        d.civilizations ? aiCivsRow : null,
        eraList.length ? el('div', {}, el('label', { class: 'opt' }, this.t('menu.era') + ' ', eraSel), el('label', { class: 'opt' }, this.t('menu.eraMax') + ' ', eraMaxSel)) : null,
        el('div', {}, el('label', { class: 'opt' }, this.t('mp.aiLevel') + ' ', levelSel), el('label', { class: 'opt' }, this.t('menu.freeConduct') + ' ', conductSel))];
    this.app.menu.show(
      el('h1', { text: this.t(saved ? 'mp.resumeTitle' : 'mp.createTitle') }),
      el('div', {}, el('label', { class: 'opt' }, this.t('mp.name') + ' ', this.nameInput())),
      ...rows,
      el('div', {}, el('label', { class: 'opt' }, this.t('mp.where') + ' ', whereSel)),
      whereNote,
      msg,
      el('div', { class: 'row' },
        el('button', { class: 'btn primary', id: 'btn-mp-open', onclick: open }, this.t('mp.open')),
        el('button', { class: 'btn', onclick: () => this.app.menu.main() }, this.t('ui.back'))));
  }

  async openRoom(setup, saved) {
    const direct = this.where === 'direct';
    const code = newRoomCode(direct ? 8 : 4);
    let transport;
    this.inviteExpanded=true; this.lan = null; this.rtc = null; this.invites = []; this.netMsg = ''; this.answerDraft = ''; this.publicIps = null; this.making = false;
    if (this.where === 'lan' || direct) {
      this.lan = await openLanRelay();
      transport = new WsTransport('127.0.0.1:' + this.lan.porta, code);
      await transport.ready;
      // Modo direto: o endereço desta casa na internet, pelo servidor de rota, para os outros digitarem.
      if (direct) {
        const show = (ips) => { this.publicIps = ips; this.sig = ''; this.showLobby(); };
        queryPublicAddress().then(show, () => show([]));
      }
    } else if (this.where === 'net') {
      transport = this.rtc = new RtcHostTransport({ room: code, host: this.myName(), ...(this.iceServers ? { iceServers: this.iceServers } : {}) });   // iceServers: testes sem servidor de rota
      transport.onpeer = (inv, state) => { if (state === 'open') this.netMsg = ''; this.sig = ''; this.showLobby(); };
    } else {
      transport = new LocalTransport(code);
    }
    this.session = new Session({ transport, data: this.app.data, room: code, name: this.myName(), host: true, setup, saved });
    if (this.where === 'local') this.beacon = new LocalBeacon(() => ({ room: code, host: this.myName(), scenarioId: this.session.setup.scenarioId, open: this.session.slots.filter((s) => s.kind === 'open' || s.kind === 'reserved').length, started: this.session.started }));
    this.attach();
    this.showLobby(true);
  }

  // Entrar numa sala: as abertas neste computador e o endereço de um anfitrião na rede local.
  async showJoin() {
    loadLegacyArt();   // rodada 58: idem, para quem entra numa sala
    const list = el('div', { class: 'mp-rooms', id: 'mp-rooms', text: this.t('mp.searching') });
    const addr = el('input', { type: 'text', id: 'mp-addr', placeholder: '192.168.0.10:24520', 'aria-label': this.t('mp.address') });
    const code = el('input', { type: 'text', id: 'mp-code', maxlength: '16', placeholder: 'BCDF', 'aria-label': this.t('mp.code') });
    const msg = el('p', { class: 'notice', id: 'mp-msg', hidden: true });
    const search = async () => {
      list.textContent = this.t('mp.searching');
      const rooms = (await findLocalRooms(500)).filter((r) => !r.started);
      list.replaceChildren(...(rooms.length ? rooms.map((r) => el('div', { class: 'row' },
        el('span', { text: this.t('mp.roomLine', { code: r.room, host: r.host, scn: this.scnLabel(r.scenarioId), n: r.open }) }),
        el('button', { class: 'btn', onclick: () => this.join(new LocalTransport(r.room), r.room) }, this.t('mp.enter')))) : [el('p', { class: 'small', text: this.t('mp.noRooms') })]));
    };
    const joinLan = async () => {
      const a = addr.value.trim(), c = code.value.trim().toUpperCase();
      if (!a || !c) return;
      try { const t = new WsTransport(a, c); await t.ready; this.join(t, c); }
      catch (e) { msg.hidden = false; msg.textContent = this.t('mp.lanFailed', { addr: a }); }
    };
    // Pela internet, por convite: cola o convite, devolve a resposta e espera o anfitrião colá-la.
    const invite = el('textarea', { id: 'mp-invite', rows: '3', placeholder: this.t('mp.invitePh'), 'aria-label': this.t('mp.invitePh') });
    const answerBox = el('div', { id: 'mp-answer-box', hidden: true });
    const answerBtn = el('button', { class: 'btn primary', id: 'btn-mp-answer' }, this.t('mp.answerInvite'));
    answerBtn.addEventListener('click', async () => {
      const v = invite.value.trim();
      if (!v) return;
      if (this.pendingRtc) { this.pendingRtc.close(); this.pendingRtc = null; }
      answerBtn.disabled = true; msg.hidden = true;
      const tr = new RtcGuestTransport();
      this.pendingRtc = tr;
      try {
        const reply = await tr.answer(v);
        answerBox.hidden = false;
        answerBox.replaceChildren(
          el('p', { class: 'notice', text: this.t('mp.answerReady', { host: tr.info.host || '?' }) }),
          el('div', { class: 'row' }, el('textarea', { readonly: true, rows: '3', class: 'mp-code', id: 'mp-answer-code', text: reply }), el('button', { class: 'btn', onclick: (ev) => this.copy(reply, ev.currentTarget) }, this.t('mp.copy'))),
          el('p', { class: 'small', id: 'mp-net-status', text: this.t('mp.waitAccept') }));
        await tr.ready;
        if (this.pendingRtc !== tr) return;   // desistiu ou pediu outro
        this.pendingRtc = null;
        this.join(tr, tr.info.room);
      } catch (e) {
        if (this.pendingRtc === tr) this.pendingRtc = null;
        tr.close();
        answerBtn.disabled = false;
        msg.hidden = false;
        msg.textContent = this.t(e.message === 'código inválido' ? 'mp.badCode' : 'mp.netFailed', { msg: e.message });
      }
    });
    const back = () => { if (this.pendingRtc) { this.pendingRtc.close(); this.pendingRtc = null; } this.app.menu.main(); };
    this.app.menu.show(
      el('h1', { text: this.t('mp.joinTitle') }),
      el('div', {}, el('label', { class: 'opt' }, this.t('mp.name') + ' ', this.nameInput())),
      el('h3', { text: this.t('mp.thisPc') }), list,
      el('button', { class: 'btn link', onclick: search }, '↻ ' + this.t('mp.refresh')),
      el('h3', { text: this.t('mp.net') }),
      el('p', { class: 'small', text: this.t('mp.netJoinNote') }),
      invite, el('div', { class: 'row' }, answerBtn), answerBox,
      el('h3', { text: this.t('mp.lan') }),
      el('div', {}, el('label', { class: 'opt' }, this.t('mp.address') + ' ', addr), el('label', { class: 'opt' }, this.t('mp.code') + ' ', code)),
      el('p', { class: 'small', text: this.t('mp.lanJoinNote') }),
      msg,
      el('div', { class: 'row' },
        el('button', { class: 'btn primary', onclick: joinLan }, this.t('mp.enterLan')),
        el('button', { class: 'btn', onclick: back }, this.t('ui.back'))));
    search();
  }

  join(transport, room) {
    this.session = new Session({ transport, data: this.app.data, room, name: this.myName() });
    this.attach();
    this.showLobby(true);
  }

  attach() {
    const s = this.session;
    this.chat = [];
    this.off = s.on((ev) => {
      if (ev.type === 'lobby') this.showLobby();
      else if (ev.type === 'started') this.startGame();
      else if (ev.type === 'excluded') this.leave('mp.excluded');
      else if (ev.type === 'hostLost' && !s.started) this.leave('mp.hostLost');
      else if (ev.type === 'chat' && !s.started) { this.chat.push(ev); this.chat = this.chat.slice(-8); this.showLobby(); }
    });
    // Na sala de espera não há partida para o laço do jogo mover: a sessão anda por aqui (sinais de vida e as vagas).
    clearInterval(this.timer);
    this.timer = setInterval(() => { if (this.session && !this.session.started) this.session.update(PING_MS / 4); }, PING_MS / 4);
  }

  // A sala de espera: as vagas, quem está em cada uma, a conversa e, para o anfitrião, Começar.
  showLobby(first = false) {
    const s = this.session, d = this.app.data;
    if (!s || s.started) return;
    const sig = JSON.stringify([s.slots, s.setup, this.chat.length, s.isHost, this.invites.map((i) => i.state), this.netMsg, this.publicIps]);
    if (!first && sig === this.sig) return;
    this.sig = sig;
    const scn = s.setup && d.scenarios[s.setup.scenarioId];
    const who = (sl) => sl.kind === 'human' ? (sl.peer === s.id ? this.t('mp.you', { name: sl.name }) : sl.name)
      : sl.kind === 'ai' ? this.t('mp.slot.ai') : sl.kind === 'reserved' ? this.t('mp.slot.reserved', { name: sl.name }) : this.t('mp.slot.open');
    // Civilização de cada vaga (rodada 37): a escolhida pela pessoa, a sorteada da IA ou a da cidade do cenário; quem
    // está na vaga muda a sua pelo globo. As civilizações de uma facção só, escolhidas por outra pessoa, ficam tomadas.
    const C = civDefs(d), oo = (s.setup && s.setup.opts) || {};
    const civOfSlot = (sl) => (sl.kind === 'human' && sl.civ ? sl.civ : civOfFaction(d, sl.faction));
    const civCell = (sl) => {
      if (!d.civilizations) return el('td', {});
      const mine = sl.peer === s.id && sl.kind === 'human', id = civOfSlot(sl);
      const text = sl.kind !== 'human' && oo.aiCivs === 'random' ? this.t('mp.civRandom') : id && C[id] ? this.t(C[id].nameKey) : '—';
      const taken = s.slots.filter((x) => x !== sl && x.kind === 'human' && x.civ && C[x.civ] && C[x.civ].factions.length === 1).map((x) => x.civ);
      return el('td', { class: 'mp-civ' }, text, mine ? el('button', { class: 'btn', 'data-mp-civ': '1', title: this.t('civ.button'), onclick: () => openGlobe(this.app, { current: id, taken, onPick: (c) => s.setCiv(c) }) }, '🌍') : null);
    };
    const rows = s.slots.map((sl) => el('tr', {},
      el('td', { text: String(sl.pid) }),
      el('td', {},cityIdentity(this.app,sl,s.setup)),
      civCell(sl),
      el('td', { class: 'mp-who ' + sl.kind, text: who(sl) }),
      el('td', {},
        s.isHost && sl.kind !== 'human' ? el('button', { class: 'btn', onclick: () => s.toggleSlot(sl.pid) }, this.t(sl.kind === 'ai' ? 'mp.makeOpen' : 'mp.makeAi')) : null,
        !s.isHost && (sl.kind === 'open' || sl.kind === 'reserved') ? el('button', { class: 'btn', onclick: () => s.pick(sl.pid) }, this.t('mp.take')) : null)));
    const o = (s.setup && s.setup.opts) || {};
    const summary = scn ? this.t('mp.summary', {
      scn: this.scnLabel(s.setup.scenarioId),
      map: o.map ? (o.mapName ? (o.mapRandom ? (this.app.i18n.primary === 'en' ? 'drawn by lot, ' : 'sorteado, ') : '') + o.mapName + ' (' + this.t(((scn.mapVariants || {})[o.map] || {}).nameKey || 'map.variant.meanders') + ')' : this.t(((scn.mapVariants || {})[o.map] || {}).nameKey || 'map.variant.meanders')) : '—',   // rodada 55: o nome do mapa escolhido
      size: o.size || scn.map.size, relief: this.t(o.relief === 'tactical' ? 'menu.relief.tactical' : o.relief === 'flat' ? 'menu.relief.flat' : 'menu.relief.hills'),
      level: this.t('diff.' + (s.setup.level || 'normal')),
    }) + (o.era && Math.max(o.era, o.eraMax || 0) > 1 ? ' · ' + this.t('mp.era', { era: this.t('menu.eraOpt', { n: o.era, era: 'era.' + o.era }), max: o.eraMax || o.era }) : '') + (o.diplomacy === 'free' && scn.players.length >= 3 ? ' · ' + this.t('mp.dipFree') : '') : '';
    const lanAddr = this.lan ? (this.lan.enderecos.length ? this.lan.enderecos.map((ip) => ip + ':' + this.lan.porta).join(', ') : '?:' + this.lan.porta) : '';
    const where = !s.isHost ? this.t('mp.waitHost', { host: s.hostName || '…' })
      : this.rtc ? this.t('mp.netOpen', { code: s.room })
      : this.lan && s.room.length > 4 ? this.t('mp.directOpen', { pub: this.publicIps === null ? this.t('mp.directPubWait') : this.publicIps.length ? this.publicIps.map((ip) => ip + ':' + this.lan.porta).join(', ') : this.t('mp.directPubNone'), port: this.lan.porta, lan: lanAddr, code: s.room })
      : this.lan ? this.t('mp.lanOpen', { addr: lanAddr, code: s.room })
      : this.t('mp.localOpen', { code: s.room });
    const chatIn = el('input', { type: 'text', id: 'mp-chat', maxlength: '200', value: this.draft, placeholder: this.t('mp.chatPh'), 'aria-label': this.t('mp.chatPh') });
    chatIn.addEventListener('input', () => { this.draft = chatIn.value; });
    const say = () => { const v = chatIn.value.trim(); if (!v) return; s.chat(v); this.draft = ''; chatIn.value = ''; if (s.isHost) { /* o anfitrião ouve o próprio eco pelo evento */ } };
    chatIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') say(); });
    const content = [
      el('div',{class:'mp-room-heading'},roomPortrait(),el('div',{},el('h1', { text: this.t('mp.lobbyTitle', { code: s.room }) }),el('p',{class:'small',text:(this.app.i18n.primary==='en'?'Host: ':'Anfitrião: ')+(s.isHost?this.myName():s.hostName||'…')}))),
      el('p', { class: 'notice', id: 'mp-where', text: where }),
      this.rtc && s.isHost ? this.invitePanel() : null,
      summary ? el('p', { class: 'small', text: summary }) : null,
      el('div',{class:'mp-room-grid'},el('div',{class:'mp-slot-scroll',tabindex:0,'aria-label':this.t('mp.city')},el('table', { class: 'mp-slots' }, el('thead', {}, el('tr', {}, el('th', { text: '#' }), el('th', { text: this.t('mp.city') }), el('th', { text: this.t('mp.civ') }), el('th', { text: this.t('mp.who') }), el('th', {}))), el('tbody', {}, ...rows))),scn?mapPreview(this.app,s.setup):null),
      el('p', { class: 'small', text: this.t(s.isHost ? 'mp.hostNote' : 'mp.guestNote') }),
      el('div', { class: 'mp-chat' }, ...this.chat.map((c) => el('div', { text: c.name + ': ' + c.text }))),
      el('div', { class: 'row' }, chatIn, el('button', { class: 'btn', onclick: say }, this.t('mp.say'))),
      el('div', { class: 'row mp-room-actions' },
        s.isHost ? el('button', { class: 'btn primary', id: 'btn-mp-start', disabled: !s.canStart(), onclick: () => s.start() }, this.t('mp.start')) : null,
        el('button', { class: 'btn', id: 'btn-mp-leave', onclick: () => this.leave() }, this.t(s.isHost ? 'mp.close' : 'mp.leave'))),
    ];
    if (first || !this.app.menu.isOpen()) { this.app.menu.show(...content); this.app.menu.layer.querySelector('.menu-box').classList.add('mp-lobby'); }
    else {
      const scroll=this.app.menu.layer.querySelector('.mp-slot-scroll')?.scrollTop||0;
      const focusChat = document.activeElement && document.activeElement.id === 'mp-chat';
      this.app.menu.layer.replaceChildren(el('div', { class: 'menu-box mp-lobby' }, ...content));
      const slotScroll=this.app.menu.layer.querySelector('.mp-slot-scroll');if(slotScroll)slotScroll.scrollTop=scroll;
      if (focusChat) { const c = document.getElementById('mp-chat'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }
    }
  }

  // Anfitrião por convite: um convite por pessoa (código para mandar), o estado de cada um e onde colar a resposta.
  invitePanel() {
    const t = this.rtc;
    const items = this.invites.map((inv, i) => el('div', { class: 'mp-invite ' + inv.state },
      el('strong', { text: this.t('mp.invite.' + inv.state, { n: i + 1 }) }),
      inv.state === 'waiting' ? el('div', { class: 'row' },
        el('textarea', { readonly: true, rows: '3', class: 'mp-code', id: 'mp-invite-code-' + (i + 1), text: inv.code }),
        el('button', { class: 'btn', onclick: (ev) => this.copy(inv.code, ev.currentTarget) }, this.t('mp.copy'))) : null));
    const ans = el('textarea', { id: 'mp-answer', rows: '3', placeholder: this.t('mp.answerPh'), 'aria-label': this.t('mp.answerPh') });
    ans.value = this.answerDraft;
    ans.addEventListener('input', () => { this.answerDraft = ans.value; });
    const redraw = () => { this.sig = ''; this.showLobby(); };
    const add = async () => {
      if (this.making) return;   // um convite de cada vez: o redesenho troca o botão no meio
      this.making = true;
      this.netMsg = this.t('mp.inviteMaking'); redraw();
      try { this.invites.push(await t.invite()); this.netMsg = ''; } catch (e) { this.netMsg = this.t('mp.openFailed', { msg: e.message }); }
      this.making = false;
      redraw();
    };
    const connect = async () => {
      const v = ans.value.trim();
      if (!v) return;
      try { await t.accept(v); this.answerDraft = ''; this.netMsg = this.t('mp.connecting'); } catch (e) { this.netMsg = this.t('mp.badCode', { msg: e.message }); }
      redraw();
    };
    const en=this.app.i18n.primary==='en';
    const panel=el('details', { class: 'mp-net', id: 'mp-net', open: !!this.inviteExpanded },
      el('summary',{},en?'Invitations — send, receive, connect':'Convites — enviar, receber, conectar',el('span',{class:'mp-invite-count',text:' · '+this.invites.filter(i=>i.state==='open').length+'/'+this.invites.length})),
      el('p',{class:'small',text:en?'1. Create and send an invitation. 2. Paste the reply. 3. Connect.':'1. Crie e envie um convite. 2. Cole a resposta. 3. Conecte.'}),
      el('div',{class:'mp-invite-list'},...items),
      el('button', { class: 'btn', id: 'btn-mp-invite', disabled: !!this.making, onclick: add }, '+ ' + this.t('mp.newInvite')),
      el('div', { class: 'row' }, ans, el('button', { class: 'btn primary', id: 'btn-mp-connect', onclick: connect }, this.t('mp.connect'))),
      this.netMsg ? el('p', { class: 'small', id: 'mp-net-msg', text: this.netMsg }) : null);
    panel.addEventListener('toggle',()=>{if(panel.isConnected)this.inviteExpanded=panel.open;});return panel;
  }

  startGame() {
    clearInterval(this.timer);
    this.timer = null;
    if (this.beacon) { this.beacon.close(); this.beacon = null; }
    if (this.off) { this.off(); this.off = null; }
    this.app.startMultiplayer(this.session);
    this.session = null;
  }

  // Sai da sala de espera (ou dela é tirado): fecha a sessão e volta ao menu, com o aviso dado.
  leave(noticeKey = null) {
    clearInterval(this.timer);
    this.timer = null;
    if (this.beacon) { this.beacon.close(); this.beacon = null; }
    if (this.off) { this.off(); this.off = null; }
    if (this.session) { this.session.close(); this.session = null; }
    if (this.pendingRtc) { this.pendingRtc.close(); this.pendingRtc = null; }
    this.rtc = null; this.invites = []; this.netMsg = ''; this.answerDraft = ''; this.publicIps = null; this.making = false;
    this.sig = '';
    this.app.menu.main();
    if (noticeKey) {
      const box = this.app.menu.layer.querySelector('.menu-box');
      if (box) box.prepend(el('p', { class: 'notice', id: 'mp-left', text: this.t(noticeKey) }));
    }
  }
}

