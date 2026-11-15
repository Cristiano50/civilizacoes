// Instrumentos e efeitos sintetizados na hora (Web Audio), sem arquivos de som.
// Cada função recebe um contexto de áudio (o do jogo ou um OfflineAudioContext dos testes),
// o nó de saída e o instante de início; nada aqui conhece a partida.
//   - corda dedilhada: Karplus-Strong calculado uma vez num AudioBuffer e transposto;
//   - tambor de moldura: senoide que cai de altura + ruído curto;
//   - tons e ruídos filtrados para alertas, golpes e desmoronamentos.

import { createRng, nextFloat } from '../core/rng.js';

const SR = 44100;

// Notas usadas (temperamento igual, lá 4 = 440 Hz).
export const NOTE = {
  D2: 73.42, A2: 110.0, C3: 130.81, D3: 146.83, F3: 174.61, G3: 196.0, A3: 220.0,
  C4: 261.63, D4: 293.66, F4: 349.23, G4: 392.0, A4: 440.0, C5: 523.25, D5: 587.33,
};

// Corda dedilhada (Karplus-Strong): ruído suavizado num laço de atraso com perda.
// "period" amostras por ciclo dá a altura base SR/period; t60 = segundos até -60 dB.
function pluckBuffer(period, seconds, t60, seed) {
  const n = Math.round(SR * seconds);
  const buf = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: SR });
  const y = buf.getChannelData(0);
  const rng = createRng(seed);
  let lp = 0, mean = 0;
  for (let i = 0; i < period; i++) { lp += 0.5 * (nextFloat(rng) * 2 - 1 - lp); y[i] = lp; mean += lp; }
  mean /= period;
  for (let i = 0; i < period; i++) y[i] -= mean;
  const rho = 10 ** (-3 / ((SR / period) * t60));
  for (let i = period; i < n; i++) y[i] = rho * 0.5 * (y[i - period] + (i > period ? y[i - period - 1] : 0));
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(y[i]));
  const fade = Math.round(SR * 0.05);
  for (let i = 0; i < n; i++) y[i] = (y[i] / peak) * (i > n - fade ? (n - i) / fade : 1);
  return buf;
}

let low = null, high = null, white = null;
const LOW_PERIOD = 300, HIGH_PERIOD = 100;            // alturas base: 147 Hz e 441 Hz
function strings() {
  low ??= pluckBuffer(LOW_PERIOD, 3.5, 3.2, 11);
  high ??= pluckBuffer(HIGH_PERIOD, 2.4, 2.2, 23);
}
function noise() {
  if (!white) {
    white = new AudioBuffer({ length: SR, numberOfChannels: 1, sampleRate: SR });
    const d = white.getChannelData(0), rng = createRng(7);
    for (let i = 0; i < SR; i++) d[i] = nextFloat(rng) * 2 - 1;
  }
  return white;
}

// Nota de corda. decay corta a nota antes do fim natural (notas curtas, efeitos).
export function pluck(ctx, out, t, freq, gain, { decay = 0 } = {}) {
  strings();
  const useLow = freq < 260;
  const src = ctx.createBufferSource();
  src.buffer = useLow ? low : high;
  src.playbackRate.value = freq / (SR / (useLow ? LOW_PERIOD : HIGH_PERIOD));
  const body = ctx.createBiquadFilter();             // ressonância de caixa de madeira
  body.type = 'peaking'; body.frequency.value = 260; body.Q.value = 1.1; body.gain.value = 4;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass'; tone.frequency.value = Math.min(6000, freq * 9);
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(body).connect(tone).connect(g).connect(out);
  src.start(t);
  if (decay) {
    g.gain.setValueAtTime(gain, t + decay);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay + 0.12);
    src.stop(t + decay + 0.15);
  }
}

// Tom simples com envelope; glideTo desliza a altura até o fim, cutoff abafa os agudos.
export function tone(ctx, out, t, freq, dur, gain, { type = 'sine', attack = 0.005, release = 0.08, cutoff = 0, glideTo = 0 } = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.setValueAtTime(gain, t + Math.max(attack, dur - release));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (cutoff) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cutoff;
    o.connect(f); node = f;
  }
  node.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

// Ruído filtrado curto (golpes, pele do tambor, poeira). sweepTo varia o filtro no tempo.
export function noiseBurst(ctx, out, t, gain, freq, dur, { q = 1, type = 'bandpass', sweepTo = 0, offset = 0 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noise();
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, offset % 0.9);
  src.stop(t + dur + 0.02);
}

// Tambor de moldura: batida grave no centro da pele.
export function drum(ctx, out, t, gain, { pitch = 1 } = {}) {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(118 * pitch, t);
  o.frequency.exponentialRampToValueAtTime(52 * pitch, t + 0.16);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.45);
  noiseBurst(ctx, out, t, gain * 0.3, 900 * pitch, 0.06, { q: 0.8 });
}

