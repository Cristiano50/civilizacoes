// Percorre o tutorial pela interface (rodar no console com o jogo aberto no menu principal):
//   const m = await import('/tests/tutorial-ui.js'); await m.runTutorialUi(window.__app)
//   await m.tutorialLayout(window.__app)   // cortes e sobreposições do painel do tutorial
// Age como um jogador: cartão do menu, cliques e botão direito no mapa (eventos de mouse no
// canvas, nos pontos que a seta indica), botões de comando, teclas de atalho e velocidade 3×.
// Com o painel do navegador oculto o requestAnimationFrame para; por isso os quadros são
// chamados aqui, pelo mesmo App.frame() que o navegador chamaria.

import { checkNow } from './ui-check.js';
import { findSpot } from '../src/ai/ai.js';

const tick = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = r; ch.port2.postMessage(0); });

export function driver(app) {
  const a = app;
  const D = {
    async run(ms, until) {
      const end = performance.now() + ms;
      let next = 0;
      a.last = performance.now();
      while (performance.now() < end) {
        if (until && until()) return true;
        const now = performance.now();
        if (now >= next) { a.frame(now); next = now + 16; }
        await tick();
      }
      return !!(until && until());
    },
    client(wx, wy, lift = 0) {
      const r = a.canvas.getBoundingClientRect(), cam = a.renderer.cam;
      const at = () => { const p = cam.toScreen(wx, wy); return { x: r.left + p.x, y: r.top + p.y - lift }; };
      let c = at();
      // Como faria quem joga numa janela pequena: se o ponto está sob um painel ou fora
      // da tela, centraliza a câmera nele antes de clicar.
      if (D.covered(c)) { cam.centerOn(wx, wy); cam.clamp(a.g.s.map.w, a.g.s.map.h); c = at(); }
      return c;
    },
    // Um clique real cairia no elemento que estiver por cima do mapa naquele ponto.
    covered(c) {
      const e = document.elementFromPoint(c.x, c.y);
      return e === a.canvas ? null : e ? e.id || e.className || e.tagName : 'fora da tela';
    },
    fire(type, c, button, target = a.canvas) {
      target.dispatchEvent(new MouseEvent(type, { clientX: c.x, clientY: c.y, button, buttons: button === 2 ? 2 : 1, bubbles: true, cancelable: true }));
    },
    async click(c) {
      const cov = D.covered(c);
      if (cov) throw new Error('ponto coberto por ' + cov);
      D.fire('mousemove', c, 0, window); D.fire('mousedown', c, 0); D.fire('mouseup', c, 0, window);
      a.input.lastClick = 0;   // cliques do roteiro não contam como clique duplo
      await D.run(60);
    },
    async rclick(c) {
      const cov = D.covered(c);
      if (cov) throw new Error('ponto coberto por ' + cov);
      D.fire('mousedown', c, 2); D.fire('mouseup', c, 2, window);
      await D.run(60);
    },
    key(code) {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    },
    // Botão de comando; registra se era o botão realçado pelo tutorial.
    async cmd(id) {
      a.hud.update();
      const b = document.querySelector(`#commands .cmd[data-id="${id}"]`);
      if (!b) throw new Error('sem botão ' + id);
      const lit = b.classList.contains('tut-focus');
      b.click();
      await D.run(60);
      return lit;
    },
    coach() {
      a.hud.update();
      const v = a.hud.coach;
      if (!v) return null;
      if (v.complete) return { complete: true };
      const cur = v.items.find((i) => i.state === 'current');
      return { id: v.objective.id, current: cur && cur.key };
    },
    // A seta é recalculada na atualização do HUD (a cada 150 ms); força uma antes de ler.
    marker() { a.hud.update(); return a.tutMarker; },
    marked() { const mk = D.marker(); return mk && mk.id ? a.g.s.entities.get(mk.id) : null; },
    async place(type, minR) {
      const h = [...a.g.s.entities.values()].find((e) => e.type === 'center' && e.owner === a.pid);
      const size = a.g.data.buildings[type].size;
      const spot = findSpot(a.g, a.pid, type, { x: h.x + 1.5, y: h.y + 1.5 }, minR, 12);
      const c = D.client(spot.x + size / 2, spot.y + size / 2);
      D.fire('mousemove', c, 0, window);
      if (!a.placement.ok) throw new Error(`local inválido para ${type}: ${a.placement.reason}`);
      await D.click(c);
    },
  };
  return D;
}

