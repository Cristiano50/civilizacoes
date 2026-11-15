// Internet por convite (rodada 34; Parte 3 do multijogador, docs/MULTIJOGADOR.md): conversa direta entre os
// computadores por WebRTC, sem servidor de sala. Para cada convidado, o anfitrião gera um convite; o convidado cola o
// convite no jogo dele e devolve uma resposta; o anfitrião cola a resposta e o canal abre. Os códigos levam a descrição
// da conexão (SDP) com os candidatos de rede já reunidos, comprimida.
//
// Um servidor público de rota (STUN, STUN_SERVERS) diz a cada computador o próprio endereço visto de fora da casa: ele
// fica sabendo o endereço de quem pergunta, e nada da partida passa por ele. Os dados vão cifrados (DTLS) direto de um
// computador ao outro. Quando as duas redes não deixam a ligação direta (algumas redes de celular e de empresa), não há
// servidor de repasse: a reserva é o modo direto, pelo retransmissor do Civilizacoes.exe com uma porta aberta no
// roteador do anfitrião (src/net/transport.js, WsTransport).
//
// Topologia em estrela: cada convidado fala só com o anfitrião, que é quem manda os turnos (src/net/lockstep.js); a
// sessão não precisa que um convidado ouça o outro. Mensagens grandes (o estado inteiro, na volta de quem caiu e na
// ressincronia) vão em pedaços de até 60 mil caracteres: o canal de dados do navegador não garante mais de 256 KiB.

export const STUN_SERVERS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
export const CODE_PREFIX = 'CLS1.';
const CHUNK = 60000;
const GATHER_MS = 4000;

// --------------------------------------------------------------------------- códigos

const b64url = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (s) => { const t = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); const out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out; };