// Toque seco na borda do tambor.
export function tak(ctx, out, t, gain) {
  noiseBurst(ctx, out, t, gain, 2300, 0.045, { q: 1.6, offset: 0.31 });
  tone(ctx, out, t, 420, 0.04, gain * 0.35, { type: 'triangle' });
}

const N = NOTE;

// Faixas de volume por função, em dBFS do maior RMS em janelas de 50 ms (antes do volume do
// jogador). Os ganhos abaixo foram ajustados por medição para cair na faixa de cada efeito,
// e um teste confere isso (±2,5 dB). Com a música no padrão (40%), os picos dela ficam em
// ~-30 dB: "soft" aparece um pouco acima, "mid" com folga e "alert" domina.
export const TIERS = { ui: -38, texture: -33, soft: -25, mid: -21, strong: -17, alert: -14 };

// Efeitos do jogo. gap = intervalo mínimo entre repetições (ms); dur = duração (s).
export const CUES = {
  craftWork: {tier:'texture',gap:900,dur:.20,play:(c,o,t)=>{noiseBurst(c,o,t,.20,950,.045,{q:2});tone(c,o,t,210,.07,.10,{type:'triangle'});}},
  waterWork: {tier:'texture',gap:2200,dur:.65,play:(c,o,t)=>{noiseBurst(c,o,t,.14,1600,.52,{q:.8,sweepTo:650});tone(c,o,t+.08,510,.10,.035,{glideTo:280});}},
  flock: {tier:'texture',gap:5000,dur:.65,play:(c,o,t)=>{tone(c,o,t,310,.4,.036,{type:'triangle',glideTo:245,attack:.06,release:.18});tone(c,o,t+.12,480,.25,.011,{type:'sine',glideTo:370});}},
  click: { tier: 'ui', gap: 40, dur: 0.05, play: (c, o, t) => { noiseBurst(c, o, t, 0.16, 3000, 0.025, { q: 2 }); tone(c, o, t, 1600, 0.03, 0.065); } },
  select: {
    tier: 'soft', gap: 80, dur: 0.5,
    play: (c, o, t, v) => {
      if (v === 'military') { pluck(c, o, t, N.D4, 0.17, { decay: 0.22 }); tak(c, o, t, 0.05); }
      else if (v === 'building') pluck(c, o, t, N.A3, 0.40, { decay: 0.3 });
      else if (v === 'other') pluck(c, o, t, N.G4, 0.18, { decay: 0.18 });
      else pluck(c, o, t, N.A4, 0.19, { decay: 0.22 });
    },
  },
  order: { tier: 'soft', gap: 90, dur: 0.45, play: (c, o, t) => { pluck(c, o, t, N.D4, 0.15, { decay: 0.1 }); pluck(c, o, t + 0.06, N.A4, 0.15, { decay: 0.2 }); } },
  attack: { tier: 'mid', gap: 120, dur: 0.5, play: (c, o, t) => { drum(c, o, t, 0.19, { pitch: 1.3 }); tak(c, o, t + 0.03, 0.07); } },
  place: { tier: 'mid', gap: 100, dur: 0.2, play: (c, o, t) => { tone(c, o, t, 160, 0.13, 0.13, { glideTo: 90 }); noiseBurst(c, o, t, 0.1, 700, 0.07, { q: 1.2 }); } },
  complete: { tier: 'mid', gap: 300, dur: 1.6, play: (c, o, t) => { pluck(c, o, t, N.D4, 0.25); pluck(c, o, t + 0.12, N.A4, 0.25); } },
  ready: { tier: 'mid', gap: 300, dur: 0.8, play: (c, o, t) => pluck(c, o, t, N.F4, 0.28, { decay: 0.55 }) },
  research: { tier: 'mid', gap: 500, dur: 1.8, play: (c, o, t) => [N.D4, N.F4, N.A4, N.D5].forEach((f, i) => pluck(c, o, t + i * 0.09, f, 0.22)) },
  objective: { tier: 'mid', gap: 500, dur: 1.8, play: (c, o, t) => { pluck(c, o, t, N.D3, 0.23); [N.A4, N.C5, N.D5].forEach((f, i) => pluck(c, o, t + i * 0.11, f, 0.28)); } },
  page: { tier: 'soft', gap: 500, dur: 1.0, play: (c, o, t) => { pluck(c, o, t, N.C5, 0.17, { decay: 0.3 }); pluck(c, o, t + 0.1, N.A4, 0.17, { decay: 0.6 }); } },
  good: { tier: 'mid', gap: 1500, dur: 1.2, play: (c, o, t) => [N.D4, N.F4, N.A4].forEach((f) => pluck(c, o, t, f, 0.17, { decay: 0.8 })) },
  trade: { tier: 'soft', gap: 1500, dur: 0.45, play: (c, o, t) => { pluck(c, o, t, N.C5, 0.17, { decay: 0.12 }); pluck(c, o, t + 0.05, N.D5, 0.17, { decay: 0.25 }); } },
  // Alerta: duas batidas e uma buzina abafada (ré e lá graves), urgente sem ser estridente.
  alert: {
    tier: 'alert', gap: 4000, dur: 1.0,
    play: (c, o, t) => {
      drum(c, o, t, 0.43); drum(c, o, t + 0.2, 0.36);
      tone(c, o, t + 0.02, N.D3, 0.8, 0.076, { type: 'sawtooth', cutoff: 650, attack: 0.07, release: 0.3 });
      tone(c, o, t + 0.02, N.A3, 0.8, 0.044, { type: 'sawtooth', cutoff: 650, attack: 0.07, release: 0.3 });
    },
  },
  hit: { tier: 'texture', gap: 70, dur: 0.08, play: (c, o, t, v = 0) => { noiseBurst(c, o, t, 0.30, 1500 + v * 900, 0.05, { q: 2.5, offset: v }); tone(c, o, t, 300 + v * 80, 0.04, 0.115, { type: 'triangle' }); } },
  death: { tier: 'mid', gap: 150, dur: 0.32, play: (c, o, t) => { tone(c, o, t, 95, 0.28, 0.12, { glideTo: 48 }); noiseBurst(c, o, t, 0.06, 500, 0.18, { type: 'lowpass', q: 0.7 }); } },
  shipSink: {tier:'mid',gap:500,dur:1.4,play:(c,o,t)=>{noiseBurst(c,o,t,.34,900,1.2,{type:'lowpass',q:.6,sweepTo:140});tone(c,o,t+.25,170,.45,.114,{glideTo:65});}},
  collapse: { tier: 'strong', gap: 400, dur: 1.05, play: (c, o, t) => { noiseBurst(c, o, t, 0.27, 1500, 1.0, { type: 'lowpass', q: 0.7, sweepTo: 120 }); drum(c, o, t, 0.27, { pitch: 0.7 }); } },
  error: { tier: 'soft', gap: 250, dur: 0.22, play: (c, o, t) => { tone(c, o, t, 196, 0.08, 0.10, { type: 'square', cutoff: 800 }); tone(c, o, t + 0.1, 185, 0.1, 0.10, { type: 'square', cutoff: 800 }); } },
  warn: { tier: 'mid', gap: 1500, dur: 0.4, play: (c, o, t) => tone(c, o, t, 220, 0.35, 0.15, { type: 'triangle', glideTo: 196 }) },
  hunger: { tier: 'mid', gap: 5000, dur: 0.65, play: (c, o, t) => { tone(c, o, t, N.F3, 0.3, 0.15, { type: 'triangle', glideTo: N.D3 }); tone(c, o, t + 0.3, N.D3, 0.32, 0.15, { type: 'triangle' }); } },
  monument: {
    tier: 'strong', gap: 2000, dur: 2.4,
    play: (c, o, t) => {
      drum(c, o, t, 0.30);
      tone(c, o, t, N.D3, 1.8, 0.06, { type: 'sawtooth', cutoff: 600, attack: 0.4, release: 0.8 });
      [N.D4, N.A4, N.D5].forEach((f, i) => pluck(c, o, t + 0.3 + i * 0.25, f, 0.18));
    },
  },
  victory: {
    tier: 'alert', gap: 0, dur: 4.2,
    play: (c, o, t) => {
      [N.D4, N.F4, N.A4, N.D5].forEach((f, i) => pluck(c, o, t + i * 0.14, f, 0.26));
      for (let k = 0; k < 8; k++) drum(c, o, t + 0.6 + k * (0.14 - k * 0.008), 0.12 + k * 0.038, { pitch: 1.1 });
      [N.D3, N.A3, N.D4, N.F4, N.A4].forEach((f) => pluck(c, o, t + 1.6, f, 0.17));
    },
  },
  defeat: {
    tier: 'alert', gap: 0, dur: 4.0,
    play: (c, o, t) => {
      [N.A4, N.G4, N.F4, N.D4].forEach((f, i) => pluck(c, o, t + i * 0.32, f, 0.26));
      drum(c, o, t, 0.35, { pitch: 0.8 }); drum(c, o, t + 1.3, 0.42, { pitch: 0.7 });
      [N.D3, N.F3].forEach((f) => pluck(c, o, t + 1.4, f, 0.23));
    },
  },
};

