// Localização. Todos os textos visíveis vêm de data/locales/<idioma>.json.
// O idioma principal é pt-BR; o inglês é uma camada educativa opcional
// (termos marcados em data/locales/edu.json), exibida junto ao português.
// Para acrescentar um idioma: criar data/locales/<código>.json com as mesmas chaves
// e registrá-lo em data/locales/index.json.

// Arquivos de código verificados pelos testes de conteúdo (chaves existentes).
export const SOURCE_FILES = [
  'src/core/commands.js', 'src/core/systems.js', 'src/core/rules.js', 'src/core/trade.js', 'src/core/diplomacy.js', 'src/core/seasons.js',
  'src/ui/hud.js', 'src/ui/panels.js', 'src/ui/menu.js', 'src/ui/dom.js', 'src/ui/tutorial.js', 'src/main.js',
  'src/input/keybinds.js', 'src/input/input.js', 'src/render/renderer.js',
];

export class I18n {
  constructor(dicts, edu, primary = 'pt-BR', learning = 'en') {
    this.dicts = dicts;
    this.edu = edu;
    this.primary = primary;
    this.learning = learning;
    this.density = 2;          // 0 desligado, 1 palavras, 2 palavras + frases
    this.onTerm = null;        // callback (glossário) quando um termo educativo é exibido
  }

  has(key) { return key in this.dicts[this.primary]; }

  t(key, params, lang = this.primary) {
    const d = this.dicts[lang] || this.dicts[this.primary];
    let s = d[key];
    if (s === undefined) {
      s = this.dicts[this.primary][key];
      if (s === undefined) return `⟨${key}⟩`;
    }
    if (params) s = s.replace(/\{(\w+)\}/g, (_, p) => this.formatParam(params[p], lang));
    return s;
  }

  formatParam(v, lang) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'string' && v in this.dicts[this.primary]) return this.t(v, null, lang);
    if (typeof v === 'object') {
      return Object.entries(v).map(([r, n]) => `${n} ${this.t('res.' + r, null, lang)}`).join(', ');
    }
    return String(v);
  }

  eduLevel(key) {
    const t = this.edu.terms[key];
    return t ? t.level : 0;
  }

  // Deve exibir a tradução em inglês junto do português?
  showsLearning(key) {
    const lvl = this.eduLevel(key);
    return lvl > 0 && lvl <= this.density;
  }

  // Par bilíngue: { main, learn|null }. Registra o termo no glossário.
  pair(key, params, record = true) {
    const main = this.t(key, params);
    if (!this.showsLearning(key)) return { main, learn: null };
    const learn = this.t(key, params, this.learning);
    if (record && this.onTerm) this.onTerm(key);
    return { main, learn };
  }
}

export async function loadLocales(base = '') {
  const get = async (p) => (await fetch(base + p)).json();
  const index = await get('data/locales/index.json');
  const dicts = {};
  for (const lang of [index.primary, ...index.learning]) dicts[lang] = await get(`data/locales/${lang}.json`);
  const edu = await get('data/locales/edu.json');
  return new I18n(dicts, edu, index.primary, index.learning[0]);
}
