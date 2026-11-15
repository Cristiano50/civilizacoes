// Multijogador em passo travado (rodada 32; Parte 1 do plano do multijogador, docs/MULTIJOGADOR.md).
//
// A simulação é determinística: com o mesmo estado e os mesmos comandos, toda janela chega ao mesmo estado. Por isso a
// rede só leva comandos. O anfitrião é a referência: recebe os comandos de todos, numera os turnos e manda cada turno a
// todas as janelas; cada janela executa os turnos na ordem, e ninguém executa um turno antes de recebê-lo. Um turno são
// TURN_TICKS ticks. O comando de quem joga entra INPUT_DELAY turnos depois do turno em que o anfitrião o recebeu. A cada
// HASH_EVERY turnos cada janela manda a impressão digital do estado (core/save.js, stateHash); se a de uma janela não
// bate com a do anfitrião, ele manda o estado inteiro a ela (ressincronia). Quem fica LAG_STOP turnos para trás faz o
// anfitrião esperar. Quem sai, ou some por DROP_MS, passa para a IA por um comando (mpControl, core/commands.js), que
// vale no mesmo tick em todas as janelas; quem volta recebe o estado e retoma a vaga.
//
// Mensagens (objetos JSON com o campo t; o meio de transporte está em src/net/transport.js):
//   find, room ............ achar salas abertas no mesmo computador
//   hello, lobby, pick .... entrar, ver as vagas e escolher uma; slot: o anfitrião muda uma vaga (aberta ou IA)
//   civ ................... a civilização de quem está numa vaga (rodada 37, core/civs.js)
//   start ................. começo: a configuração (partida nova) ou o estado salvo, e as vagas
//   cmd ................... comandos de uma janela para o anfitrião
//   turn .................. turno n com os comandos de todos
//   ack ................... último turno executado e, a cada HASH_EVERY, a impressão do estado
//   resync ................ estado inteiro a uma janela que divergiu ou voltou
//   pause, speed, chat, ping, bye
//
// Nada aqui decide o jogo: a ordem dos comandos e o momento em que entram são os mesmos em todas as janelas.

import { step } from '../core/sim.js';
import { createGame } from '../core/state.js';
import { serialize, deserialize, stateHash } from '../core/save.js';
import { resolveConduct } from '../core/conducts.js';
import { civDefs, randomCivs } from '../core/civs.js';

export const TURN_TICKS = 2;     // um turno: 2 ticks, 0,2 s de jogo em velocidade normal
export const INPUT_DELAY = 2;    // o comando entra 2 turnos depois (0,4 s), tempo para chegar a todas as janelas
export const HASH_EVERY = 25;    // conferência do estado a cada 25 turnos (5 s de jogo)
export const LAG_STOP = 25;      // o anfitrião espera quem ficou 25 turnos (5 s) para trás
export const DROP_MS = 10000;    // sem notícia por 10 s, a janela é dada como saída e a vaga passa para a IA
export const PING_MS = 2000;     // sinal de vida de cada janela
export const MAX_SLOTS = 10;
const MAX_CMDS = 64;             // comandos por mensagem
const CATCH_UP = 25;             // turnos que uma janela atrasada executa num quadro

// Identificador de cada janela, fora da simulação.
export function newId() { return Math.random().toString(36).slice(2, 10); }

// Código da sala: letras sem vogal ambígua. Quatro no mesmo computador, na rede local e no convite; oito no modo direto
// pela internet (rodada 34), em que a porta do retransmissor fica aberta a qualquer um e o código é a única chave.
export function newRoomCode(len = 4) {
  const A = 'BCDFGHJKLMNPQRSTVWXZ', r = new Uint32Array(len);
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(r); else for (let i = 0; i < len; i++) r[i] = Math.floor(Math.random() * 2 ** 32);
  let s = '';
  for (let i = 0; i < len; i++) s += A[r[i] % A.length];
  return s;
}

// As vagas de uma partida nova: uma por jogador do cenário; a primeira é do anfitrião.
export function slotsFor(data, scenarioId, hostName, hostId) {
  const scn = data.scenarios[scenarioId];
  return scn.players.slice(0, MAX_SLOTS).map((p, i) => ({ pid: i + 1, faction: p.faction, kind: i === 0 ? 'human' : 'open', peer: i === 0 ? hostId : null, name: i === 0 ? hostName : '', civ: null }));
}

