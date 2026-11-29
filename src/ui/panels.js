import {tradePanel} from './trade-overview.js';
import {cityCard} from './kingdom.js';
import {rolePortrait} from './visual.js';
import {panelVisual,label,decreeEffects,historyDetail} from './visual.js';
// Painéis modais: história e fontes, glossário, ajustes, salvamentos, ajuda,
// registro de mensagens e saída. Abrir um painel pausa a partida.

import { el, icon, fmtTime, bi } from './dom.js';
import { ACTIONS } from '../input/keybinds.js';
import { serialize, deserialize, migrate } from '../core/save.js';
import { writeMpSave } from './multiplayer.js';
import { enqueue } from '../core/sim.js';
import { inChapter, getCost, decreeStatus, decreeGroupOpen, activeDecree, decreeCooldown, appointStatus, dismissStatus, activePost, postHolderId, postsHeld, postSlots, postCooldown, marketDef, marketPrices, marketType, exchangeStatus, exchangeAmount } from '../core/rules.js';
import { inTruce, truceLeft, incoming, outgoing, proposalStatus, predictAnswer, termsFor, messengerDelay, rivalOf, diplomacyOn, militaryPower } from '../core/diplomacy.js';
import { relation, incomingMany, outgoingMany, manyProposalStatus, predictMany, embassyOf, MANY_KINDS } from '../core/relations.js';
import { realPlayers } from '../core/teams.js';
import { cityEntities, citiesHeld, empireNeed, tributeNow, hasEmpireVictory, frontCities } from '../core/provinces.js';
import { nextChapterOf } from './menu.js';
import { campaignParams } from '../core/campaign.js';
import { missionResult } from '../core/progress.js';
import { levelOf } from '../ai/ai.js';
import { saveSettings } from './profile.js';
import { CUES } from '../audio/synth.js';

export const SAVE_SLOTS = ['slot1', 'slot2', 'slot3', 'auto'];
const SAVE_PREFIX = 'cls.save.';

export function writeSave(g, slot, pid = 1) {
  const json = serialize(g);
  const meta = { scenarioId: g.s.scenarioId, faction:g.s.players[pid]?.faction, mode: g.s.mode, tick: g.s.tick, difficulty: g.s.difficulty, savedAt: new Date().toISOString(), size: json.length };
  localStorage.setItem(SAVE_PREFIX + slot, JSON.stringify({ meta, data: json }));
  return meta;
}

export function readSaveMeta(slot) {
  try {
    const raw = localStorage.getItem(SAVE_PREFIX + slot);
    return raw ? JSON.parse(raw).meta : null;
  } catch { return null; }
}

export function readSave(data, slot) {
  const raw = localStorage.getItem(SAVE_PREFIX + slot);
  if (!raw) throw new Error('vazio');
  return deserialize(data, JSON.parse(raw).data);
}

export class Panels {
  constructor(app, root) {
    this.app = app;
    this.layer = el('div', { id: 'modal', hidden: true, role: 'dialog', 'aria-modal': 'true' });
    root.append(this.layer);
    this.current = null;
  }

  get ctx() { return { i18n: this.app.i18n, speech: this.app.speech, settings: this.app.settings }; }
  t(k, p) { return this.app.i18n.t(k, p); }

  isOpen() { return !this.layer.hidden; }

  close() {
    if (this.layer.hidden) return false;
    this.layer.hidden = true;
    this.layer.replaceChildren();
    this.current = null;
    // Painel de audição: devolve o clima da música à partida (ou ao menu).
    const snd = this.app.sound;
    if (snd && snd.hold) { snd.hold = false; snd.setMood(this.app.g && !this.app.g.s.winner ? 'calm' : 'menu'); }
    this.app.onPanelClosed();
    return true;
  }

  frame(titleKey, ...content) {
    const close = el('button', { class: 'btn close', 'aria-label': this.t('ui.close'), onclick: () => this.close() }, '✕');
    const cp = this.app.g && this.app.g.s.campaign ? campaignParams(this.app.g, this.app.pid) : null;   // títulos com {rival}
    const box = el('div', { class: 'modal-box' }, el('div', { class: 'modal-head' }, el('h2', { text: this.t(titleKey, cp) }), close), el('div', { class: 'modal-body' }, ...content));
    panelVisual(box,this.app,titleKey);
    this.layer.replaceChildren(box);
    this.layer.hidden = false;
    setTimeout(() => close.focus(), 0);
  }

  open(name, arg) {
    this.current = name;
    this.app.onPanelOpened();
    this[name](arg);
  }

  // ---------------------------------------------------------------- história

