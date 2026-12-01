import {AudioLoader} from './loading.js';
import {tone,noiseBurst} from './synth.js';
// Small, licensed sample bank. Loading failure keeps procedural effects available.
const triples=(prefix,ext='ogg')=>[0,1,2].map(i=>`${prefix}-${i}.${ext}`);
export const SAMPLE_CUES={
 rocketLaunch:{files:['../v55/rocket.ogg','../v55/missile.ogg','../v57/launch-0.ogg','../v57/launch-1.ogg'],db:-17,duration:1.35,rate:1,jitter:.025},
 atgmLaunch:{files:['../v55/missile.ogg','../v55/rocket.ogg','../v57/launch-0.ogg','../v57/launch-1.ogg'],db:-21,duration:1.35,rate:1.08,lowpass:2800,jitter:.025},
 samLaunch:{files:['../v55/missile.ogg','../v55/rocket.ogg','../v57/launch-0.ogg','../v57/launch-1.ogg'],db:-17,duration:1.35,rate:1.15,jitter:.025},
 missileLaunch:{files:['../v55/rocket.ogg','../v55/missile.ogg','../v57/launch-0.ogg','../v57/launch-1.ogg'],db:-17,duration:1.35,rate:.82,lowpass:1800,jitter:.025},
 missileImpact:{files:['../v55/blast.ogg','../v55/grenade.ogg','../v57/impact-0.ogg','../v57/impact-1.ogg'],db:-17,duration:1.75,rate:.9,jitter:.025},
 airBurst:{files:['../v55/grenade.ogg','../v55/blast.ogg','../v57/impact-0.ogg','../v57/impact-1.ogg'],db:-17,duration:1.2,rate:1.1,lowpass:3400,jitter:.025},
 tankShot:{files:['../v52/tank-shot.mp3',...triples('../v58/tank')],db:-17,duration:2,rate:1,lowpass:3500,jitter:.025},
 cannonShot:{files:['../v51/cannon.ogg',...triples('../v58/cannon')],db:-23,duration:2.2,rate:.94,lowpass:1900,jitter:.025},
 rifleShot:{files:triples('rifle','wav'),db:-17,duration:.78},
 machineBurst:{files:triples('burst','wav'),db:-21,duration:.4,burst:true},
 footstep:{files:triples('step-earth'),db:-33,duration:.35},
 stepWood:{files:triples('step-wood'),db:-33,duration:.35},
 stepStone:{files:triples('step-stone'),db:-33,duration:.35},
 woodWork:{files:[...triples('wood'),'../v57/wood-0.ogg'],db:-33,duration:.32},
 buildWork:{files:[...triples('wood'),'../v57/wood-0.ogg'],db:-33,duration:.32},
 woodImpact:{files:[...triples('wood'),'../v57/wood-0.ogg'],db:-25,duration:.4},
 metalImpact:{files:[...triples('metal'),'../v57/metal-0.ogg'],db:-21,duration:.4},
 stoneImpact:{files:[...triples('stone'),'../v57/stone-0.ogg'],db:-25,duration:.45},
 earthImpact:{files:[...triples('earth'),'../v57/earth-0.ogg'],db:-25,duration:.4},
};
export function prepareSample(ctx,raw,seconds,db){
 const n=Math.min(raw.length,Math.ceil(seconds*raw.sampleRate)),b=ctx.createBuffer(1,n,raw.sampleRate),d=b.getChannelData(0);
 let mean=0;for(let c=0;c<raw.numberOfChannels;c++){const a=raw.getChannelData(c);for(let i=0;i<n;i++)d[i]+=a[i]/raw.numberOfChannels;}
 for(const x of d)mean+=x;mean/=n;
 let peak=0;for(let i=0;i<n;i++){d[i]=(d[i]-mean)*Math.min(1,i/Math.max(1,raw.sampleRate*.001),(n-1-i)/Math.max(1,raw.sampleRate*.035));peak=Math.max(peak,Math.abs(d[i]));}
 const win=Math.min(n,Math.round(raw.sampleRate*.05));let best=0,sum=0;
 for(let i=0;i<n;i++){sum+=d[i]*d[i];if(i>=win)sum-=d[i-win]*d[i-win];if(i>=win-1)best=Math.max(best,sum/win);}
 const gain=Math.min(peak? .55/peak:1,Math.sqrt(best)>0?10**(db/20)/Math.sqrt(best):1);
 for(let i=0;i<n;i++)d[i]*=gain;return b;
}
export const LOOP_FILES={heavyEngine:'v51/heavy-engine.ogg',truckEngine:'v52/truck-engine.wav',armoredEngine:'v52/armored-engine.wav',rotorEngine:'v55/heli.ogg',jetEngine:'v55/jet.ogg'};
export class SampleBank{
 constructor(ctx){this.ctx=ctx;this.buffers=new Map();this.failures=[];this.loops=new Map();this.jobs=new Map();this.rawJobs=new Map();this.prepared=new Map();this.loader=new AudioLoader();this.lastTake=new Map();this.takeBags=new Map();this.fetching=0;this.waiters=[];this.priorities=new Map();}
 async raw(file,priority=0){
  for(const item of this.waiters)if(item.file===file)item.priority=Math.max(item.priority,priority);
  if(this.rawJobs.has(file))return this.rawJobs.get(file);
  const job=(async()=>{if(this.fetching>=3)await new Promise(resolve=>this.waiters.push({resolve,file,priority}));else this.fetching++;
   try{const raw=await this.loader.decoded(this.ctx,new URL(file,import.meta.url));
    // Prepare every consumer of this shared source, then release the decoded original.
    for(const def of Object.values(SAMPLE_CUES))if(def.files.some(f=>'../../art/audio/v50/'+f===file)){const key=file+'|'+def.duration+'|'+def.db;if(!this.prepared.has(key))this.prepared.set(key,prepareSample(this.ctx,raw,def.duration,def.db));}
    return raw;}
   finally{this.waiters.sort((a,b)=>b.priority-a.priority);const next=this.waiters.shift();if(next)next.resolve();else this.fetching--;}
  })();this.rawJobs.set(file,job);try{return await job;}finally{this.rawJobs.delete(file);}
 }
 load(cues=Object.keys(SAMPLE_CUES),loops=Object.keys(LOOP_FILES),priority=0){
  const jobs=[];
  for(const name of loops){const file=LOOP_FILES[name];if(!file)continue;const key='loop:'+name;if(this.loops.has(name))continue;
   if(!this.jobs.has(key))this.jobs.set(key,(async()=>{try{
   const raw=await this.raw('../../art/audio/'+file),b=this.ctx.createBuffer(1,raw.length,raw.sampleRate),d=b.getChannelData(0);
   let mean=0;for(let i=0;i<d.length;i++){for(let ch=0;ch<raw.numberOfChannels;ch++)d[i]+=raw.getChannelData(ch)[i]/raw.numberOfChannels;mean+=d[i];}mean/=d.length;
   let peak=0;for(let i=0;i<d.length;i++){d[i]-=mean;peak=Math.max(peak,Math.abs(d[i]));}for(let i=0;i<d.length;i++)d[i]*=.65/Math.max(.001,peak);
   // Overlap the tail and head instead of dipping to silence on every revolution.
   const fade=Math.min(Math.round(raw.sampleRate*.08),Math.floor(d.length/4));
   for(let i=0;i<fade;i++){const a=i/fade;d[i]=d[i]*a+d[d.length-fade+i]*(1-a);}
   b.loopEnd=(d.length-fade)/raw.sampleRate;

   this.loops.set(name,b);
  }catch(e){this.failures.push({file,error:String(e)});if(this.failures.length>64)this.failures.shift();}})());jobs.push(this.jobs.get(key).finally(()=>this.jobs.delete(key)));}
  for(const cue of cues){const def=SAMPLE_CUES[cue];if(!def)continue;const key='cue:'+cue;this.priorities.set(cue,Math.max(priority,this.priorities.get(cue)||0));for(const item of this.waiters)if(def.files.some(f=>'../../art/audio/v50/'+f===item.file))item.priority=Math.max(item.priority,priority);if(this.buffers.get(cue)?.length===def.files.length)continue;
   if(!this.jobs.has(key))this.jobs.set(key,(async()=>{const takes=[];for(const file of def.files){try{const source='../../art/audio/v50/'+file,key=source+'|'+def.duration+'|'+def.db;if(!this.prepared.has(key))await this.raw(source,this.priorities.get(cue)||0);takes.push(this.prepared.get(key));const ready=def.files.map(f=>this.prepared.get('../../art/audio/v50/'+f+'|'+def.duration+'|'+def.db)).filter(Boolean);if(ready.length!==this.buffers.get(cue)?.length){this.buffers.set(cue,ready);this.takeBags.delete(cue);}}catch(e){this.failures.push({file,error:String(e)});if(this.failures.length>64)this.failures.shift();}}
    if(takes.length)this.buffers.set(cue,takes);
   })());jobs.push(this.jobs.get(key).finally(()=>this.jobs.delete(key)));
  }return Promise.all(jobs).then(()=>this);
 }
 play(name,out,t,variant=0){
  const takes=this.buffers.get(name);if(!takes?.length)return false;const def=SAMPLE_CUES[name];let bag=this.takeBags.get(name);
  if(!bag?.length||bag.some(i=>i>=takes.length)){bag=takes.map((_,i)=>i);this.takeBags.set(name,bag);}
  let slot=Math.floor(Math.abs(Number(variant)||0)*bag.length)%bag.length;
  if(bag.length>1&&bag[slot]===this.lastTake.get(name))slot=(slot+1)%bag.length;
  const index=bag.splice(slot,1)[0];this.lastTake.set(name,index);
  const rate=(def.rate||1)*(1+(def.jitter||0)*(Math.max(0,Math.min(1,variant))*2-1));
  for(let i=0;i<(def.burst?3:1);i++){const src=this.ctx.createBufferSource();src.buffer=takes[(index+i)%takes.length];src.playbackRate.value=rate;
   if(def.lowpass){const filter=this.ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=def.lowpass;src.connect(filter).connect(out);src.onended=()=>{src.disconnect();filter.disconnect();};}else{src.connect(out);src.onended=()=>src.disconnect();}src.start(t+i*.085);}
  if(def.body){tone(this.ctx,out,t,85,.6,.16,{glideTo:32});noiseBurst(this.ctx,out,t+.02,.12,350,.7,{type:'lowpass',sweepTo:100});}
  return def.duration/rate+(def.burst?.17:0);
 }
}
