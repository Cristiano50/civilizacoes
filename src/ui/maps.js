import {previewRelief} from './journey.js';
// Rodada 55: o ambiente de mapas da partida livre, numa janela sobre o menu (como o globo das civilizações). Três partes:
// o sorteio (o jogo escolhe um dos mapas prontos e só conta qual ao começar), os mapas prontos (core/map-library.js) e os
// mapas da pessoa, que ela cria, renomeia, edita e apaga, guardados no perfil (ui/profile.js, cls.maps). A escolha volta
// por onPick como { kind: 'random' }, { kind: 'ready', id } ou { kind: 'mine', id }.
import { el } from './dom.js';
import { createGame } from '../core/state.js';
import { Minimap } from '../render/minimap.js';
import { READY_MAPS, MAP_SIZES, MAP_VARIANTS, MAP_RELIEFS, MAP_TUNE, mapAvailable, mapOptions, mapSizeFor, cleanMapDef, cleanTune } from '../core/map-library.js';
import { loadMaps, saveMaps } from './profile.js';

const tr = (a, pt, en) => (a.i18n.primary === 'en' ? en : pt);

export const DEFAULT_MAP = { kind: 'ready', id: 'meanders' };

export function myMaps(key) { return loadMaps(key).map(cleanMapDef).filter(Boolean); }

// A definição do mapa escolhido, ou null no sorteio (ou se o mapa da pessoa foi apagado).
export function choiceDef(choice, maps = myMaps()) {
  if (!choice || choice.kind === 'random') return null;
  if (choice.kind === 'mine') return maps.find((m) => m.id === choice.id) || null;
  return READY_MAPS.find((m) => m.id === choice.id) || null;
}
export const mapName = (a, def) => (!def ? tr(a, 'Aleatório', 'Random') : Array.isArray(def.name) ? tr(a, def.name[0], def.name[1]) : def.name);
const mapText = (a, def) => (Array.isArray(def.text) ? tr(a, def.text[0], def.text[1]) : '');

const TUNE_TEXT = {
  river: { narrow: ['Rio estreito', 'Narrow river'], wide: ['Rio largo', 'Broad river'] },
  bends: { straight: ['Rio reto', 'Straight river'], gentle: ['Curvas suaves', 'Gentle bends'] },
  fords: { few: ['Poucos vaus', 'Few fords'], many: ['Muitos vaus', 'Many fords'] },
  marsh: { none: ['Sem pântanos', 'No marshes'], few: ['Poucos pântanos', 'Few marshes'], many: ['Muitos pântanos', 'Many marshes'] },
  woods: { few: ['Pouca madeira', 'Little wood'], many: ['Muita madeira', 'Plenty of wood'] },
  hills: { few: ['Poucas colinas', 'Few hills'], many: ['Muitas colinas', 'Many hills'] },
};
// Tamanho, tipo, relevo e ajustes, em palavras. O tamanho é o da partida com essas cidades.
export function mapTags(a, def, scn) {
  const t = (k) => a.i18n.t(k), size = mapSizeFor(def, scn);
  const tags = [t('menu.mapSize.' + size), t('map.variant.' + def.variant), t('menu.relief.' + (MAP_RELIEFS.includes(def.relief) ? def.relief : 'hills'))];
  for (const [k, v] of Object.entries(cleanTune(def.tune))) if (TUNE_TEXT[k] && TUNE_TEXT[k][v] && !(k === 'hills' && def.relief !== 'hills')) tags.push(tr(a, ...TUNE_TEXT[k][v]));
  return tags;
}

