// Multijogador em passo travado (rodada 32; src/net/lockstep.js e src/net/transport.js). As janelas rodam no mesmo
// contexto, ligadas por um transporte em memória com atraso por ligação e relógio controlado (MemoryHub).
import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { Session, INPUT_DELAY, HASH_EVERY, LAG_STOP, DROP_MS, TURN_TICKS, PING_MS, newRoomCode } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import { packCode, unpackCode, chunkReceiver, sendChunked, RtcHostTransport, RtcGuestTransport } from '../src/net/rtc.js';
import { enqueue } from '../src/core/sim.js';
import { stateHash } from '../src/core/save.js';
import '../src/ai/ai.js';   // registra a IA nas vagas que ficam com ela

const FRAME = 16;

// Uma sala com o anfitrião e as janelas dadas ({ name, latency, jitter, pick }); devolve as sessões já em jogo.
function room(d, hub, setup, guests, hostLatency = 5) {
  const now = () => hub.now();
  const host = new Session({ transport: hub.connect({ latency: hostLatency }), data: d, room: 'TESTE', name: 'Ana', host: true, setup, now });
  const gs = guests.map((o) => new Session({ transport: hub.connect({ latency: o.latency, jitter: o.jitter || 0 }), data: d, room: 'TESTE', name: o.name, now }));
  for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of [host, ...gs]) s.update(FRAME); }
  gs.forEach((s, i) => s.pick(guests[i].pick));
  for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of [host, ...gs]) s.update(FRAME); }
  return { host, gs };
}

// Um robô por janela dá ordens aos próprios trabalhadores pelo caminho da interface (sim.enqueue, desviado para a rede).
function bot(s, k) {
  const g = s.g;
  if (!g || g.s.winner) return;
  const mine = [...g.s.entities.values()].filter((e) => e.owner === s.pid);
  const workers = mine.filter((e) => e.kind === 'unit' && e.type === 'worker');
  if (!workers.length) return;
  const w = workers[k % workers.length];
  if (k % 3 === 0) {
    let best = null, bd = Infinity;
    for (const e of g.s.entities.values()) if (e.kind === 'node' && e.type !== 'fish') { const dd = Math.hypot(e.x - w.x, e.y - w.y); if (dd < bd) { bd = dd; best = e; } }
    if (best) enqueue(g, { type: 'gather', player: s.pid, unitIds: [w.id], targetId: best.id });
  } else if (k % 3 === 1) {
    const tc = mine.find((e) => e.kind === 'building' && e.type === 'center');
    if (tc) enqueue(g, { type: 'train', player: s.pid, buildingId: tc.id, unitType: 'worker' });
  } else enqueue(g, { type: 'move', player: s.pid, unitIds: [w.id], x: w.x + 2, y: w.y + 1 });
}

// Roda frames até o anfitrião chegar ao turno dado; os robôs agem a cada `every` frames.
function run(hub, all, untilTurn, every = 40, hooks = {}) {
  let k = 0;
  while (all[0].nextTurn < untilTurn && !all[0].g.s.winner && k < 200000) {
    hub.advance(FRAME);
    for (const s of all) s.update(FRAME);
    if (k % every === 0) for (const s of all) if (s.started && !s.closed) bot(s, k / every);
    if (hooks.frame) hooks.frame(k);
    k++;
  }
}