export async function runTutorialUi(app) {
  const a = app, D = driver(a), log = [], unlit = [];
  const lit = async (id) => { if (!(await D.cmd(id))) unlit.push(id); };
  const until = async (id, ms = 40000) => {
    const ok = await D.run(ms, () => { const c = D.coach(); return !c || c.complete || c.id !== id; });
    if (!ok) throw new Error(`passo ${id} não terminou: ${JSON.stringify(D.coach())}`);
    log.push(`${id} ✓ (${(a.g.s.tick / 600).toFixed(2)} min)`);
  };
  const workerMarked = async () => { const w = D.marked(); if (w && w.type === 'worker') await D.click(D.client(w.x, w.y, 14 * a.renderer.cam.zoom)); };
  const autoBefore = localStorage.getItem('cls.save.auto');
  // Quais efeitos sonoros a partida pediu (pedidos, não o que se ouviu: sem gesto real o
  // navegador não libera o áudio).
  const cues = {};
  a.sound.play = (name, opts) => { cues[name] = (cues[name] || 0) + 1; return Object.getPrototypeOf(a.sound).play.call(a.sound, name, opts); };

  document.querySelector('#card-tut button').click();
  await D.run(200);
  document.querySelector('#topbar .sp[data-speed="3"]').click();

  await workerMarked();                                  // 1. coletar madeira
  const tree = D.marked();
  await D.rclick(D.client(tree.x + 0.5, tree.y + 0.5));
  await until('gather');

  await lit('build'); await lit('build:house');          // 2. casa
  await D.place('house', 3);
  await until('house');

  D.key('KeyH');                                         // 3. trabalhador
  await D.run(60);
  await lit('train:worker');
  await until('worker');

  D.key('Period');                                       // 4. campo perto da água
  await D.run(60);
  await lit('build'); await lit('build:farm');
  const mk = D.marker();
  const c = D.client(mk.x + 0.5, mk.y + 0.5);
  D.fire('mousemove', c, 0, window);
  await D.click(c);
  await until('farm');

  await workerMarked();                                  // 5. celeiro e pesquisa
  await lit('build'); await lit('build:granary');
  await D.place('granary', 3);
  await D.run(40000, () => D.coach().current === 'tut.g.selectGranary');
  const gr = D.marked();
  await D.click(D.client(gr.x + 1, gr.y + 1));
  await lit('research:irrigation');
  await until('research');

  await workerMarked();                                  // 6. quartel
  await lit('build'); await lit('build:barracks');
  await D.place('barracks', 4);
  await until('barracks');

  const bk = D.marked();                                 // 7. três lanceiros
  await D.click(D.client(bk.x + 1.5, bk.y + 1.5));
  await lit('train:spearman'); await lit('train:spearman'); await lit('train:spearman');
  await until('army', 60000);

  const sp = [...a.g.s.entities.values()].filter((e) => e.type === 'spearman' && e.owner === a.pid);
  const cs = sp.map((u) => D.client(u.x, u.y, 14 * a.renderer.cam.zoom));   // 8. defender
  const x0 = Math.min(...cs.map((p) => p.x)) - 25, x1 = Math.max(...cs.map((p) => p.x)) + 25;
  const y0 = Math.min(...cs.map((p) => p.y)) - 25, y1 = Math.max(...cs.map((p) => p.y)) + 25;
  D.fire('mousedown', { x: x0, y: y0 }, 0); D.fire('mousemove', { x: x1, y: y1 }, 0, window); D.fire('mouseup', { x: x1, y: y1 }, 0, window);
  await D.run(60);
  await D.run(30000, () => !!D.marked());
  const foe = D.marked();
  await D.rclick(D.client(foe.x, foe.y, 14 * a.renderer.cam.zoom));
  await D.run(40000, () => a.panels.isOpen());
  const panel = document.getElementById('modal').innerText;
  log.push('encerramento: ' + (panel.includes(a.i18n.t('tut.ev.done.title')) ? 'aberto' : 'AUSENTE'));

  const keep = [...document.querySelectorAll('#modal button')].find((b) => b.textContent === a.i18n.t('tut.keepPlaying'));
  keep.click();
  const t1 = a.g.s.tick;
  const ran = await D.run(2000, () => a.g.s.tick > t1);
  const state = { paused: a.paused, panelOpen: a.panels.isOpen(), panel: a.panels.current, menuOpen: a.menu.isOpen(), winner: a.g.s.winner };
  const minutes = +(a.g.s.tick / 600).toFixed(2);
  document.getElementById('btn-menu').click();
  await D.run(60);
  [...document.querySelectorAll('#modal button')].find((b) => b.textContent === a.i18n.t('quit.toMenuTutorial')).click();
  await D.run(100);
  delete a.sound.play;
  return {
    log, minutes, unlit, cues,
    keepPlayingRuns: ran,
    afterKeepPlaying: state,
    backToMenu: a.menu.isOpen(),
    autosaveUntouched: localStorage.getItem('cls.save.auto') === autoBefore,
  };
}

