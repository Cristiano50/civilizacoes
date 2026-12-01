// Perfil local do jogador (separado dos salvamentos de partida):
// ajustes e glossário pessoal de termos em inglês encontrados.

const SETTINGS = 'cls.settings';
const GLOSSARY = 'cls.glossary';

export const DEFAULT_SETTINGS = {
  density: 2,            // 0 = sem inglês, 1 = palavras, 2 = palavras e frases
  textScale: 1,
  autoUiScale: true,
  pronunciation: true,
  edgeScroll: true,
  scrollSpeed: 1,
  pauseOnEvents: true,
  showFps: false,
  fullMarkers: false,
  lightTerrain: false,
  miniSignals: 'all',     // sinais no minimapa: all, attacks (só ataque e inimigos à vista) ou off
  renderScale: 'native', // native = resolução da tela; reduced = até 1,5×; low = 1×
  sfxVolume: 0.7,        // 0–1
  musicVolume: 0.4,      // 0–1
  ambienceVolume: 0.45,
  alertVolume: 0.85,
  voiceVolume: 0.85,
  unitVoices: true,
  unitVoiceVolume: 0.65,
  compactAudio: false,
  muted: false,
};

function read(key, fallback) {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { return { ...fallback }; }
}

function write(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* armazenamento indisponível */ }
}

export function loadSettings() { return read(SETTINGS, DEFAULT_SETTINGS); }
export function saveSettings(s) { write(SETTINGS, s); }

// Progresso da campanha (core/progress.js): resultado de cada missão, guardado fora da
// partida. `key` só muda nos testes, para não tocar no progresso de quem joga.
const CAMPAIGN = 'cls.campaign';
export function loadCampaign(key = CAMPAIGN) { return read(key, { missions: {} }); }
export function saveCampaign(p, key = CAMPAIGN) { write(key, p); }
export function clearCampaign(key = CAMPAIGN) { try { localStorage.removeItem(key); } catch { /* armazenamento indisponível */ } }

// Mapas criados no ambiente de mapas da partida livre (rodada 55; core/map-library.js): nome, tipo, tamanho, relevo,
// ajustes e a semente do desenho. `key` só muda nos testes.
const MAPS = 'cls.maps';
export function loadMaps(key = MAPS) { const v = read(key, { maps: [] }); return Array.isArray(v.maps) ? v.maps : []; }
export function saveMaps(list, key = MAPS) { write(key, { maps: list }); }

export class Glossary {
  constructor() {
    this.terms = read(GLOSSARY, {});
  }

  record(key) {
    const t = this.terms[key] || (this.terms[key] = { n: 0, first: Date.now() });
    t.n++;
    t.last = Date.now();
    if (!this._pending) {
      this._pending = true;
      setTimeout(() => { this._pending = false; write(GLOSSARY, this.terms); }, 1500);
    }
  }

  clear() {
    this.terms = {};
    write(GLOSSARY, this.terms);
  }
}