// Deixa as janelas alcançarem o anfitrião, que fica parado.
function drain(hub, all) {
  all[0].setPaused(true);
  for (let i = 0; i < 400; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
}

describe('Multijogador em passo travado (rodada 32)', () => {
  it('o comando de quem joga vai à sessão; o da IA, dentro do passo, entra direto', async () => {
    const d = await data();
    const hub = new MemoryHub(3);
    const { host } = room(d, hub, { scenarioId: 'free_procedural', opts: { seed: 2 }, level: 'normal' }, []);
    host.start();
    const g = host.g;
    assert.ok(g && g.net === host && host.pid === 1);
    const before = (g.pending || []).length;
    enqueue(g, { type: 'stop', player: 1, unitIds: [] });
    assert.equal((g.pending || []).length, before, 'fora do passo, não vai à fila do jogo');
    assert.equal(host.sched.get(host.nextTurn + INPUT_DELAY).length, 1, 'vai ao turno de daqui a INPUT_DELAY');
    assert.equal(g.s.players[2].controller, 'ai', 'a vaga sem ninguém ficou com a IA');
  });

  it('três janelas com atrasos diferentes chegam ao mesmo estado, sem divergência', async () => {
    const d = await data();
    const hub = new MemoryHub(5);
    const { host, gs } = room(d, hub, { scenarioId: 'free_four', opts: { seed: 5, size: 128, teams: 'ffa' }, level: 'normal' },
      [{ name: 'Bia', latency: 40, jitter: 30, pick: 2 }, { name: 'Caio', latency: 90, jitter: 60, pick: 3 }]);
    assert.ok(host.start(), 'começa');
    const all = [host, ...gs];
    for (let i = 0; i < 40; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    assert.deepEqual(all.map((s) => s.pid), [1, 2, 3]);
    assert.equal(host.g.s.players[4].controller, 'ai');
    host.setSpeed(4);
    run(hub, all, 600);
    drain(hub, all);
    assert.equal(host.stats.desyncs, 0, 'nenhuma divergência');
    assert.ok(host.stats.turns >= 600);
    for (const s of gs) assert.equal(s.nextTurn, host.nextTurn, `${s.name} alcançou o anfitrião`);
    const h = stateHash(host.g);
    for (const s of gs) assert.equal(stateHash(s.g), h, `${s.name} tem o mesmo estado`);
    const issued = host.g.s.entities.size;
    assert.ok(issued > 0);
  });

  it('a janela que diverge recebe o estado do anfitrião e volta a bater', async () => {
    const d = await data();
    const hub = new MemoryHub(9);
    const { host, gs } = room(d, hub, { scenarioId: 'free_procedural', opts: { seed: 4 }, level: 'normal' }, [{ name: 'Bia', latency: 30, pick: 2 }]);
    host.start();
    const all = [host, ...gs];
    host.setSpeed(4);
    run(hub, all, 60);
    gs[0].g.s.players[2].resources.food += 37;   // a divergência
    run(hub, all, 60 + HASH_EVERY * 3);
    drain(hub, all);
    assert.ok(host.stats.desyncs >= 1, 'o anfitrião viu a divergência');
    assert.ok(gs[0].stats.resyncs >= 1, 'a janela recebeu o estado');
    assert.equal(stateHash(gs[0].g), stateHash(host.g));
  });

  it('o anfitrião espera quem ficou para trás', async () => {
    const d = await data();
    const hub = new MemoryHub(2);
    const { host, gs } = room(d, hub, { scenarioId: 'free_procedural', opts: { seed: 6 }, level: 'normal' }, [{ name: 'Bia', latency: 20, pick: 2 }]);
    host.start();
    const all = [host, ...gs];
    host.setSpeed(4);
    run(hub, all, 40);
    const lagging = gs[0];
    lagging.update = () => {};   // a janela trava: não executa nem responde
    for (let i = 0; i < 300; i++) { hub.advance(FRAME); host.update(FRAME); }
    assert.ok(host.nextTurn - lagging.nextTurn <= LAG_STOP + 1, `o anfitrião não dispara: ${host.nextTurn} contra ${lagging.nextTurn}`);
    assert.deepEqual(host.waiting, ['Bia']);
  });

  it('quem some passa para a IA no mesmo tick em todas as janelas, e volta à vaga ao entrar de novo', async () => {
    const d = await data();
    const hub = new MemoryHub(11);
    const { host, gs } = room(d, hub, { scenarioId: 'free_four', opts: { seed: 3, size: 128, teams: 'duo' }, level: 'normal' },
      [{ name: 'Bia', latency: 25, pick: 2 }, { name: 'Caio', latency: 35, pick: 3 }]);
    host.start();
    let all = [host, ...gs];
    host.setSpeed(2);
    run(hub, all, 50);
    const caio = gs[1];
    caio.transport.close();
    caio.update = () => {};
    const steps = Math.ceil((DROP_MS + 3000) / FRAME);
    for (let i = 0; i < steps; i++) { hub.advance(FRAME); host.update(FRAME); gs[0].update(FRAME); }
    assert.equal(host.stats.drops, 1);
    assert.equal(host.g.s.players[3].controller, 'ai', 'a vaga de Caio foi para a IA');
    drain(hub, [host, gs[0]]);
    assert.equal(gs[0].g.s.players[3].controller, 'ai', 'também na janela de Bia');
    assert.equal(stateHash(gs[0].g), stateHash(host.g));
    host.setPaused(false);
    // Caio volta, com o mesmo nome, numa janela nova
    const caio2 = new Session({ transport: hub.connect({ latency: 35 }), data: d, room: 'TESTE', name: 'Caio', now: () => hub.now() });
    all = [host, gs[0], caio2];
    run(hub, all, host.nextTurn + 40);
    drain(hub, all);
    assert.equal(caio2.pid, 3, 'voltou à vaga 3');
    assert.equal(host.g.s.players[3].controller, 'human');
    assert.equal(caio2.g.s.players[3].controller, 'human');
    assert.equal(host.stats.rejoins, 1);
    assert.equal(stateHash(caio2.g), stateHash(host.g));
    assert.equal(stateHash(gs[0].g), stateHash(host.g));
  });

  it('o anfitrião salva e retoma: cada um volta à vaga pelo nome, a vaga sem ninguém vai para a IA', async () => {
    const d = await data();
    const hub = new MemoryHub(13);
    const { host, gs } = room(d, hub, { scenarioId: 'free_procedural', opts: { seed: 8, size: 96, relief: 'hills' }, level: 'normal' }, [{ name: 'Bia', latency: 30, pick: 2 }]);
    host.start();
    host.setSpeed(4);
    run(hub, [host, ...gs], 120);
    drain(hub, [host, ...gs]);
    const saved = JSON.parse(JSON.stringify(host.saveObject()));
    const tick = host.g.s.tick;
    host.close(); gs[0].close();
    assert.deepEqual(saved.slots.map((s) => [s.pid, s.kind, s.name]), [[1, 'human', 'Ana'], [2, 'human', 'Bia']]);
    // Retomada: o anfitrião carrega; Bia entra e escolhe a vaga reservada com o nome dela
    const hub2 = new MemoryHub(14), now = () => hub2.now();
    const h2 = new Session({ transport: hub2.connect({ latency: 5 }), data: d, room: 'TESTE', name: 'Ana', host: true, saved, now });
    assert.equal(h2.slots[0].kind, 'human');
    assert.equal(h2.slots[1].kind, 'reserved');
    const bia = new Session({ transport: hub2.connect({ latency: 30 }), data: d, room: 'TESTE', name: 'Bia', now });
    for (let i = 0; i < 20; i++) { hub2.advance(FRAME); h2.update(FRAME); bia.update(FRAME); }
    bia.pick(2);
    for (let i = 0; i < 20; i++) { hub2.advance(FRAME); h2.update(FRAME); bia.update(FRAME); }
    assert.ok(h2.start());
    assert.equal(h2.g.s.tick, tick, 'continua do tick salvo');
    for (let i = 0; i < 20; i++) { hub2.advance(FRAME); h2.update(FRAME); bia.update(FRAME); }
    assert.equal(bia.pid, 2);
    h2.setSpeed(4);
    run(hub2, [h2, bia], h2.nextTurn + 100);
    drain(hub2, [h2, bia]);
    assert.equal(h2.stats.desyncs, 0);
    assert.equal(stateHash(bia.g), stateHash(h2.g));
    assert.equal(h2.g.s.map.hill ? 1 : 0, 1, 'o relevo veio no estado salvo');
  });

  it('nomes repetidos na sala ganham número, porque a volta à vaga é pelo nome', async () => {
    const d = await data();
    const hub = new MemoryHub(19);
    const { host, gs } = room(d, hub, { scenarioId: 'free_four', opts: { seed: 2, size: 128 }, level: 'normal' },
      [{ name: 'Bia', latency: 20, pick: 2 }, { name: 'Bia', latency: 20, pick: 3 }, { name: 'Ana', latency: 20, pick: 4 }]);
    assert.deepEqual(gs.map((s) => s.name), ['Bia', 'Bia 2', 'Ana 2']);
    assert.deepEqual(host.slots.map((s) => s.name), ['Ana', 'Bia', 'Bia 2', 'Ana 2']);
  });

  it('a janela não manda comando em nome de outro jogador nem troca vagas', async () => {
    const d = await data();
    const hub = new MemoryHub(17);
    const { host, gs } = room(d, hub, { scenarioId: 'free_procedural', opts: { seed: 5 }, level: 'normal' }, [{ name: 'Bia', latency: 20, pick: 2 }]);
    host.start();
    for (let i = 0; i < 10; i++) { hub.advance(FRAME); host.update(FRAME); gs[0].update(FRAME); }
    gs[0].send({ t: 'cmd', cmds: [{ type: 'mpControl', player: 1, controller: 'ai' }, { type: 'stop', player: 1, unitIds: [] }] });
    hub.advance(100);
    const queued = [...host.sched.values()].flat();
    assert.ok(!queued.some(([, c]) => c.type === 'mpControl'), 'troca de vaga descartada');
    assert.ok(queued.every(([pid, c]) => pid === 2 && c.player === 2), 'o comando vale para a vaga de quem mandou');
    assert.equal(TURN_TICKS, 2);
  });
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('Multijogador pela internet (rodada 34)', () => {
  it('o convidado só ouve o anfitrião: a saída e o sinal de outro convidado não contam', async () => {
    const d = await data();
    const hub = new MemoryHub(23);
    const { host, gs } = room(d, hub, { scenarioId: 'free_four', opts: { seed: 9, size: 128, teams: 'ffa' }, level: 'normal' },
      [{ name: 'Bia', latency: 20, pick: 2 }, { name: 'Caio', latency: 20, pick: 3 }, { name: 'Duda', latency: 20, pick: 4 }]);
    const [bia, caio, duda] = gs;
    let lost = 0;
    bia.on((ev) => { if (ev.type === 'hostLost') lost++; });
    host.start();
    for (let i = 0; i < 60; i++) { hub.advance(FRAME); for (const s of [host, ...gs]) s.update(FRAME); }
    caio.close();   // manda bye a todos, pelo meio que entrega a todos
    for (let i = 0; i < 60; i++) { hub.advance(FRAME); for (const s of [host, bia, duda]) s.update(FRAME); }
    assert.equal(lost, 0, 'a saída de outro convidado não é a do anfitrião');
    host.transport.close();   // o anfitrião trava: some sem bye; Duda segue mandando sinal de vida
    const frames = Math.ceil((DROP_MS + 2 * PING_MS) / FRAME);
    for (let i = 0; i < frames; i++) { hub.advance(FRAME); bia.update(FRAME); duda.update(FRAME); }
    assert.equal(lost, 1, 'o anfitrião calado é notado, mesmo com outro convidado mandando sinal');
  });

  it('o código da sala do modo direto tem oito letras, sem vogal', () => {
    const c = newRoomCode(8);
    assert.equal(c.length, 8);
    assert.ok(/^[BCDFGHJKLMNPQRSTVWXZ]{8}$/.test(c), c);
    assert.equal(newRoomCode().length, 4);
  });

  it('códigos de convite: ida e volta com espaços e quebras no meio; lixo é recusado', async () => {
    const sdp = 'v=0\r\n' + 'a=candidate:1 1 udp 2113937151 abc.local 50000 typ host\r\n'.repeat(6);
    const code = await packCode({ v: 1, k: 'o', id: 'abc123', room: 'BCDF', host: 'Ana', sdp });
    assert.ok(code.startsWith('CLS1.'), code.slice(0, 8));
    const back = await unpackCode(code.slice(0, 30) + '\n   ' + code.slice(30, 60) + ' ' + code.slice(60));
    assert.equal(back.sdp, sdp);
    assert.equal(back.room, 'BCDF');
    for (const bad of ['', 'lixo', 'CLS1.1AAAA', 'CLS1.' + code.slice(6, 40)]) {
      let threw = false;
      try { await unpackCode(bad); } catch { threw = true; }
      assert.ok(threw, 'recusa: ' + bad.slice(0, 12));
    }
  });

  it('mensagem grande chega inteira em pedaços, fora de ordem e com pedaço repetido', () => {
    const sent = [], dc = { readyState: 'open', send: (s) => sent.push(s) };
    const text = JSON.stringify({ t: 'resync', state: 'z'.repeat(250000) });
    sendChunked(dc, text);
    sendChunked(dc, '{"t":"turn","n":7}');
    assert.equal(sent.length, 6, '5 pedaços e a pequena inteira');
    const got = [], feed = chunkReceiver((s) => got.push(s));
    for (const i of [5, 4, 0, 2, 2, 1, 3]) feed(sent[i]);
    assert.equal(got.length, 2);
    assert.equal(got[0], '{"t":"turn","n":7}', 'a pequena passa direto');
    assert.equal(got[1], text, 'a grande, inteira, uma vez só, quando chega o último pedaço');
  });

  it('duas janelas ligadas por WebRTC, sem servidor de rota, jogam os mesmos turnos', async () => {
    const d = await data();
    const hostT = new RtcHostTransport({ iceServers: [], room: 'RTCX', host: 'Ana' });
    const setup = { scenarioId: 'free_procedural', opts: { seed: 31 }, level: 'normal' };
    const host = new Session({ transport: hostT, data: d, room: 'RTCX', name: 'Ana', host: true, setup });
    const inv = await hostT.invite();
    const guestT = new RtcGuestTransport({ iceServers: [] });
    const reply = await guestT.answer(inv.code);
    assert.equal(guestT.info.room, 'RTCX', 'o convite leva a sala');
    await hostT.accept(reply);
    let opened = false;
    await Promise.race([guestT.ready.then(() => { opened = true; }), sleep(10000)]);
    assert.ok(opened, 'o canal abriu');
    const guest = new Session({ transport: guestT, data: d, room: guestT.info.room, name: 'Bia' });
    const tick = async (ms, n) => { for (let i = 0; i < n; i++) { host.update(ms); guest.update(ms); await sleep(10); } };
    await tick(100, 30);
    assert.equal(guest.name, 'Bia');
    guest.pick(2);
    await tick(100, 30);
    assert.ok(host.slots[1].kind === 'human' && host.slots[1].name === 'Bia', 'a vaga 2 é de Bia');
    assert.ok(host.start(), 'começa');
    await tick(50, 10);
    assert.ok(guest.started && guest.pid === 2, 'a janela começou na vaga 2');
    await tick(400, 60);
    host.setPaused(true);
    for (let i = 0; i < 100 && guest.nextTurn < host.nextTurn; i++) await tick(100, 1);
    assert.ok(host.nextTurn > 50, 'turnos: ' + host.nextTurn);
    assert.equal(guest.nextTurn, host.nextTurn, 'a janela alcançou o anfitrião');
    assert.equal(stateHash(guest.g), stateHash(host.g), 'mesmo estado');
    assert.equal(host.stats.desyncs, 0);
    host.close(); guest.close();
  });
});
