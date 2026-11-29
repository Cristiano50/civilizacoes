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
  src.loop = true;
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


// v49: layered original Foley. Variants affect pitch/texture, never simulation RNG.
// gain is calibrated by offline 50 ms RMS measurements (tests/audio.test.js).
export const FOLEY = {
  rifleShot: ['strong',180,.8,'shot',1],
  musketShot: ['strong',230,1,'shot',.72],
  machineBurst: ['strong',200,.7,'burst',1],
  cannonShot: ['strong',350,1.4,'boom',.8],
  tankShot: ['strong',250,1.1,'boom',1.15],
  mortarShot: ['mid',400,.8,'boom',1.6],
  bombFall: ['soft',300,.65,'whistle',1],
  shellImpact: ['strong',200,1.5,'blast',1],
  gasImpact: ['mid',400,1.8,'gas',1],
  metalImpact: ['mid',100,.45,'metal',1],
  arrowShot: ['soft',120,.3,'arrow',1],
  arrowImpact: ['soft',120,.3,'wood',1.5],
  bladeImpact: ['mid',100,.4,'metal',1.5],
  vehicleWreck: ['strong',300,1.8,'wreck',1],
  aircraftCrash: ['strong',400,2,'wreck',.7],
  woodWork: ['texture',320,.3,'wood',1],
  buildWork: ['texture',350,.3,'wood',1.8],
  repairWork: ['texture',350,.35,'metal',.8],
  clayWork: ['texture',450,.35,'earth',.65],
  harvestWork: ['texture',600,.35,'rustle',1],
  footstep: ['texture',180,.22,'earth',1],
  wetStep: ['texture',220,.3,'water',1],
  hoofStep: ['texture',220,.35,'hooves',1],
  wheelRoll: ['texture',500,.65,'wood',.5],
  trackRoll: ['texture',500,.65,'tracks',1],
  gasAlert: ['alert',4000,1.3,'alarm',1],
};
Object.assign(FOLEY,{
 stoneWork:['texture',350,.4,'stone',1],
 collapseWood:['strong',400,1.2,'timberCollapse',1],collapseStone:['strong',400,1.2,'stoneCollapse',1],collapseEarth:['strong',400,1.2,'earthCollapse',1],
 reloadOpen:['texture',100,.12,'reloadOpen',1],reloadInsert:['texture',100,.22,'reloadInsert',1],reloadClose:['texture',100,.12,'reloadClose',1],powderLoad:['texture',100,.3,'rustle',.55],ramrodStroke:['texture',100,.3,'ramrod',1],
 rifleReload:['texture',500,.6,'reload',1],beltReload:['texture',600,.65,'reload',.7],ramrodReload:['texture',650,.65,'reload',.5],shellReload:['texture',700,.65,'reload',.8],
 trainBrake:['soft',2500,.8,'brake',1],trainWhistle:['soft',12000,1.2,'whistleTrain',1],railClack:['texture',180,.3,'tracks',.7],hullCreak:['texture',2500,.7,'creak',1],sailFlap:['texture',2200,.6,'rustle',.7],
 woodImpact:['soft',120,.4,'wood',1],stoneImpact:['soft',120,.4,'stone',1],earthImpact:['soft',120,.4,'earth',.7],stepWood:['texture',180,.3,'wood',.8],stepStone:['texture',180,.3,'stone',.7]
});
Object.assign(FOLEY,{"rifleBoltOpen":["texture",250,0.7,"reloadOpen",1.2],"rifleClip":["texture",250,0.7,"clip",1],"rifleBoltClose":["texture",250,0.7,"reloadClose",1.2],"beltCover":["texture",250,0.7,"reloadOpen",0.8],"beltFeed":["texture",250,0.7,"belt",1],"beltLatch":["texture",250,0.7,"reloadClose",0.8],"cannonSwab":["texture",250,0.7,"swab",1],"cannonCharge":["texture",250,0.7,"rustle",0.6],"cannonRam":["texture",250,0.7,"ramrod",0.65],"tankBreech":["texture",250,0.7,"breech",0.8],"tankShell":["texture",250,0.7,"shell",0.75],"tankLock":["texture",250,0.7,"breech",1],"mortarHandle":["texture",250,0.7,"shell",1.15],"mortarLoad":["texture",250,0.7,"shell",0.9],"engineStart":["texture",250,0.7,"starter",1],"engineStop":["texture",250,0.7,"starter",0.65],"factoryStart":["texture",250,0.7,"machinery",1],"factoryStop":["texture",250,0.7,"machinery",0.7]});
Object.assign(FOLEY,{propellerRise:['texture',2000,.7,'starter',2.2],propellerFall:['texture',2000,.7,'starter',1.7]});
export const MODERN_FOLEY={
 rocketLaunch:['strong',180,1.4,'rocket',1.1],atgmLaunch:['mid',220,1.4,'rocket',.82],samLaunch:['strong',180,1.4,'rocket',1.45],missileLaunch:['strong',350,2.2,'missile',.7],
 torpedoLaunch:['mid',300,1.3,'torpedo',1],flakShot:['strong',180,1.3,'flak',1],underwaterBlast:['strong',300,2,'underwater',1],airBurst:['strong',180,1.3,'flak',.8],missileImpact:['strong',250,1.8,'blast',.7],
 submarineSink:['strong',1200,2.8,'subSink',1],steelShipSink:['strong',1200,2.8,'steelSink',1],steelHull:['texture',2500,.7,'steelHull',1],
 tubeOpen:['texture',250,.7,'reloadOpen',.75],tubeLoad:['texture',250,.7,'shell',1.3],tubeLatch:['texture',250,.7,'reloadClose',.8],rackLatch:['texture',500,.7,'breech',1.1],
 jetRise:['texture',2000,1.3,'jetRise',1],jetFall:['texture',2000,1.3,'jetFall',1],rotorRise:['texture',2000,1.3,'rotorRise',1],rotorFall:['texture',2000,1.3,'rotorFall',1]
};
Object.assign(FOLEY,MODERN_FOLEY);
export const FOLEY_GAIN = {rocketLaunch:2.48,atgmLaunch:1.63,samLaunch:2.48,missileLaunch:2.63,torpedoLaunch:1.35,flakShot:2.63,underwaterBlast:1.42,airBurst:2.63,submarineSink:1.42,steelShipSink:1.4,tubeOpen:2.66,tubeLoad:.74,tubeLatch:2.44,rackLatch:.52,jetFall:.68,rotorRise:2.26,rotorFall:2.26,propellerRise:1.8,propellerFall:1.9,
rifleBoltOpen:2.45,rifleClip:3.03,rifleBoltClose:2.27,beltCover:2.63,beltFeed:2.79,beltLatch:2.43,cannonSwab:2.02,cannonRam:2.82,tankBreech:.52,tankShell:.75,tankLock:.52,mortarHandle:.75,mortarLoad:.75,engineStart:2.04,engineStop:2.2,factoryStart:1.36,factoryStop:1.38,
 stoneWork:1.35,collapseWood:4.55,collapseStone:3.55,collapseEarth:6.6,

  reloadOpen:2.55,reloadInsert:2.8,reloadClose:2.35,ramrodStroke:2.3,

  "rifleShot": 1.24757,
  "musketShot": 1.24942,
  "machineBurst": 1.22822,
  "cannonShot": 0.87996,
  "tankShot": 0.87195,
  "mortarShot": 0.5566,
  "bombFall": 0.99117,
  "shellImpact": 0.88,
  "gasImpact": 2.16713,
  "metalImpact": 2.33162,
  "arrowShot": 1.96809,
  "arrowImpact": 1.17311,
  "bladeImpact": 2.28864,
  "vehicleWreck": 0.88,
  "aircraftCrash": 0.87921,
  "woodWork": 0.47534,
  "buildWork": 0.45945,
  "repairWork": 0.57765,
  "clayWork": 1.17212,
  "harvestWork": 0.76013,
  "footstep": 1.0225,
  "wetStep": 0.93933,
  "hoofStep": 0.47534,
  "wheelRoll": 0.48359,
  "trackRoll": 0.47312,
  "gasAlert": 1.50059,
  "rifleReload": 1.65497,
  "beltReload": 1.65835,
  "ramrodReload": 1.72171,
  "shellReload": 1.68206,
  "trainBrake": 2.64123,
  "trainWhistle": 1.55634,
  "railClack": 0.46111,
  "hullCreak": 1.40118,
  "sailFlap": 0.80958,
  "woodImpact": 1.19399,
  "stoneImpact": 3.40341,
  "earthImpact": 2.88105,
  "stepWood": 0.47974,
  "stepStone": 1.40086
}; // calibrated constants are filled below
function foley(c,o,t,kind,p,v) {
  const pitch=p*(.96+v*.08), off=v*.83;
  const n=(dt,g,hz,len,extra={})=>noiseBurst(c,o,t+dt,g,hz*pitch,len,{offset:off,q:.7,...extra});
  const note=(dt,hz,len,g,extra={})=>tone(c,o,t+dt,hz*pitch,len,g,extra);
  if(kind==='rocket'||kind==='missile'){
    n(0,.16,1700,.09);note(0,100,.2,.07,{glideTo:45});
    n(.05,.11,1100,kind==='missile'?1.8:1.05,{sweepTo:260,type:'lowpass'});
    n(.08,.06,3100,kind==='missile'?1.6:.85,{sweepTo:700});
  }else if(kind==='torpedo'){
    n(0,.12,550,.32,{type:'lowpass',sweepTo:180});note(.05,80,.5,.09,{glideTo:38});n(.25,.05,950,.8,{sweepTo:250});
  }else if(kind==='underwater'||kind==='subSink'||kind==='steelSink'){
    n(0,.2,kind==='steelSink'?950:400,1.3,{type:'lowpass',sweepTo:80});note(0,72,.9,.13,{glideTo:28});
    for(let i=0;i<(kind==='underwater'?3:6);i++){const at=.25+i*.27;note(at,180+i*43,.28,.025,{glideTo:70});n(at,.035,700,.25,{sweepTo:180});}
  }else if(kind==='flak'){n(0,.22,2600,.07);n(.03,.14,650,.7,{sweepTo:160});note(0,150,.2,.07,{glideTo:60});}
  else if(kind==='steelHull'){note(0,95,.55,.04,{type:'triangle',glideTo:65,attack:.06,release:.2});note(.1,260,.3,.02,{release:.2});n(.08,.03,600,.4);}
  else if(kind.startsWith('jet')){const rise=kind==='jetRise';n(0,.12,rise?900:2800,1.1,{sweepTo:rise?3000:650});note(0,rise?280:650,1.1,.025,{glideTo:rise?650:220,attack:.08,release:.2});}
  else if(kind.startsWith('rotor')){for(let i=0;i<12;i++){const at=i*.085,hz=kind==='rotorRise'?75+i*3:108-i*3;note(at,hz,.07,.035,{glideTo:55});n(at,.055,1100,.06,{sweepTo:400});}}
  else if(kind.endsWith('Collapse')){
    const timber=kind==='timberCollapse',earth=kind==='earthCollapse';n(0,.2,earth?350:timber?750:1200,1.1,{type:'lowpass',sweepTo:140});
    for(let i=0;i<5;i++){const at=.08+i*.17;n(at,earth?.05:.12,timber?1200:earth?450:2200,.07);if(!earth)note(at,timber?130+i*21:430+i*151,.13,.035,{glideTo:timber?75:200});}
  }
  else if(kind==='clip'){for(let i=0;i<4;i++){n(i*.055,.1,1800,.03);note(i*.055,700,.05,.02);}}
  else if(kind==='belt'){for(let i=0;i<6;i++){n(i*.07,.09,2300-i*100,.035);note(i*.07,350+i*37,.06,.02);}}
  else if(kind==='swab'){n(0,.09,480,.48,{sweepTo:950});n(.48,.07,900,.07);}
  else if(kind==='breech'){n(0,.15,700,.12);note(0,160,.2,.06,{glideTo:85});n(.22,.1,1300,.06);}
  else if(kind==='shell'){note(0,430,.18,.04);note(.08,670,.14,.025);n(.22,.13,1000,.09);}
  else if(kind==='starter'){for(let i=0;i<5;i++)note(i*.09,65+i*12,.08,.045,{type:'triangle'});n(0,.05,650,.5);}
  else if(kind==='machinery'){for(let i=0;i<4;i++){n(i*.12,.08,800,.06);note(i*.12,130,.09,.04);}n(.1,.04,1800,.4);}
  else if(kind==='reloadOpen'){n(0,.09,1700,.045);note(.03,280,.07,.025);}
  else if(kind==='reloadInsert'){n(0,.07,1000,.16);note(.08,520,.06,.015);}
  else if(kind==='reloadClose'){n(0,.1,2300,.04);note(.015,380,.07,.025);}
  else if(kind==='ramrod'){n(0,.08,750,.25);note(.2,150,.06,.02);}
  else if(kind==='reload') {n(0,.12,1700,.06);n(.14,.08,1100,.25);n(.44,.16,2400,.045);note(.44,380,.08,.03);}
  else if(kind==='brake') {n(0,.12,2900,.65,{q:2,sweepTo:600});note(0,730,.65,.025,{glideTo:220,attack:.05,release:.2});}
  else if(kind==='whistleTrain') {for(const hz of [440,554,660])note(0,hz,1.05,.035,{type:'triangle',attack:.12,release:.3});n(0,.025,1800,1);}
  else if(kind==='creak'){note(0,140,.55,.025,{type:'sawtooth',cutoff:600,glideTo:100,attack:.07,release:.2});n(.1,.06,900,.45);}
  else if(kind==='stone'){n(0,.16,1900,.07);n(.035,.07,900,.22);note(0,450,.08,.03);}
  else if(kind==='shot'||kind==='burst') {
    for(let i=0;i<(kind==='burst'?3:1);i++) {
      const at=i*.085;n(at,.24,3400,.07);n(at,.16,700,.28,{type:'lowpass'});
      note(at,135,.14,.16,{glideTo:55});n(at+.09,.035,2100,.24);
    }
  } else if(kind==='boom'||kind==='blast'||kind==='wreck') {
    n(0,.3,1900,.12);n(.025,.24,450,kind==='boom'?.65:1.2,{type:'lowpass',sweepTo:90});
    note(0,95,.55,.22,{glideTo:32});
    if(kind!=='boom')for(let i=0;i<4;i++){n(.18+i*.17,.07,1600+i*450,.13);note(.18+i*.17,360+i*177,.12,.025);}
  } else if(kind==='gas') {n(0,.2,800,.15);n(.1,.15,2500,1.4,{sweepTo:700});}
  else if(kind==='whistle')note(0,980,.6,.08,{glideTo:310,attack:.03,release:.2});
  else if(kind==='metal') {n(0,.15,2500,.05);for(const hz of [720,1137,1823])note(0,hz,.25,.035,{release:.22});}
  else if(kind==='arrow') {n(0,.2,2200,.16,{sweepTo:600});note(0,230,.08,.04,{glideTo:110});}
  else if(kind==='wood'||kind==='hooves'||kind==='tracks') {
    const count=kind==='tracks'?4:kind==='hooves'?2:1;
    for(let i=0;i<count;i++){n(i*.1,.18,850,.06);note(i*.1,170,.10,.1,{glideTo:95});}
  } else if(kind==='water') {n(0,.16,1300,.2,{sweepTo:500});note(.03,370,.08,.045,{glideTo:190});}
  else if(kind==='alarm') {for(let i=0;i<3;i++){note(i*.33,440,.23,.2,{type:'triangle'});note(i*.33,293.66,.23,.09);}}
  else {n(0,.16,kind==='rustle'?3300:700,.25,{sweepTo:kind==='rustle'?1400:260});if(kind==='earth')note(0,90,.09,.035);}
}
for(const [name,[tier,gap,dur,kind,pitch]] of Object.entries(FOLEY)) {
  CUES[name]={tier,gap,dur,bus:tier==='alert'?'alerts':'sfx',play(c,o,t,v=0){
    const g=c.createGain();g.gain.value=FOLEY_GAIN[name]??1;g.connect(o);
    foley(c,g,t,kind,pitch,typeof v==='number'?v:0);
  }};
}

// Keep vehicle identity while adding a restrained contact layer for the surface.
for(const [family,base]of Object.entries({hoof:'hoofStep',wheel:'wheelRoll',track:'trackRoll'}))for(const [material,contact]of Object.entries({Wood:'stepWood',Stone:'stepStone',Wet:'wetStep'})){
 const def=CUES[base];CUES[family+material]={tier:'texture',gap:def.gap,dur:Math.max(def.dur,CUES[contact].dur),bus:'sfx',movementFamily:base,play(c,out,t,v=0){const body=c.createGain(),surface=c.createGain();body.gain.value=.9;surface.gain.value=.35;body.connect(out);surface.connect(out);def.play(c,body,t,v);CUES[contact].play(c,surface,t+.015,v);}};
}