// Aplica as vagas ao estado: quem é pessoa fica 'human', o resto é IA no nível da partida e com a conduta sorteada pela
// semente quando a partida pede (como state.createGame faz no modo livre). Feito igual em todas as janelas, antes do
// primeiro turno.
export function applySlots(g, slots, setup) {
  const d = g.data, seed = g.s.seed, conduct = setup && setup.opts && setup.opts.conduct;
  for (const sl of slots) {
    const p = g.s.players[sl.pid];
    if (!p) continue;
    if (sl.kind === 'human') { p.controller = 'human'; delete p.conduct; }
    else {
      p.controller = 'ai';
      if (setup && setup.level) p.aiLevel = setup.level;
      if (conduct && !p.conduct) { const c = resolveConduct(d, conduct, seed, sl.pid); if (c) p.conduct = c; }
    }
  }
}

export class Session {
  // transport: src/net/transport.js. host: true para quem abre a sala. setup (anfitrião): { scenarioId, opts, level }.
  // saved (anfitrião): { data, slots, setup } de saveObject(), para retomar.
  constructor({ transport, data, room, name, host = false, setup = null, saved = null, now = () => Date.now() }) {
    this.transport = transport;
    this.data = data;
    this.room = room;
    this.name = (name || '').slice(0, 24) || '?';
    this.isHost = host;
    this.id = newId();
    this.now = now;
    this.listeners = new Set();
    this.peers = new Map();          // id → { name, pid, lastSeen, ack, left }
    this.setup = setup || (saved && saved.setup) || null;
    this.saved = saved;
    this.slots = saved ? saved.slots.map((s) => ({ ...s, peer: null, kind: s.kind === 'human' ? 'reserved' : s.kind })) : host && setup ? slotsFor(data, setup.scenarioId, this.name, this.id) : [];
    if (saved && host) { const mine = this.slots.find((s) => s.kind === 'reserved' && s.name === this.name) || this.slots.find((s) => s.kind === 'reserved'); if (mine) { mine.kind = 'human'; mine.peer = this.id; mine.name = this.name; } }
    this.started = false;
    this.g = null;
    this.pid = 0;
    this.nextTurn = 0;
    this.turns = new Map();          // janela: turnos recebidos ainda não executados
    this.sched = new Map();          // anfitrião: turno → [[pid, cmd], ...]
    this.outbox = [];                // janela: comandos ainda não enviados
    this.hashes = new Map();         // anfitrião: turno → impressão
    this.paused = false;
    this.speed = 1;
    this.acc = 0;
    this.lastPing = 0;
    this.hostSeen = now();
    this.waiting = [];               // nomes de quem o anfitrião espera
    this.stats = { turns: 0, desyncs: 0, resyncs: 0, drops: 0, rejoins: 0 };
    this.beforeStep = null;          // gancho da interface (posições anteriores para a interpolação)
    this.closed = false;
    transport.onmessage = (m) => this.receive(m);
    if (!host) this.send({ t: 'hello', name: this.name });
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, payload = {}) { for (const fn of this.listeners) fn({ type, ...payload }); }

  send(msg, to = null) {
    if (this.closed) return;
    this.transport.send({ ...msg, room: this.room, from: this.id, ...(to ? { to } : {}) });
  }

  // ------------------------------------------------------------------ sala

  publicSlots() { return this.slots.map(({ pid, faction, kind, name, civ }) => ({ pid, faction, kind, name, civ: civ || null })); }

  broadcastLobby() {
    if (!this.isHost || this.started) return;
    this.send({ t: 'lobby', slots: this.slots.map((s) => ({ ...s })), setup: this.setup, resume: !!this.saved, host: this.name });
    this.emit('lobby');
  }

  // Anfitrião: uma vaga aberta vira IA e volta a ficar aberta; vaga de pessoa não muda por aqui.
  toggleSlot(pid) {
    if (!this.isHost || this.started) return;
    const s = this.slots.find((x) => x.pid === pid);
    if (!s || s.kind === 'human') return;
    s.kind = s.kind === 'ai' ? (this.saved ? 'reserved' : 'open') : 'ai';
    this.broadcastLobby();
  }

