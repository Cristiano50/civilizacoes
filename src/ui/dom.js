// Utilitários de DOM e o componente bilíngue (português + inglês educativo).

import { RESOURCES } from '../core/constants.js';

export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}

// Ícones simples desenhados em SVG (recursos temporários do protótipo).
const bronze=(path)=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#d9b67a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
export const ICONS = {
 scroll:bronze('<path fill="#665035" d="M6 4h13v14H6z"/><path d="M6 4C1 2 1 8 6 7M6 17c-4-1-4 4 0 4h12c3 0 3-4 1-4M9 8h7M9 11h7M9 14h4"/>'),
 map:bronze('<path fill="#374b3b" d="m3 5 6-2 6 3 6-2v16l-6 2-6-3-6 2z"/><path d="M9 3v16M15 6v16m-3-12 2 3 4-4"/>'),
 globe:bronze('<circle cx="12" cy="12" r="9" fill="#32483a"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 7h14M5 17h14"/>'),
 clock:bronze('<circle cx="12" cy="13" r="8" fill="#374637"/><path d="M12 8v5l3 2M9 2h6M12 2v3"/>'),
 conquest:bronze('<path fill="#68583f" d="m7 3 5 3 5-3v9c0 5-5 9-5 9s-5-4-5-9z"/><path d="M12 7v10M9 11h6"/>'),
 prosperity:bronze('<path fill="#78613d" d="M3 17h18v4H3zM6 12h12v5H6zM9 6h6v6H9z"/><path d="M12 2v4M10 3h4"/>'),
 treaty:bronze('<path fill="#3e513d" d="m2 10 5-5 5 3 5-3 5 5-5 7-5 3-5-3z"/><path d="m7 5 5 7 4-3M7 12l6 6M5 15l4 3"/>'),
  idle: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="7" cy="5" r="2.7" fill="currentColor"/><path d="M2 17v-3c0-5 9-5 9 0v3" fill="currentColor"/><circle cx="14" cy="12" r="4.5" fill="#292319" stroke="currentColor"/><path d="M14 9v3l2 1" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
  alert: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2 19 18H1Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 7v5" stroke="currentColor" stroke-width="1.8"/><circle cx="10" cy="15" r="1" fill="currentColor"/></svg>',
  food: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 18V7" stroke="#7a5a20" stroke-width="1.6"/><ellipse cx="10" cy="5" rx="2.2" ry="3.4" fill="#e0b84a"/><ellipse cx="6.8" cy="9" rx="2" ry="3" fill="#d4a83a" transform="rotate(-30 6.8 9)"/><ellipse cx="13.2" cy="9" rx="2" ry="3" fill="#d4a83a" transform="rotate(30 13.2 9)"/></svg>',
  wood: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="7" width="16" height="7" rx="3" fill="#8a5c34"/><ellipse cx="17" cy="10.5" rx="2.2" ry="3.5" fill="#d9b07a"/><circle cx="17" cy="10.5" r="1" fill="#8a5c34"/></svg>',
  clay: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="10" width="7" height="5" fill="#b0623e" stroke="#5a2c18"/><rect x="10" y="10" width="7" height="5" fill="#b0623e" stroke="#5a2c18"/><rect x="6" y="5" width="7" height="5" fill="#c0724e" stroke="#5a2c18"/></svg>',
  copper: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 13 L6 8 H14 L17 13 Z" fill="#c8793a" stroke="#5a2c18"/><path d="M3 13 H17 V15 H3 Z" fill="#9a5528" stroke="#5a2c18"/><path d="M7 9.5 H12" stroke="#f0b47a" stroke-width="1.2"/></svg>',
  salt: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 12 L10 8 L17 12 L10 16 Z" fill="#f0ebe0" stroke="#7d7566"/><path d="M3 12 L3 14.5 L10 18.5 L10 16 Z" fill="#c9c2b4" stroke="#7d7566"/><path d="M17 12 L17 14.5 L10 18.5 L10 16 Z" fill="#aaa294" stroke="#7d7566"/></svg>',
  gold: '<svg viewBox="0 0 20 20" aria-hidden="true"><ellipse cx="10" cy="13.5" rx="7" ry="4" fill="#a8791f" stroke="#5a3f10"/><ellipse cx="10" cy="11" rx="5.6" ry="4" fill="#e8bf4a" stroke="#7a5a18"/><ellipse cx="9" cy="9.6" rx="2.4" ry="1.1" fill="#fbe9a8"/></svg>',
  pepper: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16 C7 10 11 6 16 3" stroke="#6b5a2a" stroke-width="1.5" fill="none"/><circle cx="7" cy="11" r="2.3" fill="#3f6b34" stroke="#22381b"/><circle cx="11" cy="8" r="2.3" fill="#2e5228" stroke="#182d15"/><circle cx="8" cy="15" r="2.3" fill="#a33c30" stroke="#5a1d17"/><circle cx="13" cy="12" r="2.3" fill="#3f6b34" stroke="#22381b"/></svg>',
  silver: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 13 L6 8 H14 L17 13 Z" fill="#c9ccd0" stroke="#55595e"/><path d="M6 8 H14 L12.5 6 H7.5 Z" fill="#e8eaec" stroke="#55595e" stroke-width="0.8"/><path d="M7 11 H13" stroke="#8d9297" stroke-width="0.8"/></svg>',
  coal: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 15 L6 9 L10 11 L13 6 L17 10 L16 16 Z" fill="#26262a" stroke="#0d0d0f"/><path d="M6 9 L8 12 M13 6 L12 11" stroke="#5c5f66" stroke-width="0.9"/><circle cx="14.5" cy="9.5" r="0.9" fill="#9aa0aa"/></svg>',
  oil: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="4" width="10" height="13" rx="1.5" fill="#3c4a3f" stroke="#1c241e"/><path d="M5 8 H15 M5 13 H15" stroke="#7d8c7f" stroke-width="1.1"/><path d="M12.5 1.5 C11 4 10.5 5.2 12.5 5.6 C14.5 5.2 14 4 12.5 1.5 Z" fill="#141414" stroke="#000" stroke-width="0.5"/></svg>',
  uranium: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 15 L5 9 L9 7 L14 8 L17 12 L15 16 Z" fill="#c9d64a" stroke="#4d5414"/><path d="M5 9 L8 12 L14 8 M8 12 L9 16" stroke="#7d8a22" stroke-width="0.9" fill="none"/><circle cx="11.5" cy="12" r="1.6" fill="#f4f7a8"/></svg>',
  iron: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 13 H18 L16 9 H4 Z" fill="#7d8188" stroke="#3a3d42"/><path d="M4 9 H16 L15 7 H5 Z" fill="#a8adb4" stroke="#3a3d42" stroke-width="0.8"/><path d="M2 13 V15 H18 V13" fill="#5f636a" stroke="#3a3d42" stroke-width="0.8"/></svg>',
  cotton: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="5" width="14" height="11" rx="2" fill="#efe9dc" stroke="#7b6f5a"/><path d="M3 9 H17 M3 12.5 H17" stroke="#8a7350" stroke-width="1.1"/><circle cx="7" cy="7" r="0.9" fill="#d8cfbd"/></svg>',
  yarn: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 3 H13 L12 5 H8 Z M8 15 H12 L13 17 H7 Z" fill="#8a6a43" stroke="#4d3a22" stroke-width="0.8"/><path d="M8 5 C6 8 6 12 8 15 H12 C14 12 14 8 12 5 Z" fill="#f2ead8" stroke="#7b6f5a"/><path d="M7.5 8 H12.5 M7 10.5 H13 M7.5 13 H12.5" stroke="#b9a984" stroke-width="0.8"/></svg>',
  pounds: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" fill="#d9b44a" stroke="#7a5b16"/><text x="10" y="14" font-size="10" text-anchor="middle" fill="#5a420f" font-family="Georgia,serif" font-weight="bold">£</text></svg>',
  saltpeter: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 17 C3 12 4 8 10 7 C16 8 17 12 15 17 Z" fill="#9c8462" stroke="#4e3d27"/><path d="M8 7 L10 4 L12 7" fill="none" stroke="#4e3d27" stroke-width="1.2"/><path d="M7 12 L9 10 L10 12 L12 10 L13 12" fill="none" stroke="#f4f1ea" stroke-width="1.4"/></svg>',
  pop: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="7" cy="6" r="3" fill="#e8d8b8"/><circle cx="14" cy="7" r="2.5" fill="#cbb894"/><path d="M2 17c0-4 2.5-6 5-6s5 2 5 6z" fill="#e8d8b8"/><path d="M10 17c0-3 2-5 4-5s4 2 4 5z" fill="#cbb894"/></svg>',
  speaker: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8h3l4-3v10l-4-3H3z" fill="currentColor"/><path d="M13 7c1.5 1.5 1.5 4.5 0 6M15 5c2.6 2.6 2.6 7.4 0 10" stroke="currentColor" fill="none" stroke-width="1.4"/></svg>',
};