  history(focusId) {
    const d = this.app.data, i18n = this.app.i18n;
    const entries = Object.entries(d.history.entries);
    const detail = el('article', { class: 'hist-detail', tabindex: '-1' });
    const list = el('nav', { class: 'hist-list', 'aria-label': this.t('hist.list') });
    const show = (id) => {
      const h = d.history.entries[id];
      const tx = h[i18n.primary] || h['pt-BR'];
      for (const b of list.querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.id === id ? 'true' : 'false');
      detail.replaceChildren(...[
        el('h3', { text: tx.title }),
        el('div', { class: 'badges' },
          el('span', { class: 'badge cert-' + h.certainty, text: this.t('cert.label') + ': ' + this.t('cert.' + h.certainty) }),
          el('span', { class: 'badge st-' + h.status, text: this.t('stat.label') + ': ' + this.t('stat.' + h.status) })),
        el('dl', {},
          el('dt', { text: this.t('hist.period') }), el('dd', { text: h.period }),
          el('dt', { text: this.t('hist.region') }), el('dd', { text: h.region })),
        el('p', { text: tx.summary }),
        el('h4', { text: this.t('hist.simplification') }), el('p', { text: tx.simplification }),
        tx.divergence && tx.divergence !== '—' ? el('h4', { text: this.t('hist.divergence') }) : null,
        tx.divergence && tx.divergence !== '—' ? el('p', { text: tx.divergence }) : null,
        el('h4', { text: this.t('hist.sources') }),
        el('ol', { class: 'sources' }, ...h.sources.map((s) => el('li', {},
          el('cite', { text: s.title }), ' — ', s.publisher, el('br'),
          el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.url }),
          el('span', { class: 'vby', text: ' [' + this.t('vby.' + s.verifiedBy) + ']' })))),
      ].filter(Boolean));
      historyDetail(detail,id,this.app);
      detail.focus();
    };
    for (const [id, h] of entries) {
      const tx = h[i18n.primary] || h['pt-BR'];
      list.append(el('button', { class: 'hist-item', 'data-id': id, onclick: () => show(id) }, tx.title, el('span', { class: 'st-mark st-' + h.status, text: this.t('stat.short.' + h.status) })));
    }
    const places = el('table', { class: 'places' },
      el('caption', { text: this.t('hist.places') }),
      el('thead', {}, el('tr', {}, el('th', { text: this.t('hist.placeAncient') }), el('th', { text: this.t('hist.placeSite') }), el('th', { text: this.t('stat.label') }))),
      el('tbody', {}, ...['lagash', 'girsu', 'umma'].map((k) => el('tr', {}, el('td', { text: this.t('place.' + k) }), el('td', { text: this.t('place.' + k + '.site') }), el('td', { text: this.t('place.' + k + '.status') })))));
    const head = el('div', { class: 'hist-head' },
      el('p', { text: this.t('hist.intro') }),
      el('p', { class: 'small', text: d.history.meta.chronology + ' · ' + d.history.meta.method }));
    this.frame('ui.history', head, el('div', { class: 'hist-wrap' }, list, detail), places);
    show(focusId && d.history.entries[focusId] ? focusId : entries[0][0]);
  }

  // ---------------------------------------------------------------- decretos

  // Um decreto por grupo; cada grupo abre na sua fase (ou por "Decretos escritos").
  // Promulgar entra na fila de comandos como qualquer ordem do jogador.
  decrees() {
    const a = this.app, g = a.g, d = g ? g.data.decrees : a.data.decrees;
    if (!g || !d) { this.frame('ui.decrees', el('p', { text: this.t('dec.noGame') })); return; }
    const pid = a.pid;
    const body = [el('p', { text: this.t('dec.intro', { s: Math.round(decreeCooldown(g, pid)) }) })];
    for (const [gid, grp] of Object.entries(d.groups)) {
      if (!inChapter(g, grp)) continue;   // grupos de outro capítulo
      const open = decreeGroupOpen(g, pid, gid), cur = activeDecree(g, pid, gid);
      const state = !open ? this.t('dec.locked', { stage: grp.stage }) : cur ? this.t('dec.active') + ': ' + this.t(d.decrees[cur].nameKey) : this.t('dec.none');
      const head = el('div', { class: 'dec-head' }, el('h3', {}, bi(this.ctx, grp.nameKey, null, { record: true })), el('span', { class: 'badge', text: state }));
      const cards = el('div', { class: 'cards' }, ...grp.options.map((id) => {
        const def = d.decrees[id];
        const st = decreeStatus(g, pid, id);
        const cost = getCost(g, pid, 'decree', id);
        const costText = Object.entries(cost).map(([r, v]) => v + ' ' + this.t('res.' + r)).join(' · ') || '—';
        const action = st.active
          ? el('span', { class: 'badge active', text: this.t('dec.active') })
          : el('button', { class: 'btn' + (st.ok ? '' : ' disabled'), 'aria-disabled': st.ok ? null : 'true', 'data-decree': id,
            onclick: () => { if (!st.ok) return; enqueue(g, { type: 'decree', player: pid, id }); a.eduAction('dec.enact'); this.close(); } }, this.t('dec.enact'));
        return el('div', { class: 'card dec-card' + (st.active ? ' active' : '') },
          el('h2', {}, bi(this.ctx, def.nameKey, null, { record: true })),
          decreeEffects(def,a),
          el('p', { text: this.t(def.descKey) }),
          el('p', { class: 'small', text: this.t('dec.cost') + ': ' + costText }),
          !st.ok && !st.active && st.reasons.length ? el('ul', { class: 'reasons' }, ...st.reasons.map((r) => el('li', { text: '✕ ' + this.t(r.key, r.params) }))) : null,
          el('div', { class: 'dec-actions' }, action,
            def.historyRef ? el('button', { class: 'btn link', onclick: () => this.open('history', def.historyRef) }, '📜 ' + this.t('ui.learnMore')) : null));
      }));
      body.push(el('section', { class: 'dec-group' }, head, el('p', { class: 'small', text: this.t(grp.descKey) }), cards));
    }
    this.frame('ui.decrees', ...body);
  }

  // ---------------------------------------------------------------- cargos

  // Um ofício por construção (data/people.json), com a pessoa documentada da cidade: nomear
  // ocupa uma vaga da fase e paga o custo; afastar libera a vaga depois do intervalo. Os dois
  // entram na fila de comandos como qualquer ordem do jogador.
  posts() {
    const a = this.app, g = a.g, pd = a.data.people;
    if (!g || !pd) { this.frame('ui.posts', el('p', { text: this.t('post.noGame') })); return; }
    const pid = a.pid;
    const body = [
      el('p', { text: this.t('post.intro', { used: postsHeld(g, pid), total: postSlots(g, pid), s: postCooldown(g) }) }),
      el('p', { class: 'small', text: this.t('post.note') }),
    ];
    const cards = el('div', { class: 'cards' }, ...Object.entries(pd.posts).filter(([id]) => postHolderId(g, pid, id)).map(([id, def]) => {   // no capítulo 2, só há cargo com pessoa documentada
      const person = pd.people[postHolderId(g, pid, id)];
      const cur = activePost(g, pid, id);
      const st = cur ? dismissStatus(g, pid, id) : appointStatus(g, pid, id);
      const cost = getCost(g, pid, 'post', id);
      const costText = Object.entries(cost).map(([r, v]) => v + ' ' + this.t('res.' + r)).join(' · ') || '—';
      const action = cur
        ? el('button', { class: 'btn', 'data-dismiss': id, onclick: () => { enqueue(g, { type: 'dismiss', player: pid, post: id }); a.eduAction('post.dismiss'); this.close(); } }, this.t('post.dismiss'))
        : el('button', { class: 'btn' + (st.ok ? '' : ' disabled'), 'aria-disabled': st.ok ? null : 'true', 'data-appoint': id,
          onclick: () => { if (!st.ok) return; enqueue(g, { type: 'appoint', player: pid, post: id }); a.eduAction('post.appoint'); this.close(); } }, this.t('post.appoint'));
      return el('div', { class: 'card dec-card post-card' + (cur ? ' active' : '') },
        el('div',{class:'post-heading'},rolePortrait(id,a),el('h2', {}, bi(this.ctx, def.nameKey, null, { record: true }))),
        el('p', { class: 'small', text: this.t('post.building', { bld: g.data.buildings[def.building].nameKey }) + ' · ' + (cur ? this.t('post.holder') + ': ' + this.t(person.nameKey) : this.t('post.vacant')) }),
        el('h3', { text: this.t(person.nameKey) + ', ' + this.t(person.titleKey) + ' (' + person.period + ')' }),
        el('details', {class:'post-biography'}, el('summary',{text:a.i18n.primary==='en'?'Biography and historical context':'Biografia e contexto histórico'}), el('p', { text: this.t(person.bioKey) }), el('p', { text: this.t(def.descKey) })),
        decreeEffects(def, a),
        el('p', { class: 'small', text: this.t('post.cost') + ': ' + costText }),
        !cur && !st.ok && st.reasons.length ? el('ul', { class: 'reasons' }, ...st.reasons.map((r) => el('li', { text: '✕ ' + this.t(r.key, r.params) }))) : null,
        el('div', { class: 'dec-actions' }, action,
          el('button', { class: 'btn link', onclick: () => this.open('history', def.historyRef) }, '📜 ' + this.t('ui.learnMore')),
          person.historyRef !== def.historyRef ? el('button', { class: 'btn link', onclick: () => this.open('history', person.historyRef) }, '📜 ' + this.t(person.nameKey)) : null));
    }));
    body.push(el('p',{class:'small',text:a.i18n.primary==='en'?'Images illustrate occupations; they are not documented likenesses.':'As imagens ilustram os ofícios; não são retratos documentados das pessoas.'}),cards);
    this.frame('ui.posts', ...body);
  }

  // ---------------------------------------------------------------- mercado

  // Trocas do Mercado (data/buildings.json, bloco `market`): um cartão por par de recursos, com
  // o que se recebe ao preço do dia; a troca entra na fila de comandos como qualquer ordem e o
  // painel fecha, como nos decretos (a simulação só a processa no tick seguinte).
  market() {
    const a = this.app, g = a.g, def = g ? marketDef(g) : null;
    if (!g || !def) { this.frame('ui.market', el('p', { text: this.t('mkt.noGame') })); return; }
    const pid = a.pid, prices = marketPrices(g, pid), ref = g.data.buildings[marketType(g)].historyRef;
    const body = [
      el('p', { text: this.t('mkt.intro') }),
      el('p', { class: 'small', text: this.t('mkt.prices') + ': ' + def.resources.map((r) => this.t('res.' + r) + ' ' + Math.round(prices[r] * 100) + '%').join(' · ') }),
    ];
    const cards = el('div', { class: 'cards' }, ...def.resources.flatMap((give) => def.resources.filter((get) => get !== give).map((get) => {
      const st = exchangeStatus(g, pid, give, get), got = exchangeAmount(g, pid, give, get);
      return el('div', { class: 'card dec-card mkt-card' },
        el('h2', { text: this.t('mkt.offer', { give: { [give]: def.lot }, get: { [get]: got } }) }),
        !st.ok && st.reasons.length ? el('ul', { class: 'reasons' }, ...st.reasons.map((r) => el('li', { text: '✕ ' + this.t(r.key, r.params) }))) : null,
        el('div', { class: 'dec-actions' },
          el('button', { class: 'btn' + (st.ok ? '' : ' disabled'), 'aria-disabled': st.ok ? null : 'true', 'data-exchange': give + '-' + get,
            onclick: () => { if (!st.ok) return; enqueue(g, { type: 'exchange', player: pid, give, get }); a.eduAction('mkt.exchange'); this.close(); } }, this.t('mkt.exchange')),
          ref ? el('button', { class: 'btn link', onclick: () => this.open('history', ref) }, '📜 ' + this.t('ui.learnMore')) : null));
    })));
    body.push(cards);
    this.frame('ui.market', ...body);
  }

  // ---------------------------------------------------------------- diplomacia

  // Diplomacia entre várias cidades (rodada 36, core/relations.js): as propostas recebidas, as enviadas e uma ficha por
  // cidade, com o estado do par, as embaixadas e o que se pode propor ou declarar, com a resposta provável quando a outra
  // é da IA (as mesmas regras com que ela decide). Tudo entra na fila de comandos como qualquer ordem.
  diplomacyMany() {
    const a = this.app, g = a.g, s = g.s, pid = a.pid, D = g.data.diplomacy.many, R = s.relations;
    const fac = (id) => this.t(g.data.factions[s.players[id].faction].nameKey);
    const secs = (tick) => Math.max(0, Math.ceil((tick - s.tick) / 10));
    const body = [el('p', { text: this.t('dip.m.intro') })];
    const inc = incomingMany(g, pid);
    if (inc.length) {
      body.push(el('section', { class: 'dec-group' }, el('div', { class: 'dec-head' }, el('h3', { text: this.t('dip.in.title') })),
        el('div', { class: 'cards' }, ...inc.map((p) => {
          const answer = (accept) => { enqueue(g, { type: 'relAnswer', player: pid, id: p.id, accept }); a.eduAction(accept ? 'dip.accept' : 'dip.refuse'); this.close(); };
          return el('div', { class: 'card dec-card active' },
            el('h2', {}, bi(this.ctx, D.kinds[p.kind].nameKey, null, { record: true })),
            el('p', { text: this.t('dip.m.in.' + p.kind, { f: fac(p.from) }) }),
            el('p', { class: 'small', text: this.t('dip.in.expires', { s: secs(p.expires) }) }),
            el('div', { class: 'dec-actions' },
              el('button', { class: 'btn primary', 'data-answer': 'yes', onclick: () => answer(true) }, this.t('dip.accept')),
              el('button', { class: 'btn', 'data-answer': 'no', onclick: () => answer(false) }, this.t('dip.refuse'))));
        }))));
    }
    const out = outgoingMany(g, pid);
    if (out.length) {
      body.push(el('section', { class: 'dec-group' }, el('div', { class: 'dec-head' }, el('h3', { text: this.t('dip.out.title') })),
        el('ul', {}, ...out.map((p) => el('li', { text: this.t(p.status === 'travelling' ? 'dip.m.out.travelling' : 'dip.m.out.pending', { kind: this.t(D.kinds[p.kind].nameKey), f: fac(p.to), s: secs(p.status === 'travelling' ? p.arrive : p.expires) }) })))));
    }
    const mine = militaryPower(g, pid);
    const cards = realPlayers(g).filter((q) => q !== pid && !s.players[q].defeated).map((q) => {
      const st = relation(g, pid, q), ai = s.players[q].controller === 'ai';
      const lvl = ai ? levelOf(g, q) : null, tol = lvl && lvl.diplomacy ? lvl.diplomacy.tolerance : 1;
      const theirs = militaryPower(g, q);
      const facts = [
        this.t('dip.m.state.' + st),
        this.t(mine > 1.2 * theirs ? 'dip.m.power.weaker' : theirs > 1.2 * mine ? 'dip.m.power.stronger' : 'dip.m.power.equal', { f: fac(q) }),
      ];
      if (st === 'alliance') facts.push(this.t(embassyOf(g, pid, q) ? 'dip.m.embassy.mine' : 'dip.m.embassy.mineNone', { f: fac(q) }), this.t(embassyOf(g, q, pid) ? 'dip.m.embassy.theirs' : 'dip.m.embassy.theirsNone', { f: fac(q) }));
      if ((R.distrust[q] || 0) > s.tick) facts.push(this.t('dip.m.traitor', { f: fac(q), s: secs(R.distrust[q]) }));
      const actions = MANY_KINDS.filter((k) => (k === 'peace' && st === 'war') || (k === 'alliance' && st === 'peace') || (k === 'war' && st === 'peace') || (k === 'leave' && st === 'alliance')).map((kind) => {
        const ps = manyProposalStatus(g, pid, q, kind);
        let predict = null;
        if (ai && ps.ok && (kind === 'peace' || kind === 'alliance')) {
          const ans = predictMany(g, q, { kind, from: pid, to: q }, tol), r = ans.reasons[0];
          predict = el('p', { class: 'small predict ' + (ans.accept ? 'yes' : 'no'), text: this.t(ans.accept ? 'dip.predict.accept' : 'dip.predict.refuse', { f: fac(q), why: this.t(r.key, r.params) }) });
        }
        return el('div', {},
          el('button', { class: 'btn' + (ps.ok ? '' : ' disabled'), 'aria-disabled': ps.ok ? null : 'true', 'data-rel': kind + ':' + q,
            onclick: () => { if (!ps.ok) return; enqueue(g, { type: 'relPropose', player: pid, to: q, kind }); a.eduAction('dip.propose'); this.close(); } }, this.t('dip.m.do.' + kind, { s: messengerDelay(g, pid, q) })),
          !ps.ok ? el('ul', { class: 'reasons' }, ...ps.reasons.map((r) => el('li', { text: '✕ ' + this.t(r.key, r.params) }))) : null,
          predict);
      });
      return el('div', { class: 'card dec-card' + (st === 'alliance' ? ' active' : ''), 'data-city': String(q) },
        el('h2', { text: fac(q) + (ai ? '' : ' · ' + this.t('dip.m.person')) }),
        el('ul', { class: 'dip-state' }, ...facts.map((t) => el('li', { text: t }))),
        el('div', { class: 'dec-actions' }, ...actions));
    });
    body.push(el('section', { class: 'dec-group' }, el('div', { class: 'dec-head' }, el('h3', { text: this.t('dip.m.cities') })),
      el('p', { class: 'small', text: this.t('dip.m.betrayHint') }),
      el('div', { class: 'cards' }, ...cards),
      el('div', { class: 'dec-actions' },
        el('button', { class: 'btn link', onclick: () => this.open('history', 'h.manyPacts') }, '📜 ' + this.t('dip.m.learnPacts')),
        el('button', { class: 'btn link', onclick: () => this.open('history', 'h.embassy') }, '📜 ' + this.t('dip.m.learnEmbassy')),
        el('button', { class: 'btn link', onclick: () => this.open('history', 'h.envoys') }, '📜 ' + this.t('dip.m.learnEnvoys')))));
    this.frame('ui.diplomacy', ...body);
  }

  // Relações com o rival: o que está em vigor, propostas recebidas (aceitar ou recusar),
  // propostas enviadas e o que propor — com a resposta provável da IA e o motivo, pelas
  // mesmas regras com que ela decide (core/diplomacy.js) —, além de romper o juramento ou
  // quitar a dívida. Tudo entra na fila de comandos como qualquer ordem do jogador.
  diplomacy() {
    const a = this.app, g = a.g, dd = a.data.diplomacy;
    if (g && g.s.relations) { this.diplomacyMany(); return; }   // diplomacia entre várias cidades (rodada 36)
    if (!g || !dd || !g.s.diplomacy) { this.frame('ui.diplomacy', el('p', { text: this.t('dip.noGame') })); return; }
    const pid = a.pid, dp = g.s.diplomacy, s = g.s;
    if (!diplomacyOn(g)) { this.frame('ui.diplomacy', el('p', { text: this.t('why.dipFour') }), el('button', { class: 'btn link', onclick: () => this.open('history', g.s.map.rim ? 'h.tenCities' : 'h.fourCities') }, '📜 ' + this.t('ui.learnMore'))); return; }   // quatro cidades (rodada 30)
    const rival = rivalOf(g, pid);
    if (!rival || s.mode === 'tutorial') { this.frame('ui.diplomacy', el('p', { text: this.t('dip.noRival') })); return; }
    const fac = (id) => this.t(g.data.factions[s.players[id].faction].nameKey);
    const secs = (tick) => Math.max(0, Math.ceil((tick - s.tick) / 10));
    const body = [el('p', { text: this.t('dip.intro', { s: messengerDelay(g, pid, rival), e: dd.expiry }) })];

    // Em vigor
    const state = [];
    if (dp.treaty) state.push(this.t('dip.status.treaty', { f: fac(dp.treaty.owner), s: secs(dp.treaty.until) }));
    else if (inTruce(g)) state.push(this.t('dip.status.truce', { s: Math.ceil(truceLeft(g)) }));
    else state.push(this.t('dip.status.war'));
    if (dp.tribute) {
      state.push(this.t('dip.status.tribute', { payer: fac(dp.tribute.payer), receiver: fac(dp.tribute.receiver), n: dp.tribute.amount, every: dp.tribute.every, s: secs(dp.tribute.until) })
        + (dp.tribute.debt > 0 ? ' ' + this.t('dip.status.debtNow', { n: Math.round(dp.tribute.debt) }) : ''));
    }
    for (const id of [pid, rival]) if ((dp.debts[id] || 0) > 0) state.push(this.t('dip.status.debt', { f: fac(id), n: Math.round(dp.debts[id]) }));
    state.push(this.t('dip.status.broken', { mine: dp.broken[pid] || 0, theirs: dp.broken[rival] || 0 }));
    const actions = el('div', { class: 'dec-actions' });
    if (inTruce(g)) {
      // Romper pede dois cliques: o segundo mostra o custo.
      const btn = el('button', { class: 'btn', 'data-break': '1' }, this.t('dip.break'));
      let armed = false;
      btn.onclick = () => {
        if (!armed) { armed = true; btn.textContent = this.t('dip.breakConfirm', { n: Math.min(Math.floor(s.players[pid].resources.food), dd.breach.compensation) }); return; }
        enqueue(g, { type: 'breakOath', player: pid }); a.eduAction('dip.break'); this.close();
      };
      actions.append(btn);
    }
    if ((dp.debts[pid] || 0) > 0) actions.append(el('button', { class: 'btn', 'data-paydebt': '1', onclick: () => { enqueue(g, { type: 'payDebt', player: pid }); this.close(); } }, this.t('dip.payDebt', { n: Math.round(dp.debts[pid]) })));
    body.push(el('section', { class: 'dec-group' }, el('div', { class: 'dec-head' }, el('h3', { text: this.t('dip.status.title') })),
      el('ul', { class: 'dip-state' }, ...state.map((t) => el('li', { text: t }))), actions));

    // Propostas recebidas
    const inc = incoming(g, pid);
    if (inc.length) {
      body.push(el('section', { class: 'dec-group' }, el('div', { class: 'dec-head' }, el('h3', { text: this.t('dip.in.title') })),
        el('div', { class: 'cards' }, ...inc.map((p) => {
          const k = dd.kinds[p.kind];
          const tp = { f: fac(p.from), s: p.terms.term, n: p.terms.amount, every: p.terms.every };
          const answer = (accept) => { enqueue(g, { type: 'answer', player: pid, id: p.id, accept }); a.eduAction(accept ? 'dip.accept' : 'dip.refuse'); this.close(); };
          return el('div', { class: 'card dec-card active' },
            el('h2', {}, bi(this.ctx, k.nameKey, null, { record: true })),
            el('p', { text: this.t('dip.in.' + p.kind, tp) }),
            el('p', { class: 'small', text: this.t('dip.in.expires', { s: secs(p.expires) }) }),
            el('div', { class: 'dec-actions' },
              el('button', { class: 'btn primary', 'data-answer': 'yes', onclick: () => answer(true) }, this.t('dip.accept')),
              el('button', { class: 'btn', 'data-answer': 'no', onclick: () => answer(false) }, this.t('dip.refuse')),
              k.historyRef ? el('button', { class: 'btn link', onclick: () => this.open('history', k.historyRef) }, '📜 ' + this.t('ui.learnMore')) : null));
        }))));
    }

    // Propostas enviadas
    const out = outgoing(g, pid);
    if (out.length) {
      body.push(el('section', { class: 'dec-group' }, el('div', { class: 'dec-head' }, el('h3', { text: this.t('dip.out.title') })),
        el('ul', {}, ...out.map((p) => el('li', { text: this.t(p.status === 'travelling' ? 'dip.out.travelling' : 'dip.out.pending', { kind: this.t(dd.kinds[p.kind].nameKey), s: secs(p.status === 'travelling' ? p.arrive : p.expires) }) })))));
    }

    // O que propor, com a resposta provável quando o rival é a IA
    const lvl = s.players[rival].controller === 'ai' ? levelOf(g, rival) : null;
    const cards = ['truce', 'demand', 'offer', ...(g.s.provinces ? [] : ['treaty'])].map((kind) => {   // no capítulo 2 não há Gu'edena para jurar
      const k = dd.kinds[kind];
      const st = proposalStatus(g, pid, kind);
      const terms = termsFor(g, kind, pid);
      const tp = { s: terms.term, n: terms.amount, every: terms.every, f: fac(rival) };
      let predict = null;
      if (lvl && st.ok) {
        const ans = predictAnswer(g, rival, { kind, from: pid, to: rival, terms }, lvl.diplomacy ? lvl.diplomacy.tolerance : 1);
        const r = ans.reasons[0];
        predict = el('p', { class: 'small predict ' + (ans.accept ? 'yes' : 'no'), text: this.t(ans.accept ? 'dip.predict.accept' : 'dip.predict.refuse', { f: fac(rival), why: this.t(r.key, r.params) }) });
      }
      return el('div', { class: 'card dec-card' },
        el('h2', {}, bi(this.ctx, k.nameKey, null, { record: true })),
        el('dl',{class:'proposal-facts'},
          el('dt',{text:label(a,'Duração','Duration')}),el('dd',{text:terms.term+' s'}),
          ...(terms.amount ? [el('dt',{text:label(a,'Alimento por parcela','Food per payment')}),el('dd',{text:terms.amount}),el('dt',{text:label(a,'Intervalo','Interval')}),el('dd',{text:terms.every+' s'})] : [])),
        el('p', { text: this.t(k.descKey, tp) }),
        !st.ok ? el('ul', { class: 'reasons' }, ...st.reasons.map((r) => el('li', { text: '✕ ' + this.t(r.key, r.params) }))) : null,
        predict,
        el('div', { class: 'dec-actions' },
          el('button', { class: 'btn' + (st.ok ? '' : ' disabled'), 'aria-disabled': st.ok ? null : 'true', 'data-propose': kind,
            onclick: () => { if (!st.ok) return; enqueue(g, { type: 'propose', player: pid, kind }); a.eduAction('dip.propose'); this.close(); } }, this.t('dip.propose')),
          k.historyRef ? el('button', { class: 'btn link', onclick: () => this.open('history', k.historyRef) }, '📜 ' + this.t('ui.learnMore')) : null));
    });
    body.push(el('section', { class: 'dec-group' }, el('div', { class: 'dec-head' }, el('h3', { text: this.t('dip.propose.title') })),
      el('p', { class: 'small', text: this.t('dip.aiNote') }), el('div', { class: 'cards' }, ...cards)));
    this.frame('ui.diplomacy', ...body);
  }

  // ---------------------------------------------------------------- glossário

  glossary() {
    const a = this.app, i18n = a.i18n;
    const terms = Object.entries(a.glossary.terms).sort((x, y) => y[1].n - x[1].n);
    const body = [];
    body.push(el('p', { text: this.t('glo.intro') }));
    body.push(el('p', { class: 'small', text: this.t('glo.layerNote') }));
    if (!terms.length) body.push(el('p', { class: 'hint', text: this.t('glo.empty') }));
    else {
      body.push(el('p', { text: this.t('glo.count', { n: terms.length }) }));
      const table = el('table', { class: 'glossary' },
        el('thead', {}, el('tr', {}, el('th', { text: this.t('glo.en') }), el('th', { text: this.t('glo.pt') }), el('th', { text: this.t('glo.seen') }), el('th', { text: this.t('ui.listen') }))),
        el('tbody', {}, ...terms.map(([k, v]) => {
          const en = i18n.t(k, null, i18n.learning), pt = i18n.t(k);
          const say = a.speech.available() ? el('button', { class: 'btn', 'aria-label': this.t('ui.listen') + ': ' + en, onclick: () => a.speech.say(en) }, icon('speaker', 'ico sm')) : el('span', { class: 'small', text: this.t('glo.noVoice') });
          return el('tr', {}, el('td', { lang: 'en', text: en }), el('td', { text: pt }), el('td', { text: String(v.n) }), el('td', {}, say));
        })));
      body.push(table);
    }
    body.push(el('button', { class: 'btn', onclick: () => { a.glossary.clear(); this.glossary(); } }, this.t('glo.clear')));
    this.frame('ui.glossary', ...body);
  }

  // ---------------------------------------------------------------- ajustes

  settings() {
    const a = this.app, s = a.settings;
    const apply = () => { saveSettings(s); a.applySettings(); };
    const radio = (name, value, labelKey) => el('label', { class: 'opt' },
      el('input', { type: 'radio', name, value: String(value), checked: s[name] === value, onchange: () => { s[name] = value; apply(); } }), this.t(labelKey));
    const check = (name, labelKey) => el('label', { class: 'opt' },
      el('input', { type: 'checkbox', checked: !!s[name], onchange: (e) => { s[name] = e.target.checked; apply(); } }), this.t(labelKey));
    const scale = el('input', { type: 'range', min: '0.85', max: '1.5', step: '0.05', value: String(s.textScale), 'aria-label': this.t('set.textScale'),
      oninput: (e) => { s.textScale = Number(e.target.value); scaleVal.textContent = Math.round(s.textScale * 100) + '%'; apply(); } });
    const scaleVal = el('span', { text: Math.round(s.textScale * 100) + '%' });
    const scroll = el('input', { type: 'range', min: '0.4', max: '2', step: '0.1', value: String(s.scrollSpeed), 'aria-label': this.t('set.scrollSpeed'), oninput: (e) => { s.scrollSpeed = Number(e.target.value); apply(); } });
    const volume = (name, labelKey) => {
      const val = el('span', { text: Math.round(s[name] * 100) + '%' });
      const input = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(s[name]), 'aria-label': this.t(labelKey),
        oninput: (e) => { s[name] = Number(e.target.value); val.textContent = Math.round(s[name] * 100) + '%'; apply(); } });
      return el('label', { class: 'opt' }, this.t(labelKey) + ' ', input, ' ', val);
    };
    // Audição: cada efeito e os climas da música, para acertar os volumes ouvindo.
    const cueItems = [];
    for (const name of Object.keys(CUES)) {
      if (name === 'select') for (const v of ['civil', 'military', 'building', 'other']) cueItems.push([name, v, 'snd.select.' + v]);
      else cueItems.push([name, 0, 'snd.' + name]);
    }
    const audition = el('details', { class: 'audition' },
      el('summary', { text: this.t('set.listen') }),
      el('div', { class: 'cues' }, ...cueItems.map(([name, variant, key]) => el('button', { class: 'btn', onclick: () => { a.sound.unlock(); a.sound.play(name, { variant }); } }, this.t(key)))),
      el('div', { class: 'row' }, el('span', { text: this.t('set.musicMood') }),
        ...[['calm', 'set.musicCalm'], ['development','set.musicDevelopment'], ['tension', 'set.musicTension'], ['off', 'set.musicStop']].map(([m, k]) =>
          el('button', { class: 'btn', onclick: () => { a.sound.unlock(); a.sound.hold = true; a.sound.setMood(m, true); } }, this.t(k)))));

    const keys = el('table', { class: 'keys' }, el('tbody', {}, ...ACTIONS.map((act) => {
      const btn = el('button', { class: 'btn key', text: a.keybinds.label(act.id) });
      btn.addEventListener('click', () => {
        btn.textContent = this.t('set.pressKey');
        a.capturingKey = (code) => { a.capturingKey = null; if (code !== 'Escape') a.keybinds.set(act.id, code); this.settings(); a.hud.refreshCommands(); };
      });
      return el('tr', {}, el('td', { text: this.t(act.key, { n: act.n }) }), el('td', {}, btn));
    })));

    this.frame('ui.settings',
      el('fieldset', {}, el('legend', { text: this.t('set.density') }),
        radio('density', 0, 'set.density.0'), radio('density', 1, 'set.density.1'), radio('density', 2, 'set.density.2'),
        el('p', { class: 'small', text: this.t('glo.layerNote') })),
      el('fieldset', {}, el('legend', { text: this.t('set.access') }),
        el('label', { class: 'opt' }, this.t('set.textScale') + ' ', scale, ' ', scaleVal),
        el('label',{class:'opt'},el('input',{type:'checkbox',checked:s.autoUiScale!==false,onchange:e=>{s.autoUiScale=e.target.checked;apply();}}),a.i18n.primary==='en'?'Adapt interface to large screens':'Adaptar interface a telas grandes'),
        check('pronunciation', a.speech.available() ? 'set.pronunciation' : 'set.pronunciationNone'),
        check('pauseOnEvents', 'set.pauseOnEvents')),
      el('fieldset', {}, el('legend', { text: this.t('set.sound') }),
        volume('sfxVolume', 'set.sfxVolume'), volume('musicVolume', 'set.musicVolume'),
        volume('ambienceVolume','set.ambienceVolume'), volume('alertVolume','set.alertVolume'), volume('voiceVolume','set.voiceVolume'),
        check('unitVoices','set.unitVoices'), volume('unitVoiceVolume','set.unitVoiceVolume'),
        el('p',{class:'small',text:this.t('set.unitVoiceNote')}),
        check('compactAudio','set.compactAudio'),
        el('a',{class:'btn',href:'tests/audio-scenes.html',target:'_blank',rel:'noopener',text:this.t('set.audioScenes')}),
        el('a',{class:'btn',href:'art/audio/v50/CREDITS.html',target:'_blank',rel:'noopener',text:this.t('set.audioCredits')}),
        el('label', { class: 'opt' },
          el('input', { type: 'checkbox', checked: !!s.muted, onchange: (e) => { s.muted = e.target.checked; apply(); } }),
          this.t('set.muted', { k: a.keybinds.label('mute') })),
        el('button', { class: 'btn', onclick: () => { a.sound.unlock(); a.sound.play('research'); } }, this.t('set.soundTest')),
        audition,
        el('p', { class: 'small', text: a.sound.available() ? this.t('set.soundNote') : this.t('set.soundNone') }),
        el('button', { class: 'btn link', onclick: () => this.open('history', 'h.music') }, '📜 ' + this.t('ui.learnMore'))),
      el('fieldset', {}, el('legend', { text: this.t('set.image') }),
        el('p', { class: 'small', text: this.t('set.renderScale') }),
        radio('renderScale', 'native', 'set.renderScale.native'), radio('renderScale', 'balanced', 'set.renderScale.balanced'), radio('renderScale', 'reduced', 'set.renderScale.reduced'), radio('renderScale', 'low', 'set.renderScale.low'),
        check('lightTerrain','set.lightTerrain'),
        el('p', { class: 'small', text: this.t('set.renderNote', { d: (Math.round((window.devicePixelRatio || 1) * 100) / 100).toLocaleString('pt-BR') }) })),
      el('fieldset', {}, el('legend', { text: this.t('set.controls') }),
        check('edgeScroll', 'set.edgeScroll'),
        el('label', { class: 'opt' }, this.t('set.scrollSpeed') + ' ', scroll),
        check('fullMarkers','set.fullMarkers'), check('showFps', 'set.showFps'),
        el('p', { class: 'small', text: this.t('set.miniSignals') }),
        radio('miniSignals', 'all', 'set.miniSignals.all'), radio('miniSignals', 'attacks', 'set.miniSignals.attacks'), radio('miniSignals', 'off', 'set.miniSignals.off')),
      el('fieldset', {}, el('legend', { text: this.t('set.keys') }), el('p', { class: 'small', text: this.t('set.keysHint') }), keys,
        el('button', { class: 'btn', onclick: () => { a.keybinds.reset(); this.settings(); a.hud.refreshCommands(); } }, this.t('set.keysReset'))));
  }

  // ---------------------------------------------------------------- salvamentos

  // Multijogador (rodada 32): só o anfitrião guarda, num espaço próprio, e retoma pelo cartão Multijogador; carregar uma
  // partida comum no meio dela não vale.
  mpSaves() {
    const host = this.app.net.isHost;
    this.frame('ui.saveLoad',
      el('p', { text: this.t(host ? 'mp.saveHostText' : 'mp.saveGuestText') }),
      host ? el('div', { class: 'row' },
        el('button', { class: 'btn primary', id: 'btn-mp-save', onclick: () => this.saveMultiplayer() }, this.t('mp.saveNow')),
        el('button', { class: 'btn', onclick: () => this.exportMultiplayer() }, this.t('save.export'))) : null);
  }

  saveMultiplayer() {
    const a = this.app;
    if (!a.net || !a.net.isHost) { a.hud.notify({ key: 'mp.hostOnly', level: 'info' }, true); return; }
    try { writeMpSave(a.net.saveObject()); a.hud.notify({ key: 'mp.saved', level: 'good' }, true); }
    catch (e) { a.hud.notify({ key: 'save.error', params: { msg: e.message }, level: 'warn' }, true); }
  }

  exportMultiplayer() {
    const a = this.app;
    const blob = new Blob([JSON.stringify(a.net.saveObject())], { type: 'application/json' });
    const link = el('a', { href: URL.createObjectURL(blob), download: `legado-multijogador-${a.net.room}-${Math.floor(a.g.s.tick / 10)}s.json` });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }

  saves() {
    const a = this.app;
    if (a.net) { this.mpSaves(); return; }
    const rows = SAVE_SLOTS.map((slot) => {
      const meta = readSaveMeta(slot);
      const factionName = meta?.faction && a.data.factions[meta.faction] ? this.t(a.data.factions[meta.faction].nameKey)+' · ' : '';
      const desc = meta ? `${this.t(a.data.scenarios[meta.scenarioId].titleKey)} · ${factionName}${fmtTime(meta.tick / 10)} · ${new Date(meta.savedAt).toLocaleString('pt-BR')}` : this.t('save.empty');
      return el('tr', {},
        el('th', { text: this.t('save.slot.' + slot) }),
        el('td', {},el('span',{text:desc}),meta && /^data:image\/jpeg;base64,/.test(localStorage.getItem('cls.preview.'+slot)||'') ? el('img',{class:'save-preview',alt:'',src:localStorage.getItem('cls.preview.'+slot)}) : null),
        el('td', {},
          slot !== 'auto' && a.g ? el('button', { class: 'btn', onclick: () => { this.trySave(slot); this.saves(); } }, this.t('save.save')) : null,
          meta ? el('button', { class: 'btn', onclick: () => this.tryLoad(slot) }, this.t('save.load')) : null));
    });
    const fileIn = el('input', { type: 'file', accept: '.json,application/json', 'aria-label': this.t('save.import') });
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files[0];
      if (!f) return;
      try {
        const g = deserialize(a.data, migrate(JSON.parse(await f.text())));
        this.close(); a.startLoaded(g);
      } catch (e) { a.hud && a.hud.notify({ key: 'save.error', params: { msg: e.message }, level: 'warn' }, true); }
    });
    this.frame('ui.saveLoad',
      el('table', { class: 'saves' }, el('tbody', {}, ...rows)),
      el('p', { class: 'small', text: this.t('save.note') }),
      el('div', { class: 'row' },
        a.g ? el('button', { class: 'btn', onclick: () => this.exportFile() }, this.t('save.export')) : null,
        el('label', { class: 'btn file' }, this.t('save.import'), fileIn)));
  }

  trySave(slot) {
    try {
      writeSave(this.app.g, slot, this.app.pid);
      try { const c=document.createElement('canvas');c.width=320;c.height=180;const ctx=c.getContext('2d');ctx.drawImage(this.app.renderer.canvas,0,0,320,180);localStorage.setItem('cls.preview.'+slot,c.toDataURL('image/jpeg',.65)); } catch {} 
      this.app.hud.notify({ key: 'save.done', level: 'good' }, true);
    } catch (e) {
      this.app.hud.notify({ key: 'save.error', params: { msg: e.message }, level: 'warn' }, true);
    }
  }

  tryLoad(slot) {
    try {
      const g = readSave(this.app.data, slot);
      this.close();
      this.app.startLoaded(g);
    } catch (e) {
      this.app.hud && this.app.hud.notify({ key: 'save.error', params: { msg: e.message }, level: 'warn' }, true);
    }
  }

  exportFile() {
    const blob = new Blob([serialize(this.app.g)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `legado-${this.app.g.s.scenarioId}-${Math.floor(this.app.g.s.tick / 10)}s.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------------------------------------------------------------- ajuda

  help() {
    const a = this.app;
    const lines = [...(this.app.g && this.app.g.s.civs ? ['help.civs'] : []), ...(this.app.g && this.app.g.s.relations ? ['help.relations'] : []), ...(this.app.g && this.app.g.s.eras ? ['help.eras'] : []), ...(this.app.g && this.app.g.s.map.hill ? ['help.relief'] : []), ...(this.app.g && this.app.g.data.scenarios[this.app.g.s.scenarioId].navy ? ['help.navy'] : []), ...(this.app.g && this.app.g.s.network ? ['help.network'] : []), ...(this.app.g && this.app.g.s.provinces ? ['help.cities'] : []), 'help.select', 'help.box', 'help.double', 'help.context', 'help.build', 'help.formation', 'help.counters', 'help.walls', 'help.repair', 'help.siege', 'help.scale', 'help.groups', 'help.camera', 'help.minimap', 'help.speed', 'help.sound', 'help.fertility', 'help.food', 'help.seasons', 'help.flood', 'help.climate', 'help.crafts', 'help.posts', 'help.market', 'help.victory'];
    const log = el('ol', { class: 'log' }, ...a.hud.log.slice(0, 40).map((l) => el('li', { text: `${fmtTime(l.time)} — ${this.t(l.key, l.params)}` })));
    this.frame('ui.help',
      el('ul', { class: 'help' }, ...lines.map((k) => el('li', { text: this.t(k, { pause: a.keybinds.label('pause'), idle: a.keybinds.label('idleWorker'), center: a.keybinds.label('selectCenter'), mute: a.keybinds.label('mute') }) }))),
      el('h3', { text: this.t('help.logTitle') }), log);
  }

  quit() {
    const a = this.app;
    if (a.net) {   // multijogador: o anfitrião guarda a partida ao sair; quem sai deixa a vaga para a IA
      this.frame('ui.menu',
        el('p', { text: this.t(a.net.isHost ? 'mp.quitHost' : 'mp.quitGuest') }),
        el('div', { class: 'row' },
          el('button', { class: 'btn', onclick: () => this.close() }, this.t('quit.resume')),
          el('button', { class: 'btn primary', onclick: () => { if (a.net.isHost) this.saveMultiplayer(); this.close(); a.showMenu(); } }, this.t('mp.quitNow'))));
      return;
    }
    const tut = a.g && a.g.s.mode === 'tutorial';   // o tutorial não ocupa o salvamento automático
    this.frame('ui.menu',
      el('p', { text: this.t(tut ? 'quit.textTutorial' : 'quit.text') }),
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: () => this.close() }, this.t('quit.resume')),
        el('button', { class: 'btn primary', onclick: () => { if (!tut) this.trySave('auto'); this.close(); a.showMenu(); } }, this.t(tut ? 'quit.toMenuTutorial' : 'quit.toMenu'))));
  }

  // Epílogo do capítulo: o resultado guardado das missões e o desfecho documentado, com fontes.
  epilogue(campaignId = 'first_cities') {
    const a = this.app, d = a.data, camp = d.campaigns[campaignId], ep = camp.epilogue;
    const rows = camp.missions.map((m, i) => {
      const r = missionResult(a.campaign, campaignId, m.id);
      const text = !r ? this.t('camp.st.notPlayed')
        : this.t(r.won ? 'camp.st.won' : 'camp.st.lost', { v: 'vic.' + r.victoryType + '.short', t: fmtTime(r.minutes * 60), f: 'fac.' + r.perspective });
      return el('li', {}, el('b', { text: (i + 1) + '. ' + this.t(m.titleKey) }), ' — ', text);
    });
    this.frame(ep.titleKey,
      el('div', { class: 'kind-badge kind-simulated', text: this.t('kind.simulated') }),
      el('ol', { class: 'results' }, ...rows),
      el('div', { class: 'kind-badge kind-historical', text: this.t('kind.historical') }),
      el('p', { class: 'event-text', text: this.t(ep.textKey) }),
      el('div', { class: 'refs' }, el('span', { text: this.t('ui.sources') + ': ' }),
        ...(ep.refs || []).map((r) => el('button', { class: 'btn link', onclick: () => this.open('history', r) }, '📜 ' + d.history.entries[r]['pt-BR'].title))),
      el('div', { class: 'row' },
        nextChapterOf(d, campaignId) ? el('button', { class: 'btn primary', id: 'btn-epilogue-next', onclick: () => { this.close(); a.showMenu(); a.menu.openCampaign(nextChapterOf(d, campaignId)); } }, this.t('camp.nextChapterN', { n: d.campaigns[nextChapterOf(d, campaignId)].chapter })) : null,
        el('button', { class: nextChapterOf(d, campaignId) ? 'btn' : 'btn primary', onclick: () => this.close() }, this.t('ui.continue'))),
      !nextChapterOf(d, campaignId) ? el('p', { class: 'small', text: this.t('camp.chapterDone') }) : null);
  }

  // ---------------------------------------------------------------- reino (capítulo 2)

  // As cidades da região: dono, lealdade, governador e tributo; um botão leva até cada uma.
  cities() {
    const a = this.app, g = a.g, P = a.data.provinces;
    if (!g || !g.s.provinces) { this.frame('ui.cities', el('p', { text: this.t('post.noGame') })); return; }
    const pid = a.pid, pr = g.s.provinces;
    const list = cityEntities(g).sort((a,b)=>{
      const rank=x=>x.owner===pid?x.city.loyalty:200;
      return rank(a)-rank(b)||a.id-b.id;
    }).map(b=>cityCard(a,b,()=>{this.close();a.renderer.cam.centerOn(b.x+2,b.y+2);a.selection=new Set([b.id]);a.selectionChanged();}));
    this.frame('ui.cities',
      el('p', { text: this.t('cities.intro') }),
      el('p', { class: 'small', text: this.t(frontCities(g) ? 'ui.cityHeld.fr' : 'ui.cityHeld', { n: citiesHeld(g, pid), need: pr.ids.length }) + (hasEmpireVictory(g) ? ' · ' + this.t(frontCities(g) ? 'ui.empireNeed.fr' : 'ui.empireNeed', { n: empireNeed(g), s: P.empire.hold }) : '') }),
      tradePanel(a),el('ul', { class: 'kingdom-grid' }, ...list),
      el('button', { class: 'btn link', onclick: () => this.open('history', P.historyRef) }, '📜 ' + this.t('ui.learnMore')));
  }

  // Evento de campanha: distingue fato documentado, contexto e simulação.
  campaignEvent(ev) {
    const refs = ev.refs || [];
    const a = this.app, d = a.data;
    // Evento de encerramento (tutorial): seguir no mapa ou voltar ao menu para jogar.
    const buttons = ev.end
      ? [el('button', { class: 'btn', onclick: () => this.close() }, this.t('tut.keepPlaying')),
        el('button', { class: 'btn primary', onclick: () => { this.close(); a.showMenu(); } }, this.t('tut.toMenu'))]
      : [el('button', { class: 'btn primary', onclick: () => this.close() }, this.t('ui.continue'))];
    // Parâmetros das duas perspectivas ({you}, {rival}, {ruler}) e do resultado anterior ({prev}).
    const cp = a.g ? campaignParams(a.g, a.pid) : {};
    const pv = a.g && a.g.s.campaign && a.g.s.campaign.prev;
    const chp = a.g && a.g.s.campaign && a.g.s.campaign.chapterPrev;
    if (chp && !pv) cp.prev = 'fac.' + chp.faction;   // o que ficou do capítulo anterior
    if (pv) { cp.prev = pv.perspective ? 'fac.' + pv.perspective : ''; cp.result = pv.won ? this.t('camp.result.won', { v: 'vic.' + pv.victoryType + '.short', t: fmtTime(pv.minutes * 60) }) : this.t('camp.result.lost', { t: fmtTime(pv.minutes * 60) }); }
    this.frame(ev.titleKey,
      el('div', { class: 'kind-badge kind-' + ev.kind, text: this.t('kind.' + ev.kind) }),
      el('p', { class: 'event-text', text: this.t(ev.textKey, { help: a.keybinds.label('help'), ...cp }) }),
      refs.length ? el('div', { class: 'refs' }, el('span', { text: this.t('ui.sources') + ': ' }),
        ...refs.map((r) => el('button', { class: 'btn link', onclick: () => this.open('history', r) }, '📜 ' + (d.history.entries[r]['pt-BR'].title)))) : null,
      el('div', { class: 'row' }, ...buttons));
  }
}


