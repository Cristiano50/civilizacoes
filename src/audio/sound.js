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
export class Sound {
  constructor(settings,opts={}) {
    this.settings=settings;this.ctx=null;this.mood='off';this.ducked=false;this.duckOwners=new Set();
    this.last=new Map();this.active=[];this.variation=new Map();this.voices=0;this.live=false;this.alertUntil=0;this.offline=!!opts.context;
    if(opts.context){this.init(opts.context);this.live=true;}
  }
  available(){return typeof window!=='undefined'&&!!(window.AudioContext||window.webkitAudioContext);}
  unlock(){
    if(this.ctx){if(this.ctx.state==='suspended'&&!document.hidden)this.ctx.resume();return;}
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    this.init(new AC({latencyHint:'interactive'}));
    this.timer=setInterval(()=>{this.cleanup();this.music.pump();},50);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.ctx.suspend();else this.ctx.resume();});
  }
  init(ctx){
    this.ctx=ctx;this.compressor=ctx.createDynamicsCompressor();
    this.compressor.attack.value=.003;this.compressor.release.value=.25;
    // Final soft ceiling bounds summed peaks; compressor alone is not a limiter.
    const ceiling=ctx.createWaveShaper(),curve=new Float32Array(4097);
    for(let i=0;i<curve.length;i++){const x=i/(curve.length-1)*2-1;curve[i]=.96*Math.tanh(x/.96);}
    this.output=ceiling;ceiling.curve=curve;ceiling.oversample='2x';this.compressor.connect(ceiling).connect(ctx.destination);
    this.master=ctx.createGain();this.master.connect(this.compressor);
    for(const bus of ['sfx','alerts','ambience','musicBus','unitVoice']){this[bus]=ctx.createGain();this[bus].connect(this.master);}
    this.voicePack=new VoicePack(ctx);if(!this.offline)this.voicePack.load();
    this.samples=new SampleBank(ctx);if(!this.offline)this.samples.load();
    this.music=new MusicPlayer(ctx,this.musicBus);this.apply();this.music.setMood(this.mood);
  }
  running(){return !!this.ctx&&(this.live||this.ctx.state==='running');}
  apply(){
    if(!this.ctx)return;const s=this.settings,t=this.ctx.currentTime,alert=t<this.alertUntil;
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
  setMood(m,force=false){if(this.hold&&!force||m===this.mood)return;this.mood=m;this.music?.setMood(m);}
  setTheme(theme){this.music?.setTheme(theme);}
  cleanup(){
    if(!this.ctx)return;const t=this.ctx.currentTime;
    this.active=this.active.filter(v=>{if(v.end>t)return true;v.p.disconnect();return false;});this.voices=this.active.length;
    if(this.alertUntil&&t>=this.alertUntil){this.alertUntil=0;this.apply();}
  }
  play(name,{gain=1,pan=0,variant,group}={}){
    const def=CUES[name],s=this.settings;
    if(!def||!this.running()||s.muted||gain<=.02)return false;
    const bus=busOf(name),vol=bus==='alerts'?level(s.alertVolume,.85):bus==='ambience'?level(s.ambienceVolume,.45):level(s.sfxVolume,.7);
    if(vol<=0)return false;
    // Audio clock pauses with the tab, unlike wall-clock timers.
    const ctx=this.ctx,now=ctx.currentTime,key=REGIONAL_COMBAT.has(name)?name+':'+combatSector(pan):group?name+':'+group:name;
    if(now-(this.last.get(key)??-1e9)<def.gap/1000)return false;
    this.cleanup();const priority=priorityOf(name),cap=priority>=3?MAX_VOICES:MAX_VOICES-RESERVED_ALERTS;
    if(this.active.length>=cap){
      const victim=this.active.filter(v=>v.priority<priority).sort((a,b)=>a.priority-b.priority||a.end-b.end)[0];
      if(!victim)return false;
      victim.g.gain.setTargetAtTime(0,now,.005);victim.end=now+.03;
      // Keep the fading node tracked separately, but it no longer consumes a voice slot.
      this.active.splice(this.active.indexOf(victim),1);
      setTimeout(()=>victim.p.disconnect(),50);
    }
    if(this.last.size>=2048){for(const [k,at]of this.last)if(now-at>30)this.last.delete(k);if(this.last.size>=2048)this.last.delete(this.last.keys().next().value);}
    this.last.set(key,now);
    const g=ctx.createGain(),p=ctx.createStereoPanner();g.gain.value=Math.min(1.5,gain);p.pan.value=Math.max(-1,Math.min(1,pan));g.connect(p).connect(this[bus]);
    const n=this.variation.get(name)||0;this.variation.set(name,n+1);
    const v=variant??((n*3)%7)/7,sampleDuration=this.samples.play(name,g,now+.01,v);
    if(sampleDuration===false)def.play(ctx,g,now+.01,v);
    this.active.push({g,p,priority,end:now+Math.max(def.dur,sampleDuration||0)+.3});this.voices=this.active.length;
    if(priority===4){this.alertUntil=Math.max(this.alertUntil,now+def.dur+.25);this.apply();}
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
