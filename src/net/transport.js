// Meios de conversa entre as janelas de uma partida multijogador (rodada 32; src/net/lockstep.js). Todos entregam as
// mensagens de um mesmo remetente na ordem em que saíram e a todos os outros da sala; quem recebe ignora o que não é
// para ele (campo to). Nenhum deles mexe no jogo.
//   LocalTransport: janelas do mesmo computador e da mesma origem (BroadcastChannel).
//   WsTransport: computadores da rede local, pelo retransmissor que o Civilizacoes.exe abre (tools/launcher/Launcher.cs).
//   MemoryHub: testes, com atraso por ligação e relógio controlado.

const CHANNEL = 'civ-mp:';

export class LocalTransport {
  constructor(room) {
    this.kind = 'local';
    this.ch = new BroadcastChannel(CHANNEL + room);
    this.onmessage = null;
    this.ch.onmessage = (e) => { if (this.onmessage) this.onmessage(e.data); };
  }
  send(msg) { this.ch.postMessage(msg); }
  close() { this.ch.close(); }
}

// Salas abertas neste computador: o anfitrião responde a quem procura (canal comum a todas as salas).
export class LocalBeacon {
  constructor(info) {
    this.info = info;   // () => { room, host, scenarioId, open, started }
    this.ch = new BroadcastChannel(CHANNEL + 'achar');
    this.ch.onmessage = (e) => { if (e.data && e.data.t === 'find') this.ch.postMessage({ t: 'room', ...this.info() }); };
  }
  close() { this.ch.close(); }
}

export function findLocalRooms(ms = 400) {
  return new Promise((resolve) => {
    const ch = new BroadcastChannel(CHANNEL + 'achar'), found = new Map();
    ch.onmessage = (e) => { if (e.data && e.data.t === 'room' && e.data.room) found.set(e.data.room, e.data); };
    ch.postMessage({ t: 'find' });
    setTimeout(() => { ch.close(); resolve([...found.values()]); }, ms);
  });
}

// Rede local: o retransmissor do lançador repassa cada mensagem de texto aos outros da mesma sala (ws://ip:porta/sala/CÓDIGO).
// As mensagens que chegam antes da conexão abrir esperam numa fila.
export class WsTransport {
  constructor(address, room) {
    this.kind = 'ws';
    this.onmessage = null;
    this.onclose = null;
    this.queue = [];
    this.ws = new WebSocket('ws://' + address.replace(/^ws:\/\//, '').replace(/\/+$/, '') + '/sala/' + encodeURIComponent(room));
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = () => { for (const m of this.queue) this.ws.send(m); this.queue = []; resolve(); };
      this.ws.onerror = () => reject(new Error('sem conexão'));
    });
    this.ws.onmessage = (e) => { if (!this.onmessage) return; try { this.onmessage(JSON.parse(e.data)); } catch { /* mensagem estranha: ignorada */ } };
    this.ws.onclose = () => { if (this.onclose) this.onclose(); };
  }
  send(msg) {
    const s = JSON.stringify(msg);
    if (this.ws.readyState === 1) this.ws.send(s);
    else if (this.ws.readyState === 0) this.queue.push(s);
  }
  close() { try { this.ws.close(); } catch { /* já fechada */ } }
}

// Endereço do retransmissor do lançador (só no Civilizacoes.exe): abre a sala para a rede local e diz os endereços.
export async function openLanRelay() {
  const r = await fetch('/mp/rede', { cache: 'no-store' });
  if (!r.ok) throw new Error('sem retransmissor');
  return r.json();   // { porta, enderecos: [ip, ...] }
}

// Testes: cada ligação entrega com o atraso dado (mais um sorteio de até jitter ms, fixo pela semente), em ordem por
// remetente; advance(ms) faz o tempo andar e entrega o que venceu.
export class MemoryHub {
  constructor(seed = 1) {
    this.t = 0;
    this.links = [];
    this.queue = [];
    this.seq = 0;
    this.rng = seed >>> 0 || 1;
  }
  rand() { this.rng = (Math.imul(this.rng, 1664525) + 1013904223) >>> 0; return this.rng / 4294967296; }
  connect({ latency = 20, jitter = 0 } = {}) {
    const hub = this, link = { latency, jitter, last: 0, open: true, onmessage: null };
    link.send = (msg) => {
      if (!link.open) return;
      const data = JSON.parse(JSON.stringify(msg));
      for (const other of hub.links) {
        if (other === link || !other.open) continue;
        const at = Math.max(hub.t + link.latency + other.latency + Math.floor(hub.rand() * (link.jitter + other.jitter + 1)), other.lastIn || 0);
        other.lastIn = at;   // mesma ordem de saída
        hub.queue.push({ at, seq: hub.seq++, to: other, data });
      }
    };
    link.close = () => { link.open = false; };
    Object.defineProperty(link, 'kind', { value: 'memory' });
    this.links.push(link);
    return link;
  }
  now() { return this.t; }
  advance(ms) {
    const end = this.t + ms;
    for (;;) {
      this.queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const next = this.queue[0];
      if (!next || next.at > end) break;
      this.queue.shift();
      this.t = Math.max(this.t, next.at);
      if (next.to.open && next.to.onmessage) next.to.onmessage(next.data);
    }
    this.t = end;
  }
}
