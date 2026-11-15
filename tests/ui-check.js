// Verificação de layout da interface bilíngue (rodar no console do jogo aberto):
//   const m = await import('/tests/ui-check.js'); await m.runUiCheck(window.__app)
// Percorre telas com muitos textos (menu de construção, pesquisa, seleção múltipla)
// e procura cortes (conteúdo maior que a caixa) e sobreposições entre painéis.

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function overflowIn(root, selector, label, bad) {
  root.querySelectorAll(selector).forEach((el) => {
    if (el.offsetParent === null) return;
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
      bad.push(`${label} cortado: "${el.innerText.replace(/\n/g, ' / ').slice(0, 60)}" (${el.scrollWidth}×${el.scrollHeight} > ${el.clientWidth}×${el.clientHeight})`);
    }
  });
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export function checkNow() {
  const bad = [];
  overflowIn(document, '.cmd', 'botão de comando', bad);
  overflowIn(document, '#topbar .chip', 'indicador', bad);
  overflowIn(document, '#topbar .btn', 'botão da barra', bad);
  overflowIn(document, '.notif', 'notificação', bad);
  const r = (id) => document.getElementById(id).getBoundingClientRect();
  const top = r('topbar'), bottom = r('bottom'), obj = r('objectives'), notifs = r('notifs');
  if (overlaps(top, obj)) bad.push('objetivos sobrepõem a barra superior');
  if (overlaps(bottom, obj)) bad.push('objetivos sobrepõem a barra inferior');
  if (notifs.height && overlaps(top, notifs)) bad.push('notificações sobrepõem a barra superior');
  if (bottom.bottom > innerHeight + 1) bad.push('barra inferior sai da tela');
  if (top.right > innerWidth + 1 || bottom.right > innerWidth + 1) bad.push('rolagem horizontal');
  return { viewport: `${innerWidth}×${innerHeight}`, mapHeight: Math.round(bottom.top - top.bottom), bad };
}

export async function runUiCheck(app) {
  const g = app.g;
  const report = [];
  const pid = app.pid;
  app.hud.notify({ key: 'msg.needFood', level: 'warn' }, true);
  app.hud.notify({ key: 'msg.researchDone', params: { tech: 'tech.citystate' }, level: 'good' }, true);
  const screens = {
    workersBuild: () => {
      app.selection = new Set([...g.s.entities.values()].filter((e) => e.type === 'worker' && e.owner === pid).map((e) => e.id));
      app.selectionChanged(); app.hud.submenu = 'build';
    },
    center: () => { app.selection = new Set([[...g.s.entities.values()].find((e) => e.type === 'center' && e.owner === pid).id]); app.selectionChanged(); },
  };
  for (const scale of [1, 1.5]) {
    app.settings.textScale = scale; app.applySettings();
    for (const [name, setup] of Object.entries(screens)) {
      setup();
      app.hud.refreshCommands(); app.hud.update(); await wait(50); app.hud.update();
      report.push({ screen: name, textScale: scale, ...checkNow() });
    }
  }
  app.settings.textScale = 1; app.applySettings(); app.hud.update();
  return report;
}
