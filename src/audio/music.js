// Música original gerada por código: corda dedilhada, bordão grave e tambor de moldura.
// Um compositor com semente escreve peças de ~96 s (introdução, seções A/B/C, respiro)
// sobre a escala pentatônica de ré, com bordão de ré e lá. Como todas as notas saem dessa
// escala, melodia e acompanhamento ficam sempre consonantes. Não reproduz nem reconstrói
// nenhuma música existente. O clima "tensão" acrescenta o tambor por cima da mesma peça.

import { createRng, nextFloat } from '../core/rng.js';
import { pluck, drum, tak, tone } from './synth.js';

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
  0, 2, -1, 0, 2, 1, -2, 0,    // C: desenvolvimento e retorno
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
export function composePiece(seed, theme = 'ancient') {
  const rng = createRng(seed * 7919 + 13);
  const jitter = () => (nextFloat(rng) - 0.5) * 0.02;
  const vel = (v) => v * (0.9 + nextFloat(rng) * 0.2);
  const events = [];
  const arrangement=ARRANGEMENTS[theme]||ARRANGEMENTS.ancient;
  const A = motif(rng), B = inversion(motif(rng));
  const signature=THEMES[theme]?.motif||[5,8,10];
  for(let i=0;i<signature.length&&i<A.degs.length-1;i++)A.degs[i]=signature[i];
  const phrases = [
    [2, A], [4, answer(A, -1, 5)], [6, A], [8, answer(A, 1, 5)],
    [10, B], [12, answer(B, -1, 8)], [14, A], [16, answer(A, -1, 5)],
    [18, answer(B,1,8)], [20,inversion(A)], [22,answer(A,-1,5)], [24,A],
  ];
  for (const [bar, p] of phrases) {
    if(arrangement.rest.includes(bar))continue;
    p.rhythm.forEach((at, i) => {
      if(i%arrangement.thin!==0)return;
      const next = i + 1 < p.rhythm.length ? p.rhythm[i + 1] : 16;
      events.push({ t: (bar * BAR + at) * EIGHTH + jitter(), kind: 'note', freq: freqOf(p.degs[i]), vel: vel(i === 0 ? 0.2 : 0.16), len: (next - at) * EIGHTH });
    });
  }
  const bars = ROOTS.length;
  for (let bar = 0; bar < bars; bar++) {
    const root = bar<2||bar>=26?0:arrangement.roots[Math.floor((bar-2)/2)%arrangement.roots.length];
    const t0 = bar * BAR * EIGHTH;
    events.push({ t: t0 + jitter(), kind: 'bass', freq: freqOf(root), vel: vel(0.11) });
    if (bar >= 2 && bar < 26) events.push({ t: t0 + 4 * EIGHTH + jitter(), kind: 'bass', freq: freqOf(root + 5), vel: vel(0.07) });
    // Tambor da tensão: grave no 1 e no 3, toques secos entre eles.
    if (bar < 26) {
      for (const [at, k, v] of arrangement.drums) {
        events.push({ t: t0 + at * EIGHTH, kind: 'drum', layer: 'tension', drum: k, vel: v });
      }
    }
    if (bar >= 10 && bar < 26 && bar % 2 === 0) events.push({ t: t0, kind: 'drum', layer: 'calm', drum: 'low', vel: 0.35 });
  }
  events.push({ t: 0, kind: 'drone', len: 26 * BAR * EIGHTH + 3 });
  events.sort((a, b) => a.t - b.t);
  for (const e of events) e.t = Math.max(0, e.t);
  const tempo=THEMES[theme]?.tempo||1;
  for(const e of events){e.t/=tempo;if(e.len)e.len/=tempo;}
  return { seed, barSeconds:BAR*EIGHTH/tempo, length: bars * BAR * EIGHTH / tempo, events };
}