  pick(pid) {
    if (this.isHost) return;
    this.send({ t: 'pick', pid, name: this.name });
  }

  // Civilização de quem joga nesta janela (rodada 37): o anfitrião muda a própria vaga; a janela pede ao anfitrião.
  // null volta à cidade do cenário.
  setCiv(civ) {
    if (this.started || (civ && !civDefs(this.data)[civ])) return;
    if (!this.isHost) { this.send({ t: 'civ', civ: civ || null }); return; }
    const s = this.slots.find((x) => x.peer === this.id && x.kind === 'human');
    if (s) { s.civ = civ || null; this.broadcastLobby(); }
  }

  canStart() { return this.isHost && !this.started && this.slots.some((s) => s.kind === 'human'); }

  // Anfitrião: começa. Vagas abertas e reservadas viram IA.
  start() {
    if (!this.canStart()) return false;
    for (const s of this.slots) if (s.kind === 'open' || s.kind === 'reserved') { s.kind = 'ai'; s.peer = null; }
    // Civilizações (rodada 37): as das pessoas e, se a sala pede, as da IA sorteadas pela semente; vão na configuração,
    // a mesma para todas as janelas.
    const S = this.setup;
    if (S && S.opts && !this.saved) {
      const civs = this.slots.map((s) => (s.kind === 'human' && s.civ ? s.civ : null));
      if (S.opts.aiCivs === 'random') { const ai = this.slots.filter((s) => s.kind !== 'human').map((s) => s.pid), r = randomCivs(this.data, S.opts.seed || 0, ai, civs); for (const pid of ai) civs[pid - 1] = r[pid]; }
      this.setup = { ...S, opts: { ...S.opts, civs: civs.some(Boolean) ? civs : undefined } };
    }
    const msg = { t: 'start', setup: this.setup, slots: this.slots.map((s) => ({ ...s })) };
    if (this.saved) { msg.state = this.saved.data; msg.turn = this.saved.turn || 0; }
    this.send(msg);
    this.begin(msg);
    return true;
  }

  // Começo da partida, igual em todas as janelas. Na volta de quem saiu (msg.rejoin), o estado do anfitrião já traz os
  // controladores certos e a vaga só muda no turno seguinte, por comando: reaplicar as vagas aqui adiantaria a troca em
  // uma janela só e o estado divergiria.
  begin(msg) {
    this.slots = msg.slots.map((s) => ({ ...s }));
    const mine = this.slots.find((s) => s.peer === this.id && s.kind === 'human');
    if (!mine) { this.emit('excluded'); return; }
    const g = msg.state ? deserialize(this.data, msg.state) : createGame(this.data, msg.setup.scenarioId, msg.setup.opts);
    if (!msg.rejoin) applySlots(g, this.slots, msg.setup);
    g.net = this;
    this.g = g;
    this.pid = mine.pid;
    this.nextTurn = msg.turn || 0;
    this.started = true;
    this.hostSeen = this.now();
    for (const p of this.peers.values()) { p.lastSeen = this.now(); if (p.pid) p.ack = this.nextTurn; }
    this.emit('started', { g, pid: this.pid });
  }

  // ------------------------------------------------------------------ comandos

  // Comando de quem joga nesta janela (sim.enqueue o desvia para cá quando g.net existe).
  submit(cmd) {
    if (!this.started || !cmd || typeof cmd.type !== 'string') return;
    const c = { ...cmd, player: this.pid };
    if (this.isHost) this.schedule(this.pid, [c]);
    else this.outbox.push(c);
  }

  // A troca de vaga (mpControl) só o próprio anfitrião põe nos turnos, por dropPeer e rejoin: vinda de uma janela, é
  // descartada, assim como qualquer comando dado em nome de outro jogador (o jogador é sempre o da vaga de quem mandou).
  schedule(pid, cmds) {
    const at = this.nextTurn + INPUT_DELAY;
    const list = this.sched.get(at) || [];
    for (const c of cmds.slice(0, MAX_CMDS)) if (c && typeof c.type === 'string' && c.type !== 'mpControl') list.push([pid, { ...c, player: pid }]);
    if (list.length) this.sched.set(at, list);
  }

  // ------------------------------------------------------------------ laço

