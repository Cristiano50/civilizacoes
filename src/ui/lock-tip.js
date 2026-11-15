// Balão do cadeado (barra de comandos): ao passar o mouse sobre o cadeado de uma construção,
// unidade ou tecnologia bloqueada, diz o que falta para liberar. Os botões são refeitos sempre
// que os recursos mudam (hud.js, signature), o que desfazia o `title` do navegador antes de ele
// aparecer; por isso o balão é um elemento só, fora dos botões, e volta a ancorar a cada refação.

import { el } from './dom.js';

// Motivos que o jogador não resolve agora: o título deixa de ser "para desbloquear".
const CLOSED = new Set(['why.excluded', 'why.notBuildable', 'why.maxCount']);

// Construção onde se pesquisa a tecnologia (pela chave do nome, a que vem no motivo), ou null.
export function researchPlace(data, techNameKey) {
  const id = Object.keys(data.techs).find((k) => data.techs[k].nameKey === techNameKey);
  const byRoute = (b) => !!b.trade && !!data.trade && b.trade.routes.some((r) => data.trade.routes[r] && data.trade.routes[r].once === id);   // a peregrinação sai do Mercado
  const place = id && Object.values(data.buildings).find((b) => (b.researches || []).includes(id) || byRoute(b));
  return place ? place.nameKey : null;
}

// Conteúdo do balão: título e uma linha por motivo, com o lugar da pesquisa quando falta tecnologia.
export function lockTipContent(data, t, reasons) {
  return {
    title: t(reasons.some((r) => CLOSED.has(r.key)) ? 'ui.lockClosed' : 'ui.lockTitle'),
    lines: reasons.map((r) => {
      const place = r.key === 'why.needTech' ? researchPlace(data, r.params.tech) : null;
      return { text: t(r.key, r.params), hint: place ? t('ui.lockResearchAt', { bld: place }) : null };
    }),
  };
}

export class LockTip {
  constructor(parent, app) {
    this.app = app;
    this.el = el('div', { class: 'lock-tip', role: 'tooltip', hidden: true });
    parent.append(this.el);
    this.id = null;
    this.anchor = null;
    // O botão pode ser refeito com o mouse em cima: quem fecha é o movimento do mouse, não o mouseleave.
    this.onMove = (e) => {
      const r = this.anchor.getBoundingClientRect(), gap = 3;
      if (e.clientX < r.left - gap || e.clientX > r.right + gap || e.clientY < r.top - gap || e.clientY > r.bottom + gap) this.close();
    };
  }

  open(cmd, anchor) {
    if (!cmd.reasons || !cmd.reasons.length) return;
    if (!this.id) document.addEventListener('mousemove', this.onMove);
    this.id = cmd.id;
    this.anchor = anchor;
    this.render(cmd);
  }

  close() {
    if (!this.id) return;
    document.removeEventListener('mousemove', this.onMove);
    this.id = null;
    this.anchor = null;
    this.el.hidden = true;
  }

  // Depois de refazer os botões: âncora nova e motivos de agora; se o comando liberou, fecha.
  sync(cmds, grid) {
    if (!this.id) return;
    const cmd = cmds.find((c) => c.id === this.id);
    const anchor = cmd && !cmd.ok && !cmd.active && [...grid.querySelectorAll('.lock')].find((n) => n.dataset.lock === this.id);
    if (!anchor || !cmd.reasons || !cmd.reasons.length) { this.close(); return; }
    this.anchor = anchor;
    this.render(cmd);
  }

  render(cmd) {
    const { title, lines } = lockTipContent(this.app.g.data, (k, p) => this.app.i18n.t(k, p), cmd.reasons);
    this.el.replaceChildren(
      el('div', { class: 'lock-tip-title', text: title }),
      el('ul', {}, ...lines.map((l) => el('li', {}, l.text, l.hint ? el('small', { text: l.hint }) : null))),
    );
    this.el.hidden = false;
    const r = this.anchor.getBoundingClientRect(), W = this.el.offsetWidth, H = this.el.offsetHeight, m = 8;
    const left = Math.max(m, Math.min(window.innerWidth - W - m, r.left + r.width / 2 - W / 2));
    const preferredTop = r.top - H - m >= m ? r.top - H - m : r.bottom + m;
    const top = Math.max(m, Math.min(window.innerHeight - H - m, preferredTop));
    this.el.style.left = `${Math.round(left)}px`;
    this.el.style.top = `${Math.round(top)}px`;
  }
}