export class MusicPlayer {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.gain = ctx.createGain();          // liga/desliga a música com rampa (sem estalo)
    this.gain.gain.value = 0;
    this.gain.connect(out);
    this.score=ctx.createGain();this.score.connect(this.gain);this.retired=[];this.drones=new Set();
    this.drums = ctx.createGain();         // camada do tambor, que entra e sai com o clima
    this.drums.gain.value = 0;
    this.drums.connect(this.score);
    this.theme='ancient';this.themeBus=ctx.createGain();this.themeBus.connect(this.score);
    this.mood = 'off';
    this.piece = null;
    this.seed = 1 + Math.floor(Math.random() * 1000);   // variedade entre sessões (fora da simulação)
  }

  setTheme(theme){
    if(!THEMES[theme])return;
    if(theme===this.theme){this.pendingTheme=null;return;}
    if(this.pendingTheme?.theme===theme)return;
    if(this.piece&&this.mood!=='off'){
      const phrase=2*this.piece.barSeconds,t=this.ctx.currentTime,start=this.start??t;
      this.pendingTheme={theme,at:start+Math.ceil(Math.max(0,t+.35-start)/phrase)*phrase};return;
    }
    const t=this.ctx.currentTime,old=this.themeBus;
    old.gain.setTargetAtTime(0,t,1.5);
    this.theme=theme;this.themeBus=this.ctx.createGain();this.themeBus.gain.value=0;this.themeBus.connect(this.score);this.themeBus.gain.setTargetAtTime(1,t,1.5);
    this.retired.push({node:old,end:t+10});
    this.pendingTheme=null;
  }
  switchPhrase(theme,at){
    const old=this.score;old.gain.setTargetAtTime(0,at,.45);this.retired.push({node:old,end:at+3});
    for(const v of this.drones)v.osc.stop(at+3);this.drones.clear();
    this.score=this.ctx.createGain();this.score.gain.value=0;this.score.connect(this.gain);this.score.gain.setTargetAtTime(1,at,.45);
    this.themeBus=this.ctx.createGain();this.themeBus.connect(this.score);
    this.drums=this.ctx.createGain();this.drums.gain.value=this.mood==='tension'?1:0;this.drums.connect(this.score);
    this.theme=theme;this.pendingTheme=null;this.piece=composePiece(this.seed++,theme);
    const offset=2*this.piece.barSeconds;this.start=at-offset;this.i=this.piece.events.findIndex(e=>e.t>=offset);
    if(this.i<0)this.i=this.piece.events.length;
    this.drone(at,Math.max(4,this.piece.length-offset));
    if(this.pendingMood)this.pendingMood.at=at+this.piece.barSeconds;
  }
  setMood(m,immediate=false) {
    if(!immediate&&m!=='off'&&m!=='menu'&&this.mood!=='off'&&this.piece){
      if(m===this.mood){this.pendingMood=null;return;}
      const bar=this.piece.barSeconds||BAR*EIGHTH,now=this.ctx.currentTime;
      this.pendingMood={m,at:this.start+Math.ceil(Math.max(0,now+.35-this.start)/bar)*bar};return;
    }
    this.pendingMood=null;
    if (m === this.mood) return;
    const was = this.mood, t = this.ctx.currentTime;
    this.mood = m;
    this.gain.gain.cancelScheduledValues(t);
    this.gain.gain.setTargetAtTime(m === 'off' ? 0 : 1, t, m === 'off' ? 0.4 : 0.8);
    this.drums.gain.cancelScheduledValues(t);
    this.drums.gain.setTargetAtTime(m === 'tension' ? 1 : 0, t, 1.2);
    if(m==='off'){
      if(this.pendingTheme)this.theme=this.pendingTheme.theme;this.pendingTheme=null;
      const old=this.score;old.gain.setTargetAtTime(0,t,.06);this.retired.push({node:old,end:t+.4});
      for(const voice of this.drones){voice.osc.stop(t+.25);}this.drones.clear();
      this.score=this.ctx.createGain();this.score.connect(this.gain);
      this.themeBus=this.ctx.createGain();this.themeBus.connect(this.score);
      this.drums=this.ctx.createGain();this.drums.gain.value=0;this.drums.connect(this.score);
    }
    if (m === 'off' || was === 'off') this.piece = null;
  }

  // Agenda as notas dos próximos instantes; chamado a cada ~50 ms.
  pump(offline=false) {
    this.retired=this.retired.filter(v=>{if(v.end>this.ctx.currentTime)return true;v.node.disconnect();return false;});
    if (this.mood === 'off' || (!offline&&this.ctx.state !== 'running')) return;
    const now = this.ctx.currentTime;
    if(this.pendingTheme&&now>=this.pendingTheme.at)this.switchPhrase(this.pendingTheme.theme,Math.max(this.pendingTheme.at,now));
    if(this.pendingMood&&now>=this.pendingMood.at)this.setMood(this.pendingMood.m,true);
    const until=Math.min(now+.3,this.pendingMood?.at??Infinity,this.pendingTheme?.at??Infinity);
    if (!this.piece || (this.i >= this.piece.events.length && now > this.start + this.piece.length - 0.3)) {
      const end = this.piece ? this.start + this.piece.length : 0;   // emenda a próxima peça
      this.piece = composePiece(this.seed++,this.theme);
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
    if (e.kind === 'note') {
      const voice=THEMES[this.theme].voice,out=this.themeBus,len=Math.min(3,Math.max(.3,e.len));
      pluck(ctx,out,when,e.freq,e.vel*(this.mood==='tension'?.75:1)*(voice==='pluck'?1:.5),{decay:Math.max(.6,e.len*1.2)});
      if(voice==='flute')tone(ctx,out,when,e.freq,len,e.vel*.32,{attack:.08,release:.18});
      if(voice==='mallet'){tone(ctx,out,when,e.freq,.3,e.vel*.35,{release:.25});tone(ctx,out,when,e.freq*2,.16,e.vel*.09,{release:.12});}
      if(voice==='strings'){tone(ctx,out,when,e.freq,len,e.vel*.18,{type:'triangle',attack:.15,release:.25});tone(ctx,out,when,e.freq*2,len,e.vel*.045,{attack:.18,release:.25});}
      if(voice==='orchestral'){tone(ctx,out,when,e.freq,len,e.vel*.2,{type:'triangle',attack:.18,release:.3});tone(ctx,out,when,e.freq*2,len,e.vel*.055,{type:'sawtooth',cutoff:e.freq*3,attack:.2,release:.3});}
      if(voice==='ambient'){tone(ctx,out,when,e.freq,len,e.vel*.22,{attack:.3,release:.4});tone(ctx,out,when,e.freq*2,len,e.vel*.065,{type:'triangle',attack:.25,release:.4});}
      if(voice==='brass')tone(ctx,out,when,e.freq,len,e.vel*.14,{type:'sawtooth',cutoff:e.freq*3,attack:.09,release:.22});
      if(this.mood==='menu')pluck(ctx,out,when+.12,e.freq*.5,e.vel*.2,{decay:.7});
    }
    else if (e.kind === 'bass') {
      pluck(ctx, this.themeBus, when, e.freq, e.vel);
      if(this.mood==='development')pluck(ctx,this.score,when+.24,e.freq*2,e.vel*.28,{decay:.5});
    }
    else if (e.kind === 'drum') {
      if (e.layer === 'tension' ? this.mood !== 'tension' : this.mood === 'tension') return;
      const out = e.layer === 'tension' ? this.drums : this.score;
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
    f.connect(g).connect(this.score);
    for (const [hz, type, v] of [[73.42, 'sine', 0.05], [110, 'triangle', 0.025]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = hz; og.gain.value = v;
      o.connect(og).connect(f);
      const voice={osc:o};this.drones.add(voice);o.onended=()=>this.drones.delete(voice);
      o.start(t); o.stop(t + len + 0.05);
    }
  }
}

// Para os testes: rende alguns segundos de música num contexto offline.
export async function renderMusic(seconds, { seed = 1, mood = 'calm', sampleRate = 22050, theme = 'ancient' } = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const m = new MusicPlayer(ctx, ctx.destination);
  m.mood = mood;m.theme=THEMES[theme]?theme:'ancient';
  m.gain.gain.value = 1;
  m.drums.gain.value = mood === 'tension' ? 1 : 0;
  for (let t = 0, s = seed; t < seconds; s++) {
    const p = composePiece(s,m.theme);
    for (const e of p.events) if (t + e.t < seconds) m.play(e, t + e.t);
    t += p.length;
  }
  return ctx.startRendering();
}

export const THEMES={ancient:{voice:'pluck',tempo:1},sahel:{voice:'mallet',tempo:1.12,motif:[5,8,5,10]},maritime:{voice:'flute',tempo:1.04,motif:[5,7,8,10]},japan:{voice:'flute',tempo:.9,motif:[10,8,7,5]},industrial:{voice:'strings',tempo:1.08,motif:[5,5,8,10]},greatwar:{voice:'brass',tempo:1.16,motif:[5,8,8,10]}};
THEMES.worldwar={voice:'orchestral',tempo:1.08,motif:[5,7,10,8]};
THEMES.coldwar={voice:'ambient',tempo:.86,motif:[10,7,5,8]};
export function musicTheme(g,pid){
 const p=g.s.players[pid],scn=g.data.scenarios[g.s.scenarioId]||{},chapter=scn.chapter;
 const region=g.data.civilizations?.civs?.[p?.civ]?.region;
 if(p?.era>=10)return 'coldwar';if(p?.era>=9)return 'worldwar';if(p?.era>=8)return 'greatwar';if(p?.era>=6||chapter===5)return 'industrial';
 if(scn.region==='jp'||p?.civ==='japan')return 'japan';if(chapter===3||region==='sahel')return 'sahel';if(chapter===4||region==='indianOcean')return 'maritime';return 'ancient';
}

export const ARRANGEMENTS={
 ancient:{roots:[0,2,0,-1],rest:[12,22],thin:1,drums:[[0,'low',1],[4,'low',.6],[7,'tak',.3]]},
 sahel:{roots:[0,0,2,-2],rest:[14],thin:1,drums:[[0,'low',.8],[2,'tak',.6],[3,'tak',.4],[5,'low',.7],[7,'tak',.5]]},
 maritime:{roots:[0,2,-1,2],rest:[10,20],thin:1,drums:[[0,'low',.7],[3,'tak',.4],[6,'low',.5]]},
 japan:{roots:[0,-2,0,1],rest:[6,12,20],thin:2,drums:[[0,'low',.6],[6,'tak',.25]]},
 industrial:{roots:[0,-1,2,0],rest:[8,18],thin:1,drums:[[0,'low',.8],[2,'tak',.4],[4,'low',.8],[6,'tak',.4]]},
 greatwar:{roots:[0,-2,-1,0],rest:[10,22],thin:1,drums:[[0,'low',1],[1,'tak',.3],[4,'low',.8],[5,'tak',.3],[7,'tak',.45]]}
};

ARRANGEMENTS.worldwar={roots:[0,2,-2,-1],rest:[8,16,22],thin:1,drums:[[0,'low',.8],[3,'tak',.3],[4,'low',.65],[6,'tak',.4]]};
ARRANGEMENTS.coldwar={roots:[0,-1,-2,2],rest:[6,14,20,24],thin:2,drums:[[0,'low',.65],[3,'tak',.25],[6,'low',.45]]};