  // Chamado a cada quadro com o tempo real decorrido. O anfitrião executa turnos no seu ritmo e os manda; a janela executa
  // os turnos que já recebeu, alcançando o anfitrião quando atrasa.
  update(dtMs) {
    if (this.closed) return;
    const t = this.now();
    if (t - this.lastPing >= PING_MS) { this.lastPing = t; this.send({ t: 'ping', turn: this.nextTurn }); }
    if (!this.started) { if (this.isHost && t - (this.lobbyAt || 0) >= PING_MS) { this.lobbyAt = t; this.broadcastLobby(); } return; }
    this.checkPeers(t);
    if (this.isHost) this.hostTick(dtMs);
    else this.guestTick();
  }

  hostTick(dtMs) {
    const g = this.g;
    if (!g || g.s.winner || this.paused) { this.acc = 0; return; }
    this.acc = Math.min(this.acc + dtMs * this.speed, 2000);
    const turnMs = TURN_TICKS * 100;
    let n = 0;
    this.waiting = this.laggards();
    while (this.acc >= turnMs && n < CATCH_UP && !this.waiting.length && !g.s.winner) {
      const turn = this.nextTurn, cmds = this.sched.get(turn) || [];
      this.sched.delete(turn);
      this.send({ t: 'turn', n: turn, cmds });
      this.execute(turn, cmds);
      this.acc -= turnMs;
      n++;
      this.waiting = this.laggards();
    }
    if (this.waiting.length) this.acc = Math.min(this.acc, turnMs);
  }

  guestTick() {
    const g = this.g;
    if (this.outbox.length) { this.send({ t: 'cmd', cmds: this.outbox.slice(0, MAX_CMDS) }); this.outbox = this.outbox.slice(MAX_CMDS); }
    let n = 0;
    while (g && !g.s.winner && this.turns.has(this.nextTurn) && n < CATCH_UP) {
      const turn = this.nextTurn, cmds = this.turns.get(turn);
      this.turns.delete(turn);
      this.execute(turn, cmds);
      n++;
    }
  }

  execute(turn, cmds) {
    const g = this.g;
    if (cmds.length) (g.pending ||= []).push(...cmds.map(([pid, c]) => ({ ...c, player: pid })));
    for (let k = 0; k < TURN_TICKS && !g.s.winner; k++) {
      if (this.beforeStep) this.beforeStep(g);
      step(g);
    }
    this.nextTurn = turn + 1;
    this.stats.turns++;
    if ((turn + 1) % HASH_EVERY === 0) {
      const h = stateHash(g);
      if (this.isHost) { this.hashes.set(turn, h); this.hashes.delete(turn - HASH_EVERY * 40); }
      else this.send({ t: 'ack', n: turn, h });
    } else if (!this.isHost && turn % 5 === 0) this.send({ t: 'ack', n: turn });
    if (g.s.winner) this.emit('ended');
  }

  // Quem ficou para trás demais faz o anfitrião esperar (não quem já saiu e foi para a IA).
  laggards() {
    const out = [];
    for (const p of this.peers.values()) if (p.pid && !p.left && p.ack != null && this.nextTurn - p.ack > LAG_STOP) out.push(p.name);
    return out;
  }

  checkPeers(t) {
    if (this.isHost) {
      for (const [id, p] of this.peers) if (p.pid && !p.left && t - p.lastSeen > DROP_MS) this.dropPeer(id, 'timeout');
    } else if (t - this.hostSeen > DROP_MS && !this.hostLost) { this.hostLost = true; this.emit('hostLost'); }
  }

  // Anfitrião: a vaga de quem saiu passa para a IA no próximo turno, igual em todas as janelas.
  dropPeer(id, why) {
    const p = this.peers.get(id);
    if (!p || p.left) return;
    p.left = true;
    this.stats.drops++;
    const s = this.slots.find((x) => x.peer === id);
    if (!this.started) {
      if (s) { s.kind = this.saved ? 'reserved' : 'open'; s.peer = null; s.name = this.saved ? s.name : ''; }
      this.peers.delete(id);
      this.broadcastLobby();
      return;
    }
    if (s && s.kind === 'human') {
      s.kind = 'ai';
      const list = this.sched.get(this.nextTurn) || [];
      list.push([s.pid, { type: 'mpControl', player: s.pid, controller: 'ai', level: (this.setup && this.setup.level) || 'normal' }]);
      this.sched.set(this.nextTurn, list);
      this.emit('left', { name: p.name, pid: s.pid, why });
    }
  }

