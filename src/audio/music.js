// Música original gerada por código: corda dedilhada, bordão grave e tambor de moldura.
// Um compositor com semente escreve peças de ~70 s (introdução, seção A, seção B, respiro)
// sobre a escala pentatônica de ré, com bordão de ré e lá. Como todas as notas saem dessa
// escala, melodia e acompanhamento ficam sempre consonantes. Não reproduz nem reconstrói
// nenhuma música existente. O clima "tensão" acrescenta o tambor por cima da mesma peça.

import { createRng, nextFloat } from '../core/rng.js';
import { pluck, drum, tak } from './synth.js';

// Graus da escala pentatônica de ré (ré, fá, sol, lá, dó), contados a partir de ré 3.
const BASE = [146.83, 174.61, 196.0, 220.0, 261.63];
export function freqOf(deg) {
  return BASE[((deg % 5) + 5) % 5] * 2 ** Math.floor(deg / 5);
}
export const SCALE_HZ = new Set([...Array(20).keys()].map((d) => Math.round(freqOf(d - 5) * 100) / 100));

const BPM = 70;
const EIGHTH = 30 / BPM;              // segundos por colcheia
const BAR = 8;                        // colcheias por compasso
const STABLE = [5, 8, 10];            // ré 4, lá 4, ré 5: onde as frases repousam
// Ataques (em colcheias) numa frase de 2 compassos; o último fica soando até o fim da frase.
const RHYTHMS = [[0, 2, 3, 4, 8, 10, 12], [0, 3, 4, 6, 8, 12], [0, 2, 4, 7, 8, 11, 12], [0, 4, 6, 8, 10, 12], [0, 1, 2, 4, 8, 9, 10, 12]];
// Fundamental de cada compasso (graus; -1 = dó 3, -2 = lá 2).
const ROOTS = [
  0, 0,                          // introdução: ré
  0, 0, 2, 2, 0, 0, -1, 0,       // A: ré, sol, ré, dó, ré
  2, 2, 1, 1, 0, 0, -2, 0,       // B: sol, fá, ré, lá, ré
  0, 0,                          // respiro
];

const nearestStable = (d) => STABLE.reduce((b, s) => (Math.abs(s - d) < Math.abs(b - d) ? s : b));

function motif(rng) {
  const rhythm = RHYTHMS[Math.floor(nextFloat(rng) * RHYTHMS.length)];
  const degs = [STABLE[Math.floor(nextFloat(rng) * 3)]];
  for (let i = 1; i < rhythm.length; i++) {
    const r = nextFloat(rng);
    const step = r < 0.35 ? 1 : r < 0.7 ? -1 : r < 0.85 ? 2 : -2;
    degs.push(Math.max(5, Math.min(11, degs[i - 1] + step)));
  }
  degs[degs.length - 1] = nearestStable(degs[degs.length - 1]);
  return { rhythm, degs };
}

// Resposta: mesmo ritmo, contorno deslocado, repousando em ré.
function answer(m, shift, end) {
  const degs = m.degs.map((d) => Math.max(5, Math.min(11, d + shift)));
  degs[degs.length - 1] = end;
  return { rhythm: m.rhythm, degs };
}

// Espelha o contorno em torno de lá 4 (seção B nasce da A).
function inversion(m) {
  const degs = m.degs.map((d) => Math.max(5, Math.min(11, 16 - d)));
  degs[degs.length - 1] = nearestStable(degs[degs.length - 1]);
  return { rhythm: m.rhythm, degs };
}

// Peça completa como lista de eventos { t (s), kind, ... } ordenada no tempo.
export function composePiece(seed) {
  const rng = createRng(seed * 7919 + 13);
  const jitter = () => (nextFloat(rng) - 0.5) * 0.02;
  const vel = (v) => v * (0.9 + nextFloat(rng) * 0.2);
  const events = [];
  const A = motif(rng), B = inversion(motif(rng));
  const phrases = [
    [2, A], [4, answer(A, -1, 5)], [6, A], [8, answer(A, 1, 5)],
    [10, B], [12, answer(B, -1, 8)], [14, A], [16, answer(A, -1, 5)],
  ];
  for (const [bar, p] of phrases) {
    p.rhythm.forEach((at, i) => {
      const next = i + 1 < p.rhythm.length ? p.rhythm[i + 1] : 16;
      events.push({ t: (bar * BAR + at) * EIGHTH + jitter(), kind: 'note', freq: freqOf(p.degs[i]), vel: vel(i === 0 ? 0.2 : 0.16), len: (next - at) * EIGHTH });
    });
  }
  const bars = ROOTS.length;
  for (let bar = 0; bar < bars; bar++) {
    const root = ROOTS[bar];
    const t0 = bar * BAR * EIGHTH;
    events.push({ t: t0 + jitter(), kind: 'bass', freq: freqOf(root), vel: vel(0.11) });
    if (bar >= 2 && bar < 18) events.push({ t: t0 + 4 * EIGHTH + jitter(), kind: 'bass', freq: freqOf(root + 5), vel: vel(0.07) });
    // Tambor da tensão: grave no 1 e no 3, toques secos entre eles.
    if (bar < 18) {
      for (const [at, k, v] of [[0, 'low', 1], [3, 'tak', 0.5], [4, 'low', 0.7], [6, 'tak', 0.5], [7, 'tak', 0.3]]) {
        events.push({ t: t0 + at * EIGHTH, kind: 'drum', layer: 'tension', drum: k, vel: v });
      }
    }
    if (bar >= 10 && bar < 18 && bar % 2 === 0) events.push({ t: t0, kind: 'drum', layer: 'calm', drum: 'low', vel: 0.35 });
  }
  events.push({ t: 0, kind: 'drone', len: 18 * BAR * EIGHTH + 3 });
  events.sort((a, b) => a.t - b.t);
  for (const e of events) e.t = Math.max(0, e.t);
  return { seed, length: bars * BAR * EIGHTH, events };
}

