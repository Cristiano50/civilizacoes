import {voiceGroup,VOICE_LINES,responseAction} from './voice-pack.js';
// Optional acknowledgements: bundled Portuguese clips with local-system fallback; never a queue of stale orders.
const LINES={
 pt:{select:['Pronto.','Às ordens.'],move:['A caminho.','Vamos lá.'],work:['Ao trabalho.','Pode deixar.'],attack:['Avançar!','Ao ataque!']},
 en:{select:['Ready.','At your command.'],move:['On my way.','Moving.'],work:['To work.','Right away.'],build:['Starting construction.','Let us build.'],repair:['Repairing the damage.','Starting repairs.'],gather:['Gathering resources.','Collecting supplies.'],sail:['Preparing to sail.','Sailing to the destination.'],drive:['Vehicle ready.','Following the route.'],attack:['Advance!','Attacking!']}
};
export class UnitResponses{
 constructor(settings,sound,language=()=> 'pt-BR',synth=globalThis.speechSynthesis,utterance=text=>new SpeechSynthesisUtterance(text)){this.utterance=utterance;this.settings=settings;this.sound=sound;this.language=language;this.synth=synth;this.owned=false;this.last=-Infinity;this.serial=0;this.count=0;this.takes=new Map();sound.onSuspend=()=>this.stop();sound.onUrgent=()=>{if(this.systemUtterance)this.stop();};}
 voice(){const lang=this.language().startsWith('pt')?'pt':'en';const voices=this.synth?.getVoices().filter(v=>v.localService&&v.lang.toLowerCase().startsWith(lang))||[];return voices.find(v=>v.lang.toLowerCase()===this.language().toLowerCase())||voices[0];}
 available(){return this.language().startsWith('pt')&&!!this.sound.voicePack?.buffers.size||!!this.voice();}
 prepare(unit){
  if(this.sound.hidden||!unit||unit.kind!=='unit'||!this.settings.unitVoices||this.settings.muted||(this.settings.unitVoiceVolume??.65)<=0||!this.language().startsWith('pt'))return;
  const group=voiceGroup(unit),move=responseAction('move',unit),travel=['fly','sail','drive'].includes(move)?'military':group;
  this.sound.voicePack?.load([group+':select',travel+':'+move,group+':attack',...(group==='worker'?['worker:work','worker:build','worker:repair','worker:gather']:[])]);
 }
 say(action,unit,now=performance.now()){
  const s=this.settings,voice=this.voice();if(this.sound.hidden||!unit||unit.kind!=='unit'||!Object.values(VOICE_LINES).some(lines=>lines[action])||!s.unitVoices||s.muted||(s.unitVoiceVolume??.65)<=0||this.clip||this.synth?.speaking||this.synth?.pending||now-this.last<2200)return false;
  action=responseAction(action,unit);
  if(this.language().startsWith('pt'))this.sound.voicePack?.load([(['fly','sail','drive'].includes(action)?'military':voiceGroup(unit))+':'+action],1);
  this.prepare(unit);
  const group=['sail','drive','fly'].includes(action)?'military':voiceGroup(unit),takeKey=group+'-'+action,take=this.takes.get(takeKey)||0;
  const lines=VOICE_LINES[group]?.[action]||[],pack=this.sound.voicePack;let actualTake=take;
  for(let offset=0;offset<lines.length;offset++){const i=(take+offset)%lines.length;if(pack?.buffers.has(takeKey+'-'+i)){actualTake=i;break;}}
  const buffer=this.language().startsWith('pt')?(pack?.buffers.get(takeKey+'-'+actualTake)||(!voice?this.sound.voicePack?.buffers.get(group+'-select-0'):null)):null;
  if(buffer&&this.sound.running()){
   const ctx=this.sound.ctx,src=ctx.createBufferSource(),gain=ctx.createGain(),serial=++this.serial;
   gain.gain.value=s.unitVoiceVolume??.65;src.buffer=buffer;src.connect(gain).connect(this.sound.unitVoice);
   this.clip={src,gain};this.owned=true;this.last=now;this.takes.set(takeKey,(actualTake+1)%(lines.length||2));this.sound.duck(true,'units');
   src.onended=()=>{src.disconnect();gain.disconnect();if(serial===this.serial){this.clip=null;this.owned=false;this.sound.duck(false,'units');}};
   src.start();return true;
  }
  if(!voice){
   // Immediate neutral acknowledgement; never schedule a late spoken order.
   if(!this.sound.running?.())return false;
   const ctx=this.sound.ctx,src=ctx.createOscillator(),gain=ctx.createGain(),serial=++this.serial,t=ctx.currentTime;
   const modern=(this.sound.era||1)>=8;src.type=modern?'sine':'triangle';
   src.frequency.setValueAtTime(modern?660:340,t);src.frequency.exponentialRampToValueAtTime(modern?880:150,t+.08);
   gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.07*(s.unitVoiceVolume??.65),t+.012);gain.gain.exponentialRampToValueAtTime(.0001,t+.14);
   src.connect(gain).connect(this.sound.unitVoice);this.clip={src,gain,ack:true};this.owned=true;this.last=now;
   src.onended=()=>{src.disconnect();gain.disconnect();if(serial===this.serial){this.clip=null;this.owned=false;}};src.start(t);src.stop(t+.15);return true;
  }
  if((this.sound.alertUntil||0)>(this.sound.ctx?.currentTime||0))return false;
  this.owned=true;this.last=now;const lang=this.language().startsWith('pt')?'pt':'en',list=(action==='fly'?(lang==='pt'?['Rota confirmada. Iniciando deslocamento.','Tripulação pronta. Seguindo para a posição.']:['Flight route confirmed.','Crew ready. Moving to position.']):(lang==='pt'?VOICE_LINES[group]?.[action]:LINES.en[action]))||LINES[lang].work,u=this.utterance(list[this.count++%list.length]),serial=++this.serial;
  this.systemUtterance=u;
  u.voice=voice;u.lang=voice.lang;u.volume=s.unitVoiceVolume??.65;u.rate=1;u.pitch=unit.type==='worker'?1.02:.92;
  u.onstart=()=>{if(serial===this.serial)this.sound.duck(true,'units');};u.onend=u.onerror=()=>{if(serial===this.serial){this.owned=false;this.systemUtterance=null;this.sound.duck(false,'units');}};try{this.synth.speak(u);return true;}catch{this.owned=false;this.systemUtterance=null;this.sound.duck(false,'units');return false;}
 }
 stop(){if(!this.owned)return;this.owned=false;this.systemUtterance=null;this.serial++;if(this.clip){this.clip.src.stop();this.clip.src.disconnect();this.clip.gain.disconnect();this.clip=null;}else this.synth?.cancel();this.sound.duck(false,'units');}
 apply(){if(this.systemUtterance&&this.systemUtterance.volume!==(this.settings.unitVoiceVolume??.65))this.stop();if(this.clip&&!this.clip.ack)this.clip.gain.gain.setTargetAtTime(this.settings.unitVoiceVolume??.65,this.sound.ctx.currentTime,.03);if(this.settings.muted||!this.settings.unitVoices||this.settings.unitVoiceVolume===0)this.stop();}
}