  // ------------------------------------------------------------------ mensagens

  receive(m) {
    if (this.closed || !m || m.room !== this.room || m.from === this.id) return;
    if (m.to && m.to !== this.id) return;
    const t = this.now();
    if (this.isHost) this.hostReceive(m, t);
    else this.guestReceive(m, t);
  }

  hostReceive(m, t) {
    let p = this.peers.get(m.from);
    if (p) p.lastSeen = t;
    switch (m.t) {
      case 'hello': {
        // Nome repetido entre quem está na sala ganha um número: a volta à vaga é pelo nome. Na partida em curso ou
        // retomada, o nome de uma vaga que espera a pessoa (IA depois da saída, ou reservada) é dela.
        let name = String(m.name || '?').slice(0, 24);
        const used = (nm) => nm === this.name || [...this.peers.entries()].some(([id, q]) => id !== m.from && !q.left && q.name === nm);
        for (let k = 2; used(name) && k < 20; k++) name = String(m.name || '?').slice(0, 21) + ' ' + k;
        if (!p) { p = { name, pid: 0, lastSeen: t, ack: null, left: false }; this.peers.set(m.from, p); }
        p.name = name;
        this.send({ t: 'named', name }, m.from);
        if (this.started) this.rejoin(m.from, p);
        else this.broadcastLobby();
        break;
      }
      case 'pick': {
        if (!p || this.started) break;
        // Vaga aberta, ou, na partida retomada, a reservada com o nome de quem pede (ou qualquer reservada, se o nome
        // dele não está em nenhuma).
        const s = this.slots.find((x) => x.pid === m.pid);
        const named = this.slots.some((x) => x.kind === 'reserved' && x.name === p.name);
        const ok = s && (s.kind === 'open' || (s.kind === 'reserved' && (!named || s.name === p.name)));
        if (!ok) break;
        let civ = null;   // a civilização (rodada 37) acompanha a pessoa quando ela troca de vaga
        for (const x of this.slots) if (x.peer === m.from) { civ = x.civ || null; x.civ = null; x.kind = this.saved ? 'reserved' : 'open'; x.peer = null; if (!this.saved) x.name = ''; }
        s.kind = 'human'; s.peer = m.from; s.name = p.name; s.civ = civ;
        p.pid = s.pid;
        this.broadcastLobby();
        break;
      }
      case 'civ': {
        if (!p || this.started || (m.civ && !civDefs(this.data)[m.civ])) break;
        const s = this.slots.find((x) => x.peer === m.from && x.kind === 'human');
        if (s) { s.civ = m.civ || null; this.broadcastLobby(); }
        break;
      }
      case 'cmd': {
        if (!p || !p.pid || p.left || !this.started || !Array.isArray(m.cmds)) break;
        const s = this.slots.find((x) => x.peer === m.from && x.kind === 'human');
        if (s) this.schedule(s.pid, m.cmds);
        break;
      }
      case 'ack': {
        if (!p) break;
        p.ack = Math.max(p.ack ?? -1, m.n);
        if (m.h && this.hashes.has(m.n) && this.hashes.get(m.n) !== m.h) {
          this.stats.desyncs++;
          this.emit('desync', { name: p.name, turn: m.n });
          this.sendState(m.from);
        }
        break;
      }
      case 'chat': this.send({ t: 'chat', name: p ? p.name : '?', text: String(m.text || '').slice(0, 200) }); this.emit('chat', { name: p ? p.name : '?', text: String(m.text || '').slice(0, 200) }); break;
      case 'bye': this.dropPeer(m.from, 'bye'); break;
      default: break;
    }
  }

  // Estado inteiro a uma janela, no limite do turno que o anfitrião acabou de executar.
  sendState(to) {
    this.stats.resyncs++;
    this.send({ t: 'resync', n: this.nextTurn, state: serialize(this.g), slots: this.slots.map((s) => ({ ...s })) }, to);
  }