// Painel do tutorial em vários estados, com texto a 100% e 150%: cortes e sobreposições
// (inclui a barra de modo, que aparece ao posicionar construções).
export async function tutorialLayout(app) {
  const a = app, D = driver(a), out = [];
  const ov = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom;
  if (!a.g || a.g.s.scenarioId !== 'tutorial') { a.menu.hide(); a.startNew('tutorial', {}); }
  const check = async (label) => {
    a.hud.notify({ key: 'msg.stepDone', params: { obj: 'tut.farm' }, level: 'good' }, true);
    a.hud.notify({ key: 'msg.needFood', level: 'warn' }, true);
    a.hud.refreshCommands(); a.hud.objectives.dataset.sig = '';
    await D.run(120);
    const r = checkNow();
    const box = a.hud.objectives, coach = box.getBoundingClientRect(), notifs = a.hud.notifs.getBoundingClientRect();
    const mode = a.hud.modeEl.hidden ? null : a.hud.modeEl.getBoundingClientRect();
    if (ov(coach, notifs)) r.bad.push('guia sobrepõe notificações');
    if (mode && ov(coach, mode)) r.bad.push('guia sobrepõe a barra de modo');
    const cur = box.querySelector('.tut-guide .current');
    if (cur) {
      const cr = cur.getBoundingClientRect();
      if (cr.top < coach.top || cr.bottom > coach.bottom + 1) r.bad.push('instrução atual fora da vista');
    }
    out.push({ screen: label, textScale: a.settings.textScale, viewport: r.viewport, coach: `${Math.round(coach.width)}×${Math.round(coach.height)}`, scrolls: box.scrollHeight > box.clientHeight + 1, bad: r.bad });
  };
  const worker = [...a.g.s.entities.values()].find((e) => e.type === 'worker' && e.owner === a.pid);
  for (const scale of [1, 1.5]) {
    a.settings.textScale = scale; a.applySettings();
    a.selection = new Set(); a.selectionChanged();
    await check('passo 1');
    a.selection = new Set([worker.id]); a.selectionChanged(); a.intents.startPlacement('house');
    await check('posicionando');
    a.intents.cancel(); a.hud.submenu = 'build';
    await check('menu construir');
    a.hud.submenu = null;
  }
  a.settings.textScale = 1; a.applySettings();
  return out;
}
