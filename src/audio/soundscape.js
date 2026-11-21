import {texture,MotorHistory,motorTransition} from './textures.js';
// Two sectors per motor family; fixed budget independent of unit count.
const TYPES={wind:[350,.028],river:[1100,.045],coast:[650,.04],leaves:[2700,.023],rain:[4200,.034],port:[650,.025],industry:[180,.026],workshop:[500,.018],engine:[95,.028],armoredEngine:[110,.028],tankEngine:[72,.035],propeller:[145,.023],airshipEngine:[65,.026],steam:[850,.025],wake:[950,.035],rigging:[2100,.012]};
Object.assign(TYPES,{jetEngine:[2600,.022],rotorEngine:[1800,.025],navalEngine:[550,.025],subEngine:[260,.018],hangar:[900,.015],electronics:[1400,.012],launchWorks:[700,.017],reactor:[450,.018]});
const MOTORS=new Set(['engine','armoredEngine','tankEngine','propeller','airshipEngine','steam']);
for(const k of ['jetEngine','rotorEngine','navalEngine','subEngine'])MOTORS.add(k);
const SECTORS=new Set([...MOTORS,'industry','workshop','hangar','electronics','launchWorks','reactor']);
const RECORDINGS={engine:'truckEngine',armoredEngine:'armoredEngine',tankEngine:'heavyEngine',jetEngine:'jetEngine',rotorEngine:'rotorEngine'};
export class Soundscape {
 constructor(){this.layers=new Map();this.retiring=new Set();this.textures=new Map();}
 retire(a,t,fade=.04){
  if(a.retired)return;a.retired=true;this.retiring.add(a);a.g.gain.setTargetAtTime(0,t,fade);
  a.src.stop(t+fade*6);a.drive?.stop(t+fade*6);a.lfo.stop(t+fade*6);
  a.src.onended=()=>{for(const n of [a.src,a.lfo,a.depth,a.filter,a.g,a.p])n.disconnect();a.drive?.disconnect();a.driveGain?.disconnect();a.driveFilter?.disconnect();this.retiring.delete(a);};
 }
 update(sound,weights){
  if(!sound.running())return;const c=sound.ctx,t=c.currentTime;
  for(const [family,[hz,amp]]of Object.entries(TYPES)){
   const sectors=SECTORS.has(family)&&(weights[family+'L']||weights[family+'R']||this.layers.has(family+'L')||this.layers.has(family+'R'))?['L','R']:[''];
   const total=(weights[family+'LSum']||0)+(weights[family+'RSum']||0),scale=1/Math.max(1,total);
   for(const side of sectors){
    const key=family+side,w=side?(weights[key+'Sum']||weights[key]||0)*scale:weights[key]||0;
    let a=this.layers.get(key);const recorded=sound.samples?.loops?.get(RECORDINGS[family]);
    if(a&&w<=.01){a.silentSince??=t;if(t-a.silentSince>=1.2){this.retire(a,t,.1);this.layers.delete(key);continue;}}else if(a)a.silentSince=null;
    if(a&&recorded&&!a.recorded){this.retire(a,t,.1);this.layers.delete(key);a=null;}
    if(!a&&w>.01){
     const g=c.createGain(),filter=c.createBiquadFilter(),p=c.createStereoPanner(),lfo=c.createOscillator(),depth=c.createGain();
     filter.type='lowpass';filter.frequency.value=hz;filter.Q.value=.5;g.gain.value=0;
     let src;
     if(recorded){src=c.createBufferSource();src.buffer=recorded;src.loop=true;src.loopEnd=recorded.loopEnd||recorded.duration;}
     else if(['engine','armoredEngine','tankEngine','propeller','airshipEngine'].includes(family)){src=c.createOscillator();src.type=family==='armoredEngine'?'triangle':'sawtooth';src.frequency.value=hz*.5;}
     else {src=c.createBufferSource();src.buffer=this.environment(c,family);src.loop=true;}
     lfo.frequency.value=family==='coast'?.11:family==='river'?.43:family==='propeller'?12:family==='engine'?7:.17;depth.gain.value=hz*.12;
     lfo.connect(depth).connect(filter.frequency);src.connect(filter).connect(g).connect(p).connect(sound.ambience);
     if(src.buffer){if(!recorded)src.loopEnd=src.buffer.duration-.08;src.start(t,side==='R'?src.buffer.duration*.43:0);}else src.start(t);lfo.start(t);
     let drive,driveGain,driveFilter;
     if(recorded){drive=c.createBufferSource();drive.buffer=recorded;drive.loop=true;drive.loopEnd=recorded.loopEnd||recorded.duration;driveGain=c.createGain();driveGain.gain.value=0;driveFilter=c.createBiquadFilter();driveFilter.type='highpass';driveFilter.frequency.value=180;drive.connect(driveFilter).connect(driveGain).connect(g);drive.start(t,recorded.duration*.23);}
     a={src,lfo,depth,g,p,filter,drive,driveGain,driveFilter,load:0,state:'idle',history:new MotorHistory(),lastAccent:t+4,recorded:!!recorded};this.layers.set(key,a);
    }
    if(a){
     const load=Math.max(0,Math.min(1,weights[key+'Load']||0));
     const transition=a.history.update(load,t);a.state=transition.state;a.load=load;
     if(MOTORS.has(family)&&transition.event&&w>.05)sound.play(motorTransition(family,transition.event),{gain:.18,pan:weights[key+'Pan']||0,group:family});
     const accent={leaves:'harvestWork',rain:'wetStep',river:'waterWork',coast:'waterWork',rigging:'hullCreak',wake:'waterWork'}[family];
     if(accent&&w>.12&&t>=a.lastAccent){sound.play(accent,{gain:.10*Math.min(1,w),pan:Math.sin(t*.17)*.5,group:'environment'});a.lastAccent=t+7+(Math.sin(t*.37)+1)*4;}
     const drift=MOTORS.has(family)?1:.82+.12*Math.sin(t*.13+hz)+.06*Math.sin(t*.23);

     if(a.drive){a.driveGain.gain.setTargetAtTime(load*.45,t,.25);a.drive.playbackRate.setTargetAtTime(.9+load*.45,t,.35);}
     if(a.recorded){a.src.playbackRate.setTargetAtTime((family==='tankEngine'?.85:1)+load*.2,t,.5);a.filter.frequency.setTargetAtTime(family==='jetEngine'?1600+load*3000:family==='rotorEngine'?900+load*1200:350+load*1300,t,.35);}
     else {if(MOTORS.has(family)&&a.src.buffer)a.src.playbackRate.setTargetAtTime(.85+load*.25,t,.5);if(a.src.frequency)a.src.frequency.setTargetAtTime(hz*(.42+load*.42),t,.3);a.filter.frequency.setTargetAtTime(hz*(1+load*1.6),t,.35);}
     if(MOTORS.has(family)&&family!=='steam')a.lfo.frequency.setTargetAtTime((family==='propeller'?9:5)+load*9,t,.3);
     a.g.gain.setTargetAtTime(Math.min(1,w)*amp*drift,t,.65);a.p.pan.setTargetAtTime(weights[key+'Pan']||0,t,.35);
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
 stop(){for(const a of this.layers.values())this.retire(a,a.g.context.currentTime);this.layers.clear();for(const a of this.retiring){const t=a.g.context.currentTime;a.g.gain.setTargetAtTime(0,t,.02);a.src.stop(t+.12);a.drive?.stop(t+.12);a.lfo.stop(t+.12);}}
}