async function deflate(text) {
  const data = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'undefined') return { z: 0, bytes: data };
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return { z: 1, bytes: new Uint8Array(await new Response(stream).arrayBuffer()) };
}
async function inflate(bytes, z) {
  if (!z) return new TextDecoder().decode(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new TextDecoder().decode(await new Response(stream).arrayBuffer());
}

// Código de convite (k 'o', a oferta do anfitrião, com a sala e o nome dele) ou de resposta (k 'a', a do convidado).
// Espaços e quebras de linha que o aplicativo de mensagens puser no meio são ignorados ao ler.
export async function packCode(payload) {
  const { z, bytes } = await deflate(JSON.stringify(payload));
  return CODE_PREFIX + z + b64url(bytes);
}
export async function unpackCode(code) {
  const s = String(code || '').replace(/\s+/g, '');
  if (!s.startsWith(CODE_PREFIX) || s.length < CODE_PREFIX.length + 8) throw new Error('código inválido');
  let obj = null;
  try { obj = JSON.parse(await inflate(unb64url(s.slice(CODE_PREFIX.length + 1)), Number(s[CODE_PREFIX.length]))); } catch { obj = null; }
  if (!obj || obj.v !== 1 || (obj.k !== 'o' && obj.k !== 'a') || typeof obj.sdp !== 'string' || typeof obj.id !== 'string') throw new Error('código inválido');
  return obj;
}

// Endereços públicos que o servidor de rota devolveu (candidatos srflx da descrição).
export function publicAddresses(sdp) {
  const out = new Set();
  for (const line of String(sdp).split(/\r?\n/)) {
    const m = /^a=candidate:\S+ \d+ \S+ \d+ (\S+) \d+ typ srflx/.exec(line);
    if (m) out.add(m[1]);
  }
  return [...out];
}

function waitGathering(pc, ms = GATHER_MS) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => { if (pc.iceGatheringState === 'complete') done(); };
    const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', check); resolve(); };
    const t = setTimeout(done, ms);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

const peerConnection = (iceServers) => new RTCPeerConnection({ iceServers: iceServers.length ? [{ urls: iceServers }] : [] });

// O endereço desta casa na internet, para o modo direto: pergunta ao servidor de rota por uma conexão de mentira.
export async function queryPublicAddress(iceServers = STUN_SERVERS) {
  const pc = peerConnection(iceServers);
  try {
    pc.createDataChannel('x');
    await pc.setLocalDescription(await pc.createOffer());
    await waitGathering(pc);
    return publicAddresses(pc.localDescription.sdp);
  } finally { pc.close(); }
}

// --------------------------------------------------------------------------- canal com pedaços

let chunkSeq = 0;
function sendText(dc, text) {
  if (!dc || dc.readyState !== 'open') return false;
  if (text.length <= CHUNK) { dc.send(text); return true; }
  const id = (++chunkSeq).toString(36), n = Math.ceil(text.length / CHUNK);
  for (let i = 0; i < n; i++) dc.send('~' + id + '~' + i + '~' + n + '~' + text.slice(i * CHUNK, (i + 1) * CHUNK));
  return true;
}
export function chunkReceiver(onText) {
  const parts = new Map();
  return (data) => {
    if (typeof data !== 'string') return;
    if (data[0] !== '~') { onText(data); return; }
    const m = /^~([0-9a-z]+)~(\d+)~(\d+)~/.exec(data);
    if (!m) return;
    const id = m[1], i = Number(m[2]), n = Number(m[3]);
    if (!(n > 1 && n < 2000 && i < n)) return;
    let p = parts.get(id);
    if (!p) { p = { n, got: 0, list: new Array(n) }; parts.set(id, p); }
    if (p.list[i] === undefined) { p.list[i] = data.slice(m[0].length); p.got++; }
    if (p.got === p.n) { parts.delete(id); onText(p.list.join('')); }
  };
}
export { sendText as sendChunked };
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

// --------------------------------------------------------------------------- anfitrião

// Um convite por convidado: invite() devolve o convite com o código; accept(resposta) completa a ligação. O transporte
// manda a todos os canais abertos, ou só ao do destinatário (campo to), que ele aprende pelo remetente (campo from) das
// mensagens que chegam por cada canal.
export class RtcHostTransport {
  constructor({ iceServers = STUN_SERVERS, room = '', host = '' } = {}) {
    this.kind = 'rtc';
    this.iceServers = iceServers;
    this.room = room;
    this.host = host;
    this.onmessage = null;
    this.onpeer = null;          // (convite, estado) para a interface: 'open', 'failed', 'closed'
    this.invites = new Map();    // id do convite → { id, pc, dc, state, from, code }
    this.byFrom = new Map();     // id da sessão do convidado → convite
    this.closed = false;
  }
  async invite() {
    if (this.closed) throw new Error('sala fechada');
    const id = Math.random().toString(36).slice(2, 8);
    const pc = peerConnection(this.iceServers);
    const dc = pc.createDataChannel('sala', { ordered: true });
    const inv = { id, pc, dc, state: 'waiting', from: null, code: '' };
    this.invites.set(id, inv);
    const feed = chunkReceiver((text) => {
      const msg = parse(text);
      if (!msg) return;
      if (msg.from && inv.from !== msg.from) { inv.from = msg.from; this.byFrom.set(msg.from, inv); }
      if (this.onmessage) this.onmessage(msg);
    });
    const tell = (state) => { inv.state = state; if (this.onpeer) this.onpeer(inv, state); };
    dc.onmessage = (e) => feed(e.data);
    dc.onopen = () => tell('open');
    dc.onclose = () => tell('closed');
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') tell('failed'); };
    await pc.setLocalDescription(await pc.createOffer());
    await waitGathering(pc);
    inv.code = await packCode({ v: 1, k: 'o', id, room: this.room, host: this.host, sdp: pc.localDescription.sdp });
    inv.publicAddresses = publicAddresses(pc.localDescription.sdp);
    return inv;
  }
  // A resposta do convidado: o id dela diz de qual convite é; cada convite vale uma vez.
  async accept(answerCode) {
    const a = await unpackCode(answerCode);
    if (a.k !== 'a') throw new Error('código inválido');
    const inv = this.invites.get(a.id);
    if (!inv) throw new Error('convite desconhecido');
    if (inv.pc.signalingState !== 'have-local-offer') throw new Error('convite já usado');
    await inv.pc.setRemoteDescription({ type: 'answer', sdp: a.sdp });
    return inv;
  }
  send(msg) {
    if (this.closed) return;
    const text = JSON.stringify(msg);
    if (msg.to) { const inv = this.byFrom.get(msg.to); if (inv) sendText(inv.dc, text); return; }
    for (const inv of this.invites.values()) sendText(inv.dc, text);
  }
  close() {
    this.closed = true;
    for (const inv of this.invites.values()) { try { inv.dc.close(); } catch { /* já fechado */ } try { inv.pc.close(); } catch { /* já fechado */ } }
  }
}

// --------------------------------------------------------------------------- convidado

// answer(convite) devolve a resposta; ready resolve quando o canal abre e rejeita se a ligação falhar. O que a sessão
// mandar antes disso espera numa fila.
export class RtcGuestTransport {
  constructor({ iceServers = STUN_SERVERS } = {}) {
    this.kind = 'rtc';
    this.iceServers = iceServers;
    this.onmessage = null;
    this.onclose = null;
    this.queue = [];
    this.dc = null;
    this.pc = null;
    this.info = null;            // { id, room, host } do convite
    this.ready = new Promise((resolve, reject) => { this._ok = resolve; this._fail = reject; });
    this.ready.catch(() => {});
  }
  async answer(inviteCode) {
    const o = await unpackCode(inviteCode);
    if (o.k !== 'o') throw new Error('código inválido');
    this.info = { id: o.id, room: String(o.room || ''), host: String(o.host || '') };
    const pc = this.pc = peerConnection(this.iceServers);
    pc.ondatachannel = (e) => {
      const dc = this.dc = e.channel;
      const feed = chunkReceiver((text) => { const msg = parse(text); if (msg && this.onmessage) this.onmessage(msg); });
      dc.onmessage = (ev) => feed(ev.data);
      dc.onopen = () => { for (const t of this.queue) sendText(dc, t); this.queue = []; this._ok(); };
      dc.onclose = () => { if (this.onclose) this.onclose(); };
      if (dc.readyState === 'open') dc.onopen();
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this._fail(new Error('sem conexão')); };
    await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await waitGathering(pc);
    return packCode({ v: 1, k: 'a', id: o.id, sdp: pc.localDescription.sdp });
  }
  send(msg) {
    const text = JSON.stringify(msg);
    if (this.dc && this.dc.readyState === 'open') sendText(this.dc, text);
    else this.queue.push(text);
  }
  close() {
    try { if (this.dc) this.dc.close(); } catch { /* já fechado */ }
    try { if (this.pc) this.pc.close(); } catch { /* já fechado */ }
  }
}