// A prévia de um mapa: a mesma partida que o jogo cria, no minimapa, com as cidades marcadas (a do lado escolhido maior).
export function drawMapPreview(canvas, a, scenarioId, opts, side = 1) {
  const W = canvas.width, H = canvas.height;
  const g = createGame(a.data, scenarioId, opts), m = new Minimap(canvas);
  m.w = W; m.h = H; m.layout(g.s.map); m.rebuild(g, 1, true,true);
  const x = canvas.getContext('2d');
  x.clearRect(0, 0, W, H); x.fillStyle = '#202a27'; x.fillRect(0, 0, W, H);
  x.save(); x.translate(m.ox, m.oy); x.transform(m.k, m.k / 2, -m.k, m.k / 2, 0, 0); x.imageSmoothingEnabled = true; x.filter='blur(.7px)'; x.drawImage(m.buf, 0, 0); x.filter='none'; x.restore();
  previewRelief(x,g.s.map,(xx,yy)=>m.toMini(xx,yy));
  const r = Math.max(3.5, W / 70);
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.type === 'center') {
    const p = m.toMini(e.x + 1.5, e.y + 1.5), me = e.owner === side;
    x.beginPath(); x.arc(p.x, p.y, me ? r * 1.5 : r, 0, Math.PI * 2); x.fillStyle = me ? '#f2d28b' : '#526d75'; x.fill();
    x.strokeStyle = '#17201f'; x.lineWidth = Math.max(1.5, r / 3); x.stroke();
  }
  return g;
}
// O sorteio não mostra o mapa: um dado no lugar dele.
export function drawRandomPreview(canvas, a) {
  const W = canvas.width, H = canvas.height, x = canvas.getContext('2d');
  x.clearRect(0, 0, W, H); x.fillStyle = '#202a27'; x.fillRect(0, 0, W, H);
  x.save(); x.translate(W / 2, H / 2);
  x.beginPath(); x.moveTo(0, -H * 0.36); x.lineTo(W * 0.3, 0); x.lineTo(0, H * 0.36); x.lineTo(-W * 0.3, 0); x.closePath();
  x.fillStyle = '#3a4a3f'; x.fill(); x.strokeStyle = '#a28d60'; x.lineWidth = Math.max(2, W / 120); x.stroke();
  x.fillStyle = '#f2d28b'; x.font = `bold ${Math.round(H * 0.32)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 0, H * 0.02);
  x.restore();
  x.fillStyle = '#cabb9c'; x.font = `${Math.max(11, Math.round(H / 14))}px sans-serif`; x.textAlign = 'center';
  x.fillText(tr(a, 'Mapa sorteado ao começar', 'Map drawn at the start'), W / 2, H - Math.max(10, H / 14));
}

// A janela. opts: scenarioId (o cenário das cidades escolhidas), seed (a semente da partida, que desenha os mapas
// prontos), side (o lado do jogador), current (a escolha de agora), onPick(escolha), opener (o botão que abriu, para
// devolver o foco), storageKey (só nos testes).
export function openMaps(a, opts = {}) {
  const d = a.data, scenarioId = opts.scenarioId || 'free_procedural', scn = d.scenarios[scenarioId];
  const key = opts.storageKey, side = opts.side || 1, seed = Number(opts.seed) >>> 0 || 1;
  let current = opts.current || DEFAULT_MAP, closed = false, focusAfter = null;
  const queue = [];
  let busy = false;
  const pump = () => {
    if (closed || !queue.length) { busy = false; return; }
    busy = true;
    const job = queue.shift();
    try { job(); } catch (e) { /* uma prévia que falha não fecha a janela */ }
    setTimeout(pump, 0);
  };
  const later = (fn) => { queue.push(fn); if (!busy) { busy = true; setTimeout(pump, 0); } };
  const close = () => {
    if (closed) return; closed = true; queue.length = 0;
    window.removeEventListener('keydown', onKey, true); overlay.remove();
    if (opts.opener && opts.opener.isConnected) opts.opener.focus();
  };
  const pick = (choice) => { current = choice; if (opts.onPick) opts.onPick(choice); close(); };
  const body = el('div', { class: 'maps-body' });
  const overlay = el('div', { class: 'maps-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr(a, 'Mapas da partida livre', 'Free-play maps') },
    el('div', { class: 'maps-box' },
      el('div', { class: 'maps-head' },
        el('h2', { text: tr(a, 'Mapas da partida livre', 'Free-play maps') }),
        el('button', { class: 'btn x', type: 'button', id: 'maps-close', 'aria-label': tr(a, 'Fechar', 'Close'), onclick: close }, '✕')),
      body));
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    if (e.target && e.target.closest && e.target.closest('.map-rename, .map-confirm')) return;   // quem renomeia ou confirma trata o Esc
    e.preventDefault(); e.stopPropagation(); close();
  };
  window.addEventListener('keydown', onKey, true);
  document.body.append(overlay);

  const cities = scn.players.length;
  const thumb = (def) => {
    const c = el('canvas', { width: 240, height: 144, class: 'map-thumb', role: 'img', 'aria-label': tr(a, 'Prévia do mapa ', 'Preview of map ') + mapName(a, def) });
    if (!def) { drawRandomPreview(c, a); return c; }
    if (!mapAvailable(def, scn)) { drawRandomPreview(c, a); const x = c.getContext('2d'); x.fillStyle = 'rgba(20,24,22,.82)'; x.fillRect(0, 0, c.width, c.height); return c; }
    later(() => { if (c.isConnected) drawMapPreview(c, a, scenarioId, { seed, ...mapOptions(def, scn) }, side); });
    return c;
  };
  const same = (choice) => current && choice.kind === current.kind && (choice.kind === 'random' || choice.id === current.id);
  const card = (choice, def, extra = []) => {
    const ok = !def || mapAvailable(def, scn), chosen = same(choice);
    const name = el('h4', { text: mapName(a, def) });
    const node = el('article', { class: 'map-card' + (chosen ? ' chosen' : '') + (ok ? '' : ' unavailable'), 'data-map': choice.kind + ':' + (choice.id || 'random') },
      thumb(def), name,
      def ? el('p', { class: 'map-tags' }, ...mapTags(a, def, scn).map((t) => el('span', { text: t }))) : el('p', { class: 'map-tags' }, el('span', { text: tr(a, 'Tipo, tamanho e relevo sorteados', 'Type, size and relief drawn') })),
      el('p', { class: 'small', text: !def ? tr(a, 'O jogo sorteia um dos mapas prontos que servem a essas cidades. Você só descobre qual na revisão da partida.', 'The game draws one of the ready maps that suit these cities. You only find out which in the match review.') : def.text ? mapText(a, def) : tr(a, 'Desenho guardado: a mesma terra a cada partida.', 'Saved layout: the same land in every match.') }),
      ok ? null : el('p', { class: 'small map-note', text: tr(a, `Só para duas cidades (você escolheu ${cities}).`, `Two cities only (you chose ${cities}).`) }),
      el('div', { class: 'map-actions' },
        el('button', { class: 'btn' + (chosen ? '' : ' primary'), type: 'button', disabled: !ok, 'data-act': 'pick', onclick: () => pick(choice) }, chosen ? tr(a, '✓ Escolhido', '✓ Chosen') : tr(a, 'Escolher', 'Choose')),
        ...extra));
    node.nameEl = name;
    return node;
  };

  // ------------------------------------------------------------------ a lista
  const showList = (focusId = null) => {
    const mine = myMaps(key);
    const readyCards = READY_MAPS.map((def) => card({ kind: 'ready', id: def.id }, def, [
      el('button', { class: 'btn', type: 'button', 'data-act': 'copy', onclick: () => showEditor({ ...def, id: '', name: tr(a, 'Meu ', 'My ') + mapName(a, def), seed: (seed ^ 0x5bd1e995) >>> 0 }) }, tr(a, 'Criar a partir deste', 'Create from this'))]));
    const mineCards = mine.map((def) => {
      const c = card({ kind: 'mine', id: def.id }, def);
      const actions = c.querySelector('.map-actions');
      actions.append(
        el('button', { class: 'btn', type: 'button', 'data-act': 'rename', onclick: () => rename(c, def) }, tr(a, 'Renomear', 'Rename')),
        el('button', { class: 'btn', type: 'button', 'data-act': 'edit', onclick: () => showEditor(def) }, tr(a, 'Editar', 'Edit')),
        el('button', { class: 'btn', type: 'button', 'data-act': 'delete', onclick: () => confirmDelete(c, def) }, tr(a, 'Apagar', 'Delete')));
      return c;
    });
    const create = el('article', { class: 'map-card map-new' },
      el('div', { class: 'map-plus', 'aria-hidden': 'true', text: '+' }),
      el('h4', { text: tr(a, 'Criar mapa', 'Create map') }),
      el('p', { class: 'small', text: tr(a, 'Escolha o tipo, o tamanho, o rio, os vaus, os pântanos, os bosques e as colinas, veja o desenho e guarde com um nome.', 'Choose the type, size, river, fords, marshes, woods and hills, see the layout and save it with a name.') }),
      el('div', { class: 'map-actions' }, el('button', { class: 'btn primary', type: 'button', id: 'maps-create', onclick: () => showEditor(null) }, tr(a, 'Criar mapa', 'Create map'))));
    body.replaceChildren(
      el('p', { class: 'small', text: tr(a, `Mapas para ${cities} cidades. Os mapas prontos mudam de desenho a cada partida, pela semente; os seus guardam o desenho que você viu.`, `Maps for ${cities} cities. Ready maps change layout every match, by the seed; yours keep the layout you saw.`) }),
      el('section', { class: 'maps-section' }, el('h3', { text: tr(a, 'Sorteio', 'Random') }), el('div', { class: 'maps-grid' }, card({ kind: 'random' }, null))),
      el('section', { class: 'maps-section' }, el('h3', { text: tr(a, 'Mapas prontos', 'Ready maps') }), el('div', { class: 'maps-grid' }, ...readyCards)),
      el('section', { class: 'maps-section', id: 'maps-mine' }, el('h3', { text: tr(a, 'Meus mapas', 'My maps') }),
        mine.length ? null : el('p', { class: 'small', text: tr(a, 'Você ainda não criou nenhum mapa.', 'You have not created any maps yet.') }),
        el('div', { class: 'maps-grid' }, ...mineCards, create)));
    const target = focusId ? body.querySelector(`[data-map="mine:${focusId}"] [data-act="pick"]`) : body.querySelector('.map-card.chosen [data-act="pick"]') || body.querySelector('[data-act="pick"]');
    (target || overlay.querySelector('#maps-close')).focus();
  };

  const store = (list) => saveMaps(list, key);
  const rename = (cardNode, def) => {
    const input = el('input', { type: 'text', maxlength: '40', value: def.name, 'aria-label': tr(a, 'Novo nome do mapa', 'New map name') });
    const box = el('div', { class: 'map-rename' }, input,
      el('button', { class: 'btn primary', type: 'button', onclick: () => done(true) }, tr(a, 'Salvar nome', 'Save name')),
      el('button', { class: 'btn', type: 'button', onclick: () => done(false) }, tr(a, 'Cancelar', 'Cancel')));
    const done = (save) => {
      const name = input.value.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (save && name) {
        const list = myMaps(key).map((m) => (m.id === def.id ? { ...m, name, updated: Date.now() } : m));
        store(list); if (opts.onChange) opts.onChange();
      }
      showList(def.id);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });
    cardNode.nameEl.replaceWith(box);
    input.focus(); input.select();
  };
  const confirmDelete = (cardNode, def) => {
    const actions = cardNode.querySelector('.map-actions');
    const keep = el('button', { class: 'btn', type: 'button', onclick: () => showList(def.id) }, tr(a, 'Manter', 'Keep'));
    const box = el('div', { class: 'map-confirm', role: 'alertdialog', 'aria-label': tr(a, 'Apagar mapa', 'Delete map') },
      el('p', { text: tr(a, `Apagar “${def.name}”? Não dá para desfazer.`, `Delete “${def.name}”? This cannot be undone.`) }),
      el('button', { class: 'btn danger', type: 'button', onclick: () => {
        store(myMaps(key).filter((m) => m.id !== def.id));
        if (current.kind === 'mine' && current.id === def.id) { current = DEFAULT_MAP; if (opts.onPick) opts.onPick(DEFAULT_MAP); }
        if (opts.onChange) opts.onChange();
        showList();
      } }, tr(a, 'Apagar', 'Delete')), keep);
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); showList(def.id); } });
    actions.replaceWith(box);
    keep.focus();
  };

  // ------------------------------------------------------------------ o editor
  const levelText = {
    river: { narrow: ['Estreito', 'Narrow'], normal: ['Do tipo', 'As the type'], wide: ['Largo', 'Broad'] },
    bends: { straight: ['Retas', 'Straight'], gentle: ['Suaves', 'Gentle'], normal: ['Do tipo', 'As the type'] },
    fords: { few: ['Poucos', 'Few'], normal: ['Do tipo', 'As the type'], many: ['Muitos', 'Many'] },
    marsh: { none: ['Nenhum', 'None'], few: ['Poucos', 'Few'], normal: ['Do tipo', 'As the type'], many: ['Muitos', 'Many'] },
    woods: { few: ['Poucos', 'Few'], normal: ['Do tipo', 'As the type'], many: ['Muitos', 'Many'] },
    hills: { few: ['Poucas', 'Few'], normal: ['Do tipo', 'As the type'], many: ['Muitas', 'Many'] },
  };
  const tuneLabel = { river: ['Largura do rio', 'River width'], bends: ['Curvas do rio', 'River bends'], fords: ['Vaus', 'Fords'], marsh: ['Pântanos', 'Marshes'], woods: ['Bosques', 'Woods'], hills: ['Colinas soltas', 'Scattered hills'] };
  const showEditor = (from) => {
    const editing = !!(from && from.id);
    const base = from || { variant: 'meanders', size: 96, relief: 'tactical', tune: {}, seed: (seed ^ 0x2f6b) >>> 0 };
    const count = myMaps(key).length;
    const field = (label, control) => el('label', { class: 'setup-field' }, label, control);
    const select = (id, options, value) => el('select', { id }, ...options.map(([v, text]) => el('option', { value: v, selected: v === value }, text)));
    const nameIn = el('input', { id: 'map-new-name', type: 'text', maxlength: '40', value: editing || from ? (from.name ? (Array.isArray(from.name) ? mapName(a, from) : from.name) : '') : tr(a, 'Meu mapa ', 'My map ') + (count + 1) });
    const variantSel = select('map-new-variant', MAP_VARIANTS.map((v) => [v, a.i18n.t('map.variant.' + v)]), base.variant);
    const sizeSel = select('map-new-size', MAP_SIZES.map((n) => [String(n), a.i18n.t('menu.mapSize.' + n)]), String(base.size));
    const reliefSel = select('map-new-relief', MAP_RELIEFS.map((r) => [r, a.i18n.t('menu.relief.' + r)]), MAP_RELIEFS.includes(base.relief) ? base.relief : 'hills');
    const tune = cleanTune(base.tune);
    const tuneSels = Object.fromEntries(Object.entries(MAP_TUNE).map(([k, levels]) => [k, select('map-new-' + k, levels.map((l) => [l, tr(a, ...levelText[k][l])]), tune[k] || 'normal')]));
    const seedIn = el('input', { id: 'map-new-seed', type: 'text', inputmode: 'numeric', value: String(base.seed >>> 0), 'aria-label': tr(a, 'Semente do desenho', 'Layout seed') });
    const canvas = el('canvas', { width: 520, height: 320, class: 'map-editor-preview', role: 'img', 'aria-label': tr(a, 'Prévia do mapa que você está criando', 'Preview of the map you are creating') });
    const caption = el('p', { class: 'small', 'aria-live': 'polite' });
    const message = el('p', { class: 'small map-note', 'aria-live': 'polite' });
    const current_ = () => cleanMapDef({ id: editing ? from.id : '', name: nameIn.value, variant: variantSel.value, size: Number(sizeSel.value), relief: reliefSel.value,
      seed: Number(String(seedIn.value).replace(/\D/g, '')) || 1, tune: Object.fromEntries(Object.entries(tuneSels).map(([k, s]) => [k, s.value])), created: editing ? from.created : 0, updated: 0 });
    let timer = 0;
    const redraw = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (closed || !canvas.isConnected) return;
        const def = current_();
        tuneSels.hills.disabled = reliefSel.value !== 'hills';   // as colinas soltas são do relevo de colinas e passos
        if (!def) { caption.textContent = tr(a, 'Escolha os campos do mapa.', 'Fill in the map fields.'); return; }
        if (!mapAvailable(def, scn)) { drawRandomPreview(canvas, a); caption.textContent = tr(a, `Este tipo é só para duas cidades (a partida escolhida tem ${cities}). O mapa pode ser guardado e usado numa partida de duas.`, `This type is for two cities only (the chosen match has ${cities}). The map can be saved and used in a two-city match.`); return; }
        try {
          const g = drawMapPreview(canvas, a, scenarioId, { seed, ...mapOptions(def, scn) }, side);
          const grown = g.s.map.w !== def.size ? tr(a, ` Com ${cities} cidades o mapa cresce para ${g.s.map.w} × ${g.s.map.h}.`, ` With ${cities} cities the map grows to ${g.s.map.w} × ${g.s.map.h}.`) : '';
          caption.textContent = tr(a, `Desenho ${def.seed} · ${g.s.map.w} × ${g.s.map.h} · ${cities} cidades.`, `Layout ${def.seed} · ${g.s.map.w} × ${g.s.map.h} · ${cities} cities.`) + grown;
        } catch (e) { caption.textContent = tr(a, 'Prévia indisponível para esta combinação.', 'Preview unavailable for these settings.'); }
      }, 120);
    };
    const roll = el('button', { class: 'btn', type: 'button', id: 'map-new-roll', onclick: () => { seedIn.value = String(Math.floor(Math.random() * 1e9)); redraw(); } }, tr(a, 'Sortear outro desenho', 'Roll another layout'));
    const save = (andPick) => {
      const def = current_();
      if (!def) return;
      if (!nameIn.value.trim()) { message.textContent = tr(a, 'Dê um nome ao mapa.', 'Give the map a name.'); nameIn.focus(); return; }
      const list = myMaps(key), now = Date.now();
      let id = editing ? from.id : '';
      if (editing && list.some((m) => m.id === id)) store(list.map((m) => (m.id === id ? { ...def, id, created: m.created || now, updated: now } : m)));
      else { id = 'm' + now.toString(36) + Math.floor(Math.random() * 1296).toString(36); store([...list, { ...def, id, created: now, updated: now }]); }
      if (opts.onChange) opts.onChange();
      if (andPick && mapAvailable(def, scn)) pick({ kind: 'mine', id });
      else showList(id);
    };
    const form = el('div', { class: 'map-editor-form' },
      field(tr(a, 'Nome', 'Name'), nameIn),
      el('div', { class: 'map-editor-row' }, field(tr(a, 'Tipo', 'Type'), variantSel), field(tr(a, 'Tamanho', 'Size'), sizeSel), field(tr(a, 'Relevo', 'Relief'), reliefSel)),
      el('div', { class: 'map-editor-row' }, ...['river', 'bends', 'fords'].map((k) => field(tr(a, ...tuneLabel[k]), tuneSels[k]))),
      el('div', { class: 'map-editor-row' }, ...['marsh', 'woods', 'hills'].map((k) => field(tr(a, ...tuneLabel[k]), tuneSels[k]))),
      el('div', { class: 'map-editor-row map-seed-row' }, field(tr(a, 'Semente do desenho', 'Layout seed'), seedIn), roll),
      el('p', { class: 'small', text: tr(a, 'O mapa sai dos mesmos geradores das partidas, espelhado ou girado para as cidades começarem iguais. Os bosques valem nos mapas de duas e quatro cidades, e as colinas soltas, no relevo de colinas e passos.', 'The map comes from the same generators as every match, mirrored or rotated so the cities start equal. Woods apply to two- and four-city maps, and scattered hills to the hills-and-passes relief.') }),
      message);
    body.replaceChildren(
      el('button', { class: 'btn', type: 'button', id: 'maps-back', onclick: () => showList(editing ? from.id : null) }, tr(a, '← Voltar aos mapas', '← Back to maps')),
      el('h3', { text: editing ? tr(a, 'Editar mapa', 'Edit map') : tr(a, 'Criar mapa', 'Create map') }),
      el('div', { class: 'map-editor' }, form, el('div', { class: 'map-editor-side' }, canvas, caption)),
      el('div', { class: 'map-editor-actions' },
        el('button', { class: 'btn', type: 'button', onclick: () => showList(editing ? from.id : null) }, tr(a, 'Cancelar', 'Cancel')),
        el('button', { class: 'btn', type: 'button', id: 'map-new-save', onclick: () => save(false) }, tr(a, 'Salvar', 'Save')),
        el('button', { class: 'btn primary', type: 'button', id: 'map-new-save-pick', onclick: () => save(true) }, tr(a, 'Salvar e escolher', 'Save and choose'))));
    body.scrollTop = 0;   // o editor começa do topo, não na rolagem da lista
    for (const c of [variantSel, sizeSel, reliefSel, ...Object.values(tuneSels)]) c.addEventListener('change', redraw);
    seedIn.addEventListener('input', redraw);
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(false); } });
    redraw();
    nameIn.focus(); nameIn.select();
  };

  if (opts.create) showEditor(null); else showList();
  return { close, overlay, showEditor, showList };
}
