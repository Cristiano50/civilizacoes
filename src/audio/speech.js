// Pronúncia opcional, acionada pelo jogador. Usa as vozes instaladas no sistema
// (Web Speech API, funciona offline com as vozes locais do Windows).
// Se não houver voz em inglês, o botão não aparece.

export class Speech {
  constructor(settings = {}) {
    this.settings=settings;
    this.voice = null;
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    if (this.synth) {
      const pick = () => {
        const voices = this.synth.getVoices();
        this.voice = voices.find((v) => v.lang === 'en-US' && v.localService) || voices.find((v) => v.lang && v.lang.startsWith('en') && v.localService) || voices.find((v) => v.lang && v.lang.startsWith('en')) || null;
      };
      pick();
      this.synth.addEventListener?.('voiceschanged', pick);
    }
  }

  available() {
    return !!(this.synth && this.voice);
  }

  // onSpeaking(true/false): avisa quando a voz começa e termina (a música abaixa enquanto fala).
  stop(){if(!this.current)return;this.current=null;this.synth?.cancel();this.onSpeaking?.(false);}
  apply(){if(this.settings.muted||this.settings.voiceVolume===0)this.stop();}
  say(text) {
    if (globalThis.document?.hidden||!this.available()||this.settings.muted||this.settings.voiceVolume===0) return;
    this.onBeforeSpeaking?.();
    this.synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = this.voice;
    u.lang = this.voice.lang;
    u.rate = 0.9;
    u.volume = Math.max(0,Math.min(1,this.settings.voiceVolume??.85));
    this.current=u;this.onSpeaking?.(true);
    u.onstart = () => {if(this.current===u)this.onSpeaking?.(true);};
    u.onend = u.onerror = () => {if(this.current===u){this.current=null;this.onSpeaking?.(false);}};
    this.synth.speak(u);
  }
}
