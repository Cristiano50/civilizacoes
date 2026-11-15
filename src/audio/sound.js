// Mesa de som: efeitos e música, com volumes do jogador e um limitador na saída.
// Só ouve a partida (eventos e estado, como o renderizador); nunca altera a simulação.
// O navegador só libera áudio depois de um gesto do jogador: o contexto nasce no primeiro
// clique ou tecla, e antes disso os efeitos são simplesmente descartados.

import { CUES } from './synth.js';
import { MusicPlayer } from './music.js';

const MAX_VOICES = 24;      // efeitos simultâneos; acima disso, os novos são descartados

export class Sound {
  // opts.context: contexto pronto (testes, com OfflineAudioContext).
  constructor(settings, opts = {}) {
    this.settings = settings;
    this.ctx = null;
    this.mood = 'off';
    this.ducked = false;
    this.last = new Map();
    this.voices = 0;
    this.live = false;
    if (opts.context) { this.init(opts.context); this.live = true; }
  }

  available() {
    return typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.init(new AC({ latencyHint: 'interactive' }));
    this.timer = setInterval(() => this.music.pump(), 50);
    // Aba escondida: suspende o áudio (o relógio para e as notas agendadas esperam).
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.ctx.suspend(); else this.ctx.resume(); });
  }

  init(ctx) {
    this.ctx = ctx;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14; limit.knee.value = 12; limit.ratio.value = 4;
    limit.attack.value = 0.003; limit.release.value = 0.25;
    limit.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(limit);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    this.music = new MusicPlayer(ctx, this.musicBus);
    this.apply();
    this.music.setMood(this.mood);
  }

  running() {
    return !!this.ctx && (this.live || this.ctx.state === 'running');
  }

  // Volumes dos Ajustes (0–1) e o silêncio geral; a voz de pronúncia abaixa a música.
  apply() {
    if (!this.ctx) return;
    const s = this.settings, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : 1, t, 0.03);
    this.sfx.gain.setTargetAtTime(s.sfxVolume, t, 0.03);
    this.musicBus.gain.setTargetAtTime(s.musicVolume * (this.ducked ? 0.3 : 1), t, 0.15);
  }

  duck(on) { this.ducked = on; this.apply(); }

  // 'menu' e 'calm' (só a lira e o bordão), 'tension' (com tambor) ou 'off'.
  // Com "hold" (painel de audição aberto), a partida não troca o clima escolhido pelo jogador.
  setMood(m, force = false) {
    if (this.hold && !force) return;
    if (m === this.mood) return;
    this.mood = m;
    if (this.music) this.music.setMood(m);
  }

  // Toca um efeito. Devolve false se foi descartado: sem áudio liberado, silenciado,
  // repetido rápido demais, longe demais da tela ou com vozes demais ao mesmo tempo.
  play(name, { gain = 1, pan = 0, variant = 0 } = {}) {
    const def = CUES[name];
    const s = this.settings;
    if (!def || !this.running() || s.muted || s.sfxVolume <= 0 || gain <= 0.02 || this.voices >= MAX_VOICES) return false;
    const now = performance.now();
    if (now - (this.last.get(name) ?? -1e9) < def.gap) return false;
    this.last.set(name, now);
    const ctx = this.ctx, g = ctx.createGain(), p = ctx.createStereoPanner();
    g.gain.value = gain;
    p.pan.value = pan;
    g.connect(p).connect(this.sfx);
    def.play(ctx, g, ctx.currentTime + 0.01, variant);
    this.voices++;
    setTimeout(() => { this.voices--; p.disconnect(); }, (def.dur + 0.3) * 1000);
    return true;
  }
}

// Posição no mapa → volume e lado. Na tela, volume quase cheio e lado conforme a posição;
// fora dela, o som enfraquece e some a uma tela de distância.
export function spatial(cam, x, y) {
  const p = cam.toScreen(x, y);
  const dx = (p.x - cam.w / 2) / (cam.w / 2), dy = (p.y - cam.h / 2) / (cam.h / 2);
  const d = Math.max(Math.abs(dx), Math.abs(dy));         // 1 = borda da tela
  const gain = d <= 1 ? 1 - 0.3 * d : Math.max(0, 0.7 * (2 - d));
  return { gain, pan: Math.max(-0.8, Math.min(0.8, dx * 0.6)) };
}

// Para os testes: rende um efeito num contexto offline.
export async function renderCue(name, variant = 0, sampleRate = 22050) {
  const def = CUES[name];
  const ctx = new OfflineAudioContext(2, Math.ceil((def.dur + 0.6) * sampleRate), sampleRate);
  def.play(ctx, ctx.destination, 0.01, variant);
  return ctx.startRendering();
}
