import {tone,noiseBurst} from './synth.js';
// Small, licensed sample bank. Loading failure keeps procedural effects available.
const triples=(prefix,ext='ogg')=>[0,1,2].map(i=>`${prefix}-${i}.${ext}`);
export const SAMPLE_CUES={
 rocketLaunch:{files:['../v55/rocket.ogg','../v55/missile.ogg'],db:-17,duration:1.35,rate:1,jitter:.025},
 atgmLaunch:{files:['../v55/missile.ogg','../v55/rocket.ogg'],db:-21,duration:1.35,rate:1.08,lowpass:2800,jitter:.025},
 samLaunch:{files:['../v55/missile.ogg','../v55/rocket.ogg'],db:-17,duration:1.35,rate:1.15,jitter:.025},
 missileLaunch:{files:['../v55/rocket.ogg','../v55/missile.ogg'],db:-17,duration:1.35,rate:.82,lowpass:1800,jitter:.025},
 missileImpact:{files:['../v55/blast.ogg','../v55/grenade.ogg'],db:-17,duration:1.75,rate:.9,jitter:.025},
 airBurst:{files:['../v55/grenade.ogg','../v55/blast.ogg'],db:-17,duration:1.2,rate:1.1,lowpass:3400,jitter:.025},
 tankShot:{files:['../v52/tank-shot.mp3'],db:-22,duration:2,rate:1,lowpass:3500,jitter:.025},
 cannonShot:{files:['../v51/cannon.ogg'],db:-23,duration:2.2,rate:.94,lowpass:1900,jitter:.025},
 rifleShot:{files:triples('rifle','wav'),db:-17,duration:.78},
 machineBurst:{files:triples('burst','wav'),db:-21,duration:.4,burst:true},
 footstep:{files:triples('step-earth'),db:-33,duration:.35},
 stepWood:{files:triples('step-wood'),db:-33,duration:.35},
 stepStone:{files:triples('step-stone'),db:-33,duration:.35},
 woodWork:{files:triples('wood'),db:-33,duration:.32},
 buildWork:{files:triples('wood'),db:-33,duration:.32},
 woodImpact:{files:triples('wood'),db:-25,duration:.4},
 metalImpact:{files:triples('metal'),db:-21,duration:.4},
 stoneImpact:{files:triples('stone'),db:-25,duration:.45},
 earthImpact:{files:triples('earth'),db:-25,duration:.4},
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
 constructor(ctx){this.ctx=ctx;this.buffers=new Map();this.failures=[];this.loops=new Map();}
 async load(){
  if(this.loading)return this.loading;
  this.loading=(async()=>{const raw=new Map();for(const [cue,def] of Object.entries(SAMPLE_CUES)){
   const takes=[];for(const file of def.files){try{
    let decoded=raw.get(file);if(!decoded){const response=await fetch(new URL('../../art/audio/v50/'+file,import.meta.url));if(!response.ok)throw Error(response.status);decoded=await this.ctx.decodeAudioData(await response.arrayBuffer());raw.set(file,decoded);}
    takes.push(prepareSample(this.ctx,decoded,def.duration,def.db));
   }catch(e){this.failures.push({file,error:String(e)});}}
   if(takes.length)this.buffers.set(cue,takes);
  }for(const [key,file]of Object.entries(LOOP_FILES))try{
   const r=await fetch(new URL('../../art/audio/'+file,import.meta.url));if(!r.ok)throw Error(r.status);
   const raw=await this.ctx.decodeAudioData(await r.arrayBuffer()),b=this.ctx.createBuffer(1,raw.length,raw.sampleRate),d=b.getChannelData(0);
   let mean=0;for(let i=0;i<d.length;i++){for(let ch=0;ch<raw.numberOfChannels;ch++)d[i]+=raw.getChannelData(ch)[i]/raw.numberOfChannels;mean+=d[i];}mean/=d.length;
   let peak=0;for(let i=0;i<d.length;i++){d[i]-=mean;peak=Math.max(peak,Math.abs(d[i]));}for(let i=0;i<d.length;i++)d[i]*=.65/Math.max(.001,peak);
   // Overlap the tail and head instead of dipping to silence on every revolution.
   const fade=Math.min(Math.round(raw.sampleRate*.08),Math.floor(d.length/4));
   for(let i=0;i<fade;i++){const a=i/fade;d[i]=d[i]*a+d[d.length-fade+i]*(1-a);}
   b.loopEnd=(d.length-fade)/raw.sampleRate;
   this.loops.set(key,b);
  }catch(e){this.failures.push({file,error:String(e)});}return this;})();return this.loading;
 }
 play(name,out,t,variant=0){
  const takes=this.buffers.get(name);if(!takes?.length)return false;const def=SAMPLE_CUES[name],index=Math.floor(Math.abs(Number(variant)||0)*takes.length)%takes.length;
  const rate=(def.rate||1)*(1+(def.jitter||0)*(Math.max(0,Math.min(1,variant))*2-1));
  for(let i=0;i<(def.burst?3:1);i++){const src=this.ctx.createBufferSource();src.buffer=takes[(index+i)%takes.length];src.playbackRate.value=rate;
   if(def.lowpass){const filter=this.ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=def.lowpass;src.connect(filter).connect(out);src.onended=()=>{src.disconnect();filter.disconnect();};}else{src.connect(out);src.onended=()=>src.disconnect();}src.start(t+i*.085);}
  if(def.body){tone(this.ctx,out,t,85,.6,.16,{glideTo:32});noiseBurst(this.ctx,out,t+.02,.12,350,.7,{type:'lowpass',sweepTo:100});}
  return def.duration/rate+(def.burst?.17:0);
 }
}
