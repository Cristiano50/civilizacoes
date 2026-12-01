import {texture,MotorHistory,motorTransition,naturalMotion} from './textures.js';
// Two sectors per motor family; fixed budget independent of unit count.
const TYPES={wind:[350,.028],river:[1100,.045],coast:[650,.04],leaves:[2700,.023],rain:[4200,.034],port:[650,.025],industry:[180,.026],workshop:[500,.018],engine:[95,.028],armoredEngine:[110,.028],tankEngine:[72,.035],propeller:[145,.023],airshipEngine:[65,.026],steam:[850,.025],wake:[950,.035],rigging:[2100,.012]};
Object.assign(TYPES,{jetEngine:[2600,.022],rotorEngine:[1800,.025],navalEngine:[550,.025],subEngine:[260,.018],hangar:[900,.015],electronics:[1400,.012],launchWorks:[700,.017],reactor:[450,.018]});
const MOTORS=new Set(['engine','armoredEngine','tankEngine','propeller','airshipEngine','steam']);
for(const k of ['jetEngine','rotorEngine','navalEngine','subEngine'])MOTORS.add(k);
const SECTORS=new Set([...MOTORS,'industry','workshop','hangar','electronics','launchWorks','reactor']);
const RECORDINGS={engine:'truckEngine',armoredEngine:'armoredEngine',tankEngine:'heavyEngine',jetEngine:'jetEngine',rotorEngine:'rotorEngine'};
// Measured after playback filtering at idle, half load and full load.
const MOTOR_DB={tankEngine:[6.32,6.41,6.39],engine:[8.65,6.96,6.52],armoredEngine:[9.32,8.91,8.05],jetEngine:[-4.63,-4.59,-4.11],rotorEngine:[-6.90,-7.35,-7.35]};
export function motorGain(family,load){const d=MOTOR_DB[family];if(!d)return 1;const x=Math.max(0,Math.min(1,load))*2,i=Math.min(1,Math.floor(x));return 10**((d[i]+(d[i+1]-d[i])*(x-i))/20);}
function blendCurve(incoming){return Float32Array.from({length:65},(_,i)=>incoming?Math.sin(i/64*Math.PI/2):Math.cos(i/64*Math.PI/2));}
export const MAX_AMBIENCE_LAYERS=12,MAX_AMBIENCE_WITH_FADES=16;
export class Soundscape {
 constructor(){this.layers=new Map();this.retiring=new Set();this.textures=new Map();}
 retire(a,t,fade=.04,crossfade=false){
  if(a.retired)return;a.retired=true;this.retiring.add(a);if(crossfade){a.blend.gain.cancelScheduledValues(t);a.blend.gain.setValueCurveAtTime(blendCurve(false),t,fade*6);}else a.g.gain.setTargetAtTime(0,t,fade);
  a.src.stop(t+fade*6);a.drive?.stop(t+fade*6);a.lfo.stop(t+fade*6);
  a.src.onended=()=>{for(const n of [a.src,a.lfo,a.depth,a.filter,a.g,a.blend,a.p])n.disconnect();a.drive?.disconnect();a.driveGain?.disconnect();a.driveFilter?.disconnect();this.retiring.delete(a);};
 }
 update(sound,weights){
  sound.ambientScenes?.add(this);
  if(sound.settings?.muted||sound.settings?.ambienceVolume===0){this.stop();return;}
  if(!sound.running())return;const c=sound.ctx,t=c.currentTime;
  const candidates=[];
  for(const family of Object.keys(TYPES)){
   const sectors=SECTORS.has(family)&&(weights[family+'L']||weights[family+'R']||this.layers.has(family+'L')||this.layers.has(family+'R'))?['L','R']:[''];
   const total=(weights[family+'LSum']||0)+(weights[family+'RSum']||0),scale=1/Math.max(1,total);
   for(const side of sectors){const key=family+side,w=side?(weights[key+'Sum']||weights[key]||0)*scale:weights[key]||0;if(w>.01)candidates.push({key,family,score:w*(MOTORS.has(family)?1.15:1)+(this.layers.has(key)?.08:0)});}
  }
  const groups=new Map();for(const item of candidates){if(!groups.has(item.family))groups.set(item.family,[]);groups.get(item.family).push(item);}
  const ranked=[...groups].map(([family,items])=>({family,items,score:items.reduce((sum,x)=>sum+x.score,0)/items.length})).sort((a,b)=>b.score-a.score||a.family.localeCompare(b.family));
  const admitted=new Set();for(const group of ranked)if(admitted.size+group.items.length<=MAX_AMBIENCE_LAYERS)for(const item of group.items)admitted.add(item.key);
  const held=new Map();for(const [key,a]of this.layers)if(!admitted.has(key)){const family=TYPES[key]?key:key.slice(0,-1);if(!held.has(family))held.set(family,[]);a.silentSince??=t;held.get(family).push({key,a});}
  for(const items of held.values()){const keep=admitted.size+items.length<=MAX_AMBIENCE_LAYERS&&items.every(({key,a})=>!candidates.some(x=>x.key===key)&&t-a.silentSince<1.2);for(const {key,a}of items)if(keep)admitted.add(key);else{this.retire(a,t,.1);this.layers.delete(key);}}
  for(const [family,[hz,amp]]of Object.entries(TYPES)){
   const sectors=SECTORS.has(family)&&(weights[family+'L']||weights[family+'R']||this.layers.has(family+'L')||this.layers.has(family+'R'))?['L','R']:[''];
   const total=(weights[family+'LSum']||0)+(weights[family+'RSum']||0),scale=1/Math.max(1,total);
   const missing=sectors.filter(side=>admitted.has(family+side)&&!this.layers.has(family+side)).length;
   if(this.layers.size+this.retiring.size+missing>MAX_AMBIENCE_WITH_FADES)continue;
   for(const side of sectors){
    const key=family+side,w=side?(weights[key+'Sum']||weights[key]||0)*scale:weights[key]||0;
    if(!admitted.has(key))continue;
    let previous=null,a=this.layers.get(key);const recorded=sound.samples?.loops?.get(RECORDINGS[family]);
    if(w>.01&&!recorded&&RECORDINGS[family]&&!sound.offline)sound.samples?.load([], [RECORDINGS[family]]);
    if(a&&w<=.01){a.silentSince??=t;if(t-a.silentSince>=1.2){this.retire(a,t,.1);this.layers.delete(key);continue;}}else if(a)a.silentSince=null;
    if(a&&recorded&&!a.recorded&&this.layers.size+this.retiring.size<MAX_AMBIENCE_WITH_FADES){previous=a;this.retire(a,t,.1,true);this.layers.delete(key);a=null;}
    if(!a&&w>.01&&this.layers.size<MAX_AMBIENCE_LAYERS&&this.layers.size+this.retiring.size<MAX_AMBIENCE_WITH_FADES){
     const g=c.createGain(),blend=c.createGain(),filter=c.createBiquadFilter(),p=c.createStereoPanner(),lfo=c.createOscillator(),depth=c.createGain();
     filter.type='lowpass';filter.frequency.value=hz;filter.Q.value=.5;g.gain.value=0;
     let src;
     if(recorded){src=c.createBufferSource();src.buffer=recorded;src.loop=true;src.loopEnd=recorded.loopEnd||recorded.duration;}
     else if(['engine','armoredEngine','tankEngine','propeller','airshipEngine'].includes(family)){src=c.createOscillator();src.type=family==='armoredEngine'?'triangle':'sawtooth';src.frequency.value=hz*.5;}
     else {src=c.createBufferSource();src.buffer=this.environment(c,family);src.loop=true;}
     lfo.frequency.value=family==='coast'?.11:family==='river'?.43:family==='propeller'?12:family==='engine'?7:.17;depth.gain.value=hz*.12;
     lfo.connect(depth).connect(filter.frequency);src.connect(filter).connect(g).connect(blend).connect(p).connect(sound.ambience);
     if(src.buffer){if(!recorded)src.loopEnd=src.buffer.duration-.08;src.start(t,side==='R'?src.buffer.duration*.43:0);}else src.start(t);lfo.start(t);
     let drive,driveGain,driveFilter;
     if(recorded&&!['jetEngine','rotorEngine'].includes(family)){drive=c.createBufferSource();drive.buffer=recorded;drive.loop=true;drive.loopEnd=recorded.loopEnd||recorded.duration;driveGain=c.createGain();driveGain.gain.value=0;driveFilter=c.createBiquadFilter();driveFilter.type='highpass';driveFilter.frequency.value=180;drive.connect(driveFilter).connect(driveGain).connect(g);drive.start(t,recorded.duration*.23);}
     a={src,lfo,depth,g,blend,p,filter,drive,driveGain,driveFilter,load:0,state:'idle',history:new MotorHistory(),lastAccent:t+4,recorded:!!recorded};if(previous){a.history=previous.history;g.gain.value=Math.min(1,w)*amp*motorGain(family,weights[key+'Load']||0);blend.gain.setValueCurveAtTime(blendCurve(true),t,.6);}this.layers.set(key,a);
    }
    if(a){
     const load=Math.max(0,Math.min(1,weights[key+'Load']||0));
     const transition=a.history.update(load,t);a.state=transition.state;a.load=load;
     if(MOTORS.has(family)&&transition.event&&w>.05)sound.play(motorTransition(family,transition.event),{gain:.18,pan:weights[key+'Pan']||0,group:family});
     const accent={leaves:'harvestWork',rain:'wetStep',river:'waterWork',coast:'waterWork',rigging:'hullCreak',wake:'waterWork'}[family];
     if(accent&&w>.12&&t>=a.lastAccent){sound.play(accent,{gain:.10*Math.min(1,w),pan:Math.sin(t*.17)*.5,group:'environment'});a.lastAccent=t+7+(Math.sin(t*.37)+1)*4;}
     const motion=naturalMotion(family,t),drift=motion?motion.gain:MOTORS.has(family)?1:.82+.12*Math.sin(t*.13+hz)+.06*Math.sin(t*.23);

     if(a.drive){a.driveGain.gain.setTargetAtTime(load*.45,t,.25);a.drive.playbackRate.setTargetAtTime(.9+load*.45,t,.35);}
     if(a.recorded){a.src.playbackRate.setTargetAtTime(family==='rotorEngine'?.98+load*.04:family==='jetEngine'?.9+load*.18:(family==='tankEngine'?.85:1)+load*.2,t,.5);a.filter.frequency.setTargetAtTime(family==='jetEngine'?1600+load*3000:family==='rotorEngine'?900+load*1200:350+load*1300,t,.35);}
     else {if(MOTORS.has(family)&&a.src.buffer)a.src.playbackRate.setTargetAtTime(.85+load*.25,t,.5);if(a.src.frequency)a.src.frequency.setTargetAtTime(hz*(.42+load*.42),t,.3);a.filter.frequency.setTargetAtTime(hz*(1+load*1.6),t,.35);}
     if(motion){a.src.playbackRate?.setTargetAtTime(motion.rate,t,.8);a.filter.frequency.setTargetAtTime(hz*motion.color,t,.8);}
     if(MOTORS.has(family)&&family!=='steam')a.lfo.frequency.setTargetAtTime((family==='propeller'?9:5)+load*9,t,.3);
     a.g.gain.setTargetAtTime(Math.min(1,w)*amp*drift*(a.recorded?motorGain(family,load):1),t,.65);a.p.pan.setTargetAtTime(weights[key+'Pan']||0,t,.35);
    }
   }
   if(sectors[0]&&this.layers.has(family)){this.retire(this.layers.get(family),t);this.layers.delete(family);}
  }
 }
 environment(c,family){if(!this.textures.has(family))this.textures.set(family,texture(c,family));return this.textures.get(family);}
 buffer(c){
  if(this.noise)return this.noise;const b=c.createBuffer(1,c.sampleRate*3,c.sampleRate),d=b.getChannelData(0);let seed=1949;
  for(let i=0;i<d.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;d[i]=seed/2147483648-1;}return this.noise=b;
 }
 stop(){for(const a of this.layers.values())this.retire(a,a.g.context.currentTime);this.layers.clear();for(const a of this.retiring){if(a.stopping)continue;a.stopping=true;const t=a.g.context.currentTime;a.g.gain.setTargetAtTime(0,t,.02);a.src.stop(t+.12);a.drive?.stop(t+.12);a.lfo.stop(t+.12);}}
}
