// Rodada 53: o carregamento das artes. A folha que falha é pedida de novo; a tela de carregamento espera enquanto as
// folhas chegam; das eras 6 a 10 vem só o que a partida pode mostrar, e a folha que ficar de fora é pedida quando o
// desenho a procura.
import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { createGame } from '../src/core/state.js';
import { retryArt, sheetGone } from '../src/render/art-retry.js';
import { demandSheets } from '../src/render/art-demand.js';
import { waitForArt } from '../src/render/scene-preload.js';
import { eraArtIds } from '../src/render/era-art.js';

const missing = () => new URL('../art/__nao-existe__.png', import.meta.url).href;
const small = new URL('../art/fundeiro/umma-gear.png', import.meta.url).href;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const military = /^(battleTank|atgm|samBattery|missileLauncher|jetFighter|attackHelicopter|transportHelicopter|frigate|submarine|rifleman|machineGun|cannon|truck|armoredCar|tank|gasMortar|fighter|bomber|airship|mediumTank|bazooka|aaGun|rocketLauncher|monoplane|heavyBomber|transportPlane|carrier)\b/;

describe('Carregamento das artes (rodada 53)', () => {
  // Nos dois primeiros, o servidor é dado como tendo a folha (gone devolve false), para a falha contar como do caminho.
  it('a folha que falha é pedida de novo, com ?tentativa=n, e só desiste depois da última tentativa', async () => {
    const img = new Image(); let gaveUp = 0, why;
    const done = new Promise((r) => { img.onerror = retryArt(img, (m) => { gaveUp++; why = m; r(); }, [5, 5], undefined, () => false); });
    img.src = missing();
    await done; await pause(30);
    assert.equal(gaveUp, 1);
    assert.equal(why, false);   // desistiu pelo caminho: o carregador pode pedir a folha outra vez mais tarde
    assert.ok(img.src.endsWith('?tentativa=2'), img.src);
  });

  it('a mesma imagem e os mesmos tratadores recebem a folha quando a nova tentativa dá certo', async () => {
    const img = new Image();
    const loaded = new Promise((ok, fail) => { img.onload = () => ok(img.naturalWidth); img.onerror = retryArt(img, () => fail(new Error('desistiu')), [5], () => small, () => false); });
    img.src = missing();
    assert.ok((await loaded) > 0);
    assert.equal(img.src, small);
  });

  it('a folha que o servidor não tem desiste na hora, sem nova tentativa (a página de teste vai sem as folhas pintadas)', async () => {
    assert.equal(await sheetGone(missing()), true);
    assert.equal(await sheetGone(small), false);
    assert.equal(await sheetGone(new URL('../index.html', import.meta.url).href), true);   // uma página no lugar da imagem
    const img = new Image(); let gaveUp = 0, why;
    const done = new Promise((r) => { img.onerror = retryArt(img, (m) => { gaveUp++; why = m; r(); }, [5000]); });
    const t0 = performance.now();
    img.src = missing();
    await done;
    assert.equal(gaveUp, 1);
    assert.equal(why, true);    // a folha falta: o carregador guarda a falha e não a pede a cada quadro
    assert.ok(!img.src.includes('tentativa'), img.src);
    assert.ok(performance.now() - t0 < 4000);
  });

  it('a tela de carregamento espera enquanto as folhas chegam, mesmo passando do prazo', async () => {
    let n = 0, finish; const job = new Promise((r) => (finish = r));
    const tick = setInterval(() => n++, 10);
    setTimeout(() => { clearInterval(tick); finish(true); }, 150);
    assert.deepEqual(await waitForArt([job], 40, { progress: () => n }), { ready: true, timedOut: false });
  });

  it('sem nenhuma folha nova pelo prazo, ou no teto, a espera desiste', async () => {
    assert.deepEqual(await waitForArt([new Promise(() => {})], 30, { progress: () => 0 }), { ready: false, timedOut: true });
    let n = 0; const tick = setInterval(() => n++, 5);
    const t0 = performance.now(), st = await waitForArt([new Promise(() => {})], 20, { progress: () => n, cap: 90 });
    clearInterval(tick);
    assert.deepEqual(st, { ready: false, timedOut: true });
    assert.ok(performance.now() - t0 < 400);
  });

  it('a folha que falta é pedida uma vez, quando o desenho a procura, e só se for do carregador', async () => {
    const asked = [], m = demandSheets({ a: 1, b: 2 }, (ids) => asked.push(...ids));
    assert.equal(m.has('a'), false); assert.equal(m.get('a'), undefined); m.get('zzz'); m.has('b'); m.has('b');
    await pause(10);
    assert.deepEqual(asked.sort(), ['a', 'b']);
    m.set('a', { ok: 1 }); assert.equal(m.has('a'), true); assert.deepEqual(m.get('a'), { ok: 1 });
    await pause(10);
    assert.equal(asked.length, 2);
  });

  it('o capítulo 8 só pede o campus: nenhuma folha militar das eras 6 a 10', async () => {
    const g = createGame(await data(), 'ch_fundicao', { seed: 3 }), ids = eraArtIds(g, ['industrial']);
    assert.equal(ids.era, 10);
    assert.deepEqual(ids.coldwar, ['settlement-space', 'settlement-space-services']);
    assert.deepEqual(ids.war, []); assert.deepEqual(ids.aviation, []);
    assert.ok(!ids.modern.some((id) => military.test(id)), ids.modern.join());
  });

  it('o capítulo 7 pede a base de lançamento, o foguete e o campus, sem as folhas militares', async () => {
    const g = createGame(await data(), 'sp_sputnik', { seed: 3 }), ids = eraArtIds(g, ['industrial']);
    for (const id of ['launchSite', 'industrial-ground', 'rocket', 'satellite', 'settlement-space']) assert.ok(ids.coldwar.includes(id), id);
    assert.ok(![...ids.coldwar, ...ids.modern].some((id) => military.test(id)), ids.coldwar.join());
    assert.deepEqual(ids.war, []);
    assert.deepEqual(ids.aviation, ['radar']);   // a estação de rastreio do capítulo 7 (data/buildings.json, radar.ch7)
  });

  it('a partida livre na era 10 pede as unidades das eras 6 a 10, com as peças que cada desenho usa', async () => {
    const g = createGame(await data(), 'free_procedural', { seed: 3, era: 10 }), ids = eraArtIds(g, ['industrial']);
    for (const id of ['battleTank', 'battleTank-parts', 'tread-painted', 'atgm-transition', 'samBattery-damage-parts', 'attackHelicopter', 'rotor-painted', 'submarine-submerged', 'uraniumMine', 'settlement-workshop']) assert.ok(ids.coldwar.includes(id), id);
    assert.ok(!ids.coldwar.includes('settlement-space'));
    for (const id of ['tank', 'tank-drive', 'trench-kit']) assert.ok(ids.war.includes(id), id);
    for (const id of ['mediumTank', 'mediumTank-parts', 'radar']) assert.ok(ids.aviation.includes(id), id);
    for (const id of ['rifleman', 'rifleman-walk', 'cannon-crew', 'embassy-industrial']) assert.ok(ids.modern.includes(id), id);
  });

  it('antes da era 8 nada das eras 8 a 10; no capítulo 1, só a embaixada', async () => {
    const d = await data();
    const e7 = eraArtIds(createGame(d, 'free_procedural', { seed: 3, era: 7 }), ['industrial']);
    assert.deepEqual([e7.war, e7.aviation, e7.coldwar], [[], [], []]);
    assert.ok(e7.modern.includes('machineGun') && e7.modern.includes('truck'));
    const c1 = eraArtIds(createGame(d, 'lagash_umma', { seed: 3 }), ['lagash', 'umma']);
    assert.deepEqual([c1.war, c1.aviation, c1.coldwar], [[], [], []]);
    assert.ok(c1.modern.every((id) => id.startsWith('embassy')), c1.modern.join());
  });
});