  // Quem volta durante a partida: se o nome dele tem uma vaga que foi para a IA, ela volta para ele no próximo turno.
  rejoin(id, p) {
    const s = this.slots.find((x) => x.kind === 'ai' && x.name && x.name === p.name) || null;
    if (!s) { this.send({ t: 'lobby', slots: this.slots.map((x) => ({ ...x })), setup: this.setup, started: true }, id); return; }
    s.kind = 'human'; s.peer = id;
    p.pid = s.pid; p.left = false; p.ack = this.nextTurn;
    const list = this.sched.get(this.nextTurn) || [];
    list.push([s.pid, { type: 'mpControl', player: s.pid, controller: 'human' }]);
    this.sched.set(this.nextTurn, list);
    this.stats.rejoins++;
    // O estado que ela recebe é o do fim do turno anterior; o turno com a volta chega em seguida, como a todos.
    this.send({ t: 'start', setup: this.setup, slots: this.slots.map((x) => ({ ...x })), state: serialize(this.g), turn: this.nextTurn, rejoin: true }, id);
    this.emit('back', { name: p.name, pid: s.pid });
  }

  guestReceive(m, t) {
    // Só o anfitrião fala com a janela. Num meio que entrega a todos (BroadcastChannel, retransmissor), a mensagem de outra
    // janela não diz nada do anfitrião, nem o sinal de vida nem a saída (rodada 34: antes, a saída de outro convidado
    // acendia por um instante o aviso de anfitrião perdido, e um anfitrião travado passava despercebido enquanto outro
    // convidado mandasse sinal). O anfitrião se conhece pela primeira resposta dele.
    if (!this.hostId) {
      if (m.t !== 'named' && m.t !== 'lobby' && m.t !== 'start') return;
      this.hostId = m.from;
    } else if (m.from !== this.hostId) return;
    this.hostSeen = t;
    this.hostLost = false;
    switch (m.t) {
      case 'named': this.name = m.name; break;
      case 'lobby': if (!this.started) { this.slots = m.slots.map((s) => ({ ...s })); this.setup = m.setup; this.hostName = m.host; this.resume = !!m.resume; this.emit(m.started ? 'excluded' : 'lobby'); } break;
      case 'start': if (!this.started || m.state) { this.turns.clear(); this.begin(m); } break;
      case 'turn': if (this.started && m.n >= this.nextTurn) this.turns.set(m.n, m.cmds || []); break;
      case 'resync': {
        if (!this.started) break;
        this.stats.resyncs++;
        const g = deserialize(this.data, m.state);   // o estado do anfitrião já traz os controladores: nada a reaplicar
        this.slots = m.slots.map((s) => ({ ...s }));
        g.net = this;
        this.g = g;
        this.nextTurn = m.n;
        for (const k of [...this.turns.keys()]) if (k < m.n) this.turns.delete(k);
        this.emit('resynced', { g });
        break;
      }
      case 'pause': this.paused = !!m.paused; this.emit('pause', { paused: this.paused }); break;
      case 'speed': this.speed = m.speed; this.emit('speed', { speed: m.speed }); break;
      case 'chat': this.emit('chat', { name: m.name, text: m.text }); break;
      case 'bye': this.hostLost = true; this.emit('hostLost'); break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ anfitrião: ritmo, pausa e salvamento

  setPaused(v) { if (!this.isHost) return; this.paused = !!v; this.send({ t: 'pause', paused: this.paused }); this.emit('pause', { paused: this.paused }); }
  setSpeed(v) { if (!this.isHost) return; this.speed = v; this.send({ t: 'speed', speed: v }); this.emit('speed', { speed: v }); }
  chat(text) { const s = String(text || '').slice(0, 200); if (!s) return; if (this.isHost) { this.send({ t: 'chat', name: this.name, text: s }); this.emit('chat', { name: this.name, text: s }); } else this.send({ t: 'chat', text: s }); }

  // O que o anfitrião guarda para retomar: o estado no limite de um turno, as vagas com os nomes e a configuração.
  saveObject() {
    if (!this.isHost || !this.g) return null;
    return { v: 1, data: serialize(this.g), slots: this.slots.map(({ pid, faction, kind, name }) => ({ pid, faction, kind, name })), setup: this.setup, turn: this.nextTurn, savedAt: new Date().toISOString() };
  }

  close() {
    if (this.closed) return;
    this.send({ t: 'bye' });
    this.closed = true;
    try { this.transport.close(); } catch { /* já fechado */ }
    if (this.g && this.g.net === this) delete this.g.net;
  }
}
