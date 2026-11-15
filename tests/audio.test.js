// Som e música, verificados sem ouvir: cada efeito é renderizado num contexto offline e
// medido (soa, termina em silêncio, não satura); a música só usa notas da escala e é
// reproduzível pela semente; volumes, silêncio, repetição rápida e som posicional.

import { describe, it, assert } from './harness.js';
import { CUES, TIERS } from '../src/audio/synth.js';
import { Sound, spatial, renderCue } from '../src/audio/sound.js';
import { composePiece, renderMusic, SCALE_HZ, freqOf } from '../src/audio/music.js';

function measure(buf, from = 0, to = Infinity) {
  let peak = 0, sum = 0, n = 0, bad = false;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    const a = Math.floor(from * buf.sampleRate), b = Math.min(d.length, Math.floor(to * buf.sampleRate));
    for (let i = a; i < b; i++) {
      const x = d[i];
      if (!Number.isFinite(x)) bad = true;
      peak = Math.max(peak, Math.abs(x));
      sum += x * x; n++;
    }
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, n)), bad };
}

// Volume percebido aproximado: o maior RMS em janelas de 50 ms (passo de 10 ms), em dBFS.
// Para sons curtos, representa melhor o que se ouve do que o RMS do som inteiro.
export function loudness(buf) {
  const sr = buf.sampleRate, win = Math.round(sr * 0.05), hop = Math.round(sr * 0.01);
  const chans = [...Array(buf.numberOfChannels).keys()].map((c) => buf.getChannelData(c));
  let best = 0;
  for (let s = 0; s + win <= chans[0].length; s += hop) {
    let sum = 0;
    for (const d of chans) for (let i = s; i < s + win; i++) sum += d[i] * d[i];
    best = Math.max(best, sum / (win * chans.length));
  }
  return 20 * Math.log10(Math.sqrt(best) + 1e-9);
}

const VARIANTS = (name) => (name === 'select' ? ['civil', 'military', 'building', 'other'] : name === 'hit' ? [0, 0.9] : [0]);
const notes = (p) => p.events.filter((e) => e.kind === 'note');

