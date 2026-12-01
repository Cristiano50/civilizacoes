import {Sound} from '../src/audio/sound.js';
import {Soundscape} from '../src/audio/soundscape.js';
import {DEFAULT_SETTINGS} from '../src/ui/profile.js';
export const MOTOR_LOOPS={tankEngine:'heavyEngine',engine:'truckEngine',armoredEngine:'armoredEngine',jetEngine:'jetEngine',rotorEngine:'rotorEngine',navalEngine:null,subEngine:null};
export async function renderMotor({family='tankEngine',source='transition',profile='full',battle=false,load='cycle'}={}){
 const ctx=new OfflineAudioContext(2,24000*10,24000),sound=new Sound({...DEFAULT_SETTINGS},{context:ctx}),scape=new Soundscape(),loop=MOTOR_LOOPS[family];
 if(source==='recorded'&&loop)await sound.samples.load([],[loop]);
 let output=ctx.destination;
 if(profile==='mono'){output=ctx.createGain();output.channelCount=1;output.channelCountMode='explicit';output.connect(ctx.destination);}
 if(profile==='small'){const hp=ctx.createBiquadFilter(),lp=ctx.createBiquadFilter();hp.type='highpass';hp.frequency.value=180;lp.type='lowpass';lp.frequency.value=6000;hp.connect(lp).connect(ctx.destination);output=hp;}
 sound.output.disconnect();sound.output.connect(output);
 const jobs=[];let swaps=0,previous=false,maxRetiring=0;
 for(let t=0;t<10;t+=.25)jobs.push(ctx.suspend(t).then(async()=>{try{
  if(t===4&&source==='transition'&&loop)await sound.samples.load([],[loop]);
  if(t>=9)scape.stop();else{const power=load==='cycle'?(t<2?0:t<4?.5:t<7?1:.1):Number(load);scape.update(sound,{[family]:1,[family+'Load']:power});const recorded=!!scape.layers.get(family)?.recorded;if(recorded&&!previous)swaps++;previous=recorded;}
  if(battle&&t<8&&Number.isInteger(t)){sound.play('rifleShot',{gain:.55,pan:-.5});if(t%2===0)sound.play('tankShot',{gain:.6,pan:.5});if(t===6)sound.play('alert');}
  maxRetiring=Math.max(maxRetiring,scape.retiring.size);
 }finally{await ctx.resume();}}));
 const buffer=await ctx.startRendering();await Promise.all(jobs);return {buffer,report:{swaps,maxRetiring,remaining:scape.layers.size+scape.retiring.size}};
}
