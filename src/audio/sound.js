import {VoicePack} from './voice-pack.js';
import {SampleBank} from './samples.js';
// Audio presentation only: independent of deterministic simulation.
import { CUES } from './synth.js';
import { MusicPlayer } from './music.js';
export const MAX_VOICES = 24;
export const RESERVED_ALERTS = 4;
const REGIONAL_COMBAT=new Set(['tankShot','cannonShot','rifleShot','machineBurst','musketShot','mortarShot','rocketLaunch','atgmLaunch','samLaunch','missileLaunch','torpedoLaunch','flakShot','shellImpact','missileImpact','airBurst','underwaterBlast','metalImpact']);
export const combatSector=pan=>pan<-.2?'left':pan>.2?'right':'center';
export const priorityOf = name => ['alert','hunger','warn','gasAlert','victory','defeat'].includes(name) ? 4 : ['objective','research','complete','ready','error'].includes(name) ? 3 : ['select','order','click','page'].includes(name) ? 2 : CUES[name]?.tier==='texture' ? 0 : 1;
export const busOf = name => priorityOf(name)>=3 ? 'alerts' : CUES[name]?.bus || 'sfx';
const level = (value,fallback) => Number.isFinite(value) ? Math.max(0,Math.min(1,value)) : fallback;
export const alertRank=name=>({victory:5,defeat:5,gasAlert:4,alert:3,warn:3,hunger:2,objective:1,research:1,complete:1,ready:1,error:2.5})[name]||0;
export class Sound {
  constructor(settings,opts={}) {
    this.settings=settings;this.ctx=null;this.mood='off';this.ducked=false;this.duckOwners=new Set();this.ambientScenes=new Set();this.hidden=false;
    this.last=new Map();this.active=[];this.variation=new Map();this.voices=0;this.live=false;this.alertUntil=0;this.offline=!!opts.context;
    if(opts.context){this.init(opts.context);this.live=true;}
  }
  available(){return typeof window!=='undefined'&&!!(window.AudioContext||window.webkitAudioContext);}
  unlock(){
    if(this.ctx){if(this.ctx.state==='suspended'&&!document.hidden)this.ctx.resume();return;}
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    this.init(new AC({latencyHint:'interactive'}));
    this.timer=setInterval(()=>{this.cleanup();this.music.pump();},50);
    document.addEventListener('visibilitychange',()=>this.setHidden(document.hidden));
  }
  setHidden(hidden){this.hidden=hidden;if(hidden){this.onSuspend?.();if(!this.offline)this.ctx?.suspend();}else if(!this.offline)this.ctx?.resume();}
  init(ctx){
    this.ctx=ctx;this.compressor=ctx.createDynamicsCompressor();
    this.compressor.attack.value=.003;this.compressor.release.value=.25;
    // Final soft ceiling bounds summed peaks; compressor alone is not a limiter.
    const ceiling=ctx.createWaveShaper(),curve=new Float32Array(4097);
    for(let i=0;i<curve.length;i++){const x=i/(curve.length-1)*2-1;curve[i]=.96*Math.tanh(x/.96);}
    this.output=ceiling;ceiling.curve=curve;ceiling.oversample='2x';this.compressor.connect(ceiling).connect(ctx.destination);
    this.master=ctx.createGain();this.master.connect(this.compressor);
    for(const bus of ['sfx','alerts','ambience','musicBus','unitVoice']){this[bus]=ctx.createGain();this[bus].connect(this.master);}
    this.voicePack=new VoicePack(ctx);if(!this.offline&&!this.settings.muted&&this.settings.unitVoices&&(this.settings.unitVoiceVolume??.65)>0)this.voicePack.load(['worker:select','military:select']);
    this.samples=new SampleBank(ctx);if(!this.offline&&!this.settings.muted&&(this.settings.sfxVolume??.7)>0)this.samples.load(['footstep','woodWork'],[]);
    this.music=new MusicPlayer(ctx,this.musicBus);this.apply();this.music.setMood(this.settings.muted?'off':this.mood);
  }
  running(){return !this.hidden&&!!this.ctx&&(this.live||this.ctx.state==='running');}
  apply(){
    if(!this.ctx)return;const s=this.settings,t=this.ctx.currentTime,alert=t<this.alertUntil;
    const wasMuted=this.mutedState;this.mutedState=!!s.muted;
    if(s.muted&&!wasMuted){this.onSuspend?.();for(const scene of this.ambientScenes)scene.stop();this.music?.setMood('off');}
    else if(!s.muted&&wasMuted){this.preparedAt=0;this.music?.setMood(this.mood);}
    this.master.gain.setTargetAtTime(s.muted?0:1,t,.03);
    this.sfx.gain.setTargetAtTime(level(s.sfxVolume,.7)*(alert?.65:this.ducked?.65:1),t,.04);
    this.unitVoice.gain.setTargetAtTime(alert?.28:1,t,.045);
    this.alerts.gain.setTargetAtTime(level(s.alertVolume,.85),t,.03);
    this.ambience.gain.setTargetAtTime(level(s.ambienceVolume,.45)*(alert?.35:this.ducked?.4:1),t,.15);
    this.musicBus.gain.setTargetAtTime(level(s.musicVolume,.4)*(this.ducked?.3:alert?.55:1),t,.15);
    const compact=!!s.compactAudio;
    this.compressor.threshold.setTargetAtTime(compact?-26:-14,t,.05);
    this.compressor.knee.value=compact?18:12;this.compressor.ratio.value=compact?8:4;
  }
  duck(on,owner='legacy'){if(on)this.duckOwners.add(owner);else this.duckOwners.delete(owner);this.ducked=this.duckOwners.size>0;this.apply();}
  setMood(m,force=false){if(this.hold&&!force||m===this.mood)return;this.mood=m;if(!this.settings.muted)this.music?.setMood(m);}
  setTheme(theme){this.music?.setTheme(theme);}
  prepareScene(era=1){
    this.era=era;if(this.settings.muted||this.hidden)return;
    const s=this.settings,channels=[(s.sfxVolume??.7)>0,(s.ambienceVolume??.45)>0,!!s.unitVoices&&(s.unitVoiceVolume??.65)>0],signature=channels.join(':');
    if(!this.ctx||(this.preparedEra===era&&this.preparedChannels===signature&&Date.now()-(this.preparedAt||0)<10000))return;this.preparedEra=era;this.preparedChannels=signature;this.preparedAt=Date.now();
    const cues=era>=10?['tankShot','rocketLaunch','atgmLaunch','samLaunch','missileLaunch','missileImpact','airBurst']:era>=8?['tankShot','rifleShot','machineBurst']:era>=6?['cannonShot']:['woodWork','footstep'];
    const loops=era>=10?['jetEngine','rotorEngine','heavyEngine']:era>=8?['heavyEngine','truckEngine','armoredEngine']:[];
    if(channels[0]||channels[1])this.samples.load(channels[0]?cues:[],channels[1]?loops:[]);
    if(channels[2])this.voicePack.load(era>=8?['military:move','military:drive','military:sail',...(era>=10?['military:fly']:[])]:['worker:move','worker:work']);
  }
  cleanup(){
    if(!this.ctx)return;const t=this.ctx.currentTime;
    this.active=this.active.filter(v=>{if(v.end>t)return true;v.p.disconnect();return false;});this.voices=this.active.length;
    if(this.alertUntil&&t>=this.alertUntil){this.alertUntil=0;this.apply();}
  }
  play(name,{gain=1,pan=0,variant,group,important=false}={}){
    const def=CUES[name],s=this.settings;
    if(!def||!this.running()||s.muted||gain<=.02)return false;
    const bus=busOf(name),vol=bus==='alerts'?level(s.alertVolume,.85):bus==='ambience'?level(s.ambienceVolume,.45):level(s.sfxVolume,.7);
    if(vol<=0)return false;
    // Audio clock pauses with the tab, unlike wall-clock timers.
    const ctx=this.ctx,now=ctx.currentTime,key=REGIONAL_COMBAT.has(name)?name+':'+combatSector(pan):group?(def.movementFamily||name)+':'+group:(def.movementFamily||name);
    const rank=alertRank(name);
    let foreground=[];if(rank){
      foreground=this.active.filter(v=>v.alertRank&&v.end>now);
      if(foreground.some(v=>v.alertRank>=rank))return false;
    }
    const score=Math.min(1.5,gain)+(important?.6:0);
    let replacementAt=null;
    if(now-(this.last.get(key)??-1e9)<def.gap/1000){
      const previous=this.active.find(v=>v.key===key);
      if(!REGIONAL_COMBAT.has(name)||!previous||previous.replacement||score<previous.score+.2)return false;
      previous.g.gain.setTargetAtTime(0,now,.005);previous.end=now+.03;
      this.active.splice(this.active.indexOf(previous),1);setTimeout(()=>previous.p.disconnect(),50);
      // At most one replacement per interval: important/near events win without a cascade.
      replacementAt=this.last.get(key);
    }
      for(const v of foreground){v.g.gain.setTargetAtTime(0,now,.005);this.active.splice(this.active.indexOf(v),1);setTimeout(()=>v.p.disconnect(),50);}
    this.cleanup();const priority=priorityOf(name),cap=priority>=3?MAX_VOICES:MAX_VOICES-RESERVED_ALERTS;
    if(this.active.length>=cap){
      const victim=this.active.filter(v=>v.priority<priority||(priority<=1&&v.priority===priority&&score>=v.score+.2)).sort((a,b)=>a.priority-b.priority||a.score-b.score||a.end-b.end)[0];
      if(!victim)return false;
      victim.g.gain.setTargetAtTime(0,now,.005);victim.end=now+.03;
      // Keep the fading node tracked separately, but it no longer consumes a voice slot.
      this.active.splice(this.active.indexOf(victim),1);
      setTimeout(()=>victim.p.disconnect(),50);
    }
    if(this.last.size>=2048){for(const [k,at]of this.last)if(now-at>30)this.last.delete(k);if(this.last.size>=2048)this.last.delete(this.last.keys().next().value);}
    this.last.set(key,replacementAt??now);
    const g=ctx.createGain(),p=ctx.createStereoPanner();g.gain.value=Math.min(1.5,gain);p.pan.value=Math.max(-1,Math.min(1,pan));g.connect(p).connect(this[bus]);
    const n=this.variation.get(name)||0;this.variation.set(name,n+1);
    const v=variant??((n*3)%7)/7,sampleDuration=this.samples.play(name,g,now+.01,v);
    if(!this.offline&&!this.settings.muted)this.samples.load([name],[],1);
    if(sampleDuration===false)def.play(ctx,g,now+.01,v);
    this.active.push({g,p,priority,key,score,alertRank:rank,replacement:replacementAt!==null,end:now+Math.max(def.dur,sampleDuration||0)+.3});this.voices=this.active.length;
    if(priority===4){this.onUrgent?.();this.alertUntil=Math.max(this.alertUntil,now+def.dur+.25);this.apply();}
    return true;
  }
}
export function spatial(cam,x,y){
  const p=cam.toScreen(x,y),dx=(p.x-cam.w/2)/(cam.w/2),dy=(p.y-cam.h/2)/(cam.h/2),d=Math.max(Math.abs(dx),Math.abs(dy));
  return {gain:d<=1?1-.3*d:Math.max(0,.7*(2-d)),pan:Math.max(-.8,Math.min(.8,dx*.6))};
}
export async function renderCue(name,variant=0,sampleRate=22050){
  const def=CUES[name],ctx=new OfflineAudioContext(2,Math.ceil((def.dur+.6)*sampleRate),sampleRate);
  def.play(ctx,ctx.destination,.01,variant);return ctx.startRendering();
}