describe('Som e música', () => {
  it('cada efeito soa, termina em silêncio e não satura', async () => {
    const problems = [];
    for (const [name, def] of Object.entries(CUES)) {
      for (const v of VARIANTS(name)) {
        const buf = await renderCue(name, v);
        const all = measure(buf), tail = measure(buf, def.dur + 0.25);
        if (all.bad) problems.push(`${name}: valor inválido`);
        if (all.peak < 0.01) problems.push(`${name}: mudo`);
        if (all.peak > 0.6) problems.push(`${name}: pico ${all.peak.toFixed(2)}`);
        if (tail.rms > 0.002) problems.push(`${name}: ainda soa depois de ${def.dur} s`);
      }
    }
    assert.equal(problems.length, 0, problems.join('; '));
  });

  it('cada efeito fica na faixa de volume da sua função (±2,5 dB)', async () => {
    const off = [];
    for (const [name, def] of Object.entries(CUES)) {
      assert.ok(def.tier in TIERS, `${name}: faixa desconhecida ${def.tier}`);
      for (const v of VARIANTS(name)) {
        const db = loudness(await renderCue(name, v));
        if (Math.abs(db - TIERS[def.tier]) > 2.5) off.push(`${name}${VARIANTS(name).length > 1 ? ':' + v : ''} ${db.toFixed(1)} dB (${def.tier} = ${TIERS[def.tier]})`);
      }
    }
    assert.equal(off.length, 0, off.join('; '));
    // A ordem das faixas é o que importa para o jogador: alerta acima de tudo, interface abaixo.
    assert.ok(TIERS.alert > TIERS.strong && TIERS.strong > TIERS.mid && TIERS.mid > TIERS.soft && TIERS.soft > TIERS.texture && TIERS.texture > TIERS.ui);
  });

  it('o painel de audição tem nome para cada efeito nos dois idiomas', async () => {
    const pt = await (await fetch('../data/locales/pt-BR.json')).json();
    const en = await (await fetch('../data/locales/en.json')).json();
    const missing = [];
    for (const name of Object.keys(CUES)) {
      const keys = name === 'select' ? VARIANTS('select').map((v) => 'snd.select.' + v) : ['snd.' + name];
      for (const k of keys) if (!(k in pt) || !(k in en)) missing.push(k);
    }
    assert.equal(missing.length, 0, missing.join(', '));
  });

  it('música: só notas da escala, na ordem, e a mesma semente dá a mesma peça', () => {
    const p = composePiece(5);
    assert.equal(JSON.stringify(p), JSON.stringify(composePiece(5)));
    assert.notEqual(JSON.stringify(notes(p)), JSON.stringify(notes(composePiece(6))), 'sementes diferentes deveriam variar a melodia');
    assert.ok(notes(p).length >= 30, `só ${notes(p).length} notas`);
    assert.ok(p.events.every((e, i, a) => i === 0 || a[i - 1].t <= e.t), 'eventos fora de ordem');
    for (let seed = 1; seed <= 40; seed++) {
      const q = composePiece(seed);
      for (const e of q.events) if (e.freq) assert.ok(SCALE_HZ.has(Math.round(e.freq * 100) / 100), `semente ${seed}: ${e.freq} Hz fora da escala`);
      assert.ok(notes(q).every((e) => e.freq >= freqOf(5) - 0.01 && e.freq <= freqOf(11) + 0.01), `semente ${seed}: melodia fora da faixa ré 4–fá 5`);
    }
  });

  it('música renderizada: audível, sem saturar; a tensão acrescenta o tambor', async () => {
    const calm = measure(await renderMusic(30, { seed: 3, mood: 'calm' }));
    const tense = measure(await renderMusic(30, { seed: 3, mood: 'tension' }));
    assert.ok(!calm.bad && !tense.bad, 'valor inválido');
    assert.ok(calm.rms > 0.01 && calm.rms < 0.15, `calma: rms ${calm.rms.toFixed(4)}`);
    assert.ok(calm.peak < 0.6 && tense.peak < 0.6, `picos ${calm.peak.toFixed(2)} / ${tense.peak.toFixed(2)}`);
    assert.ok(tense.rms > calm.rms, `tensão ${tense.rms.toFixed(4)} × calma ${calm.rms.toFixed(4)}`);
  });

  it('volume zero, silêncio, repetição rápida e excesso de vozes descartam o efeito', () => {
    const settings = { sfxVolume: 0.7, musicVolume: 0.45, muted: false };
    const s = new Sound(settings, { context: new OfflineAudioContext(2, 22050, 22050) });
    assert.ok(s.play('hit'), 'primeiro golpe deveria tocar');
    assert.ok(!s.play('hit'), 'repetição imediata deveria ser descartada');
    assert.ok(s.play('click'));
    settings.muted = true;
    assert.ok(!s.play('order'), 'silenciado');
    settings.muted = false; settings.sfxVolume = 0;
    assert.ok(!s.play('order'), 'volume zero');
    settings.sfxVolume = 0.7;
    assert.ok(!s.play('order', { gain: 0 }), 'longe demais da tela');
    assert.ok(!s.play('inexistente'));
    s.voices = 24;
    assert.ok(!s.play('order'), 'vozes demais');
    s.voices = 0;
    assert.ok(s.play('order'));
  });

  it('som posicional: centro da tela cheio, borda mais baixa e de lado, longe some', () => {
    const cam = { w: 1000, h: 600, toScreen: (x, y) => ({ x, y }) };
    const mid = spatial(cam, 500, 300), right = spatial(cam, 1000, 300), far = spatial(cam, 2200, 300);
    assert.equal(mid.gain, 1);
    assert.equal(mid.pan, 0);
    assert.ok(right.gain < 1 && right.gain > 0.5 && right.pan > 0.5, JSON.stringify(right));
    assert.equal(far.gain, 0);
    assert.ok(spatial(cam, 0, 300).pan < -0.5);
  });
});