export function icon(name, cls = 'ico') {
  const s = el('span', { class: cls });
  s.innerHTML = ICONS[name] || '';
  return s;
}

// Par bilíngue. ctx = { i18n, speech, settings }.
export function bi(ctx, key, params, opts = {}) {
  const pair = ctx.i18n.pair(key, params, opts.record !== false);
  const wrap = el('span', { class: 'bi' + (opts.inline ? ' bi-inline' : '') });
  wrap.append(el('span', { class: 'm', text: pair.main }));
  if (pair.learn) {
    const l = el('span', { class: 'l', lang: 'en', text: pair.learn });
    wrap.append(l);
    if (opts.speak !== false && ctx.speech && ctx.speech.available() && ctx.settings.pronunciation) {
      const b = el('button', {
        class: 'say', type: 'button', title: ctx.i18n.t('ui.listen'), 'aria-label': ctx.i18n.t('ui.listen') + ': ' + pair.learn,
        onclick: (ev) => { ev.stopPropagation(); ctx.speech.say(pair.learn); },
      });
      b.innerHTML = ICONS.speaker;
      wrap.append(b);
    }
  }
  return wrap;
}

export function costEl(ctx, cost, player) {
  const wrap = el('span', { class: 'cost' });
  for (const r of RESOURCES) {
    if (!cost[r]) continue;
    const short = player && player.resources[r] < cost[r];
    wrap.append(el('span', { class: 'c' + (short ? ' short' : ''), title: ctx.i18n.t('res.' + r) }, icon(r, 'ico sm'), String(cost[r]), short ? el('span', { class: 'sr', text: ' (' + ctx.i18n.t('ui.insufficient') + ')' }) : null));
  }
  return wrap;
}

export function fmtTime(sec) {
  sec = Math.floor(sec);
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
