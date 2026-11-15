// Atalhos configuráveis (KeyboardEvent.code). Salvos no perfil local do jogador.

export const ACTIONS = [
  { id: 'camUp', key: 'key.camUp', def: 'ArrowUp' },
  { id: 'camDown', key: 'key.camDown', def: 'ArrowDown' },
  { id: 'camLeft', key: 'key.camLeft', def: 'ArrowLeft' },
  { id: 'camRight', key: 'key.camRight', def: 'ArrowRight' },
  { id: 'pause', key: 'key.pause', def: 'KeyP' },
  { id: 'speedUp', key: 'key.speedUp', def: 'Equal' },
  { id: 'speedDown', key: 'key.speedDown', def: 'Minus' },
  { id: 'idleWorker', key: 'key.idleWorker', def: 'Period' },
  { id: 'lastAlert', key: 'key.lastAlert', def: 'Space' },
  { id: 'selectCenter', key: 'key.selectCenter', def: 'KeyH' },
  { id: 'cancel', key: 'key.cancel', def: 'Escape' },
  { id: 'help', key: 'key.help', def: 'F1' },
  { id: 'history', key: 'key.history', def: 'F2' },
  { id: 'glossary', key: 'key.glossary', def: 'F3' },
  { id: 'objectives', key: 'key.objectives', def: 'F4' },
  { id: 'quicksave', key: 'key.quicksave', def: 'F5' },
  { id: 'quickload', key: 'key.quickload', def: 'F9' },
  { id: 'debug', key: 'key.debug', def: 'Backquote' },
  { id: 'mute', key: 'key.mute', def: 'KeyM' },
  { id: 'cmd0', key: 'key.cmd', n: 1, def: 'KeyQ' },
  { id: 'cmd1', key: 'key.cmd', n: 2, def: 'KeyW' },
  { id: 'cmd2', key: 'key.cmd', n: 3, def: 'KeyE' },
  { id: 'cmd3', key: 'key.cmd', n: 4, def: 'KeyR' },
  { id: 'cmd4', key: 'key.cmd', n: 5, def: 'KeyT' },
  { id: 'cmd5', key: 'key.cmd', n: 6, def: 'KeyA' },
  { id: 'cmd6', key: 'key.cmd', n: 7, def: 'KeyS' },
  { id: 'cmd7', key: 'key.cmd', n: 8, def: 'KeyD' },
  { id: 'cmd8', key: 'key.cmd', n: 9, def: 'KeyF' },
  { id: 'cmd9', key: 'key.cmd', n: 10, def: 'KeyG' },
];

const STORE = 'cls.keybinds';

export class Keybinds {
  constructor() {
    this.map = Object.fromEntries(ACTIONS.map((a) => [a.id, a.def]));
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
      for (const [k, v] of Object.entries(saved)) if (k in this.map) this.map[k] = v;
    } catch { /* perfil indisponível: usa padrões */ }
  }

  actionFor(code) {
    for (const [id, c] of Object.entries(this.map)) if (c === code) return id;
    return null;
  }

  set(id, code) {
    const other = this.actionFor(code);
    if (other && other !== id) this.map[other] = this.map[id];   // troca para não duplicar
    this.map[id] = code;
    this.save();
  }

  reset() {
    this.map = Object.fromEntries(ACTIONS.map((a) => [a.id, a.def]));
    this.save();
  }

  save() {
    try { localStorage.setItem(STORE, JSON.stringify(this.map)); } catch { /* ignore */ }
  }

  label(id) {
    return keyLabel(this.map[id]);
  }
}

export function keyLabel(code) {
  if (!code) return '';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Equal: '=', Minus: '-', Period: '.', Escape: 'Esc', Backquote: '`', Space: 'Espaço' }[code] || code;
}