export class MusicPlayer {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.gain = ctx.createGain();          // liga/desliga a música com rampa (sem estalo)
    this.gain.gain.value = 0;
    this.gain.connect(out);
    this.drums = ctx.createGain();         // camada do tambor, que entra e sai com o clima
    this.drums.gain.value = 0;
    this.drums.connect(this.gain);
    this.mood = 'off';
    this.piece = null;
    this.seed = 1 + Math.floor(Math.random() * 1000);   // variedade entre sessões (fora da simulação)
  }

  setMood(m) {
    if (m === this.mood) return;
    const was = this.mood, t = this.ctx.currentTime;
    this.mood = m;
    this.gain.gain.cancelScheduledValues(t);
    this.gain.gain.setTargetAtTime(m === 'off' ? 0 : 1, t, m === 'off' ? 0.4 : 0.8);
    this.drums.gain.cancelScheduledValues(t);
    this.drums.gain.setTargetAtTime(m === 'tension' ? 1 : 0, t, 1.2);
    if (m === 'off' || was === 'off') this.piece = null;
  }

  // Agenda as notas dos próximos instantes; chamado a cada ~50 ms.
  pump() {
    if (this.mood === 'off' || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime, until = now + 0.3;
    if (!this.piece || (this.i >= this.piece.events.length && now > this.start + this.piece.length - 0.3)) {
      const end = this.piece ? this.start + this.piece.length : 0;   // emenda a próxima peça
      this.piece = composePiece(this.seed++);
      this.start = Math.max(end, now + 0.1);
      this.i = 0;
    }
    const ev = this.piece.events;
    while (this.i < ev.length && this.start + ev[this.i].t < until) {
      const when = this.start + ev[this.i].t;
      if (when >= now - 0.05) this.play(ev[this.i], Math.max(when, now));   // atrasado demais: pula
      this.i++;
    }
  }

  play(e, when) {
    const ctx = this.ctx;
    if (e.kind === 'note') pluck(ctx, this.gain, when, e.freq, e.vel, { decay: Math.max(0.6, e.len * 1.6) });
    else if (e.kind === 'bass') {
      pluck(ctx, this.gain, when, e.freq, e.vel);
      if(this.mood==='development')pluck(ctx,this.gain,when+.24,e.freq*2,e.vel*.28,{decay:.5});
    }
    else if (e.kind === 'drum') {
      if (e.layer === 'tension' ? this.mood !== 'tension' : this.mood === 'tension') return;
      const out = e.layer === 'tension' ? this.drums : this.gain;
      if (e.drum === 'low') drum(ctx, out, when, 0.2 * e.vel);
      else tak(ctx, out, when, 0.07 * e.vel);
    } else if (e.kind === 'drone') this.drone(when, e.len);
  }

  // Bordão de ré e lá graves, com entrada e saída lentas.
  drone(t, len) {
    const ctx = this.ctx, g = ctx.createGain(), f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 500;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 3);
    g.gain.setValueAtTime(1, t + len - 3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    f.connect(g).connect(this.gain);
    for (const [hz, type, v] of [[73.42, 'sine', 0.05], [110, 'triangle', 0.025]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = hz; og.gain.value = v;
      o.connect(og).connect(f);
      o.start(t); o.stop(t + len + 0.05);
    }
  }
}

// Para os testes: rende alguns segundos de música num contexto offline.
export async function renderMusic(seconds, { seed = 1, mood = 'calm', sampleRate = 22050 } = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const m = new MusicPlayer(ctx, ctx.destination);
  m.mood = mood;
  m.gain.gain.value = 1;
  m.drums.gain.value = mood === 'tension' ? 1 : 0;
  for (let t = 0, s = seed; t < seconds; s++) {
    const p = composePiece(s);
    for (const e of p.events) if (t + e.t < seconds) m.play(e, t + e.t);
    t += p.length;
  }
  return ctx.startRendering();
}
